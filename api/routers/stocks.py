"""个股详情 API"""
from pathlib import Path
from fastapi import APIRouter, HTTPException

from theme_alpha.api.serialization import json_safe_records
from theme_alpha.config import THEMES_DIR, load_theme_config
from theme_alpha.database.db import (
    query_stock_daily, query_stock_scores, query_signals
)

router = APIRouter()


def _find_themes_for_code(code: str) -> list:
    """扫描所有主题，找到包含该 code 的主题列表"""
    themes = []
    for entry in Path(THEMES_DIR).iterdir():
        if not entry.is_dir() or not (entry / "stocks.json").exists():
            continue
        config = load_theme_config(entry.name)
        for s in config.get("stocks", []):
            if s.get("code") == code:
                themes.append({
                    "name": entry.name,
                    "display_name": config.get("display_name", entry.name),
                    "stock_name": s.get("name"),
                })
                break
    return themes


@router.get("/{code}")
def get_stock(code: str, days: int = 60):
    """单个股票完整信息"""
    themes = _find_themes_for_code(code)
    if not themes:
        raise HTTPException(status_code=404, detail=f"股票 {code} 不在任何主题中")

    daily_df = query_stock_daily(code)
    if not daily_df.empty:
        daily_df = daily_df.sort_values("date").tail(days)

    name = themes[0]["stock_name"]

    scores_history = []
    for theme in themes:
        df = query_stock_scores(theme["name"], start_date="1900-01-01", code=code)
        if not df.empty:
            scores_history.extend(json_safe_records(df))
    scores_history.sort(key=lambda r: r["date"], reverse=True)

    signals_df = query_signals(days=90, code=code)

    return {
        "code": code,
        "name": name,
        "themes": themes,
        "daily": json_safe_records(daily_df) if not daily_df.empty else [],
        "scores_history": scores_history,
        "signals": json_safe_records(signals_df) if not signals_df.empty else [],
    }
