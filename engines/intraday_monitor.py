"""Intraday Monitor v4.0 — 实时决策引擎

从"分析系统"重构为"决策系统"

新架构：
Data → Event Bus → Context Engine → Decision Engine → Narrative → Delivery

不再推送"光通信板块共振"
而是推送"光通信板块 - 决策建议"（含可信度/风险/仓位/失效条件）
"""
from __future__ import annotations

import json
import os
from datetime import datetime
from typing import Optional
from collections import defaultdict

from theme_alpha.data.fetcher import fetch_realtime_quotes
from theme_alpha.database.db import (
    init_db,
    query_theme_stocks_daily,
)
from theme_alpha.engines.notification import notify
from theme_alpha.engines import volume_price
from theme_alpha.engines import consolidation_breakout
from theme_alpha.engines.event_bus import (
    get_event_bus,
    EventType,
    SectorResonanceEvent,
    PriceBreakoutEvent,
    DragonReturnEvent,
)
from theme_alpha.engines.context_engine import (
    build_market_context,
    record_sector_event,
)
from theme_alpha.engines.decision_engine import (
    generate_decision,
    Decision,
)


# ═══════════════════════════════════════════════════════════════════
# 板块推送冷却管理
# ═══════════════════════════════════════════════════════════════════

_sector_push_cooldown = {}  # {sector: last_push_time}


def _should_push_sector(sector: str, cooldown_minutes: int = 30) -> bool:
    """检查板块是否应该推送（冷却机制）"""
    now = datetime.now()

    if sector not in _sector_push_cooldown:
        _sector_push_cooldown[sector] = now
        return True

    last_push = _sector_push_cooldown[sector]
    elapsed = (now - last_push).total_seconds() / 60

    if elapsed >= cooldown_minutes:
        _sector_push_cooldown[sector] = now
        return True

    return False


# ═══════════════════════════════════════════════════════════════════
# 辅助函数
# ═══════════════════════════════════════════════════════════════════

def _load_watchlist() -> list[dict]:
    """加载统一监控池"""
    watchlist_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "config", "watchlist.json"
    )
    if not os.path.exists(watchlist_path):
        print("[IntradayMonitor] watchlist.json 不存在")
        return []
    with open(watchlist_path, encoding="utf-8") as f:
        data = json.load(f)
    return data.get("stocks", [])


def _group_by_sector(stocks: list[dict]) -> dict[str, list[dict]]:
    """按板块分组——每只票归入它所有 labels 对应的板块（跨板块重复计入）"""
    groups = defaultdict(list)
    for stock in stocks:
        labels = stock.get("labels", [])
        for label in labels:
            groups[label].append(stock)
    return dict(groups)


# ═══════════════════════════════════════════════════════════════════
# Event Producer：量价信号检测
# ═══════════════════════════════════════════════════════════════════

