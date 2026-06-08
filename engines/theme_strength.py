"""Theme Strength Engine — 多主题横向强度排名"""
from pathlib import Path
import pandas as pd
import numpy as np

from theme_alpha.config import (
    THEMES_DIR, load_theme_config, load_scoring_config
)
from theme_alpha.database.db import (
    init_db, query_theme_index, query_stock_scores,
    query_theme_stocks_daily, save_theme_strength
)


def list_themes() -> list:
    """扫描 themes 目录返回所有可用主题名"""
    themes = []
    for entry in Path(THEMES_DIR).iterdir():
        if entry.is_dir() and (entry / "stocks.json").exists():
            themes.append(entry.name)
    return themes


def _calc_momentum(theme: str, lookback: int) -> float:
    """主题指数近 N 日收益率，归一到 0-100"""
    df = query_theme_index(theme)
    if df.empty or len(df) < 2:
        return 50.0
    df = df.sort_values("date").tail(lookback)
    if len(df) < 2:
        return 50.0
    start = df["index_value"].iloc[0]
    end = df["index_value"].iloc[-1]
    if start <= 0:
        return 50.0
    ret_pct = (end - start) / start * 100
    score = 50 + ret_pct * 2.5
    return float(max(0, min(100, score)))


def _calc_breadth(theme: str, high_rating_set: list) -> float:
    """高评级股票占比 0-100"""
    df = query_stock_scores(theme)
    if df.empty:
        return 50.0
    high_count = df["rating"].isin(high_rating_set).sum()
    return float(round(high_count / len(df) * 100, 2))


def _calc_volume(theme: str) -> float:
    """成交活跃度：最新交易日 turnover 中位数，归一到 0-100"""
    config = load_theme_config(theme)
    codes = [s["code"] for s in config["stocks"]]
    df = query_theme_stocks_daily(codes)
    if df.empty:
        return 50.0
    latest_date = df["date"].max()
    latest = df[df["date"] == latest_date]
    if latest.empty or "turnover" not in latest.columns:
        return 50.0
    median_turnover = latest["turnover"].dropna().median()
    if pd.isna(median_turnover):
        return 50.0
    score = min(100, median_turnover * 10)
    return float(max(0, score))


def calculate_theme_strength(themes: list = None) -> pd.DataFrame:
    """计算所有主题的强度并返回排名"""
    config = load_scoring_config()
    strength_cfg = config.get("strength", {})
    weights = strength_cfg.get("weights", {
        "momentum": 0.5, "breadth": 0.3, "volume": 0.2
    })
    lookback = strength_cfg.get("momentum_lookback_days", 20)
    high_rating_set = strength_cfg.get("high_rating_set", ["AAA", "AA"])

    if themes is None:
        themes = list_themes()
    if not themes:
        return pd.DataFrame()

    rows = []
    for theme in themes:
        m = _calc_momentum(theme, lookback)
        b = _calc_breadth(theme, high_rating_set)
        v = _calc_volume(theme)
        s = m * weights["momentum"] + b * weights["breadth"] + v * weights["volume"]
        rows.append({
            "theme": theme,
            "momentum_score": round(m, 2),
            "breadth_score": round(b, 2),
            "volume_score": round(v, 2),
            "strength_score": round(s, 2),
        })

    df = pd.DataFrame(rows)
    df = df.sort_values("strength_score", ascending=False).reset_index(drop=True)
    df["rank"] = df.index + 1
    return df


def build_and_save_theme_strength(date: str = None) -> pd.DataFrame:
    """计算并持久化"""
    init_db()
    if date is None:
        from datetime import datetime
        date = datetime.now().strftime("%Y-%m-%d")

    df = calculate_theme_strength()
    if df.empty:
        print("[Theme Strength] 无主题可计算")
        return df

    save_theme_strength(date, df)
    print(f"[Theme Strength] 保存 {len(df)} 个主题的强度排名 ({date})")
    for _, row in df.iterrows():
        print(f"  #{row['rank']} {row['theme']}: strength={row['strength_score']:.2f} "
              f"(M={row['momentum_score']:.1f} B={row['breadth_score']:.1f} V={row['volume_score']:.1f})")
    return df


if __name__ == "__main__":
    build_and_save_theme_strength()
