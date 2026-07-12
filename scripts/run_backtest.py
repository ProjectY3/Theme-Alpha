"""Command-line entry for Theme Alpha backtests."""
from __future__ import annotations

import argparse
import json

from theme_alpha.engines.backtest import run_backtest


def run_backtest_once(
    theme: str = "AI",
    start_date: str | None = None,
    end_date: str | None = None,
    horizon_days: int = 1,
    persist: bool = True,
) -> dict:
    """Run a backtest and return a compact JSON-serializable result."""
    result = run_backtest(
        theme=theme,
        start_date=start_date,
        end_date=end_date,
        horizon_days=horizon_days,
        persist=persist,
    )
    return {
        "run_id": result.get("run_id"),
        "theme": result.get("theme"),
        "start_date": result.get("start_date"),
        "end_date": result.get("end_date"),
        "horizon_days": result.get("horizon_days"),
        "summary": result.get("summary", {}),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Theme Alpha signal backtest")
    parser.add_argument("--theme", default="AI", help="Theme name, default: AI")
    parser.add_argument("--start-date", default=None, help="Signal start date, YYYY-MM-DD")
    parser.add_argument("--end-date", default=None, help="Signal end date, YYYY-MM-DD")
    parser.add_argument("--horizon-days", type=int, default=1, help="Forward return horizon")
    parser.add_argument("--no-persist", action="store_true", help="Run without saving results")
    args = parser.parse_args()

    result = run_backtest_once(
        theme=args.theme,
        start_date=args.start_date,
        end_date=args.end_date,
        horizon_days=args.horizon_days,
        persist=not args.no_persist,
    )
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