def _detect_volume_price_signals(code: str, name: str, quote: dict) -> list[dict]:
    """
    检测量价信号（作为Event Producer）

    Returns:
        [{"type": str, "priority": str, "reason": str, "weight": float}]
    """
    signals = []

    try:
        df = volume_price.query_stock_daily(code)
        if df.empty or len(df) < 10:
            return signals

        df = df.sort_values("date").reset_index(drop=True)
        recent = df.tail(60).to_dict("records")

        if len(recent) < 10:
            return signals

        # 1. 高量柱三线体系
        hv = volume_price._find_last_high_volume(recent[:-1])
        if hv:
            today = recent[-1]
            risk_line = min(hv["open"], hv["close"])
            safety_line = max(hv["open"], hv["close"])
            current_price = quote.get("price", today["close"])

            # 突破高量实顶
            if current_price > safety_line:
                signals.append({
                    "type": "BREAK_HIGH_VOL_TOP",
                    "priority": "medium",
                    "reason": f"突破高量实顶{safety_line:.2f}",
                    "weight": 0.8,
                })

                # 发布Event
                event = PriceBreakoutEvent(
                    timestamp=datetime.now(),
                    source="VolumePrice",
                    stock_code=code,
                    stock_name=name,
                    breakout_type="高量实顶",
                    breakout_price=safety_line,
                    current_price=current_price,
                    priority="medium",
                )
                get_event_bus().publish(event)

            # 跌破高量实底
            elif current_price < risk_line:
                signals.append({
                    "type": "BREAK_SUPPORT",
                    "priority": "high",
                    "reason": f"跌破高量实底{risk_line:.2f}",
                    "weight": 0.9,
                })

        # 2. 龙回头（盘中使用 dry_run，不写DB）
        dragon = volume_price._check_dragon_return(
            code, name, recent,
            datetime.now().strftime("%Y-%m-%d"),
            "intraday",
            dry_run=True,
        )
        if dragon:
            signals.append({
                "type": "DRAGON_RETURN",
                "priority": "high",
                "reason": "龙回头形态",
                "weight": 0.9,
            })

            # 发布Event
            event = DragonReturnEvent(
                timestamp=datetime.now(),
                source="VolumePrice",
                stock_code=code,
                stock_name=name,
                wave_pct=0,  # TODO: 从dragon中提取
                priority="high",
            )
            get_event_bus().publish(event)

        # 3. 红绿交织窄幅突破（consolidation breakout）
        consolidation_result = consolidation_breakout._detect_single(code, name, lookback=20)
        if consolidation_result and consolidation_result["score"] >= 60:
            signals.append({
                "type": "CONSOLIDATION_BREAKOUT",
                "priority": "medium",
                "reason": f"红绿交织窄幅突破(评分{consolidation_result['score']:.0f})",
                "weight": 0.75,
            })

        # 4. 梯量风险
        if len(recent) >= 5:
            last3 = recent[-3:]
            vol_up = all(last3[i]["volume"] > last3[i - 1]["volume"] for i in range(1, 3))
            price_up = all(last3[i]["close"] > last3[i]["open"] for i in range(3))
            if vol_up and price_up:
                signals.append({
                    "type": "LADDER_VOLUME_RISK",
                    "priority": "high",
                    "reason": "梯量上涨风险",
                    "weight": 0.7,
                })

        # 4. 突破昨日高点
        if len(recent) >= 2:
            yesterday = recent[-2]
            current_price = quote.get("price", 0)
            if current_price > yesterday["high"]:
                signals.append({
                    "type": "BREAK_YESTERDAY_HIGH",
                    "priority": "medium",
                    "reason": f"突破昨日高点{yesterday['high']:.2f}",
                    "weight": 0.6,
                })

    except Exception as e:
        print(f"[IntradayMonitor] 检测{code}量价信号失败: {e}")

    return signals


# ═══════════════════════════════════════════════════════════════════
# 板块分析 → Context → Decision
# ═══════════════════════════════════════════════════════════════════

def _analyze_sector(
    sector_name: str,
    stocks: list[dict],
    quotes: dict,
    all_sectors_status: dict
) -> Optional[dict]:
    """
    分析板块并生成决策

    Args:
        sector_name: 板块名称
        stocks: 板块内的股票
        quotes: 实时行情
        all_sectors_status: 所有板块状态 {sector: up_ratio}

    Returns:
        {"decision": Decision, "context": MarketContext, "leader": dict} or None
    """
    if len(stocks) < 3:
        return None

    # 1. 收集每只票的量价信号
    stock_signals = []
    for stock in stocks:
        code = stock["code"]
        name = stock["name"]
        quote = quotes.get(code)

        if not quote:
            continue

        signals = _detect_volume_price_signals(code, name, quote)

        if signals:
            price = quote.get("price", 0)
            prev_close = quote.get("prev_close", 1)
            change_pct = (price / prev_close - 1) * 100 if prev_close > 0 else 0

            stock_signals.append({
                "code": code,
                "name": name,
                "price": price,
                "change": change_pct,
                "signals": signals,
            })

    # 2. 判断是否触发板块事件（至少5只票有信号 或 至少60%的票有信号）
    valid_count = len(stock_signals)
    total_count = len(stocks)

    if valid_count < 5 and (valid_count < 3 or valid_count / total_count < 0.6):
        return None

    # 3. 统计板块数据
    up_count = len([s for s in stock_signals if s["change"] > 0])
    up_ratio = up_count / valid_count if valid_count > 0 else 0

    # 4. 发布板块共振事件（如果满足条件）
    if up_ratio >= 0.6:
        leader = max(stock_signals, key=lambda x: x["change"]) if stock_signals else None

        event = SectorResonanceEvent(
            timestamp=datetime.now(),
            source="SectorAnalyzer",
            sector=sector_name,
            up_count=up_count,
            total_count=valid_count,
            up_ratio=up_ratio,
            leader_code=leader["code"] if leader else "",
            leader_name=leader["name"] if leader else "",
            priority="high" if up_ratio >= 0.8 else "medium",
        )
        get_event_bus().publish(event)

    # 5. 构建市场上下文
    context = build_market_context(
        sector_name=sector_name,
        stocks=stocks,
        sector_up_ratio=up_ratio,
        related_sectors_status=all_sectors_status,
        raw_data={
            "stock_signals": stock_signals,
            "up_count": up_count,
            "total_count": valid_count,
        }
    )

    # 6. 收集所有信号（用于决策引擎）
    all_signals = []
    for ss in stock_signals:
        all_signals.extend(ss["signals"])

    # 7. 生成决策
    decision = generate_decision(
        context=context,
        signals=all_signals,
        sector_stats={"up_ratio": up_ratio}
    )

    # 8. 找出龙头
    leader = None
    if stock_signals:
        leader_stock = max(stock_signals, key=lambda x: x["change"])
        leader = {
            "code": leader_stock["code"],
            "name": leader_stock["name"],
            "change": leader_stock["change"],
            "price": leader_stock["price"],
        }

    # 9. 记录到Market Memory
    if decision.should_participate:
        record_sector_event(sector_name, "共振" if up_ratio >= 0.8 else "加强")

    return {
        "decision": decision,
        "context": context,
        "leader": leader,
        "stock_signals": stock_signals,
    }


