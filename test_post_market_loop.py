"""Post-market close-loop runner tests."""
import os
import sys
import tempfile
import types
import importlib.util
from pathlib import Path


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def _install_akshare_stub_if_needed():
    if importlib.util.find_spec("akshare") is None:
        sys.modules["akshare"] = types.ModuleType("akshare")


def _install_scipy_stub_if_needed():
    if importlib.util.find_spec("scipy") is not None:
        return
    scipy_stub = types.ModuleType("scipy")
    stats_stub = types.ModuleType("scipy.stats")
    scipy_stub.stats = stats_stub
    sys.modules["scipy"] = scipy_stub
    sys.modules["scipy.stats"] = stats_stub


def run_tests():
    print("=" * 60)
    print("  Post-market close-loop tests")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmp_dir:
        os.environ["THEME_ALPHA_DB_PATH"] = str(Path(tmp_dir) / "post_market_loop_test.db")

        from theme_alpha.engines import post_market
        from theme_alpha.database.db import init_db, query_post_market_runs

        init_db()
        calls = []
        original_generate = post_market.generate_daily_report
        original_markdown = post_market.report_to_markdown
        original_notify = post_market.notify
        original_backtest = post_market.run_backtest
        try:
            post_market.generate_daily_report = lambda date=None, theme="AI": (
                calls.append(("report", theme, date)) or {
                    "date": date or "2026-06-05",
                    "market": {"status": "STRONG"},
                    "theme_strength_top": [],
                    "signals": {"counts": {"buy": 1, "sell": 1, "risk": 1}},
                    "rating_changes": {"upgraded": [], "downgraded": []},
                    "advisor": {"summary": "AI summary"},
                    "analyst_insights": [{"analyst": "LeadAnalyst"}],
                }
            )
            post_market.report_to_markdown = lambda report: (
                calls.append(("markdown", report["date"])) or "market + themes + signals + AI summary + analyst"
            )
            post_market.notify = lambda signal_type, content, level="info", title=None, **meta: (
                calls.append(("notify", signal_type, title, content, level, meta)) or {"sent": 1, "failed": 0}
            )
            post_market.run_backtest = lambda theme="AI", end_date=None, horizon_days=1, persist=True, **kwargs: (
                calls.append(("backtest", theme, end_date, horizon_days, persist)) or {
                    "run_id": 7,
                    "summary": {"total": 12, "hit_rate": 0.58},
                }
            )

            result = post_market.run_post_market_close_loop(
                theme="AI",
                date="2026-06-05",
                push_feishu=True,
                run_validation=True,
                horizon_days=1,
            )
        finally:
            post_market.generate_daily_report = original_generate
            post_market.report_to_markdown = original_markdown
            post_market.notify = original_notify
            post_market.run_backtest = original_backtest

        _assert(result["date"] == "2026-06-05", "runner should return report date")
        _assert(result["pushed"] is True, "runner should report push success")
        _assert(result["backtest"]["run_id"] == 7, "runner should include backtest result")
        _assert(result["run_id"] is not None, "runner should persist a post-market run")
        persisted_runs = query_post_market_runs(theme="AI", limit=5)
        _assert(len(persisted_runs) == 1, "runner should save one post-market run")
        _assert(int(persisted_runs.iloc[0]["backtest_run_id"]) == 7, "post-market run should reference backtest run")
        _assert(int(persisted_runs.iloc[0]["pushed"]) == 1, "post-market run should record push success")
        _assert(("report", "AI", "2026-06-05") in calls, "runner should build daily report")
        _assert(("markdown", "2026-06-05") in calls, "runner should render markdown digest")
        _assert(("backtest", "AI", "2026-06-05", 1, True) in calls, "runner should run persisted validation")
        notify_calls = [call for call in calls if call[0] == "notify"]
        _assert(len(notify_calls) == 1, "runner should push one Feishu summary")
        _assert(notify_calls[0][1] == "summary", "runner should push summary signal type")
        _assert("2026-06-05" in notify_calls[0][2], "push title should include report date")
        _assert("market + themes" in notify_calls[0][3], "push content should be the rendered digest")

        print("[2] main pipeline delegates final step to post-market close loop")
        _install_akshare_stub_if_needed()
        _install_scipy_stub_if_needed()
        import theme_alpha.main as pipeline

        pipeline_calls = []
        patches = {
            "init_db": lambda: pipeline_calls.append("init_db"),
            "fetch_theme_stocks": lambda theme, days=120: pipeline_calls.append("fetch"),
            "build_and_save_theme_index": lambda theme: pipeline_calls.append("theme_index"),
            "calculate_final_scores": lambda theme, persist=True: [1],
            "build_and_save_label_strength": lambda theme: pipeline_calls.append("labels"),
            "build_and_save_execution_signals": lambda theme: pipeline_calls.append("execution"),
            "run_all_signals": lambda theme: {"buy": [], "sell": [], "risk": []},
            "build_and_save_theme_strength": lambda: pipeline_calls.append("theme_strength"),
            "generate_analyst_report": lambda theme, push_feishu=True: pipeline_calls.append("analyst"),
            "generate_advisor_report": lambda theme, push_feishu=True: pipeline_calls.append("advisor"),
            "build_and_save_intraday_alerts": lambda theme, push_feishu=True: pipeline_calls.append("alerts"),
            "build_assistant_messages": lambda theme, session="all", persist=True: [],
            "push_unpushed_assistant_messages": lambda theme, date=None: pipeline_calls.append("assistant_push"),
            "generate_reports": lambda theme: pipeline_calls.append("reports"),
            "run_post_market_close_loop": lambda theme, push_feishu=True, run_validation=True: (
                pipeline_calls.append(("post_market", theme, push_feishu, run_validation)) or {"markdown": "digest"}
            ),
        }
        originals = {}
        try:
            for name, value in patches.items():
                originals[name] = getattr(pipeline, name)
                setattr(pipeline, name, value)
            pipeline.run_pipeline(theme="AI", days=1, skip_market=True)
        finally:
            for name, value in originals.items():
                setattr(pipeline, name, value)
        _assert(
            ("post_market", "AI", True, True) in pipeline_calls,
            "pipeline should delegate final digest to post-market close loop",
        )

    print("\nAll post-market close-loop tests passed.")


if __name__ == "__main__":
    run_tests()
