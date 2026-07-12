"""Setup Review Report — Setup复盘报告生成器

每天生成Setup表现报告：
1. 各类Setup的成功率、平均收益、盈亏比
2. 最佳/最差Setup案例
3. 失败原因分析
4. 优化建议

用于数据驱动的规则优化
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Optional

from theme_alpha.database.db import get_connection
from theme_alpha.engines.notification import notify


def generate_setup_review_report(date: Optional[str] = None) -> str:
    """
    生成Setup复盘报告

    Args:
        date: 日期 "YYYY-MM-DD"，默认为昨天

    Returns:
        报告文本
    """
    if date is None:
        date = datetime.now().strftime("%Y-%m-%d")

    conn = get_connection()
    cursor = conn.cursor()

    # 1. 统计（直接从 setup_records 计算，不再依赖 setup_daily_stats）
    cursor.execute("""
        SELECT setup_type, COUNT(*),
               SUM(CASE WHEN COALESCE(close_return,0) > 0 THEN 1 ELSE 0 END),
               SUM(CASE WHEN COALESCE(close_return,0) <= 0 THEN 1 ELSE 0 END),
               AVG(COALESCE(close_return,0)),
               AVG(COALESCE(mfe,0)),
               AVG(COALESCE(mae,0))
        FROM setup_records
        WHERE push_date = ?
        GROUP BY setup_type
    """, (date,))

    raw_stats = cursor.fetchall()

    # 2. 查询最佳Setup（按close_return排序，不限result_status）
    cursor.execute("""
        SELECT name, setup_type, close_return, trigger_reason
        FROM setup_records
        WHERE push_date = ? AND close_return IS NOT NULL
        ORDER BY close_return DESC
        LIMIT 3
    """, (date,))

    best_setups = cursor.fetchall()

    # 3. 查询最差Setup（不限result_status）
    cursor.execute("""
        SELECT name, setup_type, close_return, COALESCE(failure_reason, trigger_reason)
        FROM setup_records
        WHERE push_date = ? AND close_return IS NOT NULL
        ORDER BY close_return ASC
        LIMIT 3
    """, (date,))

    worst_setups = cursor.fetchall()

    # 4. 失败原因统计
    cursor.execute("""
        SELECT failure_reason, COUNT(*) as count
        FROM setup_records
        WHERE push_date = ? AND result_status = 'loss'
        GROUP BY failure_reason
        ORDER BY count DESC
    """, (date,))

    failure_reasons = cursor.fetchall()

    conn.close()

    # 5. 生成报告
    report = f"━━━━━━━━━━━━━━\n"
    report += f"📊 Setup复盘报告 ({date})\n\n"

    # 各类Setup表现
    if raw_stats:
        report += f"📈 Setup表现：\n"
        for row in raw_stats:
            setup_type, total, wins, losses, avg_ret, avg_mfe, avg_mae = row
            total = total or 0; wins = wins or 0; losses = losses or 0
            win_rate = wins / total if total > 0 else 0
            avg_ret = avg_ret or 0; avg_mfe = avg_mfe or 0; avg_mae = avg_mae or 0
            report += f"\n【{setup_type}】\n"
            report += f"  推送：{total}个\n"
            report += f"  胜率：{win_rate:.1%} ({wins}胜{losses}负)\n"
            report += f"  平均收益：{avg_ret:+.2f}%\n"
            report += f"  平均MFE：{avg_mfe:+.2f}%\n"
            report += f"  平均MAE：{avg_mae:+.2f}%\n"
        report += "\n"
    else:
        report += f"今日无Setup推送\n\n"

    # 最佳Setup
    if best_setups:
        report += f"🏆 最佳Setup：\n"
        for name, setup_type, ret, reason in best_setups:
            report += f"  • {name} {setup_type} +{ret:.2f}%\n"
            report += f"    {reason}\n"
        report += "\n"

    # 最差Setup
    if worst_setups:
        report += f"⚠️ 最差Setup：\n"
        for name, setup_type, ret, reason in worst_setups:
            report += f"  • {name} {setup_type} {ret:.2f}%\n"
            report += f"    失败原因：{reason or '未知'}\n"
        report += "\n"

    # 失败原因分析
    if failure_reasons:
        report += f"📉 失败原因分布：\n"
        for reason, count in failure_reasons:
            report += f"  • {reason or '未知'}：{count}次\n"
        report += "\n"

    # 优化建议
    report += f"💡 优化建议：\n"

    # 基于数据生成建议
    if raw_stats:
        for row in raw_stats:
            setup_type, total, wins, losses, avg_ret, avg_mfe, avg_mae = row
            total = total or 0; wins = wins or 0; losses = losses or 0
            win_rate = wins / total if total > 0 else 0
            if win_rate < 0.5:
                report += f"  • {setup_type}胜率偏低({win_rate:.1%})，建议提高优先级阈值\n"

    if not raw_stats:
        report += f"  • 今日无Setup推送，可能阈值过高\n"

    report += f"━━━━━━━━━━━━━━"

    return report


def generate_period_review_report(days: int = 7) -> str:
    """
    生成周期性复盘报告（例如7天）

    Args:
        days: 回溯天数

    Returns:
        报告文本
    """
    end_date = datetime.now()
    start_date = end_date - timedelta(days=days)

    conn = get_connection()
    cursor = conn.cursor()

    # 查询周期内统计
    cursor.execute("""
        SELECT setup_type,
               SUM(total_count) as total,
               SUM(win_count) as wins,
               SUM(loss_count) as losses,
               AVG(win_rate) as avg_win_rate,
               AVG(avg_return) as avg_return,
               AVG(profit_loss_ratio) as avg_pl_ratio
        FROM setup_daily_stats
        WHERE date >= ? AND date <= ?
        GROUP BY setup_type
    """, (start_date.strftime("%Y-%m-%d"), end_date.strftime("%Y-%m-%d")))

    stats = cursor.fetchall()

    conn.close()

    # 生成报告
    report = f"━━━━━━━━━━━━━━\n"
    report += f"📊 Setup周期复盘 (过去{days}天)\n\n"

    if stats:
        for setup_type, total, wins, losses, win_rate, avg_return, pl_ratio in stats:
            report += f"【{setup_type}】\n"
            report += f"  总推送：{total}个\n"
            report += f"  平均胜率：{win_rate:.1%}\n"
            report += f"  平均收益：{avg_return:.2f}%\n"
            report += f"  平均盈亏比：{pl_ratio:.2f}\n"
            report += f"\n"

        # 总体评价
        total_all = sum(s[1] for s in stats)
        wins_all = sum(s[2] for s in stats)
        overall_win_rate = wins_all / total_all if total_all > 0 else 0

        report += f"📈 总体表现：\n"
        report += f"  推送{total_all}个Setup，胜率{overall_win_rate:.1%}\n\n"

        # 最佳Setup类型
        best_type = max(stats, key=lambda x: x[4])  # 按胜率排序
        report += f"🏆 表现最佳：{best_type[0]} (胜率{best_type[4]:.1%})\n"

    else:
        report += f"过去{days}天无Setup推送\n"

    report += f"━━━━━━━━━━━━━━"

    return report


def push_daily_review_report(date: Optional[str] = None):
    """生成每日复盘报告，仅保存到日志，不推送给用户。"""
    report = generate_setup_review_report(date)
    from datetime import datetime
    today = datetime.now().strftime("%Y-%m-%d")
    with open(f"logs/internal_setup_review_{today}.txt", "w", encoding="utf-8") as f:
        f.write(report)
    print("[SetupReview] 复盘报告已保存到内部日志（未推送用户）")


def push_weekly_review_report():
    """生成周报，仅保存到日志，不推送给用户。"""
    report = generate_period_review_report(days=7)
    from datetime import datetime
    today = datetime.now().strftime("%Y-%m-%d")
    with open(f"logs/internal_weekly_review_{today}.txt", "w", encoding="utf-8") as f:
        f.write(report)
    print("[SetupReview] 周报已保存到内部日志（未推送用户）")


if __name__ == "__main__":
    # 测试
    print("每日复盘：")
    print(generate_setup_review_report())
    print("\n周期复盘：")
    print(generate_period_review_report(7))
