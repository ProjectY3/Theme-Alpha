"""Phase G Human Insight Engine.

Structures manual analyst/research/user views for Advisor Engine.
Insights are context and confidence inputs; they do not override execution risk rules.
"""
import json
from datetime import datetime
from pathlib import Path
from typing import Any

import pandas as pd

from theme_alpha.config import load_insight_config, load_theme_config, load_theme_concepts
from theme_alpha.database.db import init_db, save_human_insights


def _today() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def _as_text(value: Any) -> str:
    if value is None:
        return ""
    return str(value)


def _split_csv(value: str) -> list[str]:
    return [item for item in (value or "").split(",") if item]


def _load_theme_maps(theme: str) -> tuple[list[dict], dict]:
    try:
        theme_config = load_theme_config(theme)
        concepts = load_theme_concepts(theme)
        return theme_config.get("stocks", []), concepts
    except FileNotFoundError:
        return [], {}


def _match_stocks(text: str, stocks: list[dict]) -> list[str]:
    matches = []
    for stock in stocks:
        name = stock.get("name", "")
        code = stock.get("code", "")
        if (name and name in text) or (code and code in text):
            matches.append(name)
    return matches


def _match_labels(text: str, concepts: dict, matched_stocks: list[str]) -> list[str]:
    labels = set()
    for stock_name in matched_stocks:
        for label in concepts.get(stock_name, []):
            labels.add(label)
    for stock_labels in concepts.values():
        for label in stock_labels:
            if label and label in text:
                labels.add(label)
    return sorted(labels)


def _infer_view(text: str, cfg: dict, explicit_view: str | None = None) -> str:
    if explicit_view in {"bullish", "bearish", "neutral"}:
        return explicit_view
    scores = {}
    for view, keywords in cfg.get("view_keywords", {}).items():
        scores[view] = sum(1 for kw in keywords if kw in text)
    if scores.get("bullish", 0) > scores.get("bearish", 0) and scores.get("bullish", 0) >= scores.get("neutral", 0):
        return "bullish"
    if scores.get("bearish", 0) > scores.get("bullish", 0) and scores.get("bearish", 0) >= scores.get("neutral", 0):
        return "bearish"
    return "neutral"


def _validity_days(item: dict, cfg: dict) -> int:
    source_type = (item.get("source_type") or item.get("category") or "default").lower()
    return int(cfg.get("validity_days", {}).get(source_type, cfg.get("validity_days", {}).get("default", 3)))


def analyze_insight_item(item: dict, theme: str = "AI", date: str | None = None) -> dict:
    """Analyze one human insight item into a structured signal."""
    cfg = load_insight_config()
    title = _as_text(item.get("title"))
    content = _as_text(item.get("content") or item.get("summary"))
    full_text = title + "\n" + content
    actual_date = date or item.get("date") or _today()

    stocks, concepts = _load_theme_maps(theme)
    matched_stocks = _match_stocks(full_text, stocks)
    matched_labels = _match_labels(full_text, concepts, matched_stocks)
    view = _infer_view(full_text, cfg, item.get("view"))

    conviction = int(item.get("conviction", 3) or 3)
    conviction = max(1, min(5, conviction))
    impact_cfg = cfg["impact"]
    score = impact_cfg["base_score"] + (conviction - 3) * impact_cfg["conviction_step"]
    if matched_stocks:
        score += impact_cfg["stock_match_bonus"]
    if matched_labels:
        score += impact_cfg["label_match_bonus"]
    score = max(impact_cfg["min_score"], min(impact_cfg["max_score"], score))

    if matched_stocks or matched_labels:
        confidence = "high" if conviction >= 4 else "normal"
    else:
        confidence = "low"

    return {
        "date": actual_date,
        "theme": item.get("theme") or theme,
        "author": item.get("author", "manual"),
        "title": title,
        "content": content,
        "source_type": item.get("source_type", "manual"),
        "view": view,
        "conviction": conviction,
        "impact_score": float(score),
        "related_labels": ",".join(matched_labels),
        "related_stocks": ",".join(matched_stocks),
        "validity_days": _validity_days(item, cfg),
        "confidence": confidence,
        "is_active": bool(item.get("is_active", True)),
    }


def analyze_insight_items(items: list[dict], theme: str = "AI", date: str | None = None) -> pd.DataFrame:
    """Analyze a list of human insight items."""
    rows = [analyze_insight_item(item, theme=theme, date=date) for item in items or []]
    if not rows:
        return pd.DataFrame(columns=[
            "date", "theme", "author", "title", "content", "source_type", "view",
            "conviction", "impact_score", "related_labels", "related_stocks",
            "validity_days", "confidence", "is_active",
        ])
    return pd.DataFrame(rows).sort_values(["impact_score", "conviction"], ascending=[False, False])


def build_and_save_human_insights(items: list[dict], theme: str = "AI", date: str | None = None) -> pd.DataFrame:
    """Analyze and persist human insights."""
    init_db()
    actual_date = date or _today()
    df = analyze_insight_items(items, theme=theme, date=actual_date)
    if not df.empty:
        save_human_insights(theme, actual_date, df)
    return df


def load_insight_items_from_json(path: str | Path) -> list[dict]:
    """Load raw human insight items from JSON.

    Accepts either a list of items or an object with an `insights` list.
    """
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, list):
        return data
    if isinstance(data, dict) and isinstance(data.get("insights"), list):
        return data["insights"]
    raise ValueError("insight json must be a list or an object with an insights list")


def summarize_human_insights(insights: list[dict] | pd.DataFrame, limit: int = 5) -> list[dict]:
    """Return compact dicts for Advisor context."""
    if hasattr(insights, "to_dict"):
        rows = insights.to_dict(orient="records")
    else:
        rows = list(insights or [])
    compact = []
    for row in rows[:limit]:
        compact.append({
            "author": row.get("author"),
            "title": row.get("title"),
            "view": row.get("view"),
            "conviction": row.get("conviction"),
            "impact_score": row.get("impact_score"),
            "related_labels": _split_csv(row.get("related_labels", "")),
            "related_stocks": _split_csv(row.get("related_stocks", "")),
            "confidence": row.get("confidence", "normal"),
            "content": row.get("content", ""),
        })
    return compact


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python -m theme_alpha.engines.insight <insights.json> [theme]")
        raise SystemExit(1)
    theme_arg = sys.argv[2] if len(sys.argv) > 2 else "AI"
    df_result = build_and_save_human_insights(load_insight_items_from_json(sys.argv[1]), theme=theme_arg)
    print(df_result.to_string(index=False))
