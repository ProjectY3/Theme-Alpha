"""Context Engine — 市场上下文引擎

核心职责：为每个Signal提供完整的市场上下文，不直接生成推送

扫描级缓存：一次扫描周期内 market_emotion + sector_position 只查一次DB
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Optional, Literal
from collections import defaultdict
import numpy as np

from theme_alpha.database.db import query_stock_daily
from theme_alpha.engines.emotion_indicator import get_market_emotion


@dataclass
class MarketContext:
    sector_position: Literal["低位", "主升", "高位", "退潮"]
    stage_description: str
    drive_type: Literal["消息驱动", "指数共振", "产业链联动", "补涨", "技术突破", "未知"]
    market_strength: Literal["强势", "偏强", "震荡", "偏弱", "弱势"]
    emotion_level: Literal["高亢", "活跃", "平稳", "低迷", "恐慌"]
    capital_flow: Literal["净流入", "小幅流入", "平衡", "小幅流出", "净流出"]
    history_compare: HistoryCompare
    raw_data: dict


@dataclass
class HistoryCompare:
    days_since_last_breakout: int
    breakout_count_20d: int
    avg_duration: float
    success_rate: float
    is_first_time: bool


class MarketMemory:
    def __init__(self):
        self._history: dict[str, list[dict]] = defaultdict(list)

    def record_event(self, sector: str, event_type: str):
        date = datetime.now().strftime("%Y-%m-%d")
        self._history[sector].append({
            "date": date, "event": event_type, "duration": 1, "max_gain": 0,
        })

    def update_event_duration(self, sector: str, duration: int, max_gain: float):
        if sector in self._history and self._history[sector]:
            self._history[sector][-1]["duration"] = duration
            self._history[sector][-1]["max_gain"] = max_gain

    def get_history_stats(self, sector: str, lookback_days: int = 20) -> dict:
        if sector not in self._history or not self._history[sector]:
            return {"breakout_count": 0, "avg_duration": 0, "success_rate": 0, "days_since_last": 999}
        cutoff_date = (datetime.now() - timedelta(days=lookback_days)).strftime("%Y-%m-%d")
        recent_events = [e for e in self._history[sector] if e["date"] >= cutoff_date]
        if not recent_events:
            return {"breakout_count": 0, "avg_duration": 0, "success_rate": 0, "days_since_last": 999}
        breakout_count = len(recent_events)
        avg_duration = np.mean([e["duration"] for e in recent_events])
        success_count = len([e for e in recent_events if e["max_gain"] > 5])
        success_rate = success_count / breakout_count if breakout_count > 0 else 0
        last_event_date = datetime.strptime(recent_events[-1]["date"], "%Y-%m-%d")
        days_since_last = (datetime.now() - last_event_date).days
        return {"breakout_count": breakout_count, "avg_duration": avg_duration, "success_rate": success_rate, "days_since_last": days_since_last}


_market_memory = MarketMemory()


# 扫描级缓存（内存）+ 文件缓存（跨进程持久化）
_scan_cache = {"emotion": None, "timestamp": None, "sector_positions": {}}
_CACHE_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "cache")
_CACHE_FILE = os.path.join(_CACHE_DIR, "market_emotion.json")


def _cached_market_environment() -> tuple[str, str, str]:
    """缓存市场环境（先从内存读，再从文件读，30分钟有效）"""
    now = datetime.now()

    # 内存缓存
    if _scan_cache["emotion"] and _scan_cache["timestamp"]:
        if (now - _scan_cache["timestamp"]).seconds < 1800:
            return _scan_cache["emotion"]

    # 文件缓存
    try:
        if os.path.exists(_CACHE_FILE):
            mtime = datetime.fromtimestamp(os.path.getmtime(_CACHE_FILE))
            if (now - mtime).seconds < 1800:
                with open(_CACHE_FILE, encoding="utf-8") as f:
                    data = json.load(f)
                result = (data["market_strength"], data["emotion_level"], data["capital_flow"])
                _scan_cache["emotion"] = result
                _scan_cache["timestamp"] = now
                return result
    except Exception:
        pass

    # 实际查询
    result = _assess_market_environment_raw()
    _scan_cache["emotion"] = result
    _scan_cache["timestamp"] = now

    # 写文件缓存
    try:
        os.makedirs(_CACHE_DIR, exist_ok=True)
        with open(_CACHE_FILE, "w", encoding="utf-8") as f:
            json.dump({
                "market_strength": result[0],
                "emotion_level": result[1],
                "capital_flow": result[2],
            }, f)
    except Exception:
        pass

    return result


def reset_scan_cache():
    _scan_cache["emotion"] = None
    _scan_cache["timestamp"] = None
    _scan_cache["sector_positions"] = {}


def _assess_market_environment_raw() -> tuple[str, str, str]:
    try:
        emotion_indicators = get_market_emotion()
        emotion_level = emotion_indicators.emotion_level
    except Exception as e:
        print(f"[ContextEngine] 获取情绪指标失败: {e}")
        emotion_level = "平稳"
    market_strength = "震荡"
    capital_flow = "平衡"
    return market_strength, emotion_level, capital_flow


def _calculate_sector_position(sector_name: str, stocks: list[dict]) -> tuple[str, str]:
    if sector_name in _scan_cache["sector_positions"]:
        return _scan_cache["sector_positions"][sector_name]
    history = _market_memory.get_history_stats(sector_name, lookback_days=20)
    if not stocks:
        result = ("未知", "数据不足")
        _scan_cache["sector_positions"][sector_name] = result
        return result
    sample_code = stocks[0]["code"]
    df = query_stock_daily(sample_code)
    if df.empty or len(df) < 20:
        result = ("未知", "数据不足")
        _scan_cache["sector_positions"][sector_name] = result
        return result
    df = df.sort_values("date").tail(20)
    recent_low = df["low"].min()
    current_price = df["close"].iloc[-1]
    gain_from_low = (current_price / recent_low - 1) * 100 if recent_low > 0 else 0
    if gain_from_low < 10:
        position = "低位"
    elif gain_from_low < 30:
        position = "主升"
    elif gain_from_low < 50:
        position = "高位"
    else:
        position = "退潮"
    days_since_last = history["days_since_last"]
    breakout_count = history["breakout_count"]
    if breakout_count == 0:
        stage_desc = f"{position}首次启动"
    elif days_since_last <= 3:
        stage_desc = f"{position}第{days_since_last}天"
    else:
        stage_desc = f"{position}第{breakout_count}次启动"
    result = (position, stage_desc)
    _scan_cache["sector_positions"][sector_name] = result
    return result


def _identify_drive_type(sector_name, market_strength, sector_up_ratio, related_sectors_status):
    if market_strength in ["强势", "偏强"]:
        strong_sectors = [s for s, ratio in related_sectors_status.items() if ratio > 0.6]
        if len(strong_sectors) >= 3:
            return "指数共振"
    return "技术突破"


def build_market_context(
    sector_name: str, stocks: list[dict], sector_up_ratio: float,
    related_sectors_status: dict, raw_data: dict
) -> MarketContext:
    position, stage_desc = _calculate_sector_position(sector_name, stocks)
    market_strength, emotion_level, capital_flow = _cached_market_environment()
    drive_type = _identify_drive_type(sector_name, market_strength, sector_up_ratio, related_sectors_status)
    history_stats = _market_memory.get_history_stats(sector_name, lookback_days=20)
    history_compare = HistoryCompare(
        days_since_last_breakout=history_stats["days_since_last"],
        breakout_count_20d=history_stats["breakout_count"],
        avg_duration=history_stats["avg_duration"],
        success_rate=history_stats["success_rate"],
        is_first_time=history_stats["breakout_count"] == 0,
    )
    return MarketContext(
        sector_position=position, stage_description=stage_desc,
        drive_type=drive_type, market_strength=market_strength,
        emotion_level=emotion_level, capital_flow=capital_flow,
        history_compare=history_compare, raw_data=raw_data,
    )


def record_sector_event(sector_name: str, event_type: str):
    _market_memory.record_event(sector_name, event_type)
