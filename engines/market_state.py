"""Market State Analysis — 市场状态分析模块

Level 1: 市场状态（最高层）
- 指数情绪评分
- 成交额变化
- 板块轮动分析
- 市场节奏判断

这是推送的最高层级，告诉用户"市场整体在发生什么"
"""
from datetime import datetime
from typing import Optional
from collections import Counter

import akshare as ak


def _get_index_score() -> tuple[int, str]:
    """
    获取指数情绪评分

    Returns:
        (score, description)
        score: 1-5星
    """
    try:
        # 拉取主要指数实时数据
        index_rt = ak.stock_zh_index_spot_em()

        # 上证指数
        sz = index_rt[index_rt['代码'] == '000001']
        # 创业板指
        cy = index_rt[index_rt['代码'] == '399006']
        # 科创50
        kc = index_rt[index_rt['代码'] == '000688']

        if sz.empty:
            return 3, "数据缺失"

        sz_pct = float(sz['涨跌幅'].iloc[0])
        cy_pct = float(cy['涨跌幅'].iloc[0]) if not cy.empty else 0
        kc_pct = float(kc['涨跌幅'].iloc[0]) if not kc.empty else 0

        # 评分逻辑
        avg_pct = (sz_pct + cy_pct + kc_pct) / 3

        if avg_pct > 1.5:
            score = 5
            desc = "市场强势"
        elif avg_pct > 0.5:
            score = 4
            desc = "市场偏强"
        elif avg_pct > -0.5:
            score = 3
            desc = "震荡整理"
        elif avg_pct > -1.5:
            score = 2
            desc = "市场偏弱"
        else:
            score = 1
            desc = "市场弱势"

        return score, desc

    except Exception as e:
        print(f"[MarketState] 获取指数数据失败: {e}")
        return 3, "数据异常"


def _get_volume_change() -> tuple[float, str]:
    """
    获取成交额变化

    Returns:
        (change_pct, description)
    """
    try:
        # 这里需要从数据库或API获取今日成交额 vs 昨日同期
        # 简化处理：返回模拟数据
        # TODO: 接入真实数据源
        return 0, "暂无数据"
    except Exception as e:
        print(f"[MarketState] 获取成交额失败: {e}")
        return 0, "数据异常"


def _analyze_sector_rotation(sector_stats: dict) -> list[str]:
    """
    分析板块轮动

    Args:
        sector_stats: {sector_name: {"up_count": N, "total": M, "leaders": [...]}}

    Returns:
        板块轮动描述列表
    """
    rotation_summary = []

    for sector, stats in sector_stats.items():
        up_ratio = stats["up_count"] / stats["total"] if stats["total"] > 0 else 0

        if up_ratio >= 0.7:
            rotation_summary.append(f"{sector}继续加强")
        elif up_ratio >= 0.5:
            rotation_summary.append(f"{sector}开始轮动")
        elif up_ratio <= 0.3:
            rotation_summary.append(f"{sector}退潮")

    return rotation_summary[:5]  # 最多5个


def analyze_market_state(sector_stats: dict) -> dict:
    """
    分析市场状态

    Args:
        sector_stats: 板块统计数据

    Returns:
        {
            "score": 1-5,
            "index_desc": str,
            "volume_change": float,
            "rotation": [str],
            "summary": str,
            "allow_long": bool
        }
    """
    # 1. 指数情绪
    score, index_desc = _get_index_score()

    # 2. 成交额变化
    vol_change, vol_desc = _get_volume_change()

    # 3. 板块轮动
    rotation = _analyze_sector_rotation(sector_stats)

    # 4. 综合判断
    allow_long = score >= 3 and len([r for r in rotation if "加强" in r or "轮动" in r]) >= 2

    summary = f"指数{index_desc}，"
    if rotation:
        summary += "、".join(rotation[:3])
    else:
        summary += "板块分化"

    if allow_long:
        summary += "。市场允许继续做多"
    else:
        summary += "。建议观望为主"

    return {
        "score": score,
        "index_desc": index_desc,
        "volume_change": vol_change,
        "rotation": rotation,
        "summary": summary,
        "allow_long": allow_long,
    }


def format_market_state_message(state: dict) -> str:
    """
    格式化市场状态推送消息

    Returns:
        推送文本
    """
    now = datetime.now().strftime("%H:%M")
    stars = "★" * state["score"] + "☆" * (5 - state["score"])

    msg = f"━━━━━━━━━━━━━━\n"
    msg += f"📊 市场状态 ({now})\n\n"
    msg += f"指数情绪：{stars}\n"
    msg += f"{state['index_desc']}\n\n"

    if state.get("volume_change"):
        msg += f"成交额：较昨日同期 {state['volume_change']:+.0f}%\n\n"

    if state["rotation"]:
        msg += f"板块轮动：\n"
        for r in state["rotation"]:
            msg += f"• {r}\n"
        msg += "\n"

    msg += f"💡 {state['summary']}\n"
    msg += f"━━━━━━━━━━━━━━"

    return msg


if __name__ == "__main__":
    # 测试
    test_stats = {
        "AI": {"up_count": 8, "total": 10, "leaders": []},
        "机器人": {"up_count": 6, "total": 9, "leaders": []},
        "消费电子": {"up_count": 3, "total": 8, "leaders": []},
    }
    state = analyze_market_state(test_stats)
    print(format_market_state_message(state))
