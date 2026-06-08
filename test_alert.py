"""Phase H Intraday Alert Engine tests."""
import os
import tempfile
from pathlib import Path


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def _sample_report():
    date = "2026-06-05"
    return {
        "date": date,
        "theme": "AI",
        "confidence": "high",
        "summary": "AI mainline is strong.",
        "mainlines": [
            {"label": "CPO", "strength": 88.5, "rank_change": 2, "leader_names": ["StockA"]},
            {"label": "PCB", "strength": 73.0, "rank_change": -1, "leader_names": ["StockB"]},
        ],
        "intraday": {
            "ready": [
                {"code": "000001", "name": "StockA", "execution_score": 91.2, "score": 91.2, "trigger": "pullback confirm", "reason": "trend and volume confirmed", "labels": ["CPO"]}
            ],
            "confirm": [
                {"code": "000002", "name": "StockB", "execution_score": 67.5, "score": 67.5, "trigger": "breakout confirm", "reason": "volume pending", "labels": ["PCB"]}
            ],
            "wait": [],
            "avoid": [
                {"code": "000003", "name": "StockC", "execution_score": 38.0, "score": 38.0, "trigger": "avoid chase", "reason": "5d gain overheated", "labels": ["Server"]}
            ],
        },
        "news_signals": [
            {"title": "CPO order acceleration", "sentiment": "positive", "impact_score": 82, "related_stocks": "StockA", "related_labels": "CPO", "implication": "demand improves"},
            {"title": "low impact meeting", "sentiment": "neutral", "impact_score": 30, "related_stocks": "", "related_labels": ""},
        ],
        "human_insights": [
            {"author": "top analyst", "title": "CPO capacity is still tight", "view": "bullish", "conviction": 5, "impact_score": 84, "related_stocks": "StockA", "related_labels": "CPO", "content": "track leaders"},
            {"author": "risk analyst", "title": "Server names are overheated", "view": "bearish", "conviction": 4, "impact_score": 78, "related_stocks": "StockC", "related_labels": "Server", "content": "avoid chasing"},
        ],
    }


def run_tests():
    print("=" * 60)
    print("  Intraday Alert Phase H tests")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp = Path(tmp_dir)
        os.environ["THEME_ALPHA_DB_PATH"] = str(tmp / "alert_test.db")

        from theme_alpha.database.db import init_db, query_alert_events, save_alert_events
        from theme_alpha.engines import alert as alert_engine
        from theme_alpha.engines.alert import build_and_save_intraday_alerts, generate_alerts_from_report

        init_db()
        report = _sample_report()
        date = report["date"]
        theme = report["theme"]

        print("[1] generate alerts from advisor report")
        alerts = generate_alerts_from_report(report)
        alert_types = {item["alert_type"] for item in alerts}
        _assert("MAINLINE" in alert_types, "MAINLINE alert missing")
        _assert("READY_STOCK" in alert_types, "READY_STOCK alert missing")
        _assert("CONFIRM_WATCH" in alert_types, "CONFIRM_WATCH alert missing")
        _assert("RISK_AVOID" in alert_types, "RISK_AVOID alert missing")
        _assert("NEWS" in alert_types, "NEWS alert missing")
        _assert("INSIGHT" in alert_types, "INSIGHT alert missing")
        _assert(not any(item.get("name") == "UnknownStock" for item in alerts), "alert invented a stock")
        _assert(all(item.get("dedupe_key") for item in alerts), "dedupe key missing")

        print("[2] save/query alerts are idempotent")
        save_alert_events(theme, date, alerts)
        save_alert_events(theme, date, alerts)
        df = query_alert_events(theme=theme, date=date, limit=50)
        _assert(len(df) == len(alerts), f"expected {len(alerts)} deduped alerts, got {len(df)}")
        _assert(set(df["alert_type"]) == alert_types, "queried alert types mismatch")

        print("[3] build_and_save uses Advisor report provider")
        original = alert_engine.build_advisor_report
        try:
            alert_engine.build_advisor_report = lambda theme, date=None: report
            built = build_and_save_intraday_alerts(theme=theme, date=date, push_feishu=False)
        finally:
            alert_engine.build_advisor_report = original
        _assert(len(built) == len(alerts), "build_and_save generated unexpected alert count")
        df2 = query_alert_events(theme=theme, date=date, limit=50)
        _assert(len(df2) == len(alerts), "build_and_save should not duplicate existing alerts")

        print("[4] empty report does not crash")
        empty_alerts = generate_alerts_from_report({"theme": theme, "date": date, "intraday": {}, "mainlines": []})
        _assert(empty_alerts == [], "empty report should generate no alerts")

        print("[5] severity classification")
        risk = [item for item in alerts if item["alert_type"] == "RISK_AVOID"][0]
        insight_risk = [item for item in alerts if item["alert_type"] == "INSIGHT" and item["severity"] == "warning"]
        _assert(risk["severity"] == "warning", "avoid alert should be warning")
        _assert(insight_risk, "bearish high-conviction insight should be warning")

    print("\nAll Phase H alert tests passed.")


if __name__ == "__main__":
    run_tests()
