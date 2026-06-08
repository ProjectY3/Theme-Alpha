"""Phase D: Market Flow / Rotation Engine."""
import json
from pathlib import Path

import pandas as pd

from theme_alpha.config import load_theme_config
from theme_alpha.database.db import init_db, get_connection, query_theme_stocks_daily


def load_rotation_config():
    """Load rotation configuration."""
    config_path = Path(__file__).parent.parent / "config" / "rotation.json"
    with open(config_path, "r", encoding="utf-8") as f:
        return json.load(f)


def _empty_market_style(confidence: str = "low") -> dict:
    return {
        "style": "neutral",
        "large_vs_small": "balanced",
        "volume_trend": "unknown",
        "divergence": "mixed",
        "confidence": confidence,
        "metrics": {},
    }


def _safe_float(value, default: float = 0.0) -> float:
    try:
        if pd.isna(value):
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def _latest_date(conn, table: str, theme: str = None) -> str | None:
    if theme is None:
        cursor = conn.execute(f"SELECT MAX(date) FROM {table}")
    else:
        cursor = conn.execute(f"SELECT MAX(date) FROM {table} WHERE theme = ?", (theme,))
    row = cursor.fetchone()
    return row[0] if row and row[0] else None


def _label_rows_for_date(conn, theme: str, date: str) -> pd.DataFrame:
    query = """
        SELECT * FROM label_strength
        WHERE theme = ? AND date = ?
        ORDER BY strength_score DESC
    """
    return pd.read_sql_query(query, conn, params=(theme, date))


def _previous_label_date(conn, theme: str, date: str) -> str | None:
    cursor = conn.execute(
        "SELECT MAX(date) FROM label_strength WHERE theme = ? AND date < ?",
        (theme, date),
    )
    row = cursor.fetchone()
    return row[0] if row and row[0] else None


def calculate_market_style(theme: str, date: str = None) -> dict:
    """Judge market style for a theme on one trading date."""
    config = load_rotation_config()
    thresholds = config["market_style_thresholds"]

    theme_config = load_theme_config(theme)
    codes = [s["code"] for s in theme_config.get("stocks", [])]
    if not codes:
        return _empty_market_style()

    all_df = query_theme_stocks_daily(codes)
    if all_df.empty:
        return _empty_market_style()

    all_df = all_df.copy()
    all_df["date"] = all_df["date"].astype(str)
    actual_date = date or all_df["date"].max()
    df = all_df[all_df["date"] == str(actual_date)].copy()
    if df.empty:
        return _empty_market_style()

    df["change_pct"] = pd.to_numeric(df.get("change_pct"), errors="coerce").fillna(0)
    df["amount"] = pd.to_numeric(df.get("amount"), errors="coerce").fillna(0)

    up_ratio = float((df["change_pct"] > 0).mean())
    avg_change = float(df["change_pct"].mean())
    median_change = float(df["change_pct"].median())

    cap_basis = "market_cap"
    rank_col = "market_cap"
    if "market_cap" not in df.columns or pd.to_numeric(df["market_cap"], errors="coerce").dropna().empty:
        cap_basis = "amount_fallback"
        rank_col = "amount"
    else:
        df["market_cap"] = pd.to_numeric(df["market_cap"], errors="coerce")

    sortable = df.dropna(subset=[rank_col]).copy()
    if sortable.empty:
        large_cap_change = 0.0
        small_cap_change = 0.0
    else:
        top_n = max(1, int(len(sortable) * 0.3))
        bottom_n = max(1, int(len(sortable) * 0.7))
        large_bucket = sortable.nlargest(top_n, rank_col)
        small_bucket = sortable.nsmallest(bottom_n, rank_col)
        large_cap_change = float(large_bucket["change_pct"].mean())
        small_cap_change = float(small_bucket["change_pct"].mean())

    prev_amount = all_df[all_df["date"] < str(actual_date)].copy()
    prev_amount["amount"] = pd.to_numeric(prev_amount.get("amount"), errors="coerce").fillna(0)
    prev_daily_amount = prev_amount.groupby("date")["amount"].sum().tail(20)
    current_total_amount = float(df["amount"].sum())
    if len(prev_daily_amount) >= 3 and float(prev_daily_amount.mean()) > 0:
        amount_ratio = current_total_amount / float(prev_daily_amount.mean())
        if amount_ratio >= thresholds.get("high_volume_ratio", 1.5):
            volume_trend = "surge"
        elif amount_ratio <= 0.8:
            volume_trend = "shrink"
        else:
            volume_trend = "normal"
    else:
        amount_ratio = None
        volume_trend = "unknown"

    if up_ratio > thresholds["aggressive_threshold"] and avg_change > 2:
        style = "aggressive"
    elif up_ratio < thresholds["defensive_threshold"] or avg_change < -1:
        style = "defensive"
    else:
        style = "neutral"

    if large_cap_change > small_cap_change + 1:
        large_vs_small = "large_cap"
    elif small_cap_change > large_cap_change + 1:
        large_vs_small = "small_cap"
    else:
        large_vs_small = "balanced"

    change_std = float(df["change_pct"].std(ddof=0))
    if change_std < 2:
        divergence = "broad"
    elif change_std > 5:
        divergence = "concentrated"
    else:
        divergence = "mixed"

    confidence = "normal"
    if len(df) < 10 or volume_trend == "unknown":
        confidence = "low"
    if cap_basis == "amount_fallback" and confidence != "low":
        confidence = "normal"

    return {
        "style": style,
        "large_vs_small": large_vs_small,
        "volume_trend": volume_trend,
        "divergence": divergence,
        "confidence": confidence,
        "metrics": {
            "date": actual_date,
            "up_ratio": up_ratio,
            "avg_change_pct": avg_change,
            "median_change_pct": median_change,
            "large_cap_change": large_cap_change,
            "small_cap_change": small_cap_change,
            "change_std": change_std,
            "amount_ratio": amount_ratio,
            "cap_basis": cap_basis,
        },
    }


