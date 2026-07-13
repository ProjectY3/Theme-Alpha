"""Intraday Monitor v6.0 — Setup Bot with State Machine

从 Condition Match 升级为 Opportunity Confirm，使用状态机管理

核心改进：
1. 状态机：NEW/CONFIRMED/ACTIVE/INVALID，只有 NEW→CONFIRMED 允许推送
2. 持久化：状态存储在数据库，不依赖内存变量
3. 唯一签名：基于 (code, setup_type, support_price, trigger_pattern)
4. 确认层：真正验证当前是否企稳，不是历史企稳
5. 完整日志：每个决策点都输出调试信息
6. 生产验证：记录完整决策链到 production_debug.log

目标：一天5-15条高质量Setup，零重复推送
"""
from __future__ import annotations

import json
import os
import uuid
from datetime import datetime
from typing import Optional
from collections import defaultdict

from theme_alpha.data.fetcher import fetch_realtime_quotes
from theme_alpha.database.db import init_db, get_connection
from theme_alpha.engines.notification import notify
from theme_alpha.engines.trade_setup import scan_trade_setups, TradeSetup
from theme_alpha.engines.setup_formatter import format_setup_message_card
from theme_alpha.engines.setup_tracker import record_setup_push
from theme_alpha.engines.setup_state_machine import (
    init_setup_state_table,
    should_push_setup,
    update_setup_state,
    cleanup_invalid_setups,
)
from theme_alpha.engines.production_logger import get_logger


# ═══════════════════════════════════════════════════════════════════
# Setup推送管理（使用状态机）
# ═══════════════════════════════════════════════════════════════════

_daily_push_count = 0  # 今日推送计数
MAX_DAILY_PUSHES = 15  # 每日最多推送15条


def _load_watchlist() -> list[dict]:
    """加载统一监控池"""
    watchlist_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "config", "watchlist.json"
    )
    if not os.path.exists(watchlist_path):
        print("[SetupBot] watchlist.json 不存在")
        return []
    with open(watchlist_path, encoding="utf-8") as f:
        data = json.load(f)
    return data.get("stocks", [])


def _apply_actionable_filters(setups: list, quotes: dict) -> list:
    """Actionable Filters — 确保推送后用户仍能执行。

    Filter 1: Market Regime — 大盘 ≤ -2% 时禁止低吸
    Filter 2: First Breakout — 突破位距现价 >20% 不视为突破
    Filter 3: 时间窗口 — 开盘 10 分钟 / 收盘前 30 分钟检查
    Filter 4: Push Cooldown — 同一股票+同一Setup，24小时内禁止重复推送
    """
    from datetime import datetime, time, timedelta

    # Compute market avg
    changes = [q.get("price", 0) / q.get("prev_close", 1) - 1 for q in quotes.values()
               if q.get("prev_close", 0) > 0]
    mkt_avg = (sum(changes) / len(changes) * 100) if changes else 0

    now = datetime.now()
    morning_deadline = time(9, 40)
    afternoon_deadline = time(14, 30)
    today_str = now.strftime("%Y-%m-%d")
    yesterday = (now - timedelta(days=1)).strftime("%Y-%m-%d")

    # Query yesterday's pushes for cooldown check
    pushed_yesterday = set()
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute(
            "SELECT code, setup_type FROM setup_records WHERE push_date IN (?, ?)",
            (yesterday, today_str))
        for code, stype in cur.fetchall():
            pushed_yesterday.add((code, stype))
        conn.close()
    except Exception:
        pass

    filtered = []
    now_time = now.time()
    for s in setups:
        # Filter 4: Push Cooldown
        if (s.code, s.setup_type) in pushed_yesterday:
            print(f"  🚫 {s.name} {s.setup_type} 拦截: 24h冷却（昨天已推过同Setup）")
            continue

        # Filter 1: Market Regime
        if s.setup_type == "低吸" and mkt_avg <= -2:
            print(f"  🚫 {s.name} 低吸 拦截: 大盘 {mkt_avg:+.1f}% ≤ -2%")
            continue

        # Filter 2: First Breakout — anchor expiry
        if s.setup_type == "突破" and s.entry_price_low and s.entry_price_low > 0:
            dist = (s.current_price / s.entry_price_low - 1) * 100
            if dist >= 20:
                print(f"  🚫 {s.name} 突破 拦截: 突破位 {s.entry_price_low:.0f} 距现价 {dist:.0f}% > 20%")
                continue

        # Filter 3: Time window
        if now_time < morning_deadline and s.setup_type == "低吸":
            print(f"  🚫 {s.name} 低吸 拦截: 开盘 {now_time.strftime('%H:%M')} < 09:40")
            continue
        if now_time > afternoon_deadline:
            print(f"  🚫 {s.name} {s.setup_type} 拦截: {now_time.strftime('%H:%M')} > 14:30（收盘前30分钟）")
            continue

        # Filter 5: 暂不建议参与 — 不推送
        from theme_alpha.engines.setup_formatter import should_push_setup
        if not should_push_setup(s):
            print(f"  🚫 {s.name} {s.setup_type} 拦截: 暂不建议参与（距参考位过远）")
            continue

        filtered.append(s)

    return filtered


