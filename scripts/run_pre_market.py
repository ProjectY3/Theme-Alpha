"""盘前预测 —— 开盘前跑一次就够了

跑 pipeline 第 1-9 步：
  1. 拉行情数据
  2. 建主题指数
  3. 计算综合评分
  4. 标签强度
  5. 执行信号（READY/CONFIRM/WAIT/AVOID）
  6. 大盘红绿灯
  7. 买卖/风险信号
  8. 窄幅突破信号
  9. 主题强度排名

用法：
  python scripts/run_pre_market.py --theme AI
  python scripts/run_pre_market.py --theme AI --days 60 --skip-market
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from theme_alpha.database.db import init_db, get_latest_market_status
from theme_alpha.data.fetcher import fetch_theme_stocks
from theme_alpha.engines.advisor import generate_advisor_report
from theme_alpha.engines.alert import build_and_save_intraday_alerts
from theme_alpha.engines.execution import build_and_save_execution_signals
from theme_alpha.engines.label import build_and_save_label_strength
from theme_alpha.engines.consolidation_breakout import generate_consolidation_breakout_signals
from theme_alpha.engines.market import evaluate_market
from theme_alpha.engines.notification import notify
from theme_alpha.engines.signal import generate_market_signal, run_all_signals
from theme_alpha.engines.theme_strength import build_and_save_theme_strength
from theme_alpha.scoring.final import calculate_final_scores
from theme_alpha.scoring.theme_index import build_and_save_theme_index


def run_pre_market(theme: str = "AI", days: int = 120, skip_market: bool = False):
    print("=" * 60)
    print(f"  盘前预测 — {theme}")
    print("=" * 60)
    print()

    # [1] 拉数据
    print("[1/9] 拉取行情数据")
    print("-" * 40)
    init_db()
    fetch_theme_stocks(theme, days=days)
    print()

    # [2] 主题指数
    print("[2/9] 构建主题指数")
    print("-" * 40)
    build_and_save_theme_index(theme)
    print()

    # [3] 综合评分
    print("[3/9] 计算综合评分")
    print("-" * 40)
    df = calculate_final_scores(theme, persist=True)
    print(f"  评分 {len(df)} 只股票")
    print()

    # [4] 标签强度
    print("[4/9] 标签强度分析")
    print("-" * 40)
    build_and_save_label_strength(theme)
    print()

    # [5] 执行信号 ⭐ 核心
    print("[5/9] 执行信号（READY/CONFIRM/WAIT/AVOID）")
    print("-" * 40)
    build_and_save_execution_signals(theme)
    print()

    # [6] 大盘红绿灯
    print("[6/9] 大盘红绿灯")
    print("-" * 40)
    if skip_market:
        print("  已跳过 (--skip-market)")
    else:
        prev = get_latest_market_status()
        prev_status = prev["status"] if prev else None
        market_result = evaluate_market()
        market_signal = generate_market_signal(
            prev_status, market_result["status"], market_result["detail"]
        )
        if market_signal:
            notify("market", market_signal["content"], level=market_signal["level"], signal_id=market_signal["id"])
    print()

    # [7] 买卖信号
    print("[7/9] 买卖/风险信号")
    print("-" * 40)
    signals = run_all_signals(theme)
    for sig in signals.get("buy", []):
        notify("buy", sig["content"], level="info", signal_id=sig["id"])
    for sig in signals.get("sell", []):
        notify("sell", sig["content"], level="warning", signal_id=sig["id"])
    for sig in signals.get("risk", []):
        notify("risk", sig["content"], level="warning", signal_id=sig["id"])
    print(f"  buy={len(signals.get('buy',[]))} sell={len(signals.get('sell',[]))} risk={len(signals.get('risk',[]))}")
    print()

    # [8] 窄幅突破
    print("[8/9] 窄幅突破信号")
    print("-" * 40)
    breakout_signals = generate_consolidation_breakout_signals(theme)
    for sig in breakout_signals:
        notify("consolidation_breakout", sig["content"], level="info", signal_id=sig["id"])
    print(f"  发现 {len(breakout_signals)} 个窄幅突破信号")
    print()

    # [9] 主题强度
    print("[9/9] 主题强度排名")
    print("-" * 40)
    build_and_save_theme_strength()
    print()

    print("=" * 60)
    print("  盘前预测完成！")
    print("=" * 60)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="盘前预测")
    parser.add_argument("--theme", default="AI", help="主题名称")
    parser.add_argument("--days", type=int, default=120, help="拉取多少天历史")
    parser.add_argument("--skip-market", action="store_true", help="跳过大盘评估")
    args = parser.parse_args()
    run_pre_market(theme=args.theme, days=args.days, skip_market=args.skip_market)
