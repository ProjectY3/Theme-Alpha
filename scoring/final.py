"""综合评分与评级模块"""
from datetime import datetime
import pandas as pd

from theme_alpha.config import load_scoring_config
from theme_alpha.database.db import save_stock_scores, get_latest_date
from theme_alpha.scoring.correlation import calculate_correlation_scores
from theme_alpha.scoring.tech import calculate_tech_scores
from theme_alpha.scoring.value import calculate_value_scores
from theme_alpha.scoring.overlap import calculate_overlap_scores


def calculate_final_scores(theme_name: str, persist: bool = True) -> pd.DataFrame:
    scoring = load_scoring_config()
    weights = scoring["weights"]
    rating_thresholds = scoring["rating"]

    corr_df = calculate_correlation_scores(theme_name)
    tech_df = calculate_tech_scores(theme_name)
    value_df = calculate_value_scores(theme_name)
    overlap_df = calculate_overlap_scores(theme_name)

    if corr_df.empty:
        print("[WARN] 相关性数据为空，无法生成综合评分")
        return pd.DataFrame()

    merged = corr_df[["code", "name", "correlation_score"]].copy()

    if not tech_df.empty:
        merged = merged.merge(tech_df[["code", "tech_score"]], on="code", how="left")
    else:
        merged["tech_score"] = 50.0

    if not value_df.empty:
        merged = merged.merge(value_df[["code", "value_score"]], on="code", how="left")
    else:
        merged["value_score"] = 50.0

    if not overlap_df.empty:
        merged = merged.merge(overlap_df[["code", "overlap_score", "concept_count"]], on="code", how="left")
    else:
        merged["overlap_score"] = 50.0
        merged["concept_count"] = 0

    merged = merged.fillna(50.0)

    merged["final_score"] = (
        merged["correlation_score"] * weights["correlation"]
        + merged["tech_score"] * weights["tech"]
        + merged["overlap_score"] * weights["overlap"]
        + merged["value_score"] * weights["value"]
    )

    merged = merged.sort_values("final_score", ascending=False).reset_index(drop=True)

    total = len(merged)
    ratings = []
    for i in range(total):
        pct = (i + 1) / total
        if pct <= rating_thresholds["AAA"]:
            ratings.append("AAA")
        elif pct <= rating_thresholds["AA"]:
            ratings.append("AA")
        elif pct <= rating_thresholds["A"]:
            ratings.append("A")
        elif pct <= rating_thresholds["B"]:
            ratings.append("B")
        else:
            ratings.append("C")
    merged["rating"] = ratings

    columns = ["code", "name", "final_score", "rating",
               "correlation_score", "tech_score", "overlap_score", "value_score",
               "concept_count"]
    merged = merged[[c for c in columns if c in merged.columns]]

    if persist and not merged.empty:
        snapshot_date = get_latest_date() or datetime.now().strftime("%Y-%m-%d")
        save_stock_scores(theme_name, snapshot_date, merged)

    return merged


if __name__ == "__main__":
    df = calculate_final_scores("AI")
    if df.empty:
        print("无数据")
    else:
        print(f"综合评分 - 共 {len(df)} 只")
        print(f"{'排名':<4} {'股票':<10} {'总分':<8} {'评级':<6} {'相关性':<8} {'技术面':<8} {'覆盖':<8} {'估值'}")
        print("-" * 70)
        for i, row in df.head(20).iterrows():
            print(f"{i+1:<4} {row['name']:<10} {row['final_score']:<8.2f} "
                  f"{row['rating']:<6} {row['correlation_score']:<8.2f} "
                  f"{row['tech_score']:<8.2f} {row['overlap_score']:<8.2f} "
                  f"{row['value_score']:.2f}")