def calculate_label_rotation(theme: str, date: str = None) -> pd.DataFrame:
    """Calculate label rotation for the requested date."""
    config = load_rotation_config()
    rotation_cfg = config["label_rotation"]

    conn = get_connection()
    actual_date = date or _latest_date(conn, "label_strength", theme)
    if not actual_date:
        conn.close()
        return pd.DataFrame()

    df_today = _label_rows_for_date(conn, theme, actual_date)
    if df_today.empty:
        conn.close()
        return pd.DataFrame()

    prev_date = _previous_label_date(conn, theme, actual_date)
    df_prev = _label_rows_for_date(conn, theme, prev_date) if prev_date else pd.DataFrame()
    conn.close()

    prev_ranks = {}
    prev_strengths = {}
    prev_amounts = {}
    if not df_prev.empty:
        for idx, (_, row) in enumerate(df_prev.iterrows(), start=1):
            label = row["label"]
            prev_ranks[label] = idx
            prev_strengths[label] = _safe_float(row.get("strength_score"))
            prev_amounts[label] = _safe_float(row.get("amount"))

    results = []
    for idx, (_, row) in enumerate(df_today.iterrows(), start=1):
        label = row["label"]
        strength = _safe_float(row.get("strength_score"))
        amount = _safe_float(row.get("amount"))
        prev_rank = prev_ranks.get(label, idx)
        prev_strength = prev_strengths.get(label)
        prev_amount = prev_amounts.get(label)

        rank_change = prev_rank - idx
        if prev_strength is None:
            momentum_score = strength
        else:
            momentum_score = max(0.0, min(100.0, 50.0 + strength - prev_strength))

        breadth_ratio = _safe_float(row.get("up_ratio"), 0.0)
        if breadth_ratio > 1:
            breadth_ratio = breadth_ratio / 100.0

        if prev_amount and prev_amount > 0:
            amount_ratio = amount / prev_amount
            volume_score = max(0.0, min(100.0, amount_ratio * 50.0))
        else:
            amount_ratio = None
            volume_score = max(0.0, min(100.0, amount / 1e8))

        amount_flow_score = volume_score * breadth_ratio
        stock_count = int(_safe_float(row.get("stock_count"), 0))
        confidence = row.get("confidence", "normal")
        if stock_count < rotation_cfg["low_confidence_threshold"] or amount_ratio is None:
            confidence = "low"

        results.append({
            "date": actual_date,
            "label": label,
            "rank": idx,
            "strength_score": strength,
            "momentum_score": momentum_score,
            "breadth_score": breadth_ratio,
            "volume_score": volume_score,
            "amount_flow_score": amount_flow_score,
            "amount_ratio": amount_ratio,
            "rank_change": rank_change,
            "stock_count": stock_count,
            "leader_codes": row.get("leader_codes", ""),
            "leader_names": row.get("leader_names", ""),
            "confidence": confidence,
        })

    return pd.DataFrame(results)


def identify_mainline(theme: str, date: str = None) -> dict:
    """Identify primary, secondary, and weak labels."""
    config = load_rotation_config()
    rotation_cfg = config["label_rotation"]

    market_style = calculate_market_style(theme, date)
    df_rotation = calculate_label_rotation(theme, date)

    if df_rotation.empty:
        return {
            "primary_labels": [],
            "secondary_labels": [],
            "avoid_labels": [],
            "market_style": market_style,
            "confidence": "low",
        }

    top_n = rotation_cfg["top_n_primary"]
    primary_labels = []
    for _, row in df_rotation.head(top_n).iterrows():
        confidence = row["confidence"]
        if row["stock_count"] <= 3 and row["breadth_score"] < 0.5:
            confidence = "low"

        primary_labels.append({
            "label": row["label"],
            "strength": row["strength_score"],
            "amount_flow_score": row["amount_flow_score"],
            "amount_ratio": row.get("amount_ratio"),
            "rank_change": row["rank_change"],
            "confidence": confidence,
            "leader_names": row["leader_names"],
        })

    secondary_n = rotation_cfg["top_n_secondary"]
    secondary_labels = []
    for _, row in df_rotation.iloc[top_n:secondary_n].iterrows():
        secondary_labels.append({
            "label": row["label"],
            "strength": row["strength_score"],
            "confidence": row["confidence"],
            "rank_change": row["rank_change"],
        })

    avoid_labels = []
    df_avoid = df_rotation[
        (df_rotation["strength_score"] < 40) | (df_rotation["rank_change"] < -3)
    ]
    for _, row in df_avoid.head(3).iterrows():
        avoid_labels.append({
            "label": row["label"],
            "strength": row["strength_score"],
            "rank_change": row["rank_change"],
        })

    if not primary_labels:
        confidence = "low"
    elif any(label["confidence"] == "low" for label in primary_labels):
        confidence = "normal"
    else:
        confidence = "high"

    return {
        "primary_labels": primary_labels,
        "secondary_labels": secondary_labels,
        "avoid_labels": avoid_labels,
        "market_style": market_style,
        "confidence": confidence,
    }


