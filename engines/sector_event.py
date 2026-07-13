"""Sector Event Detection — 板块事件检测模块

Level 2: 板块事件（最重要）
- 检测板块共振（≥5只票同时放量突破）
- 分析龙头/中军/补涨
- 生成策略建议
- 包含4问结构：发生了什么/为什么/意味着什么/怎么做

这是推送的核心层级，不推个股，推板块事件
"""
from datetime import datetime, timedelta
from typing import Optional
from collections import defaultdict
import numpy as np

from theme_alpha.database.db import query_stock_daily
from theme_alpha.engines import volume_price


# ═══════════════════════════════════════════════════════════════════
# 板块事件状态管理
# ═══════════════════════════════════════════════════════════════════

class SectorEventTracker:
    """板块事件追踪器（避免重复推送）"""
    def __init__(self):
        # {sector: {"status": "加强/分歧/高潮/退潮", "last_update": datetime, "push_count": int}}
        self._events = {}

    def get_event_status(self, sector: str) -> Optional[str]:
        """获取板块当前状态"""
        if sector not in self._events:
            return None
        return self._events[sector].get("status")

    def update_event(self, sector: str, new_status: str) -> tuple[bool, str]:
        """
        更新板块事件状态

        Returns:
            (should_push, push_type)
            push_type: "first" 首次推送 / "update" 状态更新 / "skip" 跳过
        """
        now = datetime.now()

        if sector not in self._events:
            # 首次推送
            self._events[sector] = {
                "status": new_status,
                "last_update": now,
                "push_count": 1,
            }
            return True, "first"

        old_status = self._events[sector]["status"]
        last_update = self._events[sector]["last_update"]

        # 状态变化 → 推送更新
        if new_status != old_status:
            self._events[sector]["status"] = new_status
            self._events[sector]["last_update"] = now
            self._events[sector]["push_count"] += 1
            return True, "update"

        # 状态未变且距上次推送<30分钟 → 跳过
        elapsed = (now - last_update).total_seconds() / 60
        if elapsed < 30:
            return False, "skip"

        # 状态未变但超过30分钟 → 推送更新（提醒持续）
        self._events[sector]["last_update"] = now
        self._events[sector]["push_count"] += 1
        return True, "update"

    def reset_daily(self):
        """每日重置"""
        self._events.clear()


# 全局事件追踪器
_sector_tracker = SectorEventTracker()


# ═══════════════════════════════════════════════════════════════════
# 股票量价评分（接入volume_price.py）
# ═══════════════════════════════════════════════════════════════════

def calculate_vp_score(code: str, name: str, quote: dict) -> dict:
    """
    计算股票量价评分

    Returns:
        {
            "score": 0-100,
            "signals": [{"type": str, "priority": str, "reason": str}],
            "breakout": bool,  # 是否突破关键位
            "support": bool,   # 是否在支撑位
        }
    """
    try:
        # 获取历史数据
        df = query_stock_daily(code)
        if df.empty or len(df) < 10:
            return {"score": 0, "signals": [], "breakout": False, "support": False}

        df = df.sort_values("date").reset_index(drop=True)
        recent = df.tail(60).to_dict("records")

        if len(recent) < 10:
            return {"score": 0, "signals": [], "breakout": False, "support": False}

        score = 50  # 基础分
        signals = []
        breakout = False
        support = False

        # 1. 检查高量柱三线体系
        hv = volume_price._find_last_high_volume(recent[:-1])
        if hv:
            today = recent[-1]
            risk_line = min(hv["open"], hv["close"])
            safety_line = max(hv["open"], hv["close"])

            current_price = quote.get("price", today["close"])

            # 突破高量实顶
            if current_price > safety_line:
                score += 20
                breakout = True
                signals.append({
                    "type": "BREAK_HIGH_VOL_TOP",
                    "priority": "medium",
                    "reason": f"突破高量实顶{safety_line:.2f}",
                })

            # 在支撑位附近（高量实底上方5%以内）
            if risk_line < current_price <= risk_line * 1.05:
                score += 10
                support = True
                signals.append({
                    "type": "NEAR_SUPPORT",
                    "priority": "medium",
                    "reason": f"回踩高量实底{risk_line:.2f}附近",
                })

            # 跌破高量实底
            if current_price < risk_line:
                score -= 30
                signals.append({
                    "type": "BREAK_SUPPORT",
                    "priority": "high",
                    "reason": f"跌破高量实底{risk_line:.2f}",
                })

        # 2. 检查龙回头
        dragon = volume_price._check_dragon_return(code, name, recent,
                                                    datetime.now().strftime("%Y-%m-%d"),
                                                    "intraday")
        if dragon:
            score += 30
            signals.append({
                "type": "DRAGON_RETURN",
                "priority": "high",
                "reason": "龙回头形态",
            })

        # 3. 检查梯量风险
        if len(recent) >= 5:
            last3 = recent[-3:]
            vol_up = all(last3[i]["volume"] > last3[i - 1]["volume"] for i in range(1, 3))
            price_up = all(last3[i]["close"] > last3[i]["open"] for i in range(3))
            if vol_up and price_up:
                score -= 20
                signals.append({
                    "type": "LADDER_VOLUME_RISK",
                    "priority": "high",
                    "reason": "梯量上涨风险",
                })

        # 4. 检查是否突破昨日高点
        if len(recent) >= 2:
            yesterday = recent[-2]
            current_price = quote.get("price", 0)
            if current_price > yesterday["high"]:
                score += 15
                breakout = True
                signals.append({
                    "type": "BREAK_YESTERDAY_HIGH",
                    "priority": "medium",
                    "reason": f"突破昨日高点{yesterday['high']:.2f}",
                })

        # 限制分数范围
        score = max(0, min(100, score))

        return {
            "score": score,
            "signals": signals,
            "breakout": breakout,
            "support": support,
        }

    except Exception as e:
        print(f"[SectorEvent] 计算{code}量价评分失败: {e}")
        return {"score": 0, "signals": [], "breakout": False, "support": False}


