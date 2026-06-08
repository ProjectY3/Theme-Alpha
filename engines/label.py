"""Label Strength Engine — 概念/标签方向强度识别

从 concepts.json 和行情数据，计算每个 label 的市场强度。
输出：label 强度排名、龙头股、上涨占比、成交额等。
"""
from datetime import datetime
import pandas as pd
import numpy as np

from theme_alpha.config import (
    load_theme_config, load_theme_concepts, load_label_config
)
from theme_alpha.database.db import (
    init_db, query_theme_stocks_daily, save_label_strength
)


def _build_label_to_stocks_map(theme: str) -> dict:
    """从 concepts.json 构建 label → [(code, name), ...] 映射"""
    config = load_theme_config(theme)
    concepts = load_theme_concepts(theme)

    # 构建 name → code 映射
    name_to_code = {s["name"]: s["code"] for s in config["stocks"]}

    # 反转：label → [(code, name), ...]
    label_map = {}
    for stock_name, labels in concepts.items():
        code = name_to_code.get(stock_name)
        if not code:
            continue
        for label in labels:
            if label not in label_map:
                label_map[label] = []
            label_map[label].append((code, stock_name))

    return label_map


def _normalize_score(values: pd.Series, scale: float = 1.0) -> pd.Series:
    """归一化到 0-100，scale 控制映射敏感度"""
    if values.empty:
        return pd.Series([50.0] * len(values), index=values.index)

    # 修复：使用 ddof=0 避免单个值时 std 为 NaN
    std = values.std(ddof=0)
    if not np.isfinite(std) or std == 0:
        return pd.Series([50.0] * len(values), index=values.index)

    mean = values.mean()
    # z-score 后映射：mean → 50, ±1std → ±scale
    z = (values - mean) / std
    normalized = 50 + z * scale
    return normalized.clip(0, 100)


def calculate_label_strength(theme: str, date: str = None) -> tuple[pd.DataFrame, str]:
    """计算某主题下所有 label 的强度

    Args:
        theme: 主题名
        date: 指定日期，None = 最新交易日

    Returns:
        (DataFrame, actual_date): DataFrame 包含 label 强度数据，actual_date 是实际使用的交易日
    """
    cfg = load_label_config()
    weights = cfg.get("weights", {
        "avg_change_pct": 0.40,
        "up_ratio": 0.30,
        "amount": 0.30
    })
    min_stocks = cfg.get("min_stocks", 2)
    leader_count = cfg.get("leader_count", 5)
    change_scale = cfg.get("change_pct_scale", 5.0)

    # 构建 label → stocks 映射
    label_map = _build_label_to_stocks_map(theme)
    if not label_map:
        return pd.DataFrame(), None

    # 查询所有股票的最新行情
    config = load_theme_config(theme)
    all_codes = [s["code"] for s in config["stocks"]]
    daily_df = query_theme_stocks_daily(all_codes)
    if daily_df.empty:
        return pd.DataFrame(), None

    # 取最新交易日
    if date is None:
        date = daily_df["date"].max()
    latest = daily_df[daily_df["date"] == date].copy()
    if latest.empty:
        return pd.DataFrame(), None

    # 按 label 聚合
    rows = []
    for label, stocks in label_map.items():
        codes = [c for c, _ in stocks]
        label_data = latest[latest["code"].isin(codes)]

        # 修复：小样本 label 也保留，但标记低可信度并降权
        confidence = "normal"
        strength_discount = 1.0

        if len(label_data) < min_stocks:
            confidence = "low"
            strength_discount = 0.8  # 降权 20%

        if len(label_data) == 0:
            continue  # 完全没数据才跳过

        # 1. 平均涨跌幅
        avg_change = label_data["change_pct"].mean()

        # 2. 上涨占比
        up_count = (label_data["change_pct"] > 0).sum()
        up_ratio = up_count / len(label_data) if len(label_data) > 0 else 0

        # 3. 成交额合计
        total_amount = label_data["amount"].sum()

        # 4. 龙头股（涨幅 + 成交额双排序，取前 N）
        # 修复：ascending=True 让高涨幅/高成交额得到高分
        label_data_sorted = label_data.copy()
        label_data_sorted["rank_score"] = (
            label_data_sorted["change_pct"].rank(ascending=True, pct=True) * 0.6
            + label_data_sorted["amount"].rank(ascending=True, pct=True) * 0.4
        )
        leaders = label_data_sorted.nlargest(leader_count, "rank_score")
        leader_codes = ",".join(leaders["code"].tolist())
        leader_names = ",".join(leaders["name"].tolist())

        rows.append({
            "label": label,
            "avg_change_pct": round(avg_change, 2),
            "up_ratio": round(up_ratio, 2),
            "amount": round(total_amount, 2),
            "stock_count": len(label_data),
            "leader_codes": leader_codes,
            "leader_names": leader_names,
            "confidence": confidence,
            "strength_discount": strength_discount,
        })

    if not rows:
        return pd.DataFrame(), date

    df = pd.DataFrame(rows)

    # 计算 strength_score（三因子加权）
    # 因子1：涨跌幅标准化（scale=5 → ±1std ≈ ±5分）
    change_norm = _normalize_score(df["avg_change_pct"], scale=change_scale)

    # 因子2：上涨占比（0-1 → 0-100）
    up_norm = df["up_ratio"] * 100

    # 因子3：成交额排名分（rank pct → 0-100）
    amount_norm = df["amount"].rank(pct=True) * 100

    df["strength_score"] = (
        change_norm * weights["avg_change_pct"]
        + up_norm * weights["up_ratio"]
        + amount_norm * weights["amount"]
    )
    # 应用小样本折扣
    df["strength_score"] = df["strength_score"] * df["strength_discount"]
    df["strength_score"] = df["strength_score"].round(2)

    # 排序
    df = df.sort_values("strength_score", ascending=False).reset_index(drop=True)

    # 移除临时列
    df = df.drop(columns=["strength_discount"])

    return df, date


def build_and_save_label_strength(theme: str, date: str = None) -> pd.DataFrame:
    """计算并持久化 label 强度"""
    init_db()
    # 修复：不要强制改成今天，让 calculate_label_strength 自动选最新交易日
    df, actual_date = calculate_label_strength(theme, date)
    if df.empty:
        print(f"[Label Strength] {theme} 无 label 可计算")
        return df

    save_label_strength(theme, actual_date, df)
    print(f"[Label Strength] {theme} 保存 {len(df)} 个 label 的强度排名 ({actual_date})")
    for i, row in df.head(10).iterrows():
        leaders = row["leader_names"].split(",")[:3]
        print(f"  #{i+1} {row['label']}: strength={row['strength_score']:.1f} "
              f"(涨幅={row['avg_change_pct']:+.2f}% 上涨率={row['up_ratio']:.0%} "
              f"成交额={row['amount']/1e8:.1f}亿) | 龙头: {', '.join(leaders)}")

    return df


if __name__ == "__main__":
    import sys
    theme = sys.argv[1] if len(sys.argv) > 1 else "AI"
    build_and_save_label_strength(theme)
