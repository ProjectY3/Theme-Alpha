"""估值评分模块"""
import pandas as pd
import numpy as np

from theme_alpha.config import load_theme_config
from theme_alpha.database.db import query_theme_stocks_daily


def calculate_value_scores(theme_name: str) -> pd.DataFrame:
    config = load_theme_config(theme_name)
    codes = [s["code"] for s in config["stocks"]]
    code_name_map = {s["code"]: s["name"] for s in config["stocks"]}

    all_data = query_theme_stocks_daily(codes)
    if all_data.empty:
        return pd.DataFrame()

    latest_date = all_data["date"].max()
    latest_data = all_data[all_data["date"] == latest_date].copy()

    if latest_data.empty:
        return pd.DataFrame()

    results = []
    for _, row in latest_data.iterrows():
        code = row["code"]
        market_cap = row.get("market_cap")
        close = row.get("close", 0)

        if market_cap and market_cap > 0:
            cap_score = max(0, min(100, 100 - (market_cap / 1e10) * 10))
        else:
            cap_score = 50

        value_score = cap_score

        results.append({
            "code": code,
            "name": code_name_map.get(code, ""),
            "market_cap": market_cap,
            "value_score": round(value_score, 2),
        })

    df = pd.DataFrame(results)
    if not df.empty:
        df = df.sort_values("value_score", ascending=False).reset_index(drop=True)
    return df


if __name__ == "__main__":
    df = calculate_value_scores("AI")
    print(f"估值评分 - 共 {len(df)} 只")
    for i, row in df.head(10).iterrows():
        print(f"  {row['name']:<8} 市值={row['market_cap']} → {row['value_score']:.1f}")
