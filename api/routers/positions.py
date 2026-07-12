"""持仓管理 API"""
from typing import Optional
from fastapi import APIRouter
from pydantic import BaseModel

from theme_alpha.database.db import (
    init_db, add_position, remove_position, query_positions
)

router = APIRouter()


class PositionIn(BaseModel):
    code: str
    name: str
    theme: str = ""
    entry_date: str = ""
    entry_price: float = 0
    shares: float = 0
    note: str = ""


@router.get("")
def list_positions(theme: Optional[str] = None):
    """查询持仓列表"""
    init_db()
    df = query_positions(theme=theme)
    if df.empty:
        return {"positions": [], "total": 0}
    return {"positions": df.to_dict(orient="records"), "total": len(df)}


@router.post("")
def create_position(pos: PositionIn):
    """新增/更新持仓"""
    init_db()
    add_position(
        code=pos.code, name=pos.name, theme=pos.theme,
        entry_date=pos.entry_date, entry_price=pos.entry_price,
        shares=pos.shares, note=pos.note,
    )
    return {"status": "ok", "code": pos.code}


@router.delete("/{code}")
def delete_position(code: str):
    """移除持仓"""
    init_db()
    remove_position(code)
    return {"status": "ok", "code": code}
