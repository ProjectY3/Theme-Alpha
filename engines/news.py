"""Phase F News Intelligence Engine.

Turns manual/external news items into structured signals for Advisor Engine.
No web scraping is performed in Phase F.
"""
import json
from datetime import datetime
from pathlib import Path
from typing import Any

import pandas as pd

from theme_alpha.config import load_news_config, load_theme_config, load_theme_concepts
from theme_alpha.database.db import init_db, save_news_signals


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
    for stock_name, stock_labels in concepts.items():
        for label in stock_labels:
            if label and label in text:
                labels.add(label)
    return sorted(labels)


def _sentiment_score(text: str, cfg: dict) -> tuple[str, int, int]:
    positive_hits = sum(1 for kw in cfg["sentiment_keywords"].get("positive", []) if kw in text)
    negative_hits = sum(1 for kw in cfg["sentiment_keywords"].get("negative", []) if kw in text)
    if positive_hits > negative_hits:
        sentiment = "positive"
    elif negative_hits > positive_hits:
        sentiment = "negative"
    else:
        sentiment = "neutral"
    return sentiment, positive_hits, negative_hits


def _validity_days(item: dict, cfg: dict) -> int:
    category = (item.get("category") or "default").lower()
    return int(cfg.get("validity_days", {}).get(category, cfg.get("validity_days", {}).get("default", 1)))


def analyze_news_item(item: dict, theme: str = "AI", date: str | None = None) -> dict:
    """Analyze one raw news item into a structured news signal."""
    cfg = load_news_config()
    title = _as_text(item.get("title"))
    content = _as_text(item.get("content") or item.get("summary"))
    full_text = title + "\n" + content
    actual_date = date or item.get("date") or _today()

    stocks, concepts = _load_theme_maps(theme)
    matched_stocks = _match_stocks(full_text, stocks)
    matched_labels = _match_labels(full_text, concepts, matched_stocks)

    sentiment, pos_hits, neg_hits = _sentiment_score(full_text, cfg)
    impact_cfg = cfg["impact"]
    score = impact_cfg["base_score"]
    score += pos_hits * impact_cfg["positive_step"]
    score += neg_hits * impact_cfg["negative_step"]
    if matched_stocks:
        score += impact_cfg["stock_match_bonus"]
    if matched_labels:
        score += impact_cfg["label_match_bonus"]
    score = max(impact_cfg["min_score"], min(impact_cfg["max_score"], score))

    if matched_stocks or matched_labels:
        confidence = "normal"
        if len(matched_stocks) >= 2 or len(matched_labels) >= 2:
            confidence = "high"
    elif item.get("theme") or theme:
        confidence = "low"
    else:
        confidence = "low"

    summary = item.get("summary") or (content[:120] if content else title)
    implication = _build_implication(sentiment, matched_labels, matched_stocks)

    return {
        "date": actual_date,
        "theme": item.get("theme") or theme,
        "title": title,
        "source": item.get("source", "manual"),
        "url": item.get("url", ""),
        "published_at": item.get("published_at") or item.get("time") or actual_date,
        "sentiment": sentiment,
        "impact_score": float(score),
        "related_labels": ",".join(matched_labels),
        "related_stocks": ",".join(matched_stocks),
        "reacted_status": item.get("reacted_status", "unknown"),
        "validity_days": _validity_days(item, cfg),
        "summary": summary,
        "implication": implication,
        "confidence": confidence,
    }


def _build_implication(sentiment: str, labels: list[str], stocks: list[str]) -> str:
    target = "?".join(labels[:3] or stocks[:3])
    if not target:
        target = "????"
    if sentiment == "positive":
        return f"?????????? {target} ?????????"
    if sentiment == "negative":
        return f"???????? {target} ?????????"
    return f"????????? {target} ??????"


def analyze_news_items(items: list[dict], theme: str = "AI", date: str | None = None) -> pd.DataFrame:
    """Analyze a list of news items."""
    rows = [analyze_news_item(item, theme=theme, date=date) for item in items or []]
    if not rows:
        return pd.DataFrame(columns=[
            "date", "theme", "title", "source", "url", "published_at", "sentiment",
            "impact_score", "related_labels", "related_stocks", "reacted_status",
            "validity_days", "summary", "implication", "confidence",
        ])
    return pd.DataFrame(rows).sort_values(["impact_score", "published_at"], ascending=[False, False])


def build_and_save_news_signals(items: list[dict], theme: str = "AI", date: str | None = None) -> pd.DataFrame:
    """Analyze and persist news signals."""
    init_db()
    actual_date = date or _today()
    df = analyze_news_items(items, theme=theme, date=actual_date)
    if not df.empty:
        save_news_signals(theme, actual_date, df)
    return df


def load_news_items_from_json(path: str | Path) -> list[dict]:
    """Load raw news items from a JSON file.

    Accepts either a list of items or an object with a `news` list.
    """
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, list):
        return data
    if isinstance(data, dict) and isinstance(data.get("news"), list):
        return data["news"]
    raise ValueError("news json must be a list or an object with a news list")


def summarize_news_signals(signals: list[dict] | pd.DataFrame, limit: int = 5) -> list[dict]:
    """Return compact dicts for Advisor context."""
    if hasattr(signals, "to_dict"):
        rows = signals.to_dict(orient="records")
    else:
        rows = list(signals or [])
    compact = []
    for row in rows[:limit]:
        compact.append({
            "title": row.get("title"),
            "sentiment": row.get("sentiment"),
            "impact_score": row.get("impact_score"),
            "related_labels": _split_csv(row.get("related_labels", "")),
            "related_stocks": _split_csv(row.get("related_stocks", "")),
            "implication": row.get("implication"),
            "confidence": row.get("confidence", "normal"),
        })
    return compact


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python -m theme_alpha.engines.news <news.json> [theme]")
        raise SystemExit(1)
    theme_arg = sys.argv[2] if len(sys.argv) > 2 else "AI"
    df_result = build_and_save_news_signals(load_news_items_from_json(sys.argv[1]), theme=theme_arg)
    print(df_result.to_string(index=False))
