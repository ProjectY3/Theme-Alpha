"""Backtest mode tests for scoring and execution signals."""
import os
import sys
import tempfile
from pathlib import Path

import pandas as pd


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def _insert_daily(cursor, code, name, prices):
    for date, close in prices:
        cursor.execute(
            """
            INSERT INTO stock_daily
            (code, name, date, open, close, high, low, volume, amount, change_pct)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (code, name, date, close, close, close, close, 1000000, 100000000, 0),
        )


def run_tests():
    print("=" * 60)
    print("  Backtest mode tests")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmp_dir:
        os.environ["THEME_ALPHA_DB_PATH"] = str(Path(tmp_dir) / "backtest_test.db")

        from theme_alpha.database.db import (
            get_connection,
            init_db,
            query_backtest_outcomes,
            query_backtest_runs,
        )
        from theme_alpha.engines.backtest import (
            calculate_backtest_outcomes,
            run_backtest,
            summarize_backtest,
        )

        init_db()
        conn = get_connection()
        cursor = conn.cursor()
        theme = "AI"
        signal_date = "2026-06-01"
        exit_date = "2026-06-02"

        _insert_daily(cursor, "000001", "Alpha Ready", [(signal_date, 10.0), (exit_date, 11.0)])
        _insert_daily(cursor, "000002", "Beta Confirm", [(signal_date, 20.0), (exit_date, 19.0)])
        _insert_daily(cursor, "000003", "Gamma Avoid", [(signal_date, 30.0), (exit_date, 27.0)])
        _insert_daily(cursor, "000004", "Delta Missing", [(signal_date, 40.0)])

        score_rows = [
            ("000001", theme, signal_date, "Alpha Ready", 90, 80, 70, 60, 88, "AA"),
            ("000002", theme, signal_date, "Beta Confirm", 70, 70, 70, 60, 72, "A"),
            ("000003", theme, signal_date, "Gamma Avoid", 20, 20, 20, 30, 25, "C"),
        ]
        cursor.executemany(
            """
            INSERT INTO stock_scores
            (code, theme, date, name, correlation_score, tech_score, overlap_score,
             value_score, final_score, rating)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            score_rows,
        )

        signal_rows = [
            (signal_date, theme, "000001", "Alpha Ready", "READY", 86.0, "trend confirmed"),
            (signal_date, theme, "000002", "Beta Confirm", "CONFIRM", 66.0, "needs confirmation"),
            (signal_date, theme, "000003", "Gamma Avoid", "AVOID", 30.0, "too hot"),
            (signal_date, theme, "000004", "Delta Missing", "READY", 90.0, "no exit day"),
        ]
        cursor.executemany(
            """
            INSERT INTO execution_signals
            (date, theme, code, name, action, execution_score, reason)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            signal_rows,
        )
        conn.commit()
        conn.close()

        print("[1] calculate forward outcomes from execution signals")
        outcomes = calculate_backtest_outcomes(
            theme=theme,
            start_date=signal_date,
            end_date=signal_date,
            horizon_days=1,
        )
        _assert(len(outcomes) == 3, f"expected 3 outcomes with exit prices, got {len(outcomes)}")
        by_code = outcomes.set_index("code")
        _assert(round(float(by_code.loc["000001", "forward_return_pct"]), 2) == 10.0, "READY return should be +10%")
        _assert(round(float(by_code.loc["000002", "forward_return_pct"]), 2) == -5.0, "CONFIRM return should be -5%")
        _assert(round(float(by_code.loc["000003", "forward_return_pct"]), 2) == -10.0, "AVOID return should be -10%")
        _assert(bool(by_code.loc["000001", "is_hit"]) is True, "READY positive return should hit")
        _assert(bool(by_code.loc["000002", "is_hit"]) is False, "CONFIRM negative return should miss")
        _assert(bool(by_code.loc["000003", "is_hit"]) is True, "AVOID negative return should hit")
        _assert(float(by_code.loc["000001", "final_score"]) == 88.0, "stock final score should join into outcome")

        print("[2] summarize hit rate and action groups")
        summary = summarize_backtest(outcomes)
        _assert(summary["total"] == 3, "summary total mismatch")
        _assert(round(summary["hit_rate"], 4) == round(2 / 3, 4), "summary hit rate mismatch")
        _assert(summary["by_action"]["READY"]["total"] == 1, "READY group count missing")
        _assert(summary["by_action"]["AVOID"]["hit_rate"] == 1.0, "AVOID should hit when price falls")

        print("[3] persist one backtest run and outcomes")
        result = run_backtest(
            theme=theme,
            start_date=signal_date,
            end_date=signal_date,
            horizon_days=1,
            persist=True,
        )
        _assert(result["run_id"] is not None, "persisted backtest should return run_id")
        runs = query_backtest_runs(theme=theme, limit=5)
        _assert(len(runs) == 1, f"expected 1 backtest run, got {len(runs)}")
        saved = query_backtest_outcomes(int(result["run_id"]))
        _assert(len(saved) == 3, f"expected 3 persisted outcomes, got {len(saved)}")
        _assert(saved["run_id"].nunique() == 1, "persisted outcomes should point to one run")

        print("[4] standalone backtest runner returns compact result")
        from theme_alpha.scripts.run_backtest import run_backtest_once

        cli_result = run_backtest_once(
            theme=theme,
            start_date=signal_date,
            end_date=signal_date,
            horizon_days=1,
            persist=True,
        )
        _assert(cli_result["run_id"] is not None, "standalone runner should persist a run")
        _assert(cli_result["summary"]["total"] == 3, "standalone runner should include summary total")
        _assert("outcomes" not in cli_result, "standalone runner should not return raw DataFrame")

    print("\nAll backtest mode tests passed.")


if __name__ == "__main__":
    project_root = Path(__file__).resolve().parent.parent
    if str(project_root) not in sys.path:
        sys.path.insert(0, str(project_root))
    run_tests()
