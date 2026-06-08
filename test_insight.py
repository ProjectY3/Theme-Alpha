"""Phase G Human Insight Engine tests."""
import json
import os
import tempfile
from pathlib import Path


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def run_tests():
    print("=" * 60)
    print("  Human Insight Phase G tests")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp = Path(tmp_dir)
        os.environ["THEME_ALPHA_DB_PATH"] = str(tmp / "insight_test.db")

        import theme_alpha.config as config_module
        config_module.THEMES_DIR = tmp / "themes"
        theme = "TEST_INSIGHT"
        theme_dir = config_module.THEMES_DIR / theme
        theme_dir.mkdir(parents=True)
        stocks = [
            {"code": "000001", "name": "StockA"},
            {"code": "000002", "name": "StockB"},
            {"code": "000003", "name": "StockC"},
        ]
        (theme_dir / "stocks.json").write_text(json.dumps({"stocks": stocks}), encoding="utf-8")
        (theme_dir / "concepts.json").write_text(json.dumps({
            "StockA": ["CPO", "Compute"],
            "StockB": ["PCB"],
            "StockC": ["Server"],
        }), encoding="utf-8")

        from theme_alpha.database.db import init_db, get_connection, query_human_insights
        from theme_alpha.engines.advisor import build_advisor_report
        from theme_alpha.engines.insight import analyze_insight_item, build_and_save_human_insights, load_insight_items_from_json

        init_db()
        date = "2026-06-05"
        bullish = {
            "date": date,
            "author": "TopAnalyst",
            "title": "StockA CPO \u503c\u5f97\u5173\u6ce8",
            "content": "\u770b\u591a CPO \u4e3b\u7ebf\uff0cStockA \u7a81\u7834\u540e\u53ef\u91cd\u70b9\u89c2\u5bdf\u3002",
            "source_type": "research",
            "conviction": 5,
        }
        bearish = {
            "date": date,
            "author": "RiskAnalyst",
            "title": "StockC Server \u8ffd\u9ad8\u98ce\u9669",
            "content": "\u770b\u7a7a Server \u77ed\u671f\u5ef6\u7eed\uff0cStockC \u9700\u56de\u907f\u3002",
            "source_type": "strategy",
            "conviction": 4,
        }

        print("[1] analyze bullish insight")
        row = analyze_insight_item(bullish, theme=theme, date=date)
        _assert(row["view"] == "bullish", "bullish view mismatch")
        _assert("StockA" in row["related_stocks"], "bullish stock mapping missing")
        _assert("CPO" in row["related_labels"], "bullish label mapping missing")
        _assert(row["impact_score"] > 50, "bullish impact too low")
        _assert(row["confidence"] == "high", "bullish confidence should be high")

        print("[2] analyze bearish insight")
        row2 = analyze_insight_item(bearish, theme=theme, date=date)
        _assert(row2["view"] == "bearish", "bearish view mismatch")
        _assert("StockC" in row2["related_stocks"], "bearish stock mapping missing")

        print("[3] save and query insights")
        df = build_and_save_human_insights([bullish, bearish], theme=theme, date=date)
        _assert(len(df) == 2, "insight df length mismatch")
        saved = query_human_insights(theme=theme, date=date, active_only=True, limit=10)
        _assert(len(saved) == 2, "saved insight count mismatch")
        _assert(saved.iloc[0]["impact_score"] >= saved.iloc[-1]["impact_score"], "insights not sorted by impact")

        print("[4] json loader")
        json_path = tmp / "insights.json"
        json_path.write_text(json.dumps({"insights": [bullish]}, ensure_ascii=False), encoding="utf-8")
        loaded = load_insight_items_from_json(json_path)
        _assert(len(loaded) == 1 and loaded[0]["author"] == "TopAnalyst", "json loader failed")

        print("[5] advisor includes insights and does not override AVOID")
        conn = get_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO label_strength
            (date, theme, label, strength_score, avg_change_pct, up_ratio, amount,
             stock_count, leader_codes, leader_names, confidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (date, theme, "CPO", 88.0, 5.0, 0.8, 6e8, 8, "000001", "StockA", "high"))
        cursor.execute("""
            INSERT INTO execution_signals
            (date, theme, code, name, action, execution_score, reason)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (date, theme, "000001", "StockA", "READY", 90.0, "trend confirmed"))
        cursor.execute("""
            INSERT INTO execution_signals
            (date, theme, code, name, action, execution_score, reason)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (date, theme, "000003", "StockC", "AVOID", 30.0, "weak trend"))
        for stock in stocks:
            cursor.execute("""
                INSERT OR REPLACE INTO stock_daily
                (date, code, name, close, change_pct, amount, market_cap)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (date, stock["code"], stock["name"], 10.0, 3.0, 5e8, 20e9))
        conn.commit()
        conn.close()

        report = build_advisor_report(theme=theme, date=date)
        _assert(len(report["human_insights"]) == 2, "advisor did not load insights")
        _assert("\u4eba\u5de5\u89c2\u70b9" in report["summary"], "advisor summary missing insight context")
        _assert("TopAnalyst" in report["markdown"], "advisor markdown missing insight author")
        avoid_codes = {stock["code"] for stock in report["intraday"]["avoid"]}
        _assert("000003" in avoid_codes, "bearish insight should not remove AVOID stock")
        ready_codes = {stock["code"] for stock in report["intraday"]["ready"]}
        _assert("000003" not in ready_codes, "insight must not promote AVOID stock to READY")

        print("[6] no invented stocks")
        allowed = {stock["name"] for stock in stocks}
        for item in report["human_insights"]:
            for name in item.get("related_stocks", []):
                _assert(name in allowed, f"invented related stock: {name}")

    print("=" * 60)
    print("  Insight tests passed")
    print("=" * 60)


if __name__ == "__main__":
    run_tests()
