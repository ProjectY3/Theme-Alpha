"""主题相关 API 路由"""
import os
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, HTTPException, BackgroundTasks, Depends
from pydantic import BaseModel

from theme_alpha.config import THEMES_DIR, load_theme_config, load_scoring_config
from theme_alpha.database.db import (
    query_theme_index, query_theme_stocks_daily,
    query_stock_scores, query_theme_strength
)
from theme_alpha.scoring.theme_index import calculate_theme_index, build_and_save_theme_index
from theme_alpha.scoring.correlation import calculate_correlation_scores
from theme_alpha.scoring.final import calculate_final_scores
from theme_alpha.engines.theme_strength import build_and_save_theme_strength
from theme_alpha.api.security import require_admin_token

router = APIRouter()


@router.get("")
def list_themes():
    """列出所有可用主题"""
    themes = []
    for entry in Path(THEMES_DIR).iterdir():
        if entry.is_dir() and (entry / "stocks.json").exists():
            config = load_theme_config(entry.name)
            themes.append({
                "name": entry.name,
                "display_name": config.get("display_name", entry.name),
                "stock_count": len(config.get("stocks", [])),
            })
    return {"themes": themes}


@router.get("/strength")
def get_theme_strength(date: Optional[str] = None):
    """获取主题强度排名（多主题横向比较）"""
    df = query_theme_strength(date=date)
    if df.empty:
        return {"date": date, "themes": [], "total": 0}
    return {
        "date": df["date"].iloc[0] if not df.empty else date,
        "themes": df.to_dict(orient="records"),
        "total": len(df),
    }


@router.post("/strength/refresh")
def refresh_theme_strength():
    """重新计算所有主题强度"""
    df = build_and_save_theme_strength()
    if df.empty:
        return {"status": "empty", "themes": []}
    return {"status": "ok", "themes": df.to_dict(orient="records")}


def _validate_theme(name: str):
    theme_path = Path(THEMES_DIR) / name
    if not theme_path.is_dir() or not (theme_path / "stocks.json").exists():
        raise HTTPException(status_code=404, detail=f"主题 '{name}' 不存在")


@router.get("/{name}/ranking")
def get_ranking(name: str):
    """获取主题综合评分排名"""
    _validate_theme(name)
    df = calculate_final_scores(name, persist=False)
    if df.empty:
        return {"theme": name, "stocks": [], "total": 0}

    stocks = df.to_dict(orient="records")
    for i, s in enumerate(stocks):
        s["rank"] = i + 1

    return {"theme": name, "stocks": stocks, "total": len(stocks)}


@router.get("/{name}/index")
def get_index(name: str, days: int = 60):
    """获取主题指数走势"""
    _validate_theme(name)
    index_df = query_theme_index(name)
    if index_df.empty:
        result = calculate_theme_index(name)
        if result.empty:
            return {"theme": name, "data": [], "total": 0}
        index_df = result

    index_df = index_df.sort_values("date").tail(days)
    data = index_df[["date", "index_value", "change_pct"]].to_dict(orient="records")

    return {
        "theme": name,
        "data": data,
        "total": len(data),
        "latest_value": data[-1]["index_value"] if data else None,
        "latest_change": data[-1]["change_pct"] if data else None,
    }


@router.get("/{name}/stocks")
def get_stocks(name: str):
    """获取主题成分股列表"""
    _validate_theme(name)
    config = load_theme_config(name)
    return {
        "theme": name,
        "display_name": config.get("display_name", name),
        "stocks": config["stocks"],
        "total": len(config["stocks"]),
    }


@router.get("/{name}/scores/history")
def get_scores_history(name: str, days: int = 30):
    """评分历史趋势 — 主题下所有股票按日期分布"""
    _validate_theme(name)
    start_date = (datetime.now() - timedelta(days=days)).strftime("%Y-%m-%d")
    df = query_stock_scores(name, start_date=start_date)
    if df.empty:
        return {"theme": name, "history": [], "total": 0}

    return {
        "theme": name,
        "history": df.to_dict(orient="records"),
        "total": len(df),
        "dates": sorted(df["date"].unique().tolist()),
    }


_refresh_status: dict = {}


@router.post("/{name}/refresh")
def refresh_theme(name: str, background_tasks: BackgroundTasks):
    """触发主题数据更新（后台执行）"""
    _validate_theme(name)

    if _refresh_status.get(name) == "running":
        return {"theme": name, "status": "already_running"}

    _refresh_status[name] = "running"
    background_tasks.add_task(_run_refresh, name)
    return {"theme": name, "status": "started"}


@router.get("/{name}/refresh/status", dependencies=[Depends(require_admin_token)])
def refresh_status(name: str):
    """查询刷新状态"""
    status = _refresh_status.get(name, "idle")
    return {"theme": name, "status": status}


def _run_refresh(name: str):
    try:
        from theme_alpha.data.fetcher import fetch_theme_stocks
        fetch_theme_stocks(name, days=120)
        build_and_save_theme_index(name)
        _refresh_status[name] = "done"
    except Exception as e:
        _refresh_status[name] = f"error: {e}"
