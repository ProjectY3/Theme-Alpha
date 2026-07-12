"""Product Validation System — 产品验证系统

从工程验证进入产品验证阶段：
- 不再以"代码是否正确"作为标准
- 以"推送是否值得付费用户阅读"作为唯一标准

对每条推送进行评估：
- 推送后涨跌幅（30分钟、60分钟、收盘）
- 最高浮盈、最大回撤
- 是否达到止损、是否达到预期
- 最终评级（A/B/C/D）

评级标准：
- A：付费用户会立即打开行情，具有明确交易价值
- B：有一定参考价值，但不能直接形成交易决策
- C：只是描述市场，没有新增认知
- D：属于噪音，删除也不影响产品价值

核心 KPI：
- Opportunity Recall（真正机会召回率）≥ 80%
- Noise Rate（垃圾推送率）≤ 20%
"""
from datetime import datetime, timedelta
from typing import Optional, Literal
from dataclasses import dataclass
import json

from theme_alpha.database.db import get_connection, query_stock_minute


@dataclass
class SetupPerformance:
    """Setup 表现评估"""
    # 基本信息
    setup_id: str
    push_time: str
    code: str
    name: str
    setup_type: str
    push_price: float
    trigger_reason: str

    # 价格表现
    return_30min: Optional[float] = None  # 30分钟涨跌幅
    return_60min: Optional[float] = None  # 60分钟涨跌幅
    return_close: Optional[float] = None  # 收盘涨跌幅

    # 风险收益
    max_profit: Optional[float] = None  # 最高浮盈
    max_drawdown: Optional[float] = None  # 最大回撤

    # 目标达成
    hit_stop_loss: bool = False  # 是否触发止损
    hit_target: bool = False  # 是否达到预期（>5%）

    # 产品评级
    grade: Optional[Literal["A", "B", "C", "D"]] = None
    grade_reason: str = ""
    should_push: bool = True  # 是否应该推送（事后评估）


def calculate_setup_performance(setup_id: str, push_time: str, code: str, push_price: float, stop_loss_price: float) -> SetupPerformance:
    """
    计算 Setup 表现

    Args:
        setup_id: Setup ID
        push_time: 推送时间 "YYYY-MM-DD HH:MM:SS"
        code: 股票代码
        push_price: 推送价格
        stop_loss_price: 止损价格

    Returns:
        SetupPerformance
    """
    push_dt = datetime.strptime(push_time, "%Y-%m-%d %H:%M:%S")
    date = push_dt.strftime("%Y-%m-%d")

    # 获取分钟数据
    df = query_stock_minute(code, date)

    if df.empty:
        return SetupPerformance(
            setup_id=setup_id,
            push_time=push_time,
            code=code,
            name="",
            setup_type="",
            push_price=push_price,
            trigger_reason="",
            grade="D",
            grade_reason="无分钟数据",
        )

    # 找到推送时间后的数据
    df = df[df["time"] >= push_time].copy()

    if df.empty:
        return SetupPerformance(
            setup_id=setup_id,
            push_time=push_time,
            code=code,
            name="",
            setup_type="",
            push_price=push_price,
            trigger_reason="",
            grade="D",
            grade_reason="推送时间之后无数据",
        )

    # 计算涨跌幅
    df["return"] = (df["close"] / push_price - 1) * 100

    # 30分钟、60分钟涨跌幅
    time_30 = push_dt + timedelta(minutes=30)
    time_60 = push_dt + timedelta(minutes=60)

    return_30min = None
    return_60min = None

    df_30 = df[df["time"] <= time_30.strftime("%Y-%m-%d %H:%M:%S")]
    if not df_30.empty:
        return_30min = df_30.iloc[-1]["return"]

    df_60 = df[df["time"] <= time_60.strftime("%Y-%m-%d %H:%M:%S")]
    if not df_60.empty:
        return_60min = df_60.iloc[-1]["return"]

    # 收盘涨跌幅
    return_close = df.iloc[-1]["return"]

    # 最高浮盈、最大回撤
    max_profit = df["return"].max()
    max_drawdown = df["return"].min()

    # 是否触发止损
    hit_stop_loss = False
    if stop_loss_price:
        hit_stop_loss = df["low"].min() <= stop_loss_price

    # 是否达到目标
    hit_target = max_profit >= 5

    return SetupPerformance(
        setup_id=setup_id,
        push_time=push_time,
        code=code,
        name="",
        setup_type="",
        push_price=push_price,
        trigger_reason="",
        return_30min=return_30min,
        return_60min=return_60min,
        return_close=return_close,
        max_profit=max_profit,
        max_drawdown=max_drawdown,
        hit_stop_loss=hit_stop_loss,
        hit_target=hit_target,
    )


def grade_setup_performance(perf: SetupPerformance) -> tuple[str, str, bool]:
    """
    评级 Setup 表现

    Returns:
        (grade: A/B/C/D, reason: str, should_push: bool)
    """
    # A级：明确交易价值
    if perf.hit_target and not perf.hit_stop_loss:
        # 达到目标且未止损
        return "A", "达到预期目标且未止损", True

    if perf.max_profit and perf.max_profit >= 3 and perf.return_close and perf.return_close >= 2:
        # 最高浮盈≥3%，收盘仍有≥2%
        return "A", "浮盈明显且收盘保持", True

    # B级：有参考价值
    if perf.return_close and perf.return_close >= 1:
        # 收盘微涨
        return "B", "小幅盈利，有一定参考价值", True

    if perf.max_profit and perf.max_profit >= 2 and not perf.hit_stop_loss:
        # 有2%浮盈且未止损
        return "B", "有盈利机会但未把握", True

    # C级：没有新增认知
    if perf.hit_stop_loss:
        # 触发止损
        return "C", "触发止损，Setup失败", False

    if perf.return_close and -2 < perf.return_close < 1:
        # 小幅波动
        return "C", "价格波动不大，无明显机会", False

    # D级：噪音
    if perf.max_drawdown and perf.max_drawdown < -3:
        # 大幅回撤
        return "D", "大幅回撤，Setup质量差", False

    return "C", "未分类", False


