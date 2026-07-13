"""Theme Alpha — 主入口

三段式结构：
  盘前：python scripts/run_pre_market.py --theme AI
  盘中：python scripts/run_intraday_monitor.py --theme AI
  盘后：python scripts/run_post_market.py --theme AI

或者一键全跑（适合定时任务）：
  python main.py --theme AI
"""
import argparse
import sys
from pathlib import Path

project_root = Path(__file__).resolve().parent.parent
if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

from theme_alpha.engines.analyst import generate_analyst_report
from theme_alpha.engines.advisor import generate_advisor_report
from theme_alpha.engines.alert import build_and_save_intraday_alerts
from theme_alpha.engines.assistant import build_assistant_messages, push_unpushed_assistant_messages
from theme_alpha.engines.post_market import run_post_market_close_loop
from theme_alpha.engines.prediction_report import generate_prediction_report
from theme_alpha.reports.generator import generate_reports


def run_post_market_phase(theme: str = "AI", push_feishu: bool = True) -> dict:
    """盘后复盘：分析报告 + 提醒 + 回测验证"""
    print("=" * 60)
    print(f"  盘后复盘 — {theme}")
    print("=" * 60)
    print()

    print("[1/6] 分析报告")
    print("-" * 40)
    generate_analyst_report(theme, push_feishu=push_feishu)
    print()

    print("[2/6] 顾问报告")
    print("-" * 40)
    generate_advisor_report(theme, push_feishu=push_feishu)
    print()

    print("[3/6] 提醒事件")
    print("-" * 40)
    build_and_save_intraday_alerts(theme, push_feishu=push_feishu)
    print()

    print("[4/6] 助手消息")
    print("-" * 40)
    assistant_messages = build_assistant_messages(theme, session="all", persist=True)
    print(f"  {len(assistant_messages)} 条消息")
    push_unpushed_assistant_messages(theme)
    print()

    print("[5/6] 静态报告")
    print("-" * 40)
    generate_reports(theme)
    print()

    print("[6/7] 收盘闭环 + 回测")
    print("-" * 40)
    post_market_result = run_post_market_close_loop(
        theme=theme, push_feishu=push_feishu, run_validation=True
    )
    print(post_market_result.get("markdown", "无内容")[:500])
    print()

    print("[7/7] 预测 vs 实盘对比")
    print("-" * 40)
    pred = generate_prediction_report(theme, push=push_feishu)
    if pred.get("total"):
        print(f"  昨日预测 {pred['total']} 只 → 命中 {pred['hits']}/{pred['total']} ({pred['hit_rate']}%)")
    else:
        print(f"  {pred.get('message', '无对比数据')}")
    print()

    print("=" * 60)
    print("  盘后复盘完成！")
    print("=" * 60)

    return post_market_result


def run_pipeline(theme: str = "AI", days: int = 120, skip_market: bool = False, push_feishu: bool = True):
    """一键全跑（盘前 + 盘后），盘中使用 run_intraday_monitor.py"""
    from scripts.run_pre_market import run_pre_market
    run_pre_market(theme=theme, days=days, skip_market=skip_market)
    run_post_market_phase(theme=theme, push_feishu=push_feishu)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Theme Alpha Pipeline")
    parser.add_argument("--theme", default="AI", help="主题名称")
    parser.add_argument("--days", type=int, default=120, help="拉取天数")
    parser.add_argument("--skip-market", action="store_true", help="跳过大盘评估")
    parser.add_argument("--no-push", action="store_true", help="不推飞书")
    args = parser.parse_args()

    run_pipeline(
        theme=args.theme,
        days=args.days,
        skip_market=args.skip_market,
        push_feishu=not args.no_push,
    )
