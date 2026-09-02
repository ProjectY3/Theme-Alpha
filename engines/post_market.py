"""Post-market close-loop runner."""
from __future__ import annotations

from theme_alpha.engines.backtest import run_backtest
from theme_alpha.engines.daily_report import generate_daily_report, report_to_markdown
from theme_alpha.engines.notification import notify
from theme_alpha.database.db import init_db, save_post_market_run


def push_post_market_digest(markdown: str, date: str, theme: str = "AI") -> dict:
    """Push the rendered post-market digest through the notification engine."""
    return notify(
        "summary",
        markdown,
        level="info",
        title=f"Theme Alpha 收盘闭环 - {theme} - {date}",
        theme=theme,
        date=date,
    )


def run_post_market_close_loop(
    theme: str = "AI",
    date: str | None = None,
    push_feishu: bool = False,
    run_validation: bool = True,
    horizon_days: int = 1,
) -> dict:
    """Generate the after-close digest, optionally validate signals, and push it."""
    init_db()
    report = generate_daily_report(date=date, theme=theme)
    actual_date = report.get("date") or date
    markdown = report_to_markdown(report)

    backtest_result = None
    if run_validation:
        backtest_result = run_backtest(
            theme=theme,
            end_date=actual_date,
            horizon_days=horizon_days,
            persist=True,
        )

    push_result = None
    if push_feishu:
        push_result = push_post_market_digest(markdown, actual_date, theme=theme)
    pushed = bool(push_result and push_result.get("sent", 0) > 0)
    backtest_run_id = None
    if backtest_result:
        backtest_run_id = backtest_result.get("run_id")
    run_id = save_post_market_run(
        date=actual_date,
        theme=theme,
        pushed=pushed,
        push_result=push_result,
        backtest_run_id=backtest_run_id,
        digest_preview=markdown,
    )

    return {
        "run_id": run_id,
        "date": actual_date,
        "theme": theme,
        "markdown": markdown,
        "pushed": pushed,
        "push_result": push_result,
        "backtest": backtest_result,
    }
