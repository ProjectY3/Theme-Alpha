"""Missing Opportunity Tracker — 漏报统计系统

每天收盘后列出当天市场真正值得交易的 Top10 机会，
然后统计 Theme Alpha 是否发现。

漏报原因分类：
- Confirm 过严：条件满足但未通过确认层
- 评分不足：发现但优先级<4
- 未进入监控池：标的不在监控范围
- 数据源缺失：无法获取行情或历史数据
- 规则缺失：Setup 类型不覆盖

核心 KPI：
- Opportunity Recall（真正机会召回率）≥ 80%
"""
from datetime import datetime
from typing import List, Dict, Optional
from dataclasses import dataclass
import json

from theme_alpha.database.db import query_stock_daily, get_connection


@dataclass
class MarketOpportunity:
    """市场真实机会"""
    code: str
    name: str
    opportunity_type: str  # 低吸、突破、龙回头

    # 机会特征
    trigger_time: str  # 触发时间
    trigger_price: float  # 触发价格
    reason: str  # 为什么是机会

    # 表现
    max_gain: float  # 最高涨幅
    close_gain: float  # 收盘涨幅

    # 是否被发现
    detected: bool = False
    detected_time: Optional[str] = None

    # 如果未发现，原因是什么
    missing_reason: Optional[str] = None


def identify_real_opportunities(date: str) -> List[MarketOpportunity]:
    """
    识别当天真正的交易机会（事后分析）

    标准：
    1. 最高涨幅 ≥ 5%
    2. 有明确的技术形态（低吸/突破/龙回头）
    3. 成交量配合

    Args:
        date: 日期 "YYYY-MM-DD"

    Returns:
        List[MarketOpportunity]
    """
    opportunities = []

    conn = get_connection()
    cursor = conn.cursor()

    # 查询当天涨幅 ≥ 5% 的股票
    cursor.execute("""
        SELECT code, name, open, close, high, low, volume, pre_close
        FROM daily_quotes
        WHERE date = ? AND (high - pre_close) / pre_close >= 0.05
        ORDER BY (high - pre_close) / pre_close DESC
        LIMIT 50
    """, (date,))

    candidates = cursor.fetchall()
    conn.close()

    for code, name, open_price, close, high, low, volume, pre_close in candidates:
        max_gain = (high / pre_close - 1) * 100
        close_gain = (close / pre_close - 1) * 100

        # 分析机会类型
        opportunity_type = None
        trigger_price = None
        reason = None

        # 获取历史数据
        df = query_stock_daily(code)
        if df.empty or len(df) < 20:
            continue

        df = df.sort_values("date").reset_index(drop=True)
        recent = df.tail(10).to_dict("records")
        today = recent[-1]

        # 检查是否是低吸机会
        if low < pre_close * 0.98 and close > pre_close:
            # 回踩后拉起
            opportunity_type = "低吸"
            trigger_price = low
            reason = f"回踩{low:.2f}后拉起，最高{max_gain:.1f}%"

        # 检查是否是突破机会
        elif open_price > pre_close * 1.02 or (open_price <= pre_close and close > pre_close * 1.03):
            # 高开或突破
            opportunity_type = "突破"
            trigger_price = pre_close * 1.02
            reason = f"突破{pre_close:.2f}，最高{max_gain:.1f}%"

        # 检查是否是龙回头
        # TODO: 需要更复杂的判断逻辑

        if opportunity_type:
            opportunities.append(MarketOpportunity(
                code=code,
                name=name,
                opportunity_type=opportunity_type,
                trigger_time=f"{date} 09:30:00",  # 简化，实际需要分钟数据
                trigger_price=trigger_price,
                reason=reason,
                max_gain=max_gain,
                close_gain=close_gain,
            ))

    # 按最高涨幅排序，取 Top 10
    opportunities.sort(key=lambda x: x.max_gain, reverse=True)
    return opportunities[:10]