def filter_stocks_with_rotation(theme: str, date: str = None) -> dict:
    """Filter execution candidates with primary label context."""
    config = load_rotation_config()
    stock_cfg = config["stock_filter"]

    conn = get_connection()
    actual_date = date or _latest_date(conn, "execution_signals", theme)
    if not actual_date:
        conn.close()
        return {
            "ready_candidates": [],
            "confirm_candidates": [],
            "wait_candidates": [],
            "avoid_candidates": [],
        }

    query_exec = "SELECT * FROM execution_signals WHERE theme = ? AND date = ?"
    df_exec = pd.read_sql_query(query_exec, conn, params=(theme, actual_date))
    conn.close()

    if df_exec.empty:
        return {
            "ready_candidates": [],
            "confirm_candidates": [],
            "wait_candidates": [],
            "avoid_candidates": [],
        }

    mainline = identify_mainline(theme, actual_date)
    primary_label_names = [label["label"] for label in mainline["primary_labels"]]

    from theme_alpha.config import load_theme_concepts, load_theme_config

    concepts = load_theme_concepts(theme)
    theme_config = load_theme_config(theme)
    name_to_code = {s["name"]: s["code"] for s in theme_config["stocks"]}
    code_to_labels = {}
    for stock_name, labels in concepts.items():
        code = name_to_code.get(stock_name)
        if code:
            code_to_labels[code] = labels

    buckets = {
        "ready_candidates": [],
        "confirm_candidates": [],
        "wait_candidates": [],
        "avoid_candidates": [],
    }

    for _, row in df_exec.iterrows():
        code = row["code"]
        action = row["action"]
        score = _safe_float(row.get("execution_score"))
        stock_labels = code_to_labels.get(code, [])
        primary_label_count = sum(1 for label in stock_labels if label in primary_label_names)

        if primary_label_count >= 2:
            score *= stock_cfg["multi_label_bonus"]

        stock_info = {
            "code": code,
            "name": row.get("name", ""),
            "action": action,
            "score": score,
            "labels": stock_labels,
            "primary_label_count": primary_label_count,
        }

        if action == "READY" and primary_label_count > 0:
            buckets["ready_candidates"].append(stock_info)
        elif action == "CONFIRM" and primary_label_count > 0:
            buckets["confirm_candidates"].append(stock_info)
        elif action == "WAIT":
            buckets["wait_candidates"].append(stock_info)
        elif action == "AVOID":
            buckets["avoid_candidates"].append(stock_info)

    buckets["ready_candidates"].sort(
        key=lambda x: (x["primary_label_count"], x["score"]), reverse=True
    )
    buckets["confirm_candidates"].sort(
        key=lambda x: (x["primary_label_count"], x["score"]), reverse=True
    )

    return {
        "ready_candidates": buckets["ready_candidates"][:10],
        "confirm_candidates": buckets["confirm_candidates"][:10],
        "wait_candidates": buckets["wait_candidates"][:10],
        "avoid_candidates": buckets["avoid_candidates"][:10],
    }


def build_rotation_summary(theme: str, date: str = None) -> dict:
    """Build a rotation summary for Analyst Report."""
    mainline = identify_mainline(theme, date)
    stock_candidates = filter_stocks_with_rotation(theme, date)

    return {
        "mainline": mainline,
        "stock_candidates": stock_candidates,
        "market_style": mainline["market_style"],
    }


if __name__ == "__main__":
    import sys

    theme = sys.argv[1] if len(sys.argv) > 1 else "AI"
    init_db()

    print("=== Market Style ===")
    style = calculate_market_style(theme)
    print(json.dumps(style, indent=2, ensure_ascii=False))

    print("\n=== Label Rotation ===")
    rotation = calculate_label_rotation(theme)
    if not rotation.empty:
        print(rotation.head(10).to_string(index=False))

    print("\n=== Mainline Identification ===")
    mainline = identify_mainline(theme)
    print(json.dumps(mainline, indent=2, ensure_ascii=False))

    print("\n=== Stock Candidates ===")
    candidates = filter_stocks_with_rotation(theme)
    print(f"READY: {len(candidates['ready_candidates'])}")
    for stock in candidates["ready_candidates"][:5]:
        print(
            f"  {stock['code']} {stock['name']} | "
            f"labels: {', '.join(stock['labels'][:3])} | "
            f"primary_count: {stock['primary_label_count']}"
        )