def _save_card_text(card: str, code: str, name: str):
    """保存推送卡片原文到日志文件，用于调试和日报。"""
    from datetime import datetime
    import os as _os
    log_dir = "logs"
    _os.makedirs(log_dir, exist_ok=True)
    today = datetime.now().strftime("%Y-%m-%d")
    path = _os.path.join(log_dir, f"push_cards_{today}.txt")
    ts = datetime.now().strftime("%H:%M:%S")
    with open(path, "a", encoding="utf-8") as f:
        f.write(f"=== {ts} {code} {name} ===\n")
        f.write(card)
        f.write("\n\n")


def _load_emergency_config() -> dict:
    """加载紧急模式配置"""
    emergency_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "config", "setup_emergency.json"
    )
    if not os.path.exists(emergency_path):
        return {"emergency_mode": False}

    try:
        with open(emergency_path, encoding="utf-8") as f:
            return json.load(f)
    except Exception as e:
        print(f"[SetupBot] 读取紧急配置失败: {e}")
        return {"emergency_mode": False}


def _check_emergency_limit(code: str, emergency_config: dict) -> tuple[bool, str]:
    """
    检查紧急模式限制

    Returns:
        (allowed: bool, reason: str)
    """
    if not emergency_config.get("emergency_mode", False):
        return True, "紧急模式未启用"

    max_per_stock = emergency_config.get("max_pushes_per_stock_per_day", 1)

    # 查询今日该股票已推送次数
    conn = get_connection()
    cursor = conn.cursor()

    today = datetime.now().strftime("%Y-%m-%d")
    cursor.execute("""
        SELECT COUNT(*) FROM setup_states
        WHERE code = ? AND pushed_at IS NOT NULL
        AND date(pushed_at) = ?
    """, (code, today))

    count = cursor.fetchone()[0]
    conn.close()

    if count >= max_per_stock:
        return False, f"紧急模式：今日该股票已推送{count}次，达到上限{max_per_stock}"

    return True, f"紧急模式：今日该股票已推送{count}/{max_per_stock}次"


# ═══════════════════════════════════════════════════════════════════
# 主扫描函数
# ═══════════════════════════════════════════════════════════════════