# ═══════════════════════════════════════════════════════════════════
# 决策格式推送
# ═══════════════════════════════════════════════════════════════════

def _format_decision_message(
    sector_name: str,
    decision: Decision,
    context,
    leader: Optional[dict] = None
) -> str:
    """
    格式化决策推送消息

    Args:
        sector_name: 板块名称
        decision: 决策对象
        context: 市场上下文
        leader: 龙头信息 {"name": str, "change": float}
    """
    now = datetime.now().strftime("%H:%M")
    stars = "★" * decision.credibility + "☆" * (5 - decision.credibility)

    # 决策标题
    if decision.should_participate:
        title_icon = "🟢" if decision.risk_level == "低" else "🟡" if decision.risk_level == "中" else "🔴"
        action = "建议参与"
    else:
        title_icon = "⚪"
        action = "建议观望"

    msg = f"━━━━━━━━━━━━━━\n"
    msg += f"{title_icon} {sector_name}板块 - 决策建议\n\n"

    # 板块位置
    if context:
        msg += f"📍 当前位置：{context.stage_description}\n"
    else:
        msg += f"📍 当前位置：{action}\n"

    # 龙头
    if leader:
        msg += f"🎯 龙头：{leader['name']} {leader['change']:+.1f}%\n"

    msg += "\n"

    # 市场环境
    msg += f"🧠 市场环境：\n"
    if context:
        msg += f"  • 指数：{context.market_strength}\n"
        msg += f"  • 情绪：{context.emotion_level}\n"
        msg += f"  • 资金：{context.capital_flow}\n"
    else:
        msg += f"  • 可信度：{stars}\n"
        msg += f"  • 风险等级：{decision.risk_level}\n"
    msg += "\n"

    # 支持证据（去重并限制数量）
    if decision.support_evidence:
        msg += f"✅ 支持证据：\n"

        # 按证据类型分组去重
        evidence_by_type = {}
        for e in decision.support_evidence:
            etype = e.type.value
            if etype not in evidence_by_type:
                evidence_by_type[etype] = []
            evidence_by_type[etype].append(e)

        # 每种类型只显示1个，优先显示权重高的
        shown = 0
        for etype, evidences in evidence_by_type.items():
            if shown >= 5:  # 最多显示5个
                break
            # 选权重最高的
            best = max(evidences, key=lambda x: x.weight)
            msg += f"  ✓ {best.description}\n"
            shown += 1
        msg += "\n"

    # 风险因素（去重并限制数量）
    if decision.against_evidence:
        msg += f"⚠️ 风险因素：\n"

        # 按证据类型分组去重
        evidence_by_type = {}
        for e in decision.against_evidence:
            etype = e.type.value
            if etype not in evidence_by_type:
                evidence_by_type[etype] = []
            evidence_by_type[etype].append(e)

        # 每种类型只显示1个，优先显示权重高的
        shown = 0
        for etype, evidences in evidence_by_type.items():
            if shown >= 5:  # 最多显示5个
                break
            # 选权重最高的
            best = max(evidences, key=lambda x: x.weight)
            msg += f"  ✗ {best.description}\n"
            shown += 1
        msg += "\n"

    # 综合判断
    msg += f"💡 综合判断：\n"
    msg += f"  可信度：{stars}\n"
    msg += f"  风险等级：{decision.risk_level}\n"
    msg += f"  \n"
    msg += f"  {action}\n"

    if decision.should_participate:
        msg += f"  建议仓位：{decision.position_ratio:.0%}\n"

    msg += f"  \n"
    msg += f"  预计持续：{decision.expected_duration}\n"
    msg += "\n"

    # 失效条件
    if decision.invalidation_conditions:
        msg += f"❌ 失效条件：\n"
        for cond in decision.invalidation_conditions:
            msg += f"  • {cond}\n"
        msg += "\n"

    # 观察变量
    if decision.watch_variables:
        msg += f"👀 重点观察：\n"
        for var in decision.watch_variables:
            msg += f"  • {var}\n"

    msg += f"━━━━━━━━━━━━━━"

    return msg