# ═══════════════════════════════════════════════════════════════════
# 板块事件检测
# ═══════════════════════════════════════════════════════════════════

def detect_sector_event(sector_name: str, stocks: list[dict], quotes: dict) -> Optional[dict]:
    """
    检测板块事件

    Args:
        sector_name: 板块名称
        stocks: 板块内的股票列表 [{"code": str, "name": str, ...}]
        quotes: 实时行情 {code: quote}

    Returns:
        板块事件 or None
        {
            "sector": str,
            "event_type": "共振/分歧/高潮/退潮",
            "what": str,      # 发生了什么
            "why": str,       # 为什么发生
            "meaning": str,   # 意味着什么
            "strategy": str,  # 应该怎么做
            "leader": {"code": str, "name": str, "price": float, "change": float},
            "mid": [{"code": str, "name": str, "price": float, "change": float}],
            "follower": [{"code": str, "name": str, "price": float, "change": float}],
            "up_count": int,
            "total_count": int,
            "volume_change": float,
            "priority": "high/medium/low",
        }
    """
    if len(stocks) < 3:
        return None

    # 1. 计算每只票的量价评分
    stock_scores = []
    for stock in stocks:
        code = stock["code"]
        name = stock["name"]
        quote = quotes.get(code)

        if not quote:
            continue

        vp_score = calculate_vp_score(code, name, quote)

        # 只有评分>=60才认为"有效"
        if vp_score["score"] >= 60:
            price = quote.get("price", 0)
            prev_close = quote.get("prev_close", 1)
            change_pct = (price / prev_close - 1) * 100 if prev_close > 0 else 0

            stock_scores.append({
                "code": code,
                "name": name,
                "price": price,
                "change": change_pct,
                "vp_score": vp_score["score"],
                "signals": vp_score["signals"],
                "breakout": vp_score["breakout"],
            })

    # 2. 判断是否触发板块事件（≥5只票评分>=60 或 ≥3只且占比>=60%）
    valid_count = len(stock_scores)
    total_count = len(stocks)
    up_count = len([s for s in stock_scores if s["change"] > 0])

    if valid_count < 5 and (valid_count < 3 or valid_count / total_count < 0.6):
        return None

    # 3. 分类：龙头/中军/补涨
    stock_scores.sort(key=lambda x: x["vp_score"], reverse=True)

    leader = stock_scores[0] if len(stock_scores) > 0 else None
    mid = stock_scores[1:4] if len(stock_scores) > 1 else []
    follower = stock_scores[4:7] if len(stock_scores) > 4 else []

    # 4. 判断事件类型
    up_ratio = up_count / valid_count if valid_count > 0 else 0

    if up_ratio >= 0.8:
        event_type = "共振"
        priority = "high"
    elif up_ratio >= 0.6:
        event_type = "加强"
        priority = "medium"
    elif up_ratio >= 0.4:
        event_type = "分歧"
        priority = "medium"
    else:
        event_type = "退潮"
        priority = "high"

    # 5. 生成4问结构
    what = f"{sector_name}板块{event_type}"

    why = f"{valid_count}只核心股量价评分>=60"
    if leader and leader.get("breakout"):
        why += f"，龙头{leader['name']}突破关键位"

    if event_type == "共振":
        meaning = "板块共振启动，不是个股行情"
        strategy = "已有仓位继续持有。空仓不追高，等待第一次回踩"
    elif event_type == "加强":
        meaning = "板块继续加强，持续性待验证"
        strategy = "继续观察板块持续性，关注龙头是否能带动全板块"
    elif event_type == "分歧":
        meaning = "板块开始分歧，资金出现分化"
        strategy = "高位票注意兑现，低位票可观察低吸机会"
    else:  # 退潮
        meaning = "板块退潮，资金开始撤离"
        strategy = "减仓为主，不要接飞刀"

    # 6. 计算成交额变化（TODO: 接入真实数据）
    volume_change = 0.0

    return {
        "sector": sector_name,
        "event_type": event_type,
        "what": what,
        "why": why,
        "meaning": meaning,
        "strategy": strategy,
        "leader": leader,
        "mid": mid,
        "follower": follower,
        "up_count": up_count,
        "total_count": total_count,
        "valid_count": valid_count,
        "volume_change": volume_change,
        "priority": priority,
    }


