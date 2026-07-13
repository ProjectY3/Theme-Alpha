# Copyright (c) 2026 Theme Alpha. Licensed under MIT.
"""交易日历工具 v2 — 基于 stock_daily 真实数据，不作星期推算。"""
from datetime import datetime, timedelta
from theme_alpha.database.db import get_connection


def prev_trading_date(today: datetime | None = None) -> str:
    """上一交易日 YYYY-MM-DD，查询 stock_daily 最近日期。"""
    if today is None: today = datetime.now()
    cutoff = (today - timedelta(days=90)).strftime("%Y-%m-%d")
    conn = get_connection(); cur = conn.cursor()
    cur.execute("SELECT date FROM stock_daily WHERE date < ? AND date >= ? GROUP BY date ORDER BY date DESC LIMIT 1",
                (today.strftime("%Y-%m-%d"), cutoff))
    row = cur.fetchone(); conn.close()
    if row: return row[0]
    return (today - timedelta(days=1)).strftime("%Y-%m-%d")


def day_label(today: datetime | None = None) -> str:
    """上一交易日口语标签，基于真实数据。"""
    prev = prev_trading_date(today)
    if today is None: today = datetime.now()
    delta = (today - datetime.strptime(prev, "%Y-%m-%d")).days
    if delta >= 5:
        return f"节前最后一个交易日（{datetime.strptime(prev,'%Y-%m-%d').strftime('%m月%d日')}）"
    elif delta >= 3:
        return f"上周五（{datetime.strptime(prev,'%Y-%m-%d').strftime('%m月%d日')}）"
    else:
        return f"上一交易日（{datetime.strptime(prev,'%Y-%m-%d').strftime('%m月%d日')}）"


def display_setup_type(setup_type: str, trigger_reason: str = "") -> str:
    if setup_type == "突破":
        return "强势确认" if "放量" in (trigger_reason or "") else "趋势确认"
    elif setup_type == "低吸":
        return "回踩确认"
    return setup_type