# ═══════════════════════════════════════════════════════════════════
# 主扫描函数
# ═══════════════════════════════════════════════════════════════════

def run_intraday_scan(push: bool = True) -> dict:
    """
    执行一次盘中扫描（新架构）

    Args:
        push: 是否推送

    Returns:
        {
            "scanned": int,
            "decisions": list[Decision],
            "pushed": bool,
        }
    """
    init_db()

    # 重置扫描缓存
    try:
        from theme_alpha.engines.context_engine import reset_scan_cache
        reset_scan_cache()
    except Exception:
        pass

    # 1. 加载监控池
    watchlist = _load_watchlist()
    if not watchlist:
        return {"scanned": 0, "decisions": [], "pushed": False}

    print(f"[IntradayMonitor] 监控池: {len(watchlist)} 只")

    # 2. 拉取实时行情
    codes = [s["code"] for s in watchlist]
    quotes = fetch_realtime_quotes(codes)

    if not quotes:
        print("[IntradayMonitor] 行情为空")
        return {"scanned": len(watchlist), "decisions": [], "pushed": False}

    # 3. 按板块分组
    sector_groups = _group_by_sector(watchlist)
    print(f"[IntradayMonitor] 板块数: {len(sector_groups)}")

    # 4. 统计所有板块状态（用于Context判断）
    all_sectors_status = {}
    for sector_name, stocks in sector_groups.items():
        up_count = 0
        for stock in stocks:
            quote = quotes.get(stock["code"])
            if quote:
                price = quote.get("price", 0)
                prev_close = quote.get("prev_close", 1)
                if price > prev_close:
                    up_count += 1
        all_sectors_status[sector_name] = up_count / len(stocks) if stocks else 0

    # 5. 逐板块分析并生成决策
    decisions = []
    for sector_name, stocks in sector_groups.items():
        result = _analyze_sector(sector_name, stocks, quotes, all_sectors_status)

        if result:
            decisions.append({
                "sector": sector_name,
                "decision": result["decision"],
                "context": result["context"],
                "leader": result["leader"],
                "stocks": result.get("stock_signals", []),
            })

    # 6. 推送决策（只推送should_participate=True或high priority的）
    pushed = False
    for d in decisions:
        decision = d["decision"]

        # 只推送：建议参与 或 风险等级高
        if decision.should_participate or decision.risk_level == "高":
            # 检查冷却
            if not _should_push_sector(d["sector"], cooldown_minutes=30):
                print(f"[IntradayMonitor] {d['sector']} 在冷却期，跳过推送")
                continue

            msg = _format_decision_message(
                d["sector"],
                decision,
                context=d["context"],
                leader=d["leader"]
            )

            if push:
                level = "warning" if decision.risk_level == "高" else "info"
                notify("decision", msg, level=level, title=f"{d['sector']}板块决策")
                pushed = True
                print(f"[IntradayMonitor] 推送决策: {d['sector']}")

    print(f"[IntradayMonitor] 扫描完成: {len(watchlist)} 票, {len(decisions)} 个决策")

    return {
        "scanned": len(watchlist),
        "decisions": decisions,
        "pushed": pushed,
    }


def reset_daily():
    """每日重置"""
    get_event_bus().clear_history()
    _sector_push_cooldown.clear()  # 清空冷却记录
    print("[IntradayMonitor] 每日重置完成")


if __name__ == "__main__":
    result = run_intraday_scan()
    print(json.dumps(result, ensure_ascii=False, indent=2, default=str))
