"""Market Emotion Indicator — 市场情绪指标模块

用于判断市场情绪水平：高亢/活跃/平稳/低迷/恐慌

指标包括：
1. 涨停/跌停家数
2. 连板高度（几连板）
3. 炸板率
4. 两市成交额
5. 换手率

这些指标会被Context Engine用于判断市场环境
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Optional
from datetime import datetime

import akshare as ak


# ═══════════════════════════════════════════════════════════════════
# 数据结构
# ═══════════════════════════════════════════════════════════════════

@dataclass
class EmotionIndicators:
    """市场情绪指标"""
    # 涨跌停数据
    limit_up_count: int           # 涨停家数
    limit_down_count: int         # 跌停家数

    # 连板数据
    max_consecutive_boards: int   # 最高连板数（如5连板）
    consecutive_2_count: int      # 2连板家数
    consecutive_3_count: int      # 3连板家数

    # 炸板率
    explode_rate: float           # 炸板率（0-1）

    # 成交数据
    total_volume: float           # 两市成交额（亿元）

    # 综合判断
    emotion_level: Literal["高亢", "活跃", "平稳", "低迷", "恐慌"]
    emotion_score: int            # 情绪分数（0-100）


# ═══════════════════════════════════════════════════════════════════
# 数据获取（需要实时数据源）
# ═══════════════════════════════════════════════════════════════════

def _fetch_limit_up_down_data() -> tuple[int, int, int]:
    """
    获取涨跌停数据

    Returns:
        (limit_up_count, limit_down_count, explode_count)
    """
    try:
        # 使用akshare获取涨停板数据
        # TODO: 这里需要实际的API接口
        # 目前返回模拟数据
        limit_up_count = 0
        limit_down_count = 0
        explode_count = 0

        # 尝试从东方财富获取
        # df = ak.stock_em_zt_pool_em(date=datetime.now().strftime("%Y%m%d"))
        # limit_up_count = len(df) if not df.empty else 0

        return limit_up_count, limit_down_count, explode_count

    except Exception as e:
        print(f"[EmotionIndicator] 获取涨跌停数据失败: {e}")
        return 0, 0, 0


def _fetch_consecutive_boards_data() -> tuple[int, int, int]:
    """
    获取连板数据

    Returns:
        (max_consecutive, count_2, count_3)
    """
    try:
        # TODO: 需要连板数据API
        # 目前返回模拟数据
        max_consecutive = 0
        count_2 = 0
        count_3 = 0

        return max_consecutive, count_2, count_3

    except Exception as e:
        print(f"[EmotionIndicator] 获取连板数据失败: {e}")
        return 0, 0, 0


def _fetch_market_volume() -> float:
    """
    获取两市成交额

    Returns:
        成交额（亿元）
    """
    try:
        # 使用akshare获取两市成交额
        df = ak.stock_zh_a_spot_em()
        if not df.empty:
            # 计算总成交额（元 → 亿元）
            total_volume = df["成交额"].sum() / 100000000
            return total_volume
        return 0

    except Exception as e:
        print(f"[EmotionIndicator] 获取成交额失败: {e}")
        return 0


# ═══════════════════════════════════════════════════════════════════
# 情绪判断逻辑
# ═══════════════════════════════════════════════════════════════════

def calculate_emotion_level(indicators: EmotionIndicators) -> tuple[str, int]:
    """
    计算情绪水平

    Args:
        indicators: 情绪指标

    Returns:
        (emotion_level, emotion_score)
    """
    score = 50  # 基础分50

    # 1. 涨停数加分
    if indicators.limit_up_count >= 50:
        score += 20
    elif indicators.limit_up_count >= 30:
        score += 10
    elif indicators.limit_up_count < 10:
        score -= 20

    # 2. 连板高度加分
    if indicators.max_consecutive_boards >= 5:
        score += 15
    elif indicators.max_consecutive_boards >= 3:
        score += 8

    # 3. 炸板率减分
    if indicators.explode_rate > 0.6:
        score -= 25  # 恐慌
    elif indicators.explode_rate > 0.4:
        score -= 10

    # 4. 成交额
    if indicators.total_volume >= 12000:  # 1.2万亿
        score += 15
    elif indicators.total_volume >= 9000:  # 9000亿
        score += 8
    elif indicators.total_volume < 6000:  # 6000亿
        score -= 15

    # 5. 跌停数减分
    if indicators.limit_down_count >= 20:
        score -= 20

    # 限制分数范围
    score = max(0, min(100, score))

    # 判断情绪等级
    if score >= 80:
        emotion_level = "高亢"
    elif score >= 65:
        emotion_level = "活跃"
    elif score >= 40:
        emotion_level = "平稳"
    elif score >= 25:
        emotion_level = "低迷"
    else:
        emotion_level = "恐慌"

    return emotion_level, score


# ═══════════════════════════════════════════════════════════════════
# 主函数
# ═══════════════════════════════════════════════════════════════════

def get_market_emotion() -> EmotionIndicators:
    """
    获取市场情绪指标（主入口）

    Returns:
        EmotionIndicators
    """
    # 1. 获取各项数据
    limit_up, limit_down, explode_count = _fetch_limit_up_down_data()
    max_consecutive, count_2, count_3 = _fetch_consecutive_boards_data()
    total_volume = _fetch_market_volume()

    # 2. 计算炸板率
    explode_rate = 0
    if limit_up > 0:
        explode_rate = explode_count / (limit_up + explode_count)

    # 3. 构建指标对象
    indicators = EmotionIndicators(
        limit_up_count=limit_up,
        limit_down_count=limit_down,
        max_consecutive_boards=max_consecutive,
        consecutive_2_count=count_2,
        consecutive_3_count=count_3,
        explode_rate=explode_rate,
        total_volume=total_volume,
        emotion_level="平稳",  # 临时
        emotion_score=50,      # 临时
    )

    # 4. 计算情绪等级
    emotion_level, emotion_score = calculate_emotion_level(indicators)
    indicators.emotion_level = emotion_level
    indicators.emotion_score = emotion_score

    return indicators


# ═══════════════════════════════════════════════════════════════════
# 测试
# ═══════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    indicators = get_market_emotion()

    print("=" * 50)
    print("市场情绪指标:")
    print(f"涨停: {indicators.limit_up_count} 只")
    print(f"跌停: {indicators.limit_down_count} 只")
    print(f"最高连板: {indicators.max_consecutive_boards} 连板")
    print(f"炸板率: {indicators.explode_rate:.1%}")
    print(f"两市成交额: {indicators.total_volume:.0f} 亿")
    print(f"\n情绪等级: {indicators.emotion_level}")
    print(f"情绪分数: {indicators.emotion_score}/100")
    print("=" * 50)
