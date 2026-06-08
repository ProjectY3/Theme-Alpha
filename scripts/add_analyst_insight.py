"""Command-line entry for importing analyst insights."""
from __future__ import annotations

import argparse
from pathlib import Path

from theme_alpha.engines.analyst_insights import (
    build_and_save_analyst_insights,
    load_analyst_insights_from_json,
)


def import_analyst_insights(path: str | Path, theme: str = "AI", date: str | None = None) -> dict:
    """Import analyst insights from a JSON file and return a small status dict."""
    items = load_analyst_insights_from_json(path)
    df = build_and_save_analyst_insights(items, theme=theme, date=date)
    return {
        "imported": int(len(df)),
        "theme": theme,
        "date": date,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Import analyst insights into Theme Alpha")
    parser.add_argument("path", help="JSON file containing analyst_insights or a list of insights")
    parser.add_argument("--theme", default="AI", help="Theme name, default: AI")
    parser.add_argument("--date", default=None, help="Insight date, YYYY-MM-DD")
    args = parser.parse_args()

    result = import_analyst_insights(args.path, theme=args.theme, date=args.date)
    print(f"Imported {result['imported']} analyst insights for {result['theme']}")


if __name__ == "__main__":
    main()
