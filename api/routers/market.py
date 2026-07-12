"""市场状态 API"""
from fastapi import APIRouter

from theme_alpha.database.db import init_db, query_market_status, get_latest_market_status
from theme_alpha.engines.market import evaluate_market

router = APIRouter()


@router.get("/status")
def market_status():
    """获取最新市场状态。无数据则触发一次评估"""
    init_db()
    latest = get_latest_market_status()
    if not latest:
        return {"status": "UNKNOWN", "message": "暂无数据，请先调用 /market/refresh"}
    return latest


@router.get("/history")
def market_history(days: int = 30):
    """市场状态历史"""
    init_db()
    df = query_market_status(days=days)
    if df.empty:
        return {"data": [], "total": 0}
    return {"data": df.to_dict(orient="records"), "total": len(df)}


@router.post("/refresh")
def refresh_market():
    """刷新市场状态（拉取最新指数 + 分类）"""
    return evaluate_market()