def check_opportunity_detected(opportunity: MarketOpportunity, date: str) -> tuple[bool, Optional[str], Optional[str]]:
    """
    检查机会是否被 Theme Alpha 发现

    Returns:
        (detected: bool, detected_time: str, missing_reason: str)
    """
    conn = get_connection()
    cursor = conn.cursor()

    # 查询是否推送过该股票的 Setup
    cursor.execute("""
        SELECT push_time, setup_type, trigger_reason
        FROM setup_records
        WHERE push_date = ? AND code = ? AND result_status != 'pending'
        ORDER BY push_time
        LIMIT 1
    """, (date, opportunity.code))

    row = cursor.fetchone()
    conn.close()

    if row:
        push_time, setup_type, trigger_reason = row
        return True, push_time, None

    # 未发现，分析原因
    # TODO: 需要查询完整的 Setup 生成记录，包括未推送的

    # 检查是否在监控池
    from theme_alpha.engines.setup_bot import _load_watchlist
    watchlist = _load_watchlist()
    watchlist_codes = [s["code"] for s in watchlist]

    if opportunity.code not in watchlist_codes:
        return False, None, "未进入监控池"

    # 检查是否生成过 Setup（包括未推送的）
    # TODO: 需要从 setup_states 表查询

    return False, None, "规则缺失或 Confirm 过严"


def generate_missing_opportunity_report(date: str):
    """
    生成漏报统计报告

    Args:
        date: 日期 "YYYY-MM-DD"
    """
    print(f"\n{'='*120}")
    print(f"漏报统计报告 - Missing Opportunity Report")
    print(f"日期: {date}")
    print(f"{'='*120}\n")

    # 识别真实机会
    opportunities = identify_real_opportunities(date)

    if not opportunities:
        print("未发现明显交易机会（涨幅 ≥5% 的标的）")
        return

    print(f"【当天 Top 10 交易机会】\n")

    detected_count = 0

    for i, opp in enumerate(opportunities, 1):
        detected, detected_time, missing_reason = check_opportunity_detected(opp, date)
        opp.detected = detected
        opp.detected_time = detected_time
        opp.missing_reason = missing_reason

        if detected:
            detected_count += 1

        status = "✅ 已发现" if detected else f"❌ 漏报 ({missing_reason})"

        print(f"{i:2}. {opp.name}({opp.code}) {opp.opportunity_type}")
        print(f"    触发价格: {opp.trigger_price:.2f}")
        print(f"    最高涨幅: {opp.max_gain:+.2f}%")
        print(f"    收盘涨幅: {opp.close_gain:+.2f}%")
        print(f"    原因: {opp.reason}")
        print(f"    状态: {status}")
        if detected_time:
            print(f"    发现时间: {detected_time}")
        print()

    # 统计
    total = len(opportunities)
    recall = detected_count / total * 100 if total > 0 else 0

    print(f"{'='*120}")
    print(f"【统计】")
    print(f"  真实机会总数: {total}")
    print(f"  已发现: {detected_count}")
    print(f"  漏报: {total - detected_count}")
    print(f"  召回率: {recall:.1f}% (目标 ≥80%)")

    if recall >= 80:
        print(f"\n  ✅ 召回率达标")
    else:
        print(f"\n  ❌ 召回率不足")

    # 漏报原因分类
    missing_reasons = {}
    for opp in opportunities:
        if not opp.detected and opp.missing_reason:
            missing_reasons[opp.missing_reason] = missing_reasons.get(opp.missing_reason, 0) + 1

    if missing_reasons:
        print(f"\n【漏报原因】")
        for reason, count in sorted(missing_reasons.items(), key=lambda x: -x[1]):
            print(f"  {reason}: {count} 个")

    print(f"{'='*120}\n")

    # 保存报告
    report = {
        "date": date,
        "total_opportunities": total,
        "detected": detected_count,
        "missed": total - detected_count,
        "recall_rate": recall,
        "opportunities": [
            {
                "code": opp.code,
                "name": opp.name,
                "type": opp.opportunity_type,
                "max_gain": opp.max_gain,
                "detected": opp.detected,
                "missing_reason": opp.missing_reason,
            }
            for opp in opportunities
        ],
        "missing_reasons": missing_reasons,
    }

    report_file = f"logs/missing_opportunity_{date}.json"
    with open(report_file, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    return report


if __name__ == "__main__":
    from datetime import datetime
    today = datetime.now().strftime("%Y-%m-%d")
    generate_missing_opportunity_report(today)
