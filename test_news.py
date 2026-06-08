"""Phase F News Intelligence Engine tests."""
import json
import os
import tempfile
from pathlib import Path


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def run_tests():
    print("=" * 60)
    print("  News Intelligence Phase F tests")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp = Path(tmp_dir)
        os.environ["THEME_ALPHA_DB_PATH"] = str(tmp / "news_test.db")

        import theme_alpha.config as config_module
        config_module.THEMES_DIR = tmp / "themes"
        theme = "TEST_NEWS"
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

        from theme_alpha.database.db import init_db, get_connection, query_news_signals
        from theme_alpha.engines.news import analyze_news_item, analyze_news_items, build_and_save_news_signals, load_news_items_from_json
        from theme_alpha.engines.advisor import build_advisor_report

        init_db()
        date = "2026-06-05"
        positive = {
            "date": date,
            "title": "StockA \u83b7\u5f97 AI\u9700\u6c42 \u8ba2\u5355 \u7a81\u7834",
            "content": "CPO \u548c Compute \u65b9\u5411\u9700\u6c42\u589e\u957f\uff0c\u653f\u7b56\u652f\u6301\u56fd\u4ea7\u66ff\u4ee3\u3002",
            "source": "manual",
            "category": "industry",
        }
        negative = {
            "date": date,
            "title": "StockB \u906d\u9047 \u51cf\u6301 \u548c \u76d1\u7ba1 \u98ce\u9669",
            "content": "PCB \u65b9\u5411\u77ed\u671f\u9700\u6c42\u653e\u7f13\u3002",
            "source": "manual",
            "category": "company",
        }
        neutral = {
            "date": date,
            "title": "\u884c\u4e1a\u4f1a\u8bae\u8ba8\u8bba\u6280\u672f\u8def\u7ebf",
            "content": "\u672a\u51fa\u73b0\u660e\u786e\u8ba2\u5355\u548c\u98ce\u9669\u3002",
            "source": "manual",
        }

        print("[1] analyze positive news")
        row = analyze_news_item(positive, theme=theme, date=date)
        _assert(row["sentiment"] == "positive", "positive sentiment mismatch")
        _assert("StockA" in row["related_stocks"], "stock mapping missing")
        _assert("CPO" in row["related_labels"], "label mapping missing")
        _assert(row["impact_score"] > 50, "positive impact should be above base")

        print("[2] analyze negative news")
        row2 = analyze_news_item(negative, theme=theme, date=date)
        _assert(row2["sentiment"] == "negative", "negative sentiment mismatch")
        _assert("StockB" in row2["related_stocks"], "negative stock mapping missing")
        _assert(row2["impact_score"] < row["impact_score"], "negative impact should be lower than positive")

        print("[3] analyze list and save/query")
        df = build_and_save_news_signals([positive, negative, neutral], theme=theme, date=date)
        _assert(len(df) == 3, "news df length mismatch")
        saved = query_news_signals(theme=theme, date=date, limit=10)
        _assert(len(saved) == 3, "saved news count mismatch")
        _assert(saved.iloc[0]["impact_score"] >= saved.iloc[-1]["impact_score"], "news not sorted by impact")

        print("[4] json loader")
        json_path = tmp / "news.json"
        json_path.write_text(json.dumps({"news": [positive]}, ensure_ascii=False), encoding="utf-8")
        loaded = load_news_items_from_json(json_path)
        _assert(len(loaded) == 1 and loaded[0]["title"] == positive["title"], "json loader failed")

        print("[5] advisor includes persisted news")
        conn = get_connection()
        cursor = conn.cursor()
        cursor.execute("""
            INSERT INTO execution_signals
            (date, theme, code, name, action, execution_score, reason)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (date, theme, "000001", "StockA", "READY", 90.0, "trend confirmed"))
        cursor.execute("""
            INSERT INTO label_strength
            (date, theme, label, strength_score, avg_change_pct, up_ratio, amount,
             stock_count, leader_codes, leader_names, confidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (date, theme, "CPO", 88.0, 5.0, 0.8, 6e8, 8, "000001", "StockA", "high"))
        cursor.execute("""
            INSERT OR REPLACE INTO stock_daily
            (date, code, name, close, change_pct, amount, market_cap)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (date, "000001", "StockA", 10.0, 5.0, 5e8, 20e9))
        conn.commit()
        conn.close()

        report = build_advisor_report(theme=theme, date=date)
        _assert(len(report["news_signals"]) > 0, "advisor did not load news signals")
        _assert("\u65b0\u95fb" in report["summary"] or "news" in report["summary"].lower(), "advisor summary missing news context")
        _assert("StockA" in report["markdown"], "advisor markdown missing stock/news context")

        print("[6] no invented stocks")
        allowed = {stock["name"] for stock in stocks}
        for item in report["news_signals"]:
            for name in item.get("related_stocks", []):
                _assert(name in allowed, f"invented related stock: {name}")

    print("=" * 60)
    print("  News tests passed")
    print("=" * 60)


if __name__ == "__main__":
    run_tests()
