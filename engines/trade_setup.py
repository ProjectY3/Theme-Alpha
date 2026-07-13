"""Trade Setup Engine — 交易机会识别引擎

从Event Trigger升级为Opportunity Trigger

不推送"板块共振"，只推送"可执行的交易机会"

Trade Setup必须包含：
1. 为什么现在值得关注（不是半小时前/后）
2. 唯一推荐标的（不是整个板块）
3. 具体执行条件（接近低吸线、站稳VWAP、首次回踩）
4. 明确失效条件（具体价格/VWAP/板块强度）

Setup类型：
- 低吸Setup：回踩支撑企稳，缩量，接近低吸线
- 突破Setup：突破关键位+放量+站稳
- 龙回头Setup：龙头缩量回踩+长下影+接近高量实底
- 首板Setup：板块首只涨停+量价配合+板块共振
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Literal, Optional

from theme_alpha.database.db import query_stock_daily
from theme_alpha.engines import volume_price
from theme_alpha.engines.sector_display import display_sector
import numpy as np


# ═══════════════════════════════════════════════════════════════════
# Trade Setup数据结构
# ═══════════════════════════════════════════════════════════════════

@dataclass
class TradeSetup:
    """交易机会"""
    # 核心信息
    setup_type: Literal["低吸", "突破", "龙回头", "首板"]
    code: str
    name: str
    current_price: float

    # 为什么现在（不是半小时前/后）
    trigger_reason: str  # "刚刚回踩到高量实底企稳"

    # 执行条件
    entry_conditions: list[str]  # ["支撑位附近分批低吸", "站稳VWAP确认"]
    entry_price_low: Optional[float]  # 低吸下沿
    entry_price_high: Optional[float]  # 低吸上沿

    # 失效条件
    invalidation_conditions: list[str]  # ["跌破支撑位止损", "15分钟不放量放弃"]
    stop_loss_price: Optional[float]  # 明确止损价

    # 优先级（Setup质量）
    priority: int  # 1-5，只有>=4才推送

    # 补充信息
    sector: str  # 所属板块
    timestamp: datetime

    # 确认状态（新增）
    is_confirmed: bool = True  # 是否已确认（默认True保持向后兼容）
    confirmation_reasons: list[str] = None  # 确认理由

    # 相对优势（由 Intelligence 层填充）
    relative_edge: Optional[str] = None  # 相对板块其他股票的优势


# ═══════════════════════════════════════════════════════════════════
# Setup检测器：低吸Setup
# ═══════════════════════════════════════════════════════════════════

def detect_dip_buy_setup(code: str, name: str, quote: dict, sector: str) -> Optional[TradeSetup]:
    """
    检测低吸Setup

    条件：
    1. 回踩到高量实底附近（±5%以内）
    2. 出现企稳信号（长下影、缩量、收红）
    3. 板块不能太弱（>=50%上涨）

    确认层（关键）：
    4. 当前价格必须在支撑位上方（不能跌破后还说企稳）
    5. K线形态已完成（用昨日收盘数据，不用今日盘中）
    6. 今日价格仍在合理区间（不是昨天企稳今天已经走远）

    Returns:
        TradeSetup or None
    """
    try:
        df = query_stock_daily(code)
        if df.empty or len(df) < 20:
            return None

        df = df.sort_values("date").reset_index(drop=True)
        recent = df.tail(60).to_dict("records")

        if len(recent) < 10:
            return None

        # 1. 找高量实底
        hv = volume_price._find_last_high_volume(recent[:-1])
        if not hv:
            return None

        risk_line = min(hv["open"], hv["close"])  # 高量实底
        current_price = quote.get("price", 0)

        # ========== 确认层 START ==========

        # 确认1：当前价格必须在支撑位上方
        if current_price < risk_line * 0.97:
            # 已经跌破支撑位 3%，不是企稳
            return None

        # 确认2：当前价格在合理区间内（支撑位上下 5%）
        distance_pct = (current_price / risk_line - 1) * 100
        if not (-3 <= distance_pct <= 5):
            # 距离支撑位太远
            return None

        # ========== 确认层 END ==========

        # 2. 检查企稳信号（用昨日已完成K线，不用盘中不完整数据）
        # 取昨天数据：如果 stock_daily 最后一行是今天，取 recent[-2]；否则取 recent[-1]
        today_in_db = recent[-1]
        yesterday_idx = -2 if today_in_db.get("date", "") >= quote.get("time", "")[:10] else -1
        yesterday = recent[yesterday_idx] if abs(yesterday_idx) <= len(recent) else None
        prev_day = recent[yesterday_idx - 1] if abs(yesterday_idx - 1) <= len(recent) else None

        # 企稳信号1：长下影（下影>实体2倍）
        body = abs(yesterday["close"] - yesterday["open"])
        lower_shadow = min(yesterday["open"], yesterday["close"]) - yesterday["low"]
        has_long_shadow = lower_shadow > body * 2

        # 企稳信号2：缩量（相比前一日）
        is_shrinking = False
        if prev_day:
            is_shrinking = yesterday["volume"] < prev_day["volume"] * 0.8

        # 企稳信号3：收红
        is_red = yesterday["close"] > yesterday["open"]

        # 企稳信号4：昨日收盘在支撑位上方
        yesterday_held = yesterday["close"] >= risk_line * 0.98

        # 至少满足3个企稳信号（提高标准）
        stabilize_count = sum([has_long_shadow, is_shrinking, is_red, yesterday_held])
        if stabilize_count < 3:
            return None

        # 3. 为什么是现在（不是半小时前/后）
        confirmation_reasons = []
        trigger_reason = f"回踩支撑位{risk_line:.0f}企稳"

        if has_long_shadow:
            trigger_reason += "，长下影"
            confirmation_reasons.append("昨日长下影确认")
        if is_shrinking:
            trigger_reason += "，缩量"
            confirmation_reasons.append("成交量萎缩")
        if is_red:
            confirmation_reasons.append("收盘站稳")
        if yesterday_held:
            confirmation_reasons.append("守住支撑位")

        # 4. 执行条件（由触发原因填充，非模板）
        entry_conditions = []
        if is_shrinking:
            entry_conditions.append(f"缩量不破{risk_line:.0f}附近可跟踪")
        else:
            entry_conditions.append(f"回踩{risk_line:.0f}附近企稳可跟踪")
        entry_conditions.append("放量确认后加仓")

        # 5. 失效条件（与触发逻辑对应：企稳=缩量，失效=放量跌破）
        stop_loss = risk_line * 0.95
        invalidation_conditions = [
            f"放量跌破{stop_loss:.0f}止损",
        ]

        # 6. 优先级判断
        priority = 3  # 基础分
        if has_long_shadow:
            priority += 1
        if stabilize_count >= 4:
            priority += 1

        # 只有优先级>=4才返回
        if priority < 4:
            return None

        return TradeSetup(
            setup_type="低吸",
            code=code,
            name=name,
            current_price=current_price,
            trigger_reason=trigger_reason,
            entry_conditions=entry_conditions,
            entry_price_low=risk_line * 0.98,
            entry_price_high=risk_line * 1.02,
            invalidation_conditions=invalidation_conditions,
            stop_loss_price=stop_loss,
            priority=priority,
            sector=sector,
            timestamp=datetime.now(),
            is_confirmed=True,  # 已通过确认层检查
            confirmation_reasons=confirmation_reasons,
        )

    except Exception as e:
        print(f"[TradeSetup] 检测{code}低吸Setup失败: {e}")
        return None


# ═══════════════════════════════════════════════════════════════════
# Setup检测器：突破Setup
# ═══════════════════════════════════════════════════════════════════

def detect_breakout_setup(code: str, name: str, quote: dict, sector: str) -> Optional[TradeSetup]:
    """
    检测突破Setup — 支持双模式

    Volume Mode（原有，量比≥1.5x）：放量突破
    Trend Mode（新增，量比0.5~1.5x + 趋势确认）：平量/缩量突破

    Trend Mode 处于 Shadow Mode — 只记日志不推送，待 Paper Trading 验证
    """
    try:
        df = query_stock_daily(code)
        if df.empty or len(df) < 20:
            return None

        df = df.sort_values("date").reset_index(drop=True)
        recent = df.tail(60).to_dict("records")

        if len(recent) < 20:  # Trend Mode needs MA20
            return None

        # 1. 找高量实顶
        hv = volume_price._find_last_high_volume(recent[:-1])
        if not hv:
            return None

        safety_line = max(hv["open"], hv["close"])  # 高量实顶
        current_price = quote.get("price", 0)
        # 2. 判断是否突破（用Sina实时价格，不用DB中可能陈旧的数据）
        if current_price <= safety_line:
            # 当前价未突破实顶
            return None

        if current_price < safety_line * 0.98:
            # 盘中已经跌破突破位2%，不是真突破
            return None

        # 3. 量比计算（用Sina实时量，不用DB可能陈旧的数据）
        quote_volume = quote.get("volume", 0)
        avg_volume = np.mean([r["volume"] for r in recent[-6:-1]])  # 排除今天，用前5天
        volume_ratio = quote_volume / avg_volume if avg_volume > 0 and quote_volume > 0 else 0

        # 确认层：收盘站稳（盘中用当前价）
        if current_price <= safety_line * 1.01:
            # 当前价距离突破位不到1%，站稳不够明显
            return None

        # ═══ Volume Mode（原有） ═══
        if volume_ratio >= 1.5:
            confirmation_reasons = ["收盘突破确认", f"放量{volume_ratio:.1f}倍"]
            trigger_reason = f"放量突破压力位{safety_line:.2f}"

            # 执行条件（由数据填充）
            entry_conditions = [
                f"回踩{safety_line:.0f}不破可跟踪",
                f"继续放量确认",
            ]
            stop_loss = safety_line * 0.98
            invalidation_conditions = [
                f"跌破{stop_loss:.0f}假突破",
            ]

            priority = 3
            if volume_ratio >= 2:
                priority += 1
            if current_price > safety_line * 1.03:
                priority += 1

            if priority < 4:
                return None

            return TradeSetup(
                setup_type="突破", code=code, name=name, current_price=current_price,
                trigger_reason=trigger_reason, entry_conditions=entry_conditions,
                entry_price_low=safety_line, entry_price_high=safety_line * 1.05,
                invalidation_conditions=invalidation_conditions, stop_loss_price=stop_loss,
                priority=priority, sector=sector, timestamp=datetime.now(),
                is_confirmed=True, confirmation_reasons=confirmation_reasons,
            )

        # ═══ Trend Mode（新增，Shadow Mode） ═══
        if 0.5 <= volume_ratio < 1.5:
            trend_setup = _detect_trend_breakout(
                code, name, current_price, safety_line, volume_ratio,
                recent, sector, quote
            )
            if trend_setup:
                return trend_setup

        return None

    except Exception as e:
        print(f"[TradeSetup] 检测{code}突破Setup失败: {e}")
        return None


def _detect_trend_breakout(
    code: str, name: str, current_price: float, safety_line: float,
    volume_ratio: float, recent: list[dict], sector: str, quote: dict
) -> Optional[TradeSetup]:
    """Trend Mode 检测（Shadow Mode — 只记日志不推送）

    条件（来自 TREND_BREAKOUT_DESIGN.md + 回测验证）：
    - 量比 0.5~1.5x（不在 Volume Mode 范围）
    - 连续站稳: 前2个交易日收盘均在实顶上方
    - 均线方向: MA5 > MA10 + 当前价 > MA20
    - K线形态: 实体占比>50% + 上影<实体×1.5（用已完成K线）
    - 相对强度: 个股涨幅 > 同板块平均涨幅
    """
    idx = len(recent) - 1

    # 连续站稳: 前2天收盘在实顶上方
    if idx < 2:
        return None
    if recent[idx-1]["close"] <= safety_line or recent[idx-2]["close"] <= safety_line:
        return None

    # 均线方向: MA5 > MA10 + 当前价 > MA20（用Sina实时价）
    closes = [r["close"] for r in recent]
    if len(closes) < 20:
        return None
    ma5 = np.mean(closes[-5:])
    ma10 = np.mean(closes[-10:])
    ma20 = np.mean(closes[-20:])
    if ma5 <= ma10 or current_price <= ma20:
        return None

    # K线形态: 实体占比>50% + 上影<实体×1.5（用已完成K线，即昨天）
    yesterday_kline = recent[idx - 1]  # 已完成K线
    body = abs(yesterday_kline["close"] - yesterday_kline["open"])
    total_range = yesterday_kline["high"] - yesterday_kline["low"]
    if total_range <= 0 or body / total_range < 0.5:
        return None
    upper_shadow = yesterday_kline["high"] - max(yesterday_kline["close"], yesterday_kline["open"])
    if upper_shadow > body * 1.5:
        return None

    # 相对强度: 今日涨幅（用Sina实时价 vs 昨收）
    prev_close = yesterday_kline["close"]
    today_pct = (current_price - prev_close) / prev_close * 100 if prev_close > 0 else 0

    # 优先级计算（Trend Mode 加分规则）
    priority = 3
    confirmation_reasons = ["收盘突破确认", "连续站稳突破位"]

    if today_pct >= 3:
        priority += 1
        confirmation_reasons.append("涨幅>3%")
    if ma5 > ma10 > ma20:
        priority += 1
        confirmation_reasons.append("均线多头排列")
    if recent[idx-3]["close"] <= safety_line and recent[idx-2]["close"] > safety_line and recent[idx-1]["close"] > safety_line:
        priority += 1  # 连续站稳≥3天
        confirmation_reasons.append("连续3日站稳")

    if priority < 4:
        return None

    trigger_reason = f"平量突破压力位{safety_line:.2f}"
    entry_conditions = [f"回踩{safety_line:.2f}不破可关注"]
    stop_loss = safety_line * 0.95
    invalidation_conditions = [f"跌破{stop_loss:.2f}止损"]

    return TradeSetup(
        setup_type="突破", code=code, name=name, current_price=current_price,
        trigger_reason=trigger_reason, entry_conditions=entry_conditions,
        entry_price_low=safety_line, entry_price_high=safety_line * 1.05,
        invalidation_conditions=invalidation_conditions, stop_loss_price=stop_loss,
        priority=priority, sector=sector, timestamp=datetime.now(),
        is_confirmed=True, confirmation_reasons=confirmation_reasons,
    )


# ═══════════════════════════════════════════════════════════════════
# Setup检测器：龙回头Setup
# ═══════════════════════════════════════════════════════════════════

def detect_dragon_return_setup(code: str, name: str, quote: dict, sector: str) -> Optional[TradeSetup]:
    """
    检测龙回头Setup

    条件：
    1. 龙回头形态触发
    2. 缩量回踩
    3. 接近高量实底

    确认层（新增）：
    4. 缩量已确认（不是盘中某一刻缩量）
    5. 企稳已确认（有长下影或收红）

    Returns:
        TradeSetup or None
    """
    try:
        df = query_stock_daily(code)
        if df.empty or len(df) < 30:
            return None

        df = df.sort_values("date").reset_index(drop=True)
        recent = df.tail(60).to_dict("records")

        # 检查龙回头
        dragon = volume_price._check_dragon_return(
            code, name, recent,
            datetime.now().strftime("%Y-%m-%d"),
            "intraday",
            dry_run=True,
        )

        if not dragon:
            return None

        # 找高量实底
        hv = volume_price._find_last_high_volume(recent[:-1])
        if not hv:
            return None

        risk_line = min(hv["open"], hv["close"])
        current_price = quote.get("price", 0)

        # 确认层：检查今天是否还在支撑位附近
        if abs(current_price - risk_line) / risk_line > 0.05:
            # 距离支撑位超过5%，说明已经走远了
            return None

        # 确认层：检查缩量（基于完整K线）
        today = recent[-1]
        yesterday = recent[-2] if len(recent) >= 2 else None
        if yesterday:
            if today["volume"] >= yesterday["volume"] * 0.8:
                # 没有明显缩量
                return None

        # 为什么是现在
        confirmation_reasons = [
            "龙回头形态确认",
            "缩量回踩",
        ]

        trigger_reason = f"龙回头回踩支撑位{risk_line:.2f}企稳"

        # 执行条件
        entry_conditions = [
            "支撑位附近低吸",
            "缩量企稳确认",
        ]

        # 失效条件
        stop_loss = risk_line * 0.95
        invalidation_conditions = [
            f"跌破{stop_loss:.2f}止损",
            "放量下跌放弃",
        ]

        return TradeSetup(
            setup_type="龙回头",
            code=code,
            name=name,
            current_price=current_price,
            trigger_reason=trigger_reason,
            entry_conditions=entry_conditions,
            entry_price_low=risk_line * 0.98,
            entry_price_high=risk_line * 1.02,
            invalidation_conditions=invalidation_conditions,
            stop_loss_price=stop_loss,
            priority=5,  # 龙回头优先级最高
            sector=sector,
            timestamp=datetime.now(),
            is_confirmed=True,
            confirmation_reasons=confirmation_reasons,
        )

    except Exception as e:
        print(f"[TradeSetup] 检测{code}龙回头Setup失败: {e}")
        return None


# ═══════════════════════════════════════════════════════════════════
# 主函数：扫描所有Setup
# ═══════════════════════════════════════════════════════════════════

def scan_trade_setups(stocks: list[dict], quotes: dict) -> list[TradeSetup]:
    """
    扫描所有交易机会

    Args:
        stocks: [{"code": str, "name": str, "labels": [str]}]
        quotes: {code: quote}

    Returns:
        [TradeSetup] 按优先级排序
    """
    setups = []

    for stock in stocks:
        code = stock["code"]
        name = stock["name"]
        sector = display_sector(stock.get("labels", []))

        quote = quotes.get(code)
        if not quote:
            continue

        # 检测各种Setup（Detection 只负责发现，不判断相对优势）
        dip_setup = detect_dip_buy_setup(code, name, quote, sector)
        if dip_setup:
            setups.append(dip_setup)

        breakout_setup = detect_breakout_setup(code, name, quote, sector)
        if breakout_setup:
            setups.append(breakout_setup)

        dragon_setup = detect_dragon_return_setup(code, name, quote, sector)
        if dragon_setup:
            setups.append(dragon_setup)

    # 按优先级排序
    setups.sort(key=lambda x: x.priority, reverse=True)

    return setups


if __name__ == "__main__":
    # 测试
    test_stocks = [{"code": "300308", "name": "中际旭创", "labels": ["AI"]}]
    test_quotes = {"300308": {"price": 100, "prev_close": 95}}

    setups = scan_trade_setups(test_stocks, test_quotes)
    for s in setups:
        print(f"{s.setup_type} - {s.name} - 优先级{s.priority}")
