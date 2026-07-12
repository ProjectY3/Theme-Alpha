"""Setup State Machine — Setup 状态机

状态定义：
- NEW: 首次发现，未确认
- CONFIRMED: 第一次确认，允许推送一次
- ACTIVE: 持续满足条件，不再推送
- INVALID: 失效（跌破止损/条件不再满足），删除状态

状态转移：
- NEW → CONFIRMED: 条件首次确认，推送飞书消息
- CONFIRMED → ACTIVE: 推送成功后立即进入 ACTIVE
- ACTIVE → ACTIVE: 持续满足条件，不推送
- ACTIVE → INVALID: 失效条件触发
- INVALID → 删除: 清理失效记录

核心规则：
1. 只有 NEW → CONFIRMED 允许推送
2. ACTIVE 状态无论扫描多少次都不推送
3. INVALID 后必须删除，下次才能重新进入 NEW
"""
from __future__ import annotations

import hashlib
from datetime import datetime
from typing import Optional, Literal
from dataclasses import dataclass

from theme_alpha.database.db import get_connection
from theme_alpha.engines.trade_setup import TradeSetup


SetupState = Literal["NEW", "CONFIRMED", "ACTIVE", "INVALID"]


@dataclass
class SetupRecord:
    """Setup 状态记录"""
    setup_signature: str  # Setup 唯一标识
    code: str
    name: str
    setup_type: str
    state: SetupState

    # Setup 核心信息（用于判断是否是同一个 Setup）
    support_price: float  # 支撑位/压力位
    trigger_pattern: str  # 触发模式（去除数字后的 trigger_reason）

    # 状态管理
    first_seen: datetime
    last_seen: datetime
    confirmed_at: Optional[datetime]
    pushed_at: Optional[datetime]
    invalid_at: Optional[datetime]

    # 失效条件
    stop_loss_price: Optional[float]


def _calculate_setup_signature(code: str, setup_type: str, support_price: float, trigger_pattern: str) -> str:
    """
    计算 Setup 唯一签名

    基于：标的 + Setup类型 + 支撑位 + 触发模式
    不包含：当前价格、时间戳、具体描述

    例如：
    - 工业富联 低吸 支撑位72.00 回踩企稳 -> 唯一签名
    - 工业富联 低吸 支撑位72.00 回踩企稳（价格变化） -> 相同签名
    """
    key = f"{code}|{setup_type}|{support_price:.2f}|{trigger_pattern}"
    return hashlib.md5(key.encode()).hexdigest()


def _extract_trigger_pattern(trigger_reason: str) -> str:
    """提取触发模式（去除数字）"""
    import re
    # 去除所有数字和小数点
    pattern = re.sub(r'\d+\.?\d*', '', trigger_reason)
    # 去除标点和空格
    pattern = re.sub(r'[，,、\s]+', '', pattern)
    return pattern


