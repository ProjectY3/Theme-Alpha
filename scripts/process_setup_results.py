#!/usr/bin/env python3
"""
Setup Post-Market Processor — Setup盘后处理器

每天收盘后自动执行：
1. 计算当天所有Setup的结果（MFE、MAE、收盘收益）
2. 生成每日统计
3. 生成并推送复盘报告
"""
import sys
from datetime import datetime, timedelta

from theme_alpha.engines.setup_tracker import (
    init_setup_tracker_tables,
    calculate_setup_results,
    calculate_daily_stats,
)
from theme_alpha.engines.setup_review import push_daily_review_report


def process_setup_results(date: str = None):
    """
    处理Setup结果

    Args:
        date: 日期 "YYYY-MM-DD"，默认为今天
    """
    if date is None:
        date = datetime.now().strftime("%Y-%m-%d")

    print(f"[PostMarket] 开始处理 {date} 的Setup结果...")

    # 1. 计算Setup结果
    print("[PostMarket] 计算Setup结果...")
    calculate_setup_results(date)

    # 2. 生成每日统计
    print("[PostMarket] 生成每日统计...")
    calculate_daily_stats(date)

    # 3. 推送复盘报告
    print("[PostMarket] 推送复盘报告...")
    push_daily_review_report(date)

    print(f"[PostMarket] 处理完成")


def main():
    # 初始化数据库表
    init_setup_tracker_tables()

    if len(sys.argv) > 1:
        # 指定日期
        date = sys.argv[1]
        process_setup_results(date)
    else:
        # 默认今天
        process_setup_results()


if __name__ == "__main__":
    main()
