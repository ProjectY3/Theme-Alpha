"""Command-line entry for the post-market close loop."""
from __future__ import annotations

import argparse

from theme_alpha.engines.post_market import run_post_market_close_loop


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Theme Alpha post-market close loop")
    parser.add_argument("--theme", default="AI", help="Theme name, default: AI")
    parser.add_argument("--date", default=None, help="Report date, YYYY-MM-DD")
    parser.add_argument(
        "--push",
        action="store_true",
        help="Explicitly opt in to configured notification delivery",
    )
    parser.add_argument("--no-backtest", action="store_true", help="Skip backtest validation")
    parser.add_argument("--horizon-days", type=int, default=1, help="Forward return horizon for validation")
    args = parser.parse_args()

    result = run_post_market_close_loop(
        theme=args.theme,
        date=args.date,
        push_feishu=args.push,
        run_validation=not args.no_backtest,
        horizon_days=args.horizon_days,
    )
    print(result["markdown"])
    print(f"\nPost-market loop complete: date={result['date']} pushed={result['pushed']}")
    if result.get("backtest"):
        summary = result["backtest"].get("summary", {})
        print(f"Backtest: total={summary.get('total')} hit_rate={summary.get('hit_rate')}")


if __name__ == "__main__":
    main()
