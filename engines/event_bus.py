"""Event Bus — 事件驱动架构核心

所有模块输出统一的Event，通过Event Bus调度
这样未来增加任何数据源（龙虎榜/资金流/新闻）都只需要增加Event Producer

Event流向：
Producer → Event Bus → Context Engine → Decision Engine → Narrative Engine → Delivery

事件类型：
- PriceBreakoutEvent: 价格突破
- VolumeExpansionEvent: 放量
- SectorResonanceEvent: 板块共振
- NewsEvent: 新闻（未来）
- PolicyEvent: 政策（未来）
- CapitalFlowEvent: 资金流（未来）
- EmotionChangeEvent: 情绪变化（未来）
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Callable, Any
from enum import Enum
from collections import defaultdict


# ═══════════════════════════════════════════════════════════════════
# 事件类型定义
# ═══════════════════════════════════════════════════════════════════

class EventType(Enum):
    """事件类型"""
    # 技术面事件
    PRICE_BREAKOUT = "价格突破"
    VOLUME_EXPANSION = "放量"
    DRAGON_RETURN = "龙回头"
    LADDER_VOLUME_RISK = "梯量风险"
    BREAK_HIGH_VOL_TOP = "突破高量实顶"
    BREAK_HIGH_VOL_BOTTOM = "跌破高量实底"

    # 板块事件
    SECTOR_RESONANCE = "板块共振"
    SECTOR_DIVERGENCE = "板块分歧"
    SECTOR_RETREAT = "板块退潮"

    # 市场事件
    MARKET_STATE_CHANGE = "市场状态变化"
    EMOTION_CHANGE = "情绪变化"

    # 资金事件（未来）
    CAPITAL_FLOW = "资金流向"
    NORTH_FLOW = "北向资金"
    LONGHUBANG = "龙虎榜"

    # 消息事件（未来）
    NEWS = "新闻"
    ANNOUNCEMENT = "公告"
    POLICY = "政策"


@dataclass
class Event:
    """基础事件"""
    timestamp: datetime
    source: str  # 事件来源（哪个模块产生的）

    # 事件主体
    sector: str = ""
    stock_code: str = ""
    stock_name: str = ""

    # 事件数据
    data: dict = field(default_factory=dict)

    # 优先级
    priority: str = "medium"  # high/medium/low

    # 事件类型（子类在 __post_init__ 中覆盖）
    event_type: EventType = EventType.PRICE_BREAKOUT


# 具体事件类型（继承自Event）

@dataclass
class PriceBreakoutEvent(Event):
    """价格突破事件"""
    breakout_type: str = ""  # "昨日高点" / "高量实顶" / "平台高点"
    breakout_price: float = 0
    current_price: float = 0

    def __post_init__(self):
        self.event_type = EventType.PRICE_BREAKOUT


@dataclass
class VolumeExpansionEvent(Event):
    """放量事件"""
    volume_ratio: float = 0  # 量比
    volume: float = 0
    avg_volume: float = 0

    def __post_init__(self):
        self.event_type = EventType.VOLUME_EXPANSION


@dataclass
class SectorResonanceEvent(Event):
    """板块共振事件"""
    up_count: int = 0
    total_count: int = 0
    up_ratio: float = 0
    leader_code: str = ""
    leader_name: str = ""

    def __post_init__(self):
        self.event_type = EventType.SECTOR_RESONANCE


@dataclass
class DragonReturnEvent(Event):
    """龙回头事件"""
    wave_pct: float = 0  # 首波涨幅

    def __post_init__(self):
        self.event_type = EventType.DRAGON_RETURN


@dataclass
class MarketStateChangeEvent(Event):
    """市场状态变化事件"""
    old_state: str = ""
    new_state: str = ""

    def __post_init__(self):
        self.event_type = EventType.MARKET_STATE_CHANGE


# ═══════════════════════════════════════════════════════════════════
# Event Bus
# ═══════════════════════════════════════════════════════════════════

class EventBus:
    """事件总线"""

    def __init__(self):
        # {EventType: [subscriber_callback, ...]}
        self._subscribers: dict[EventType, list[Callable]] = defaultdict(list)

        # 事件历史（用于调试）
        self._event_history: list[Event] = []

    def subscribe(self, event_type: EventType, callback: Callable[[Event], Any]):
        """
        订阅事件

        Args:
            event_type: 事件类型
            callback: 回调函数，接收Event对象
        """
        self._subscribers[event_type].append(callback)
        print(f"[EventBus] {callback.__name__} subscribed to {event_type.value}")

    def subscribe_all(self, callback: Callable[[Event], Any]):
        """订阅所有事件"""
        for event_type in EventType:
            self.subscribe(event_type, callback)

    def publish(self, event: Event):
        """
        发布事件

        Args:
            event: 事件对象
        """
        # 记录历史
        self._event_history.append(event)

        # 调用所有订阅者
        if event.event_type in self._subscribers:
            for callback in self._subscribers[event.event_type]:
                try:
                    callback(event)
                except Exception as e:
                    print(f"[EventBus] Error in {callback.__name__}: {e}")

        # 打印日志
        print(f"[EventBus] Published: {event.event_type.value} from {event.source}")

    def get_recent_events(self, n: int = 10) -> list[Event]:
        """获取最近N个事件"""
        return self._event_history[-n:]

    def clear_history(self):
        """清空事件历史"""
        self._event_history.clear()


# 全局Event Bus实例
_event_bus = EventBus()


def get_event_bus() -> EventBus:
    """获取全局Event Bus"""
    return _event_bus


# ═══════════════════════════════════════════════════════════════════
# Event Producer示例（给其他模块参考）
# ═══════════════════════════════════════════════════════════════════

class PriceMonitor:
    """价格监控器（Event Producer示例）"""

    def __init__(self, event_bus: EventBus):
        self.event_bus = event_bus

    def check_breakout(self, code: str, name: str, current_price: float, yesterday_high: float):
        """检查是否突破"""
        if current_price > yesterday_high:
            # 产生事件
            event = PriceBreakoutEvent(
                timestamp=datetime.now(),
                source="PriceMonitor",
                stock_code=code,
                stock_name=name,
                breakout_type="昨日高点",
                breakout_price=yesterday_high,
                current_price=current_price,
                priority="medium",
            )

            # 发布到Event Bus
            self.event_bus.publish(event)


class SectorMonitor:
    """板块监控器（Event Producer示例）"""

    def __init__(self, event_bus: EventBus):
        self.event_bus = event_bus

    def check_resonance(self, sector: str, up_count: int, total: int, leader_code: str, leader_name: str):
        """检查板块共振"""
        up_ratio = up_count / total if total > 0 else 0

        if up_ratio >= 0.8:
            # 产生事件
            event = SectorResonanceEvent(
                timestamp=datetime.now(),
                source="SectorMonitor",
                sector=sector,
                up_count=up_count,
                total_count=total,
                up_ratio=up_ratio,
                leader_code=leader_code,
                leader_name=leader_name,
                priority="high",
            )

            # 发布到Event Bus
            self.event_bus.publish(event)


# ═══════════════════════════════════════════════════════════════════
# 测试与调试
# ═══════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    # 创建Event Bus
    bus = get_event_bus()

    # 订阅者示例
    def on_breakout(event: Event):
        print(f"  [Subscriber] 收到突破事件: {event.stock_name} 突破 {event.data.get('breakout_price')}")

    def on_resonance(event: Event):
        print(f"  [Subscriber] 收到共振事件: {event.sector} 共振 {event.data.get('up_ratio'):.0%}")

    # 订阅事件
    bus.subscribe(EventType.PRICE_BREAKOUT, on_breakout)
    bus.subscribe(EventType.SECTOR_RESONANCE, on_resonance)

    # 创建Producer
    price_monitor = PriceMonitor(bus)
    sector_monitor = SectorMonitor(bus)

    # 产生事件
    print("\n测试事件发布:")
    print("-" * 50)
    price_monitor.check_breakout("300308", "中际旭创", 125.5, 123.0)
    sector_monitor.check_resonance("光通信", 8, 10, "300502", "新易盛")

    print("\n最近事件:")
    print("-" * 50)
    for event in bus.get_recent_events(5):
        print(f"  {event.timestamp.strftime('%H:%M:%S')} - {event.event_type.value} - {event.source}")