def generate_product_validation_report(date: str):
    """
    生成产品验证报告

    Args:
        date: 日期 "YYYY-MM-DD"
    """
    conn = get_connection()
    cursor = conn.cursor()

    # 查询当天推送的 Setup
    cursor.execute("""
        SELECT setup_id, push_time, code, name, setup_type,
               push_price, stop_loss_price, trigger_reason
        FROM setup_records
        WHERE push_date = ? AND result_status = 'pending'
        ORDER BY push_time
    """, (date,))

    pushes = cursor.fetchall()
    conn.close()

    if not pushes:
        print(f"\n[ProductValidation] {date} 无推送记录")
        return

    print(f"\n{'='*120}")
    print(f"产品验证报告 - Product Validation Report")
    print(f"日期: {date}")
    print(f"{'='*120}\n")

    performances = []

    for setup_id, push_time, code, name, setup_type, push_price, stop_loss_price, trigger_reason in pushes:
        # 计算表现
        perf = calculate_setup_performance(setup_id, push_time, code, push_price, stop_loss_price)
        perf.name = name
        perf.setup_type = setup_type
        perf.trigger_reason = trigger_reason

        # 评级
        grade, reason, should_push = grade_setup_performance(perf)
        perf.grade = grade
        perf.grade_reason = reason
        perf.should_push = should_push

        performances.append(perf)

        # 打印
        print(f"[{perf.push_time}] {perf.name}({perf.code}) {perf.setup_type}")
        print(f"  推送价格: {perf.push_price:.2f}")
        print(f"  触发原因: {perf.trigger_reason}")
        print(f"  30分钟: {perf.return_30min:+.2f}%" if perf.return_30min else "  30分钟: N/A")
        print(f"  60分钟: {perf.return_60min:+.2f}%" if perf.return_60min else "  60分钟: N/A")
        print(f"  收盘: {perf.return_close:+.2f}%" if perf.return_close else "  收盘: N/A")
        print(f"  最高浮盈: {perf.max_profit:+.2f}%" if perf.max_profit else "  最高浮盈: N/A")
        print(f"  最大回撤: {perf.max_drawdown:+.2f}%" if perf.max_drawdown else "  最大回撤: N/A")
        print(f"  触发止损: {'是' if perf.hit_stop_loss else '否'}")
        print(f"  达到目标: {'是' if perf.hit_target else '否'}")
        print(f"  评级: {perf.grade} - {perf.grade_reason}")
        print(f"  是否应该推送: {'是' if perf.should_push else '否'}")
        print()

    # 统计
    total = len(performances)
    grade_stats = {"A": 0, "B": 0, "C": 0, "D": 0}
    should_not_push = 0

    for perf in performances:
        if perf.grade:
            grade_stats[perf.grade] += 1
        if not perf.should_push:
            should_not_push += 1

    print(f"{'='*120}")
    print(f"【统计】")
    print(f"  总推送数: {total}")
    print(f"  A级: {grade_stats['A']} ({grade_stats['A']/total*100:.1f}%)")
    print(f"  B级: {grade_stats['B']} ({grade_stats['B']/total*100:.1f}%)")
    print(f"  C级: {grade_stats['C']} ({grade_stats['C']/total*100:.1f}%)")
    print(f"  D级: {grade_stats['D']} ({grade_stats['D']/total*100:.1f}%)")
    print(f"  不应推送: {should_not_push} ({should_not_push/total*100:.1f}%)")

    # 核心 KPI
    noise_rate = (grade_stats['C'] + grade_stats['D']) / total * 100 if total > 0 else 0
    quality_rate = (grade_stats['A'] + grade_stats['B']) / total * 100 if total > 0 else 0

    print(f"\n【核心 KPI】")
    print(f"  质量推送率 (A+B): {quality_rate:.1f}% (目标 ≥80%)")
    print(f"  垃圾推送率 (C+D): {noise_rate:.1f}% (目标 ≤20%)")

    if quality_rate >= 80 and noise_rate <= 20:
        print(f"\n  ✅ 产品验收通过")
    else:
        print(f"\n  ❌ 产品验收失败")
        if quality_rate < 80:
            print(f"     - 质量推送率不足 ({quality_rate:.1f}% < 80%)")
        if noise_rate > 20:
            print(f"     - 垃圾推送率过高 ({noise_rate:.1f}% > 20%)")

    print(f"{'='*120}\n")

    # 保存报告
    report = {
        "date": date,
        "total_pushes": total,
        "grade_stats": grade_stats,
        "should_not_push": should_not_push,
        "quality_rate": quality_rate,
        "noise_rate": noise_rate,
        "performances": [
            {
                "push_time": p.push_time,
                "code": p.code,
                "name": p.name,
                "setup_type": p.setup_type,
                "grade": p.grade,
                "should_push": p.should_push,
                "return_close": p.return_close,
            }
            for p in performances
        ]
    }

    report_file = f"logs/product_validation_{date}.json"
    with open(report_file, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    return report


if __name__ == "__main__":
    from datetime import datetime
    today = datetime.now().strftime("%Y-%m-%d")
    generate_product_validation_report(today)
