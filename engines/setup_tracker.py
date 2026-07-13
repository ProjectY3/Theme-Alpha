"""Setup Performance Tracker — Setup表现追踪系统

追踪每个推送的Trade Setup的实际表现：
1. 推送时自动记录（Setup ID、时间、标的、执行价格、止损价格）
2. 收盘后自动计算（MFE、MAE、收盘收益、是否止损、是否达标）
3. 生成复盘报告（各类Setup成功率、平均收益、盈亏比）
4. 失败原因分析（为什么止损、为什么未达预期）

数据库表结构：
- setup_records: 记录每个Setup的基本信息和结果
- setup_daily_stats: 每日统计汇总
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta
from dataclasses import dataclass
from typing import Optional, Literal

from theme_alpha.database.db import get_connection
from theme_alpha.engines.trade_setup import TradeSetup


# ═══════════════════════════════════════════════════════════════════
# 数据库表结构
# ═══════════════════════════════════════════════════════════════════

def init_setup_tracker_tables():
    """初始化Setup追踪表"""
    conn = get_connection()
    cursor = conn.cursor()

    # Setup记录表
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS setup_records (
            setup_id TEXT PRIMARY KEY,
            push_time TEXT NOT NULL,
            push_date TEXT NOT NULL,

            -- Setup基本信息
            code TEXT NOT NULL,
            name TEXT NOT NULL,
            sector TEXT NOT NULL,
            setup_type TEXT NOT NULL,
            priority INTEGER NOT NULL,

            -- 价格信息
            push_price REAL NOT NULL,
            entry_price_low REAL,
            entry_price_high REAL,
            stop_loss_price REAL,

            -- 触发原因
            trigger_reason TEXT,

            -- 市场环境
            market_strength TEXT,
            emotion_level TEXT,

            -- 结果（收盘后填入）
            close_price REAL,
            max_price REAL,
            min_price REAL,

            -- 计算结果
            mfe REAL,  -- Maximum Favorable Excursion（最高涨幅）
            mae REAL,  -- Maximum Adverse Excursion（最大回撤）
            close_return REAL,  -- 收盘收益率

            -- 状态
            is_stop_loss BOOLEAN,  -- 是否触发止损
            is_target_hit BOOLEAN,  -- 是否达到目标（涨幅>5%）
            result_status TEXT,  -- 'win', 'loss', 'flat', 'pending'

            -- 失败原因（如果失败）
            failure_reason TEXT,

            -- 更新时间
            updated_time TEXT
        )
    """)

    # 每日统计表
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS setup_daily_stats (
            date TEXT NOT NULL,
            setup_type TEXT NOT NULL,

            -- 基础统计
            total_count INTEGER NOT NULL,
            win_count INTEGER NOT NULL,
            loss_count INTEGER NOT NULL,
            flat_count INTEGER NOT NULL,

            -- 收益统计
            avg_return REAL,
            max_return REAL,
            min_return REAL,
            total_return REAL,

            -- 成功率
            win_rate REAL,

            -- 盈亏比
            avg_win REAL,
            avg_loss REAL,
            profit_loss_ratio REAL,

            -- MFE/MAE统计
            avg_mfe REAL,
            avg_mae REAL,

            -- 止损率
            stop_loss_rate REAL,

            PRIMARY KEY (date, setup_type)
        )
    """)

    conn.commit()
    conn.close()


# ═══════════════════════════════════════════════════════════════════
# Setup记录：推送时
# ═══════════════════════════════════════════════════════════════════

def record_setup_push(setup: TradeSetup, market_env: dict) -> str:
    """
    记录Setup推送

    Args:
        setup: TradeSetup对象
        market_env: 市场环境 {"market_strength": str, "emotion_level": str}

    Returns:
        setup_id
    """
    setup_id = str(uuid.uuid4())
    now = datetime.now()

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        INSERT INTO setup_records (
            setup_id, push_time, push_date,
            code, name, sector, setup_type, priority,
            push_price, entry_price_low, entry_price_high, stop_loss_price,
            trigger_reason,
            market_strength, emotion_level,
            result_status, updated_time
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        setup_id,
        now.strftime("%Y-%m-%d %H:%M:%S"),
        now.strftime("%Y-%m-%d"),
        setup.code,
        setup.name,
        setup.sector,
        setup.setup_type,
        setup.priority,
        setup.current_price,
        setup.entry_price_low,
        setup.entry_price_high,
        setup.stop_loss_price,
        setup.trigger_reason,
        market_env.get("market_strength", "未知"),
        market_env.get("emotion_level", "未知"),
        "pending",
        now.strftime("%Y-%m-%d %H:%M:%S"),
    ))

    conn.commit()
    conn.close()

    print(f"[SetupTracker] 记录Setup: {setup.name} {setup.setup_type} (ID: {setup_id})")

    return setup_id


# ═══════════════════════════════════════════════════════════════════
# Setup结果计算：收盘后
# ═══════════════════════════════════════════════════════════════════

def calculate_setup_results(date: str):
    """
    计算指定日期所有Setup的结果

    Args:
        date: 日期 "YYYY-MM-DD"
    """
    from theme_alpha.database.db import query_stock_daily

    conn = get_connection()
    cursor = conn.cursor()

    # 查询当天推送且未计算的Setup
    cursor.execute("""
        SELECT setup_id, code, push_price, stop_loss_price
        FROM setup_records
        WHERE push_date = ? AND result_status = 'pending'
    """, (date,))

    pending_setups = cursor.fetchall()

    for setup_id, code, push_price, stop_loss_price in pending_setups:
        # 获取当天的K线数据
        df = query_stock_daily(code)
        if df.empty:
            continue

        today_data = df[df["date"] == date]
        if today_data.empty:
            continue

        row = today_data.iloc[0]
        close_price = row["close"]
        high_price = row["high"]
        low_price = row["low"]

        # 计算MFE（最大有利偏移 = 最高价相对推送价）
        mfe = (high_price / push_price - 1) * 100

        # 计算MAE（最大不利偏移 = 最低价相对推送价）
        mae = (low_price / push_price - 1) * 100

        # 计算收盘收益
        close_return = (close_price / push_price - 1) * 100

        # 判断是否触发止损
        is_stop_loss = False
        if stop_loss_price and low_price <= stop_loss_price:
            is_stop_loss = True

        # 判断是否达到目标（涨幅>5%）
        is_target_hit = mfe >= 5

        # 判断结果状态
        if close_return > 1:
            result_status = "win"
        elif close_return < -1:
            result_status = "loss"
        else:
            result_status = "flat"

        # 失败原因分析
        failure_reason = None
        if result_status == "loss":
            if is_stop_loss:
                failure_reason = "触发止损"
            elif mae < -3:
                failure_reason = "大幅回撤未止损"
            else:
                failure_reason = "未达预期"

        # 更新数据库
        cursor.execute("""
            UPDATE setup_records
            SET close_price = ?, max_price = ?, min_price = ?,
                mfe = ?, mae = ?, close_return = ?,
                is_stop_loss = ?, is_target_hit = ?,
                result_status = ?, failure_reason = ?,
                updated_time = ?
            WHERE setup_id = ?
        """, (
            close_price, high_price, low_price,
            mfe, mae, close_return,
            is_stop_loss, is_target_hit,
            result_status, failure_reason,
            datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            setup_id
        ))

        print(f"[SetupTracker] 计算结果: {code} {result_status} 收益{close_return:.2f}% MFE{mfe:.2f}% MAE{mae:.2f}%")

    conn.commit()
    conn.close()


# ═══════════════════════════════════════════════════════════════════
# 每日统计
# ═══════════════════════════════════════════════════════════════════

def calculate_daily_stats(date: str):
    """
    计算指定日期的Setup统计

    Args:
        date: 日期 "YYYY-MM-DD"
    """
    conn = get_connection()
    cursor = conn.cursor()

    # 按Setup类型统计
    setup_types = ["低吸", "突破", "龙回头"]

    for setup_type in setup_types:
        cursor.execute("""
            SELECT
                COUNT(*) as total,
                SUM(CASE WHEN result_status = 'win' THEN 1 ELSE 0 END) as wins,
                SUM(CASE WHEN result_status = 'loss' THEN 1 ELSE 0 END) as losses,
                SUM(CASE WHEN result_status = 'flat' THEN 1 ELSE 0 END) as flats,
                AVG(close_return) as avg_return,
                MAX(close_return) as max_return,
                MIN(close_return) as min_return,
                SUM(close_return) as total_return,
                AVG(mfe) as avg_mfe,
                AVG(mae) as avg_mae,
                SUM(CASE WHEN is_stop_loss THEN 1 ELSE 0 END) as stop_loss_count
            FROM setup_records
            WHERE push_date = ? AND setup_type = ? AND result_status != 'pending'
        """, (date, setup_type))

        row = cursor.fetchone()

        if row and row[0] > 0:  # total > 0
            total, wins, losses, flats, avg_return, max_return, min_return, total_return, avg_mfe, avg_mae, stop_loss_count = row

            win_rate = wins / total if total > 0 else 0
            stop_loss_rate = stop_loss_count / total if total > 0 else 0

            # 计算平均盈利和平均亏损
            cursor.execute("""
                SELECT AVG(close_return)
                FROM setup_records
                WHERE push_date = ? AND setup_type = ? AND result_status = 'win'
            """, (date, setup_type))
            avg_win = cursor.fetchone()[0] or 0

            cursor.execute("""
                SELECT AVG(close_return)
                FROM setup_records
                WHERE push_date = ? AND setup_type = ? AND result_status = 'loss'
            """, (date, setup_type))
            avg_loss = cursor.fetchone()[0] or 0

            # 盈亏比
            profit_loss_ratio = abs(avg_win / avg_loss) if avg_loss != 0 else 0

            # 插入或更新统计
            cursor.execute("""
                INSERT OR REPLACE INTO setup_daily_stats (
                    date, setup_type,
                    total_count, win_count, loss_count, flat_count,
                    avg_return, max_return, min_return, total_return,
                    win_rate, avg_win, avg_loss, profit_loss_ratio,
                    avg_mfe, avg_mae, stop_loss_rate
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                date, setup_type,
                total, wins, losses, flats,
                avg_return, max_return, min_return, total_return,
                win_rate, avg_win, avg_loss, profit_loss_ratio,
                avg_mfe, avg_mae, stop_loss_rate
            ))

    conn.commit()
    conn.close()

    print(f"[SetupTracker] 每日统计完成: {date}")


if __name__ == "__main__":
    # 初始化表
    init_setup_tracker_tables()
    print("Setup Tracker表已初始化")
