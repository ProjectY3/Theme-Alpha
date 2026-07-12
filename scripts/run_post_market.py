"""盘后复盘 —— 收盘后跑一次

包含：
  1. 分析报告
  2. 顾问报告
  3. 提醒事件
  4. 助手消息
  5. 静态报告
  6. 收盘闭环 + 回测验证

用法：
  python scripts/run_post_market.py --theme AI
  python scripts/run_post_market.py --theme AI --date 2026-06-18 --no-push
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from theme_alpha.engines.analyst import generate_analyst_report
from theme_alpha.engines.advisor import generate_advisor_report
from theme_alpha.engines.alert import build_and_save_intraday_alerts
from theme_alpha.engines.assistant import build_assistant_messages, push_unpushed_assistant_messages
from theme_alpha.engines.post_market import run_post_market_close_loop
from theme_alpha.engines.prediction_report import generate_prediction_report
from theme_alpha.reports.generator import generate_reports


def main() -> None:
    parser = argparse.ArgumentParser(description="盘后复盘")
    parser.add_argument("--theme", default="AI", help="主题名称")
    parser.add_argument("--date", default=None, help="日期 YYYY-MM-DD")
    parser.add_argument("--no-push", action="store_true", help="不推飞书")
    parser.add_argument("--no-backtest", action="store_true", help="跳过回测")
    parser.add_argument("--horizon-days", type=int, default=1, help="回测展望天数")
    args = parser.parse_args()

    push = not args.no_push
    theme = args.theme

    print("=" * 60)
    print(f"  盘后复盘 — {theme}")
    print("=" * 60)
    print()

    # [1] 分析报告
    print("[1/6] 分析报告")
    print("-" * 40)
    generate_analyst_report(theme, push_feishu=push)
    print()

    # [2] 顾问报告
    print("[2/6] 顾问报告")
    print("-" * 40)
    generate_advisor_report(theme, push_feishu=push)
    print()

    # [3] 提醒事件
    print("[3/6] 提醒事件")
    print("-" * 40)
    build_and_save_intraday_alerts(theme, push_feishu=push)
    print()

    # [4] 助手消息
    print("[4/6] 助手消息")
    print("-" * 40)
    msgs = build_assistant_messages(theme, session="all", persist=True)
    print(f"  {len(msgs)} 条消息")
    push_unpushed_assistant_messages(theme)
    print()

    # [5] 静态报告
    print("[5/6] 静态报告")
    print("-" * 40)
    generate_reports(theme)
    print()

    # [6] 收盘闭环 + 回测
    print("[6/7] 收盘闭环 + 回测验证")
    print("-" * 40)
    result = run_post_market_close_loop(
        theme=theme,
        date=args.date,
        push_feishu=push,
        run_validation=not args.no_backtest,
        horizon_days=args.horizon_days,
    )

    # [7] 预测 vs 实盘对比
    print("[7/7] 预测 vs 实盘对比")
    print("-" * 40)
    pred_result = generate_prediction_report(theme, date=args.date, push=push)
    if pred_result.get("total"):
        print(f"  昨日预测 {pred_result['total']} 只 → 命中 {pred_result['hits']} 只 ({pred_result['hit_rate']}%)")
    else:
        print(f"  {pred_result.get('message', '无对比数据')}")
    print()

    print()
    print("=" * 60)
    print("  盘后复盘完成！")
    if result.get("backtest"):
        summary = result["backtest"].get("summary", {})
        print(f"  回测: total={summary.get('total')} hit_rate={summary.get('hit_rate')}")
    print("=" * 60)


if __name__ == "__main__":
    main()
