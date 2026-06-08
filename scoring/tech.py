"""技术面评分模块"""
import pandas as pd
import numpy as np

from theme_alpha.config import load_theme_config, load_scoring_config
from theme_alpha.database.db import query_stock_daily, query_theme_stocks_daily


def calculate_tech_scores(theme_name: str) -> pd.DataFrame:
    config = load_theme_config(theme_name)
    scoring = load_scoring_config()
    ma_periods = scoring["tech"]["ma_periods"]
    rs_period = scoring["tech"]["rs_period"]
    vol_period = scoring["tech"]["volume_period"]

    codes = [s["code"] for s in config["stocks"]]
    code_name_map = {s["code"]: s["name"] for s in config["stocks"]}

    all_data = query_theme_stocks_daily(codes)
    if all_data.empty:
        return pd.DataFrame()

    results = []
    for code in codes:
        df = all_data[all_data["code"] == code].copy()
        if len(df) < max(ma_periods):
            continue

        df = df.sort_values("date").reset_index(drop=True)
        close = df["close"].values
        volume = df["volume"].values
        latest_close = close[-1]

        trend_score = 0
        for period in ma_periods:
            if len(close) >= period:
                ma = np.mean(close[-period:])
                if latest_close > ma:
                    trend_score += 33.3

        if len(close) >= rs_period:
            rs = (close[-1] / close[-rs_period] - 1) * 100
            rs_score = min(100, max(0, (rs + 50) / 100 * 100))
        else:
            rs_score = 50

        if len(volume) >= vol_period:
            recent_vol = np.mean(volume[-vol_period:])
            older_vol = np.mean(volume[-vol_period*2:-vol_period]) if len(volume) >= vol_period*2 else recent_vol
            if older_vol > 0:
                vol_ratio = recent_vol / older_vol
                vol_score = min(100, max(0, vol_ratio * 50))
            else:
                vol_score = 50
        else:
            vol_score = 50

        tech_score = trend_score * 0.4 + rs_score * 0.4 + vol_score * 0.2

        results.append({
            "code": code,
            "name": code_name_map.get(code, ""),
            "trend_score": round(trend_score, 2),
            "rs_score": round(rs_score, 2),
            "vol_score": round(vol_score, 2),
            "tech_score": round(tech_score, 2),
        })

    df = pd.DataFrame(results)
    if not df.empty:
        df = df.sort_values("tech_score", ascending=False).reset_index(drop=True)
    return df


if __name__ == "__main__":
    df = calculate_tech_scores("AI")
    print(f"技术面评分 - 共 {len(df)} 只")
    for i, row in df.head(10).iterrows():
        print(f"  {row['name']:<8} 趋势={row['trend_score']:.0f} RS={row['rs_score']:.0f} "
              f"量能={row['vol_score']:.0f} → {row['tech_score']:.1f}")