def format_sector_event_message(event: dict, push_type: str = "first") -> str:
    """
    格式化板块事件推送消息

    Args:
        event: 板块事件
        push_type: "first" 首次 / "update" 更新
    """
    now = datetime.now().strftime("%H:%M")

    if push_type == "update":
        msg = f"━━━━━━━━━━━━━━\n"
        msg += f"🔄 {event['sector']}板块状态更新 ({now})\n\n"
        msg += f"当前状态：{event['event_type']}\n"
        msg += f"💡 {event['strategy']}\n"
        msg += f"━━━━━━━━━━━━━━"
        return msg

    # 首次推送完整消息
    priority_icon = "🔴" if event["priority"] == "high" else "🟡"

    msg = f"━━━━━━━━━━━━━━\n"
    msg += f"{priority_icon} {event['what']}\n\n"

    msg += f"⏰ 时间：{now}\n\n"

    msg += f"📊 板块数据：\n"
    msg += f"• 触发股票：{event['valid_count']}/{event['total_count']}\n"
    msg += f"• 上涨家数：{event['up_count']}/{event['valid_count']}\n"
    if event.get("volume_change"):
        msg += f"• 成交额：较昨日同期 {event['volume_change']:+.0f}%\n"
    msg += "\n"

    if event["leader"]:
        msg += f"🎯 龙头：{event['leader']['name']} "
        msg += f"{event['leader']['change']:+.1f}% ({event['leader']['price']:.2f})\n"

    if event["mid"]:
        msg += f"💎 中军：\n"
        for m in event["mid"]:
            msg += f"  • {m['name']} {m['change']:+.1f}%\n"

    if event["follower"]:
        msg += f"📈 补涨：\n"
        for f in event["follower"]:
            msg += f"  • {f['name']} {f['change']:+.1f}%\n"

    msg += "\n"
    msg += f"❓ 为什么：{event['why']}\n\n"
    msg += f"💭 意味着：{event['meaning']}\n\n"
    msg += f"💡 策略：{event['strategy']}\n"
    msg += f"━━━━━━━━━━━━━━"

    return msg


def reset_daily():
    """每日重置"""
    _sector_tracker.reset_daily()


if __name__ == "__main__":
    # 测试
    test_stocks = [
        {"code": "300308", "name": "中际旭创"},
        {"code": "300502", "name": "新易盛"},
        {"code": "300394", "name": "天孚通信"},
    ]
    test_quotes = {
        "300308": {"price": 100, "prev_close": 95, "volume": 1000000},
        "300502": {"price": 50, "prev_close": 48, "volume": 800000},
        "300394": {"price": 80, "prev_close": 77, "volume": 600000},
    }

    event = detect_sector_event("光通信", test_stocks, test_quotes)
    if event:
        print(format_sector_event_message(event, "first"))
