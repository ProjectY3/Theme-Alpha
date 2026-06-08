"""Theme Alpha main pipeline."""
import argparse

from theme_alpha.database.db import get_latest_market_status, init_db
from theme_alpha.data.fetcher import fetch_theme_stocks
from theme_alpha.engines.advisor import generate_advisor_report
from theme_alpha.engines.alert import build_and_save_intraday_alerts
from theme_alpha.engines.analyst import generate_analyst_report
from theme_alpha.engines.assistant import build_assistant_messages, push_unpushed_assistant_messages
from theme_alpha.engines.execution import build_and_save_execution_signals
from theme_alpha.engines.label import build_and_save_label_strength
from theme_alpha.engines.market import evaluate_market
from theme_alpha.engines.notification import notify
from theme_alpha.engines.post_market import run_post_market_close_loop
from theme_alpha.engines.signal import generate_market_signal, run_all_signals
from theme_alpha.engines.theme_strength import build_and_save_theme_strength
from theme_alpha.reports.generator import generate_reports
from theme_alpha.scoring.final import calculate_final_scores
from theme_alpha.scoring.theme_index import build_and_save_theme_index


def run_pipeline(theme: str = "AI", days: int = 120, skip_market: bool = False):
    print("=" * 60)
    print("  Theme Alpha - pipeline")
    print("=" * 60)
    print()

    print("[1/14] Fetch market data")
    print("-" * 40)
    init_db()
    fetch_theme_stocks(theme, days=days)
    print()

    print("[2/14] Build theme index")
    print("-" * 40)
    build_and_save_theme_index(theme)
    print()

    print("[3/14] Calculate stock scores")
    print("-" * 40)
    df = calculate_final_scores(theme, persist=True)
    print(f"  scored {len(df)} stocks")
    print()

    print("[4/14] Build label strength")
    print("-" * 40)
    build_and_save_label_strength(theme)
    print()

    print("[5/14] Build execution signals")
    print("-" * 40)
    build_and_save_execution_signals(theme)
    print()

    print("[6/14] Evaluate market status")
    print("-" * 40)
    if skip_market:
        print("  skipped by --skip-market")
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

    print("[7/14] Generate buy/sell/risk signals")
    print("-" * 40)
    signals = run_all_signals(theme)
    for sig in signals.get("buy", []):
        notify("buy", sig["content"], level="info", signal_id=sig["id"])
    for sig in signals.get("sell", []):
        notify("sell", sig["content"], level="warning", signal_id=sig["id"])
    for sig in signals.get("risk", []):
        notify("risk", sig["content"], level="warning", signal_id=sig["id"])
    print()

    print("[8/14] Build theme strength ranking")
    print("-" * 40)
    build_and_save_theme_strength()
    print()

    print("[9/14] Generate analyst execution report")
    print("-" * 40)
    generate_analyst_report(theme, push_feishu=True)
    print()

    print("[10/14] Generate advisor report")
    print("-" * 40)
    generate_advisor_report(theme, push_feishu=True)
    print()

    print("[11/14] Build intraday alerts")
    print("-" * 40)
    build_and_save_intraday_alerts(theme, push_feishu=True)
    print()

    print("[12/14] Build assistant messages")
    print("-" * 40)
    assistant_messages = build_assistant_messages(theme, session="all", persist=True)
    print(f"  generated {len(assistant_messages)} assistant messages")
    push_unpushed_assistant_messages(theme)
    print()

    print("[13/14] Generate static reports")
    print("-" * 40)
    generate_reports(theme)
    print()

    print("[14/14] Run post-market close loop")
    print("-" * 40)
    post_market_result = run_post_market_close_loop(theme=theme, push_feishu=True, run_validation=True)
    print(post_market_result["markdown"])
    print()

    print("=" * 60)
    print("  Pipeline complete")
    print("=" * 60)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Theme Alpha Pipeline")
    parser.add_argument("--theme", default="AI", help="Theme name")
    parser.add_argument("--days", type=int, default=120, help="Days of history to fetch")
    parser.add_argument("--skip-market", action="store_true", help="Skip market status evaluation")
    args = parser.parse_args()

    run_pipeline(theme=args.theme, days=args.days, skip_market=args.skip_market)
