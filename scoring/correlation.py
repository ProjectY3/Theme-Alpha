"""相关性评分计算模块"""
import pandas as pd
import numpy as np
from scipy import stats

from theme_alpha.config import load_theme_config, load_scoring_config
from theme_alpha.database.db import (
    init_db, query_theme_stocks_daily, query_theme_index
)


def calculate_correlation_scores(theme_name: str) -> pd.DataFrame:
    config = load_theme_config(theme_name)
    scoring_config = load_scoring_config()
    lookback = scoring_config["correlation"]["lookback_days"]

    codes = [s["code"] for s in config["stocks"]]
    code_name_map = {s["code"]: s["name"] for s in config["stocks"]}

    stock_df = query_theme_stocks_daily(codes)
    index_df = query_theme_index(theme_name)

    if stock_df.empty or index_df.empty:
        print(f"[WARN] 数据不足，无法计算相关性")
        return pd.DataFrame()

    recent_dates = sorted(index_df["date"].unique())[-lookback:]
    index_returns = index_df[index_df["date"].isin(recent_dates)].set_index("date")["change_pct"]

    stock_pivot = stock_df[stock_df["date"].isin(recent_dates)].pivot_table(
        index="date", columns="code", values="change_pct"
    )

    results = []
    for code in codes:
        if code not in stock_pivot.columns:
            continue

        stock_returns = stock_pivot[code]
        common_dates = index_returns.index.intersection(stock_returns.index)

        if len(common_dates) < lookback * 0.5:
            continue

        x = index_returns.loc[common_dates].values
        y = stock_returns.loc[common_dates].values

        mask = ~(np.isnan(x) | np.isnan(y))
        x, y = x[mask], y[mask]

        if len(x) < 10:
            continue

        if np.std(x) == 0 or np.std(y) == 0:
            continue

        corr, _ = stats.pearsonr(x, y)

        if np.isnan(corr):
            continue

        score = max(0, min(100, (corr + 1) / 2 * 100))

        results.append({
            "code": code,
            "name": code_name_map.get(code, ""),
            "correlation": round(corr, 4),
            "correlation_score": round(score, 2),
            "data_points": len(x),
        })

    result_df = pd.DataFrame(results)
    if not result_df.empty:
        result_df = result_df.sort_values("correlation_score", ascending=False).reset_index(drop=True)

    return result_df


def run_correlation_ranking(theme_name: str):
    init_db()
    print(f"计算 {theme_name} 相关性排名...")
    print("=" * 60)

    df = calculate_correlation_scores(theme_name)
    if df.empty:
        print("无结果")
        return df

    print(f"{'排名':<4} {'股票':<10} {'代码':<8} {'相关系数':<10} {'得分':<8} {'数据点'}")
    print("-" * 60)

    for i, row in df.head(20).iterrows():
        print(f"{i+1:<4} {row['name']:<10} {row['code']:<8} "
              f"{row['correlation']:<10.4f} {row['correlation_score']:<8.2f} {row['data_points']}")

    print("-" * 60)
    print(f"共 {len(df)} 只股票参与排名")
    print(f"平均相关性: {df['correlation'].mean():.4f}")
    print(f"最高相关性: {df.iloc[0]['name']} ({df.iloc[0]['correlation']:.4f})")

    return df


if __name__ == "__main__":
    run_correlation_ranking("AI")
