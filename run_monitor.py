#!/usr/bin/env python3
"""
Theme Alpha 主启动脚本

提供运行模式：
  python run_monitor.py pre        # 盘前展望
  python run_monitor.py intraday   # 盘中监控（常驻循环）
  python run_monitor.py once       # 盘中单次扫描（供 cron 使用）
  python run_monitor.py post       # 盘后复盘
  python run_monitor.py reset      # 每日重置
"""
import sys
import time
from pathlib import Path
from datetime import datetime

# 确保theme_alpha包可以被导入
project_root = Path(__file__).resolve().parent.parent
if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

from theme_alpha.engines.setup_bot import run_setup_scan, reset_daily
from theme_alpha.engines.pre_market_report import push_pre_market_report
from theme_alpha.engines.post_market_report import push_post_market_report
from theme_alpha.engines.decision_review import push_decision_review
from theme_alpha.scripts.process_setup_results import process_setup_results


def main():
    if len(sys.argv) < 2:
        print("用法:")
        print("  python run_monitor.py pre        # 盘前展望")
        print("  python run_monitor.py intraday   # 盘中监控（常驻）")
        print("  python run_monitor.py once       # 盘中单次扫描（cron）")
        print("  python run_monitor.py post       # 盘后复盘")
        print("  python run_monitor.py reset      # 每日重置")
        sys.exit(1)

    mode = sys.argv[1]

    if mode == "pre":
        print("[Main] 运行盘前展望...")
        push_pre_market_report()

    elif mode == "once":
        now = datetime.now()
        # 仅交易时段执行
        is_trading = (
            (9 <= now.hour < 11) or (now.hour == 11 and now.minute <= 30) or
            (13 <= now.hour < 15)
        )
        if not is_trading or now.weekday() >= 5:
            print(f"[Main] {now.strftime('%H:%M')} 非交易时段，跳过")
            sys.exit(0)
        print(f"[Main] {now.strftime('%H:%M:%S')} Setup扫描...")
        result = run_setup_scan(push=True)
        print(f"[Main] 扫描 {result['scanned']} 票, 发现 {result['setups_found']} 个Setup, 推送 {result['setups_pushed']} 个")

    elif mode == "intraday":
        print("[Main] 运行Setup Bot（常驻循环）...")
        while True:
            now = datetime.now()
            if ((9 <= now.hour < 11) or (now.hour == 11 and now.minute <= 30) or
                    (13 <= now.hour < 15)):
                print(f"[Main] {now.strftime('%H:%M:%S')} Setup扫描...")
                run_setup_scan(push=True)
                print(f"[Main] 扫描完成，等待3分钟...")
                time.sleep(180)
            else:
                print(f"[Main] 非交易时段，等待...")
                time.sleep(60)

    elif mode == "post":
        print("[Main] 运行盘后处理...")
        # 1. 盘后复盘报告
        push_post_market_report()
        # 2. 用户版决策回顾
        push_decision_review()
        # 3. Setup结果计算和复盘
        process_setup_results()

    elif mode == "reset":
        print("[Main] 每日重置...")
        reset_daily()

    else:
        print(f"未知模式: {mode}")
        sys.exit(1)


if __name__ == "__main__":
    main()
