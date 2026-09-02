"""Standalone assistant runner for scheduled reminders.

Example:
    python -m theme_alpha.scripts.run_assistant --theme AI --session auto --push
"""
from __future__ import annotations

import argparse

from theme_alpha.engines.assistant import (
    build_assistant_messages,
    push_unpushed_assistant_messages,
)


def run_assistant_once(
    theme: str = "AI",
    date: str | None = None,
    session: str = "auto",
    push: bool = False,
) -> dict:
    """Generate assistant messages once and optionally push unpushed messages."""
    messages = build_assistant_messages(theme=theme, date=date, session=session, persist=True)
    pushed = push_unpushed_assistant_messages(theme=theme, date=date) if push else False
    return {"generated": len(messages), "pushed": pushed, "session": session}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run Theme Alpha assistant reminders once.")
    parser.add_argument("--theme", default="AI")
    parser.add_argument("--date", default=None)
    parser.add_argument("--session", default="auto", choices=["auto", "all", "pre_market", "intraday", "post_market"])
    parser.add_argument("--push", action="store_true")
    args = parser.parse_args(argv)

    result = run_assistant_once(
        theme=args.theme,
        date=args.date,
        session=args.session,
        push=args.push,
    )
    print(f"generated={result['generated']} pushed={result['pushed']} session={result['session']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
