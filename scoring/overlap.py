"""概念覆盖评分模块"""
import pandas as pd

from theme_alpha.config import load_theme_config, load_theme_concepts


def calculate_overlap_scores(theme_name: str) -> pd.DataFrame:
    config = load_theme_config(theme_name)
    concepts = load_theme_concepts(theme_name)

    all_directions = set()
    for dirs in concepts.values():
        all_directions.update(dirs)
    max_directions = len(all_directions)

    results = []
    for stock in config["stocks"]:
        name = stock["name"]
        code = stock["code"]
        stock_concepts = concepts.get(name, [])
        count = len(stock_concepts)
        score = min(100, (count / max(max_directions, 1)) * 100 * 3)

        results.append({
            "code": code,
            "name": name,
            "concepts": stock_concepts,
            "concept_count": count,
            "overlap_score": round(score, 2),
        })

    df = pd.DataFrame(results)
    df = df.sort_values("overlap_score", ascending=False).reset_index(drop=True)
    return df


if __name__ == "__main__":
    df = calculate_overlap_scores("AI")
    print(f"概念覆盖评分 - 共 {len(df)} 只股票")
    print(f"最大覆盖方向数: {df['concept_count'].max()}")
    print()
    for i, row in df.head(10).iterrows():
        print(f"  {row['name']:<8} {row['concept_count']}方向 = {row['overlap_score']:.1f}分  {row['concepts']}")
