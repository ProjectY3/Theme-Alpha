"""主题指数计算模块"""
import math
import pandas as pd
import numpy as np

from theme_alpha.config import load_theme_config
from theme_alpha.database.db import (
    init_db, query_theme_stocks_daily, save_theme_index, query_theme_index
)

MIN_COVERAGE_RATIO = 0.8


def calculate_theme_index(theme_name: str) -> pd.DataFrame:
    config = load_theme_config(theme_name)
    codes = [s["code"] for s in config["stocks"]]

    df = query_theme_stocks_daily(codes)
    if df.empty:
        print(f"[WARN] {theme_name} 无数据，无法计算指数")
        return pd.DataFrame()

    pivot = df.pivot_table(index="date", columns="code", values="change_pct")

    total_pool = len(codes)
    valid_counts = pivot.notna().sum(axis=1)
    min_required = max(1, math.ceil(total_pool * MIN_COVERAGE_RATIO))
    valid_mask = valid_counts >= min_required

    if not valid_mask.any():
        print(f"[WARN] 无任何交易日满足覆盖率要求 (需{min_required}/{total_pool})")
        return pd.DataFrame()

    skipped = (~valid_mask).sum()
    if skipped > 0:
        print(f"  [INFO] 跳过 {skipped} 天(成分覆盖率不足{MIN_COVERAGE_RATIO*100:.0f}%, 阈值{min_required}/{total_pool})")

    pivot = pivot[valid_mask]
    coverage_counts = valid_counts[valid_mask]
    daily_return = pivot.mean(axis=1)

    index_values = (1 + daily_return / 100).cumprod()
    index_values = index_values / index_values.iloc[0] * 1000

    change_pct = daily_return.copy()
    change_pct.iloc[0] = 0.0

    coverage_ratio = (coverage_counts / total_pool).round(4)

    result = pd.DataFrame({
        "theme": theme_name,
        "date": index_values.index,
        "index_value": index_values.values,
        "change_pct": change_pct.values,
        "coverage_count": coverage_counts.values,
        "coverage_ratio": coverage_ratio.values,
    })

    return result


def build_and_save_theme_index(theme_name: str):
    init_db()
    print(f"计算 {theme_name} 主题指数...")

    result = calculate_theme_index(theme_name)
    if result.empty:
        return

    save_theme_index(result)
    print(f"  保存 {len(result)} 条指数数据")
    print(f"  最新指数: {result.iloc[-1]['index_value']:.2f}")
    print(f"  最新涨跌: {result.iloc[-1]['change_pct']:.2f}%")


if __name__ == "__main__":
    build_and_save_theme_index("AI")
