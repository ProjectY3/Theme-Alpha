"""Analyst insight archive and input helpers."""
from __future__ import annotations

import json
from datetime import datetime
from pathlib import Path
from typing import Any

import pandas as pd

from theme_alpha.database.db import init_db, save_analyst_insights
from theme_alpha.engines.insight import analyze_insight_item, build_and_save_human_insights


def _today() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def _text(value: Any) -> str:
    if value is None:
        return ""
    return str(value)


def normalize_analyst_insight(item: dict, theme: str = "AI", date: str | None = None) -> dict:
    """Normalize one analyst insight for archival storage and Advisor context."""
    actual_theme = item.get("theme") or theme
    actual_date = item.get("date") or date or _today()
    analyst = item.get("analyst") or item.get("author") or "manual"
    content_parts = [
        _text(item.get("content")),
        _text(item.get("theme_judgment")),
        _text(item.get("risk_tip")),
    ]
    analysis_input = {
        "date": actual_date,
        "theme": actual_theme,
        "author": analyst,
        "title": item.get("title") or "Analyst insight",
        "content": "\n".join(part for part in content_parts if part),
        "source_type": item.get("source_type", "manual"),
        "view": item.get("theme_view") or item.get("view"),
        "conviction": item.get("conviction", 3),
        "is_active": True,
    }
    analyzed = analyze_insight_item(analysis_input, theme=actual_theme, date=actual_date)
    return {
        "date": actual_date,
        "theme": actual_theme,
        "analyst": analyst,
        "title": analyzed["title"],
        "content": analyzed["content"],
        "theme_view": analyzed["view"],
        "theme_judgment": _text(item.get("theme_judgment")),
        "risk_tip": _text(item.get("risk_tip")),
        "source_type": item.get("source_type", "manual"),
        "source_ref": item.get("source_ref", ""),
        "conviction": analyzed["conviction"],
        "impact_score": analyzed["impact_score"],
        "related_labels": analyzed["related_labels"],
        "related_stocks": analyzed["related_stocks"],
        "metadata": item.get("metadata", {}),
    }


def normalize_analyst_insights(items: list[dict], theme: str = "AI", date: str | None = None) -> pd.DataFrame:
    rows = [normalize_analyst_insight(item, theme=theme, date=date) for item in items or []]
    if not rows:
        return pd.DataFrame(columns=[
            "date", "theme", "analyst", "title", "content", "theme_view",
            "theme_judgment", "risk_tip", "source_type", "source_ref",
            "conviction", "impact_score", "related_labels", "related_stocks", "metadata",
        ])
    return pd.DataFrame(rows).sort_values(["impact_score", "conviction"], ascending=[False, False])


def _to_human_insight_rows(df: pd.DataFrame) -> list[dict]:
    rows = []
    for item in df.to_dict(orient="records"):
        rows.append({
            "date": item.get("date"),
            "theme": item.get("theme"),
            "author": item.get("analyst"),
            "title": item.get("title"),
            "content": item.get("content"),
            "source_type": item.get("source_type", "manual"),
            "view": item.get("theme_view", "neutral"),
            "conviction": item.get("conviction", 3),
            "is_active": True,
        })
    return rows


def build_and_save_analyst_insights(items: list[dict], theme: str = "AI",
                                    date: str | None = None, mirror_to_advisor: bool = True) -> pd.DataFrame:
    """Normalize, permanently archive, and optionally mirror analyst insights."""
    init_db()
    actual_date = date or _today()
    df = normalize_analyst_insights(items, theme=theme, date=actual_date)
    if not df.empty:
        save_analyst_insights(theme, actual_date, df)
        if mirror_to_advisor:
            build_and_save_human_insights(_to_human_insight_rows(df), theme=theme, date=actual_date)
    return df


def load_analyst_insights_from_json(path: str | Path) -> list[dict]:
    """Load analyst insight items from JSON.

    Accepts a list, {"analyst_insights": [...]}, or {"insights": [...]}.
    """
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        if isinstance(data.get("analyst_insights"), list):
            return data["analyst_insights"]
        if isinstance(data.get("insights"), list):
            return data["insights"]
    raise ValueError("analyst insights json must be a list or contain analyst_insights")


def summarize_analyst_insights(insights: list[dict] | pd.DataFrame, limit: int = 5) -> list[dict]:
    """Return compact analyst insights for reports and cards."""
    if hasattr(insights, "to_dict"):
        rows = insights.to_dict(orient="records")
    else:
        rows = list(insights or [])
    compact = []
    for row in rows[:limit]:
        compact.append({
            "analyst": row.get("analyst"),
            "title": row.get("title"),
            "theme_view": row.get("theme_view"),
            "theme_judgment": row.get("theme_judgment"),
            "risk_tip": row.get("risk_tip"),
            "conviction": row.get("conviction"),
            "impact_score": row.get("impact_score"),
            "related_labels": [x for x in _text(row.get("related_labels")).split(",") if x],
            "related_stocks": [x for x in _text(row.get("related_stocks")).split(",") if x],
        })
    return compact


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python -m theme_alpha.engines.analyst_insights <analyst_insights.json> [theme] [date]")
        raise SystemExit(1)
    theme_arg = sys.argv[2] if len(sys.argv) > 2 else "AI"
    date_arg = sys.argv[3] if len(sys.argv) > 3 else None
    result = build_and_save_analyst_insights(load_analyst_insights_from_json(sys.argv[1]), theme=theme_arg, date=date_arg)
    print(result.to_string(index=False))
