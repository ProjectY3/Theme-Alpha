"""Backtest mode for validating scores and execution signals."""
from __future__ import annotations

from datetime import date as date_type

import pandas as pd

from theme_alpha.database.db import get_connection, init_db, save_backtest_run


POSITIVE_ACTIONS = {"READY", "CONFIRM"}
NEGATIVE_ACTIONS = {"AVOID"}


def _load_signal_rows(theme: str, start_date: str | None, end_date: str | None) -> pd.DataFrame:
    conn = get_connection()
    query = """
        SELECT
            e.date AS signal_date,
            e.theme,
            e.code,
            e.name,
            e.action,
            e.execution_score,
            e.reason,
            s.final_score,
            s.rating
        FROM execution_signals e
        LEFT JOIN stock_scores s
            ON s.theme = e.theme
           AND s.code = e.code
           AND s.date = e.date
        WHERE e.theme = ?
          AND e.action IN ('READY', 'CONFIRM', 'AVOID')
    """
    params = [theme]
    if start_date:
        query += " AND e.date >= ?"
        params.append(start_date)
    if end_date:
        query += " AND e.date <= ?"
        params.append(end_date)
    query += " ORDER BY e.date, e.action, e.code"
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    return df


def _load_prices(codes: list[str], start_date: str | None) -> dict[str, pd.DataFrame]:
    if not codes:
        return {}
    placeholders = ",".join("?" for _ in codes)
    conn = get_connection()
    query = f"""
        SELECT code, date, close
        FROM stock_daily
        WHERE code IN ({placeholders})
    """
    params: list = list(codes)
    if start_date:
        query += " AND date >= ?"
        params.append(start_date)
    query += " ORDER BY code, date"
    df = pd.read_sql_query(query, conn, params=params)
    conn.close()
    if df.empty:
        return {}
    return {code: group.reset_index(drop=True) for code, group in df.groupby("code")}


def _hit_for_action(action: str, forward_return_pct: float) -> bool:
    action = (action or "").upper()
    if action in POSITIVE_ACTIONS:
        return forward_return_pct > 0
    if action in NEGATIVE_ACTIONS:
        return forward_return_pct < 0
    return False


def calculate_backtest_outcomes(
    theme: str = "AI",
    start_date: str | None = None,
    end_date: str | None = None,
    horizon_days: int = 1,
) -> pd.DataFrame:
    """Calculate forward returns for persisted execution signals."""
    init_db()
    horizon = max(1, int(horizon_days or 1))
    signals = _load_signal_rows(theme, start_date, end_date)
    if signals.empty:
        return pd.DataFrame()

    prices_by_code = _load_prices(signals["code"].dropna().unique().tolist(), start_date)
    rows: list[dict] = []

    for signal in signals.to_dict(orient="records"):
        code = signal.get("code")
        price_df = prices_by_code.get(code)
        if price_df is None or price_df.empty:
            continue

        entry_matches = price_df[price_df["date"] == signal.get("signal_date")]
        if entry_matches.empty:
            continue
        entry_index = int(entry_matches.index[0])
        exit_index = entry_index + horizon
        if exit_index >= len(price_df):
            continue

        entry = price_df.iloc[entry_index]
        exit_row = price_df.iloc[exit_index]
        entry_close = float(entry["close"])
        exit_close = float(exit_row["close"])
        if entry_close == 0:
            continue

        forward_return_pct = (exit_close - entry_close) / entry_close * 100
        is_hit = _hit_for_action(str(signal.get("action")), forward_return_pct)
        rows.append({
            "signal_date": signal.get("signal_date"),
            "exit_date": exit_row["date"],
            "theme": signal.get("theme") or theme,
            "code": code,
            "name": signal.get("name"),
            "action": signal.get("action"),
            "execution_score": signal.get("execution_score"),
            "final_score": signal.get("final_score"),
            "rating": signal.get("rating"),
            "entry_close": entry_close,
            "exit_close": exit_close,
            "forward_return_pct": round(forward_return_pct, 4),
            "is_hit": bool(is_hit),
            "reason": signal.get("reason"),
        })

    if not rows:
        return pd.DataFrame()
    return pd.DataFrame(rows)


def summarize_backtest(outcomes: pd.DataFrame) -> dict:
    """Summarize hit rate and grouped return metrics."""
    if outcomes is None or outcomes.empty:
        return {
            "total": 0,
            "hit_rate": 0.0,
            "avg_return_pct": 0.0,
            "median_return_pct": 0.0,
            "by_action": {},
        }

    df = outcomes.copy()
    total = int(len(df))
    by_action = {}
    for action, group in df.groupby("action"):
        by_action[str(action)] = {
            "total": int(len(group)),
            "hit_rate": round(float(group["is_hit"].mean()), 4),
            "avg_return_pct": round(float(group["forward_return_pct"].mean()), 4),
            "median_return_pct": round(float(group["forward_return_pct"].median()), 4),
        }

    return {
        "total": total,
        "hit_rate": round(float(df["is_hit"].mean()), 4),
        "avg_return_pct": round(float(df["forward_return_pct"].mean()), 4),
        "median_return_pct": round(float(df["forward_return_pct"].median()), 4),
        "by_action": by_action,
    }


def run_backtest(
    theme: str = "AI",
    start_date: str | None = None,
    end_date: str | None = None,
    horizon_days: int = 1,
    persist: bool = True,
) -> dict:
    """Run one backtest and optionally persist the run."""
    actual_end = end_date or date_type.today().isoformat()
    outcomes = calculate_backtest_outcomes(
        theme=theme,
        start_date=start_date,
        end_date=actual_end,
        horizon_days=horizon_days,
    )
    summary = summarize_backtest(outcomes)
    run_id = None
    if persist:
        run_id = save_backtest_run(theme, start_date, actual_end, int(horizon_days or 1), summary, outcomes)
    return {
        "run_id": run_id,
        "theme": theme,
        "start_date": start_date,
        "end_date": actual_end,
        "horizon_days": int(horizon_days or 1),
        "summary": summary,
        "outcomes": outcomes,
    }
