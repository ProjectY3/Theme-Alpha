"""Phase E Advisor Engine tests.

Runs without pytest; uses a temporary SQLite database and temporary theme config.
"""
import json
import os
import tempfile
from pathlib import Path


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def run_tests():
    print("=" * 60)
    print("  Advisor Engine Phase E tests")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp = Path(tmp_dir)
        os.environ["THEME_ALPHA_DB_PATH"] = str(tmp / "advisor_test.db")

        import theme_alpha.config as config_module

        config_module.THEMES_DIR = tmp / "themes"
        theme = "TEST_ADVISOR"
        theme_dir = config_module.THEMES_DIR / theme
        theme_dir.mkdir(parents=True)

        stocks = [
            {"code": "000001", "name": "StockA"},
            {"code": "000002", "name": "StockB"},
            {"code": "000003", "name": "StockC"},
            {"code": "000004", "name": "StockD"},
        ]
        (theme_dir / "stocks.json").write_text(json.dumps({"stocks": stocks}), encoding="utf-8")
        (theme_dir / "concepts.json").write_text(json.dumps({
            "StockA": ["CPO", "Compute"],
            "StockB": ["CPO"],
            "StockC": ["PCB"],
            "StockD": ["Server"],
        }), encoding="utf-8")

        from theme_alpha.database.db import init_db, get_connection
        from theme_alpha.engines.advisor import build_advisor_report, advisor_to_markdown

        init_db()
        conn = get_connection()
        cursor = conn.cursor()
        today = "2026-06-05"
        yesterday = "2026-06-04"

        cursor.execute("""
            INSERT OR REPLACE INTO market_status
            (date, status, sh_change, hs300_change, zz500_change, zz1000_change, cyb_change, detail)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """, (today, "GREEN", 1.0, 1.2, 1.5, 1.8, 2.0, "test market"))

        yesterday_labels = [
            ("CPO", 70.0, 3.0, 0.60, 3e8, 8, "000001", "StockA", "normal"),
            ("PCB", 65.0, 2.0, 0.55, 2e8, 6, "000003", "StockC", "normal"),
        ]
        today_labels = [
            ("CPO", 88.0, 5.0, 0.80, 6e8, 8, "000001,000002", "StockA,StockB", "high"),
            ("Compute", 80.0, 4.0, 0.75, 4e8, 6, "000001", "StockA", "normal"),
            ("PCB", 50.0, 1.0, 0.45, 1e8, 4, "000003", "StockC", "low"),
        ]
        for date, rows in [(yesterday, yesterday_labels), (today, today_labels)]:
            for row in rows:
                cursor.execute("""
                    INSERT INTO label_strength
                    (date, theme, label, strength_score, avg_change_pct, up_ratio, amount,
                     stock_count, leader_codes, leader_names, confidence)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (date, theme, *row))

        for date in ["2026-06-03", yesterday]:
            for stock in stocks:
                cursor.execute("""
                    INSERT OR REPLACE INTO stock_daily
                    (date, code, name, close, change_pct, amount, market_cap)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (date, stock["code"], stock["name"], 10.0, 0.5, 1e8, 20e9))
        for stock, change in zip(stocks, [6.0, 4.0, -1.0, -3.0]):
            cursor.execute("""
                INSERT OR REPLACE INTO stock_daily
                (date, code, name, close, change_pct, amount, market_cap)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (today, stock["code"], stock["name"], 11.0, change, 5e8, 20e9))

        signals = [
            ("000001", "StockA", "READY", 90.0, "trend and volume confirmed"),
            ("000002", "StockB", "CONFIRM", 76.0, "wait for breakout"),
            ("000003", "StockC", "WAIT", 55.0, "position not ready"),
            ("000004", "StockD", "AVOID", 35.0, "weak trend"),
        ]
        for row in signals:
            cursor.execute("""
                INSERT INTO execution_signals
                (date, theme, code, name, action, execution_score, reason)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (today, theme, *row))

        conn.commit()
        conn.close()

        print("[1] build advisor report")
        report = build_advisor_report(theme, today)
        _assert(report["theme"] == theme, "theme mismatch")
        _assert(report["date"] == today, "date mismatch")
        _assert(report["confidence"] in ["high", "normal", "low"], "invalid confidence")
        _assert(len(report["mainlines"]) > 0, "mainlines missing")
        _assert(len(report["intraday"]["ready"]) == 1, "ready count mismatch")
        _assert(len(report["intraday"]["confirm"]) == 1, "confirm count mismatch")
        _assert(len(report["intraday"]["avoid"]) == 1, "avoid count mismatch")

        print("[2] no invented stocks")
        allowed_names = {stock["name"] for stock in stocks}
        for bucket in ["ready", "confirm", "wait", "avoid"]:
            for stock in report["intraday"][bucket]:
                _assert(stock["name"] in allowed_names, f"invented stock: {stock['name']}")

        print("[3] markdown output")
        markdown = advisor_to_markdown(report)
        _assert("StockA" in markdown, "ready stock missing in markdown")
        _assert("READY" in markdown, "READY section missing")
        _assert(report["summary"] in markdown, "summary missing in markdown")

        print("[4] optional inputs retained")
        with_inputs = build_advisor_report(
            theme,
            today,
            human_insights=[{"theme": theme, "view": "bullish", "content": "test insight"}],
            news_signals=[{"theme": theme, "sentiment": "positive", "title": "test news"}],
        )
        _assert(len(with_inputs["human_insights"]) == 1, "human insight not retained")
        _assert(len(with_inputs["news_signals"]) == 1, "news signal not retained")

        print("[5] empty data safe report")
        empty = build_advisor_report("EMPTY_THEME", today)
        _assert(empty["confidence"] == "low", "empty report should be low confidence")
        _assert("summary" in empty, "empty summary missing")

    print("=" * 60)
    print("  Advisor tests passed")
    print("=" * 60)


if __name__ == "__main__":
    run_tests()
