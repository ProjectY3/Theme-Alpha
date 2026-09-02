"""信号 API"""
import math
from numbers import Real
from typing import Optional
from fastapi import APIRouter

from theme_alpha.database.db import query_signals
from theme_alpha.engines.signal import run_all_signals

router = APIRouter()


def _json_safe_records(df):
    records = df.to_dict(orient="records")
    for record in records:
        for key, value in record.items():
            if isinstance(value, Real) and not math.isfinite(float(value)):
                record[key] = None
    return records


@router.get("")
def list_signals(signal_type: Optional[str] = None, days: int = 7,
                 theme: Optional[str] = None, code: Optional[str] = None):
    """查询信号列表"""
    df = query_signals(signal_type=signal_type, days=days, theme=theme, code=code)
    if df.empty:
        return {"signals": [], "total": 0}
    return {"signals": _json_safe_records(df), "total": len(df)}


@router.get("/latest")
def latest_signals(limit: int = 20):
    """获取最新信号（不限类型）"""
    df = query_signals(days=30)
    if df.empty:
        return {"signals": [], "total": 0}
    df = df.head(limit)
    return {"signals": _json_safe_records(df), "total": len(df)}


@router.post("/generate/{theme}")
def generate(theme: str):
    """触发指定主题的信号生成"""
    return run_all_signals(theme)
