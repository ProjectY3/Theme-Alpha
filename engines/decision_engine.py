"""Decision Engine — 决策引擎

核心职责：基于Context和Evidence，输出统一的交易决策

不再是Score累加，而是Evidence-Based决策：
- 收集所有支持/反对证据
- AI综合权衡
- 输出明确决策（可信度/风险/仓位/失效条件）

决策输出：
1. 可信度（1-5星）
2. 风险等级（低/中/高）
3. 是否参与
4. 建议仓位（0-100%）
5. 预计持续时间
6. 失效条件
7. 观察变量
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Optional
from enum import Enum

from theme_alpha.engines.context_engine import MarketContext


# ═══════════════════════════════════════════════════════════════════
# 数据结构定义
# ═══════════════════════════════════════════════════════════════════

class EvidenceType(Enum):
    """证据类型"""
    # 技术面
    BREAK_HIGH_VOL_TOP = "突破高量实顶"
    DRAGON_RETURN = "龙回头形态"
    BREAK_YESTERDAY_HIGH = "突破昨日高点"
    NEAR_SUPPORT = "回踩支撑企稳"
    CONSOLIDATION_BREAKOUT = "红绿交织窄幅突破"

    # 板块面
    SECTOR_RESONANCE = "板块共振"
    LEADER_STRONG = "龙头强势"
    FIRST_BREAKOUT = "首次启动"

    # 资金面
    CAPITAL_INFLOW = "主力资金流入"
    NORTH_INFLOW = "北向资金流入"

    # 消息面
    NEWS_CATALYST = "消息催化"
    POLICY_SUPPORT = "政策利好"

    # 市场面
    MARKET_STRONG = "大盘强势"
    EMOTION_HIGH = "市场情绪高涨"

    # 风险因素
    LADDER_VOLUME_RISK = "梯量上涨风险"
    HIGH_POSITION = "高位运行"
    REPEATED_BREAKOUT = "反复突破"
    BREAK_SUPPORT = "跌破支撑"
    FAKE_BREAKOUT = "假突破"
    MARKET_WEAK = "大盘弱势"
    DIVERGENCE = "板块分歧"


@dataclass
class Evidence:
    """证据"""
    type: EvidenceType
    weight: float  # 权重（0-1）
    description: str  # 具体描述


@dataclass
class Decision:
    """交易决策"""
    # 核心决策
    credibility: int  # 可信度（1-5星）
    risk_level: Literal["低", "中", "高"]
    should_participate: bool  # 是否参与
    position_ratio: float  # 建议仓位（0-1）

    # 时间预期
    expected_duration: str  # "1-2天" / "2-3天"

    # 失效条件
    invalidation_conditions: list[str]

    # 观察变量
    watch_variables: list[str]

    # 证据链
    support_evidence: list[Evidence]  # 支持证据
    against_evidence: list[Evidence]  # 反对证据

    # 决策理由（AI生成）
    reasoning: str


# ═══════════════════════════════════════════════════════════════════
# 证据收集
# ═══════════════════════════════════════════════════════════════════

def collect_evidence(
    context: MarketContext,
    signals: list[dict],
    sector_stats: dict
) -> tuple[list[Evidence], list[Evidence]]:
    """
    收集支持和反对证据

    Args:
        context: 市场上下文
        signals: 量价信号列表
        sector_stats: 板块统计数据

    Returns:
        (support_evidence, against_evidence)
    """
    support = []
    against = []

    # 1. 技术面证据（来自signals）
    for sig in signals:
        sig_type = sig.get("type")

        if sig_type == "BREAK_HIGH_VOL_TOP":
            support.append(Evidence(
                type=EvidenceType.BREAK_HIGH_VOL_TOP,
                weight=0.8,
                description=sig.get("reason", "突破高量实顶")
            ))
        elif sig_type == "DRAGON_RETURN":
            support.append(Evidence(
                type=EvidenceType.DRAGON_RETURN,
                weight=0.9,
                description="龙回头形态触发"
            ))
        elif sig_type == "CONSOLIDATION_BREAKOUT":
            support.append(Evidence(
                type=EvidenceType.CONSOLIDATION_BREAKOUT,
                weight=0.75,
                description=sig.get("reason", "红绿交织窄幅突破")
            ))
        elif sig_type == "BREAK_YESTERDAY_HIGH":
            support.append(Evidence(
                type=EvidenceType.BREAK_YESTERDAY_HIGH,
                weight=0.6,
                description=sig.get("reason", "突破昨日高点")
            ))
        elif sig_type == "LADDER_VOLUME_RISK":
            against.append(Evidence(
                type=EvidenceType.LADDER_VOLUME_RISK,
                weight=0.7,
                description="连续3日放量上涨"
            ))
        elif sig_type == "BREAK_SUPPORT":
            against.append(Evidence(
                type=EvidenceType.BREAK_SUPPORT,
                weight=0.9,
                description=sig.get("reason", "跌破关键支撑")
            ))

    # 2. 板块面证据
    up_ratio = sector_stats.get("up_ratio", 0)
    if up_ratio >= 0.8:
        support.append(Evidence(
            type=EvidenceType.SECTOR_RESONANCE,
            weight=0.85,
            description=f"板块共振（{up_ratio:.0%}上涨）"
        ))
    elif up_ratio < 0.4:
        against.append(Evidence(
            type=EvidenceType.DIVERGENCE,
            weight=0.7,
            description=f"板块分歧（仅{up_ratio:.0%}上涨）"
        ))

    # 3. 市场环境证据
    if context.market_strength in ["强势", "偏强"]:
        support.append(Evidence(
            type=EvidenceType.MARKET_STRONG,
            weight=0.6,
            description=f"大盘{context.market_strength}"
        ))
    elif context.market_strength in ["偏弱", "弱势"]:
        against.append(Evidence(
            type=EvidenceType.MARKET_WEAK,
            weight=0.7,
            description=f"大盘{context.market_strength}"
        ))

    # 4. 情绪环境证据
    if context.emotion_level in ["高亢", "活跃"]:
        support.append(Evidence(
            type=EvidenceType.EMOTION_HIGH,
            weight=0.5,
            description=f"市场情绪{context.emotion_level}"
        ))

    # 5. 历史对比证据
    if context.history_compare.is_first_time:
        support.append(Evidence(
            type=EvidenceType.FIRST_BREAKOUT,
            weight=0.7,
            description="首次启动"
        ))
    elif context.history_compare.breakout_count_20d >= 5:
        against.append(Evidence(
            type=EvidenceType.REPEATED_BREAKOUT,
            weight=0.6,
            description=f"过去20天已第{context.history_compare.breakout_count_20d}次启动"
        ))

    # 6. 位置证据
    if context.sector_position == "高位":
        against.append(Evidence(
            type=EvidenceType.HIGH_POSITION,
            weight=0.5,
            description="板块高位运行"
        ))

    return support, against


# ═══════════════════════════════════════════════════════════════════
# 决策逻辑
# ═══════════════════════════════════════════════════════════════════

def make_decision(
    context: MarketContext,
    support_evidence: list[Evidence],
    against_evidence: list[Evidence]
) -> Decision:
    """
    基于证据链生成决策

    不是简单累加分数，而是综合权衡：
    - 关键证据的存在性
    - 证据之间的相互关系
    - 历史成功率
    - 风险收益比
    """
    # 1. 计算加权得分（用于辅助判断，不是唯一依据）
    support_score = sum(e.weight for e in support_evidence)
    against_score = sum(e.weight for e in against_evidence)
    net_score = support_score - against_score

    # 2. 检查关键证据
    has_strong_support = any(e.weight >= 0.8 for e in support_evidence)
    has_strong_against = any(e.weight >= 0.8 for e in against_evidence)

    # 3. 历史成功率
    success_rate = context.history_compare.success_rate

    # 4. 综合判断可信度（1-5星）
    if net_score > 2 and has_strong_support and not has_strong_against:
        credibility = 5
    elif net_score > 1 and has_strong_support:
        credibility = 4
    elif net_score > 0:
        credibility = 3
    elif net_score > -1:
        credibility = 2
    else:
        credibility = 1

    # 历史成功率修正
    if success_rate < 0.3:
        credibility = max(1, credibility - 1)
    elif success_rate > 0.7:
        credibility = min(5, credibility + 1)

    # 5. 风险等级
    if context.sector_position == "高位" or has_strong_against:
        risk_level = "高"
    elif context.sector_position == "主升" and net_score > 0:
        risk_level = "中"
    else:
        risk_level = "低" if context.sector_position == "低位" else "中"

    # 6. 是否参与
    should_participate = credibility >= 3 and not has_strong_against

    # 7. 建议仓位
    if not should_participate:
        position_ratio = 0
    elif credibility == 5 and risk_level == "低":
        position_ratio = 0.5  # 最多50%
    elif credibility >= 4:
        position_ratio = 0.3
    else:
        position_ratio = 0.1  # 试探性仓位

    # 8. 预计持续时间
    avg_duration = context.history_compare.avg_duration
    if avg_duration > 3:
        expected_duration = "2-3天"
    elif avg_duration > 1.5:
        expected_duration = "1-2天"
    else:
        expected_duration = "当日"

    # 9. 失效条件
    invalidation_conditions = []
    if context.sector_position in ["主升", "高位"]:
        invalidation_conditions.append("跌破今日VWAP")
    invalidation_conditions.append("板块上涨家数<60%")
    invalidation_conditions.append("成交额明显衰减")
    if context.market_strength in ["偏弱", "弱势"]:
        invalidation_conditions.append("大盘转弱")

    # 10. 观察变量
    watch_variables = [
        "龙头是否能站稳突破位",
        "板块是否出现分歧",
    ]
    if context.drive_type == "消息驱动":
        watch_variables.append("消息是否持续发酵")

    # 11. 生成决策理由
    reasoning = _generate_reasoning(
        context, credibility, risk_level,
        support_evidence, against_evidence, should_participate
    )

    return Decision(
        credibility=credibility,
        risk_level=risk_level,
        should_participate=should_participate,
        position_ratio=position_ratio,
        expected_duration=expected_duration,
        invalidation_conditions=invalidation_conditions,
        watch_variables=watch_variables,
        support_evidence=support_evidence,
        against_evidence=against_evidence,
        reasoning=reasoning,
    )


def _generate_reasoning(
    context: MarketContext,
    credibility: int,
    risk_level: str,
    support: list[Evidence],
    against: list[Evidence],
    should_participate: bool
) -> str:
    """生成决策理由"""
    reasoning = f"板块处于{context.sector_position}，{context.stage_description}。"

    if support:
        reasoning += f"支持因素包括{len(support)}项，其中"
        key_support = [e.description for e in support if e.weight >= 0.7]
        reasoning += "、".join(key_support[:2]) + "。"

    if against:
        reasoning += f"风险因素包括{len(against)}项，其中"
        key_against = [e.description for e in against if e.weight >= 0.7]
        reasoning += "、".join(key_against[:2]) + "。"

    if context.history_compare.success_rate > 0:
        reasoning += f"历史成功率{context.history_compare.success_rate:.0%}。"

    if should_participate:
        reasoning += f"综合判断可信度{credibility}星，风险{risk_level}，建议参与。"
    else:
        reasoning += f"综合判断可信度{credibility}星，风险{risk_level}，建议观望。"

    return reasoning


# ═══════════════════════════════════════════════════════════════════
# 主入口
# ═══════════════════════════════════════════════════════════════════

def generate_decision(
    context: MarketContext,
    signals: list[dict],
    sector_stats: dict
) -> Decision:
    """
    生成交易决策（主入口）

    Args:
        context: 市场上下文
        signals: 量价信号列表
        sector_stats: 板块统计数据 {"up_ratio": 0.8, ...}

    Returns:
        Decision
    """
    # 1. 收集证据
    support_evidence, against_evidence = collect_evidence(
        context, signals, sector_stats
    )

    # 2. 生成决策
    decision = make_decision(context, support_evidence, against_evidence)

    return decision


# ═══════════════════════════════════════════════════════════════════
# 测试与调试
# ═══════════════════════════════════════════════════════════════════

if __name__ == "__main__":
    from theme_alpha.engines.context_engine import MarketContext, HistoryCompare

    # 模拟Context
    test_context = MarketContext(
        sector_position="主升",
        stage_description="主升第3天",
        drive_type="技术突破",
        market_strength="偏强",
        emotion_level="活跃",
        capital_flow="净流入",
        history_compare=HistoryCompare(
            days_since_last_breakout=15,
            breakout_count_20d=2,
            avg_duration=2.5,
            success_rate=0.6,
            is_first_time=False,
        ),
        raw_data={},
    )

    # 模拟信号
    test_signals = [
        {"type": "BREAK_HIGH_VOL_TOP", "reason": "突破高量实顶123.45"},
        {"type": "DRAGON_RETURN", "reason": "龙回头形态"},
        {"type": "LADDER_VOLUME_RISK", "reason": "梯量上涨"},
    ]

    # 模拟板块统计
    test_stats = {"up_ratio": 0.8}

    # 生成决策
    decision = generate_decision(test_context, test_signals, test_stats)

    print("=" * 50)
    print("Decision:")
    print(f"可信度: {'★' * decision.credibility}{'☆' * (5 - decision.credibility)}")
    print(f"风险等级: {decision.risk_level}")
    print(f"是否参与: {'是' if decision.should_participate else '否'}")
    print(f"建议仓位: {decision.position_ratio:.0%}")
    print(f"预计持续: {decision.expected_duration}")
    print(f"\n失效条件:")
    for cond in decision.invalidation_conditions:
        print(f"  • {cond}")
    print(f"\n观察变量:")
    for var in decision.watch_variables:
        print(f"  • {var}")
    print(f"\n支持证据 ({len(decision.support_evidence)}):")
    for e in decision.support_evidence:
        print(f"  ✓ {e.description} (权重{e.weight})")
    print(f"\n反对证据 ({len(decision.against_evidence)}):")
    for e in decision.against_evidence:
        print(f"  ✗ {e.description} (权重{e.weight})")
    print(f"\n决策理由:")
    print(f"  {decision.reasoning}")
    print("=" * 50)