def init_setup_state_table():
    """初始化 Setup 状态表"""
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        CREATE TABLE IF NOT EXISTS setup_states (
            setup_signature TEXT PRIMARY KEY,
            code TEXT NOT NULL,
            name TEXT NOT NULL,
            setup_type TEXT NOT NULL,
            state TEXT NOT NULL,

            support_price REAL NOT NULL,
            trigger_pattern TEXT NOT NULL,

            first_seen TEXT NOT NULL,
            last_seen TEXT NOT NULL,
            confirmed_at TEXT,
            pushed_at TEXT,
            invalid_at TEXT,

            stop_loss_price REAL
        )
    """)

    cursor.execute("CREATE INDEX IF NOT EXISTS idx_code_state ON setup_states(code, state)")
    cursor.execute("CREATE INDEX IF NOT EXISTS idx_last_seen ON setup_states(last_seen)")

    conn.commit()
    conn.close()
    print("[SetupStateMachine] 状态表已初始化")


def get_setup_state(setup: TradeSetup) -> Optional[SetupRecord]:
    """
    获取 Setup 当前状态

    Returns:
        SetupRecord or None
    """
    # 提取关键信息
    support_price = setup.entry_price_low or setup.stop_loss_price or setup.current_price
    trigger_pattern = _extract_trigger_pattern(setup.trigger_reason)
    signature = _calculate_setup_signature(setup.code, setup.setup_type, support_price, trigger_pattern)

    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("""
        SELECT
            setup_signature, code, name, setup_type, state,
            support_price, trigger_pattern,
            first_seen, last_seen, confirmed_at, pushed_at, invalid_at,
            stop_loss_price
        FROM setup_states
        WHERE setup_signature = ?
    """, (signature,))

    row = cursor.fetchone()
    conn.close()

    if not row:
        return None

    return SetupRecord(
        setup_signature=row[0],
        code=row[1],
        name=row[2],
        setup_type=row[3],
        state=row[4],
        support_price=row[5],
        trigger_pattern=row[6],
        first_seen=datetime.fromisoformat(row[7]),
        last_seen=datetime.fromisoformat(row[8]),
        confirmed_at=datetime.fromisoformat(row[9]) if row[9] else None,
        pushed_at=datetime.fromisoformat(row[10]) if row[10] else None,
        invalid_at=datetime.fromisoformat(row[11]) if row[11] else None,
        stop_loss_price=row[12],
    )


def should_push_setup(setup: TradeSetup, current_price: float) -> tuple[bool, str, Optional[SetupRecord]]:
    """
    判断是否应该推送 Setup

    Returns:
        (should_push: bool, reason: str, state_record: Optional[SetupRecord])
    """
    # 1. 获取当前状态
    state = get_setup_state(setup)

    # 2. 提取关键信息用于日志
    support_price = setup.entry_price_low or setup.stop_loss_price or setup.current_price
    trigger_pattern = _extract_trigger_pattern(setup.trigger_reason)
    signature = _calculate_setup_signature(setup.code, setup.setup_type, support_price, trigger_pattern)

    # 3. 日志：Setup 基本信息
    print(f"\n[SetupStateMachine] ===== Setup 决策链 =====")
    print(f"  Symbol: {setup.code} ({setup.name})")
    print(f"  Setup Type: {setup.setup_type}")
    print(f"  Trigger Reason: {setup.trigger_reason}")
    print(f"  Trigger Pattern: {trigger_pattern}")
    print(f"  Signature: {signature}")
    print(f"  Support Price: {support_price:.2f}")
    print(f"  Current Price: {current_price:.2f}")
    stop_loss_str = f"{setup.stop_loss_price:.2f}" if setup.stop_loss_price else "N/A"
    print(f"  Stop Loss: {stop_loss_str}")
    print(f"  Is Confirmed: {getattr(setup, 'is_confirmed', False)}")
    print(f"  Confirmation Reasons: {getattr(setup, 'confirmation_reasons', [])}")

    # 4. 状态检查
    if state is None:
        # 首次发现
        print(f"  State: NEW (首次发现)")
        print(f"  Last Push Time: N/A")
        print(f"  Cooldown Hit: False (首次)")

        # 检查是否确认
        if not getattr(setup, 'is_confirmed', False):
            print(f"  Decision: SKIP (未确认)")
            print(f"  Skip Reason: Setup 未通过确认层检查")
            return False, "未确认", None

        # 首次确认，允许推送
        print(f"  Decision: PUSH (NEW → CONFIRMED)")
        return True, "首次确认", None

    # 5. 已存在状态
    print(f"  State: {state.state}")
    print(f"  First Seen: {state.first_seen.strftime('%H:%M:%S')}")
    print(f"  Last Seen: {state.last_seen.strftime('%H:%M:%S')}")

    if state.pushed_at:
        elapsed = (datetime.now() - state.pushed_at).total_seconds() / 60
        print(f"  Last Push Time: {state.pushed_at.strftime('%H:%M:%S')} ({elapsed:.1f}分钟前)")
        print(f"  Cooldown Hit: True")
    else:
        print(f"  Last Push Time: N/A")
        print(f"  Cooldown Hit: False (从未推送)")

    # 6. 检查是否失效
    if setup.stop_loss_price and current_price < setup.stop_loss_price:
        print(f"  Decision: INVALID (跌破止损 {setup.stop_loss_price:.2f})")
        return False, "跌破止损", state

    # 7. 根据状态决定
    if state.state == "NEW":
        # 仍在 NEW 状态，检查是否确认
        if not getattr(setup, 'is_confirmed', False):
            print(f"  Decision: SKIP (仍在 NEW，未确认)")
            return False, "未确认", state
        print(f"  Decision: PUSH (NEW → CONFIRMED)")
        return True, "首次确认", state

    elif state.state == "CONFIRMED":
        # 已推送过一次，进入 ACTIVE
        print(f"  Decision: SKIP (CONFIRMED → ACTIVE，不重复推送)")
        return False, "已推送，进入ACTIVE", state

    elif state.state == "ACTIVE":
        # 持续满足条件，但不推送
        print(f"  Decision: SKIP (ACTIVE 状态，不推送)")
        return False, "ACTIVE状态", state

    elif state.state == "INVALID":
        # 已失效，不应该出现在扫描结果中
        print(f"  Decision: SKIP (INVALID 状态)")
        return False, "已失效", state

    print(f"  Decision: SKIP (未知状态)")
    return False, "未知状态", state


def update_setup_state(
    setup: TradeSetup,
    new_state: SetupState,
    pushed: bool = False
):
    """
    更新 Setup 状态

    Args:
        setup: TradeSetup 对象
        new_state: 新状态
        pushed: 是否刚推送
    """
    support_price = setup.entry_price_low or setup.stop_loss_price or setup.current_price
    trigger_pattern = _extract_trigger_pattern(setup.trigger_reason)
    signature = _calculate_setup_signature(setup.code, setup.setup_type, support_price, trigger_pattern)

    now = datetime.now()
    conn = get_connection()
    cursor = conn.cursor()

    # 检查是否存在
    cursor.execute("SELECT setup_signature, first_seen FROM setup_states WHERE setup_signature = ?", (signature,))
    row = cursor.fetchone()

    if row:
        # 更新
        first_seen = row[1]
        cursor.execute("""
            UPDATE setup_states
            SET state = ?,
                last_seen = ?,
                confirmed_at = CASE WHEN ? = 'CONFIRMED' AND confirmed_at IS NULL THEN ? ELSE confirmed_at END,
                pushed_at = CASE WHEN ? THEN ? ELSE pushed_at END
            WHERE setup_signature = ?
        """, (
            new_state,
            now.isoformat(),
            new_state, now.isoformat(),
            pushed, now.isoformat(),
            signature
        ))
        print(f"[SetupStateMachine] 更新状态: {setup.name} {setup.setup_type} -> {new_state}")
    else:
        # 插入
        cursor.execute("""
            INSERT INTO setup_states (
                setup_signature, code, name, setup_type, state,
                support_price, trigger_pattern,
                first_seen, last_seen,
                confirmed_at, pushed_at,
                stop_loss_price
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            signature,
            setup.code,
            setup.name,
            setup.setup_type,
            new_state,
            support_price,
            trigger_pattern,
            now.isoformat(),
            now.isoformat(),
            now.isoformat() if new_state == "CONFIRMED" else None,
            now.isoformat() if pushed else None,
            setup.stop_loss_price,
        ))
        print(f"[SetupStateMachine] 新增状态: {setup.name} {setup.setup_type} -> {new_state}")

    conn.commit()
    conn.close()


def cleanup_invalid_setups():
    """清理失效的 Setup"""
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("DELETE FROM setup_states WHERE state = 'INVALID'")
    deleted = cursor.rowcount

    conn.commit()
    conn.close()

    if deleted > 0:
        print(f"[SetupStateMachine] 清理 {deleted} 个失效 Setup")


def reset_daily():
    """每日重置（清空所有状态）"""
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("DELETE FROM setup_states")

    conn.commit()
    conn.close()

    print("[SetupStateMachine] 每日重置完成")


if __name__ == "__main__":
    init_setup_state_table()