def run_setup_scan(push: bool = True) -> dict:
    """
    执行一次Setup扫描

    Args:
        push: 是否推送

    Returns:
        {
            "scanned": int,
            "setups_found": int,
            "setups_pushed": int,
        }
    """
    init_db()
    init_setup_state_table()

    # 生产日志
    logger = get_logger()
    scan_id = str(uuid.uuid4())[:8]

    # 1. 加载监控池
    watchlist = _load_watchlist()
    if not watchlist:
        return {"scanned": 0, "setups_found": 0, "setups_pushed": 0}

    logger.log_scan_start(scan_id, len(watchlist))

    print(f"\n{'='*60}")
    print(f"[SetupBot] 开始扫描 {datetime.now().strftime('%H:%M:%S')} (ID: {scan_id})")
    print(f"[SetupBot] 监控池: {len(watchlist)} 只")
    print(f"{'='*60}\n")

    # 2. 拉取实时行情
    codes = [s["code"] for s in watchlist]
    quotes = fetch_realtime_quotes(codes)

    if not quotes:
        print("[SetupBot] 行情为空")
        return {"scanned": len(watchlist), "setups_found": 0, "setups_pushed": 0}

    # 3. 扫描所有Setup（Detection：发现什么值得看）
    setups = scan_trade_setups(watchlist, quotes)
    print(f"[SetupBot] 发现 {len(setups)} 个 Setup 候选")

    # 3.5. Intelligence：判断为什么值得行动 + 压缩
    from theme_alpha.engines.intelligence import add_intelligence
    setups, intel_report = add_intelligence(setups, watchlist, quotes)
    print(f"[SetupBot] Intelligence: {intel_report['candidate_count']}候选 → {intel_report['selected_count']}入选 "
          f"(淘汰{intel_report['rejected_count']}: {intel_report['rejection_reasons']})")
    if intel_report['candidate_count'] > 0 and intel_report['selected_count'] == intel_report['candidate_count']:
        print(f"[SetupBot] ⚠️  架构退化: M({intel_report['selected_count']}) = N({intel_report['candidate_count']}), 压缩率为0")

    # 4. Actionable Filters（L1 — 推送前最后一道关卡）
    setups = _apply_actionable_filters(setups, quotes)
    if not setups:
        print(f"[SetupBot] Actionable Filter: 全部拦截，本次不推送\n")
        return {"scanned": len(watchlist), "setups_found": intel_report['candidate_count'], "setups_pushed": 0}

    # 5. 使用状态机过滤和推送
    global _daily_push_count
    pushed_count = 0

    # 加载紧急模式配置
    emergency_config = _load_emergency_config()
    if emergency_config.get("emergency_mode", False):
        print(f"[SetupBot] ⚠️  紧急模式已启用")
        print(f"[SetupBot] ⚠️  每只股票每天最多推送 {emergency_config.get('max_pushes_per_stock_per_day', 1)} 次")
        print(f"[SetupBot] ⚠️  原因: {emergency_config.get('reason', '未知')}\n")

    for setup in setups:
        current_price = quotes.get(setup.code, {}).get("price", setup.current_price)

        # 紧急模式检查
        if emergency_config.get("emergency_mode", False):
            emergency_allowed, emergency_reason = _check_emergency_limit(setup.code, emergency_config)
            print(f"  Emergency Check: {emergency_reason}")
            if not emergency_allowed:
                print(f"  Decision: SKIP (紧急模式限制)")
                print(f"{'='*50}\n")

                # 记录到生产日志
                logger.log_setup_decision(
                    scan_id=scan_id,
                    code=setup.code,
                    name=setup.name,
                    setup_type=setup.setup_type,
                    signature="N/A",
                    current_price=current_price,
                    support_price=setup.entry_price_low or 0,
                    trigger_reason=setup.trigger_reason,
                    trigger_pattern="N/A",
                    state="N/A",
                    is_confirmed=getattr(setup, 'is_confirmed', False),
                    confirmation_reasons=getattr(setup, 'confirmation_reasons', []),
                    decision="SKIP",
                    reason="紧急模式限制",
                    pushed=False,
                )
                continue

        # 使用状态机判断是否推送
        should_push, reason, state_record = should_push_setup(setup, current_price)

        # 今日推送总数检查
        if should_push and _daily_push_count >= MAX_DAILY_PUSHES:
            print(f"  Decision: SKIP (今日推送已达上限 {MAX_DAILY_PUSHES})")
            should_push = False
            reason = "今日推送已达上限"

        print(f"  Final Reason: {reason}")
        print(f"{'='*50}\n")

        # 提取签名信息用于日志
        from theme_alpha.engines.setup_state_machine import _calculate_setup_signature, _extract_trigger_pattern
        support_price = setup.entry_price_low or setup.stop_loss_price or setup.current_price
        trigger_pattern = _extract_trigger_pattern(setup.trigger_reason)
        signature = _calculate_setup_signature(setup.code, setup.setup_type, support_price, trigger_pattern)

        if should_push and push:
            # Trend Mode: 记日志但不推送（Shadow/Paper Trading）
            is_trend = setup.trigger_reason and setup.trigger_reason.startswith("平量")
            if is_trend:
                print(f"[SetupBot] 👻 Shadow: {setup.name} {setup.setup_type} (p={setup.priority}) — 仅记录，不推送")
                logger.log_setup_decision(
                    scan_id=scan_id, code=setup.code, name=setup.name,
                    setup_type=f"{setup.setup_type}-Trend",
                    signature=signature, current_price=current_price,
                    support_price=support_price, trigger_reason=setup.trigger_reason,
                    trigger_pattern=trigger_pattern,
                    state=state_record.state if state_record else "NEW",
                    is_confirmed=getattr(setup, 'is_confirmed', False),
                    confirmation_reasons=getattr(setup, 'confirmation_reasons', []) or [],
                    decision="SHADOW", reason="Trend Mode Paper Trading", pushed=False,
                )
                continue

            # 推送
            msg = format_setup_message_card(setup)

            # 保存卡片原文到日志（用于调试和日报）
            _save_card_text(msg, setup.code, setup.name)

            result = notify("setup", msg, level="info", title=f"{setup.name} {setup.setup_type}")
            success = isinstance(result, dict) and result.get("sent", 0) > 0

            if success:
                # 推送成功，更新状态为 CONFIRMED -> ACTIVE
                update_setup_state(setup, "ACTIVE", pushed=True)

                # 记录到 setup_tracker
                market_env = {
                    "market_strength": "震荡",  # TODO: 从context_engine获取
                    "emotion_level": "平稳",
                }
                setup_id = record_setup_push(setup, market_env)

                _daily_push_count += 1
                pushed_count += 1

                print(f"[SetupBot] ✅ 推送成功: {setup.name} {setup.setup_type} (ID: {setup_id})")
                print(f"[SetupBot] 今日已推送: {_daily_push_count}/{MAX_DAILY_PUSHES}\n")

                # 记录到生产日志
                logger.log_setup_decision(
                    scan_id=scan_id,
                    code=setup.code,
                    name=setup.name,
                    setup_type=setup.setup_type,
                    signature=signature,
                    current_price=current_price,
                    support_price=support_price,
                    trigger_reason=setup.trigger_reason,
                    trigger_pattern=trigger_pattern,
                    state=state_record.state if state_record else "NEW",
                    is_confirmed=getattr(setup, 'is_confirmed', False),
                    confirmation_reasons=getattr(setup, 'confirmation_reasons', []),
                    decision="PUSH",
                    reason=reason,
                    pushed=True,
                    push_success=True,
                )
            else:
                print(f"[SetupBot] ❌ 推送失败: {setup.name} {setup.setup_type}\n")

                # 记录推送失败
                logger.log_setup_decision(
                    scan_id=scan_id,
                    code=setup.code,
                    name=setup.name,
                    setup_type=setup.setup_type,
                    signature=signature,
                    current_price=current_price,
                    support_price=support_price,
                    trigger_reason=setup.trigger_reason,
                    trigger_pattern=trigger_pattern,
                    state=state_record.state if state_record else "NEW",
                    is_confirmed=getattr(setup, 'is_confirmed', False),
                    confirmation_reasons=getattr(setup, 'confirmation_reasons', []),
                    decision="PUSH",
                    reason=reason,
                    pushed=True,
                    push_success=False,
                )

        elif should_push and not push:
            # 测试模式，不推送但更新状态
            update_setup_state(setup, "CONFIRMED", pushed=False)
            print(f"[SetupBot] 🔍 测试模式: {setup.name} {setup.setup_type} (不推送)\n")

            # 记录测试模式
            logger.log_setup_decision(
                scan_id=scan_id,
                code=setup.code,
                name=setup.name,
                setup_type=setup.setup_type,
                signature=signature,
                current_price=current_price,
                support_price=support_price,
                trigger_reason=setup.trigger_reason,
                trigger_pattern=trigger_pattern,
                state=state_record.state if state_record else "NEW",
                is_confirmed=getattr(setup, 'is_confirmed', False),
                confirmation_reasons=getattr(setup, 'confirmation_reasons', []),
                decision="PUSH (TEST MODE)",
                reason=reason,
                pushed=False,
            )

        else:
            # 不推送，更新状态（如果是 NEW 且未确认，保持 NEW；如果已经是 ACTIVE，保持 ACTIVE）
            if state_record:
                # 已有状态，检查是否失效
                if reason == "跌破止损":
                    update_setup_state(setup, "INVALID", pushed=False)
                else:
                    # 保持当前状态
                    update_setup_state(setup, state_record.state, pushed=False)
            else:
                # 新 Setup 但未确认，记录为 NEW
                if not getattr(setup, 'is_confirmed', False):
                    update_setup_state(setup, "NEW", pushed=False)

            # 记录跳过决策
            logger.log_setup_decision(
                scan_id=scan_id,
                code=setup.code,
                name=setup.name,
                setup_type=setup.setup_type,
                signature=signature,
                current_price=current_price,
                support_price=support_price,
                trigger_reason=setup.trigger_reason,
                trigger_pattern=trigger_pattern,
                state=state_record.state if state_record else "NEW",
                is_confirmed=getattr(setup, 'is_confirmed', False),
                confirmation_reasons=getattr(setup, 'confirmation_reasons', []),
                decision="SKIP",
                reason=reason,
                pushed=False,
            )

    # 5. 清理失效 Setup
    cleanup_invalid_setups()

    print(f"\n{'='*60}")
    print(f"[SetupBot] 扫描完成: {len(watchlist)} 票, {len(setups)} 个候选, 推送 {pushed_count} 个")
    print(f"[SetupBot] 今日推送总计: {_daily_push_count}/{MAX_DAILY_PUSHES}")
    print(f"{'='*60}\n")

    # 记录扫描结束
    logger.log_scan_end(scan_id, len(setups), pushed_count)

    # 保存 JSON
    logger.save_json()

    return {
        "scanned": len(watchlist),
        "setups_found": len(setups),
        "setups_pushed": pushed_count,
    }


def reset_daily():
    """每日重置"""
    global _daily_push_count
    _daily_push_count = 0

    # 重置状态机
    from theme_alpha.engines.setup_state_machine import reset_daily as reset_state_machine
    reset_state_machine()

    print("[SetupBot] 每日重置完成")


if __name__ == "__main__":
    result = run_setup_scan()
    print(json.dumps(result, ensure_ascii=False, indent=2))
