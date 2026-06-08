"""Post-market digest tests."""
import os
import tempfile
from pathlib import Path


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def run_tests():
    print("=" * 60)
    print("  Post-market digest tests")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmp_dir:
        os.environ["THEME_ALPHA_DB_PATH"] = str(Path(tmp_dir) / "post_market_digest_test.db")

        from theme_alpha.database.db import (
            get_connection,
            init_db,
            save_analyst_insights,
            save_signal,
        )
        import theme_alpha.engines.daily_report as daily_report

        init_db()
        date = "2026-06-05"
        theme = "AI"
        conn = get_connection()
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO market_status
            (date, status, sh_change, hs300_change, zz500_change, zz1000_change, cyb_change, detail)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (date, "STRONG", 1.2, 1.0, 0.8, 0.5, 1.5, "Market is stable."),
        )
        cursor.execute(
            """
            INSERT INTO theme_strength
            (date, theme, momentum_score, breadth_score, volume_score, strength_score, rank)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (date, "AI", 80, 75, 70, 78, 1),
        )
        conn.commit()
        conn.close()

        save_signal("buy", date, "Buy StockA after confirmation", theme=theme, code="000001", name="StockA")
        save_signal("sell", date, "Sell StockB if it loses support", theme=theme, code="000002", name="StockB")
        save_signal("risk", date, "Avoid chasing overheated names", theme=theme, code="000003", name="StockC")
        save_analyst_insights(theme, date, [{
            "date": date,
            "theme": theme,
            "analyst": "LeadAnalyst",
            "title": "AI remains the mainline",
            "content": "Mainline is still AI.",
            "theme_view": "bullish",
            "theme_judgment": "Focus on confirmed leaders.",
            "risk_tip": "Do not chase weak VWAP names.",
            "conviction": 4,
            "impact_score": 80,
        }])

        original_advisor = daily_report.build_advisor_report
        try:
            daily_report.build_advisor_report = lambda theme, date: {
                "summary": "AI summary: stay with mainline leaders and avoid weak rebounds.",
                "confidence": "high",
                "mainlines": [{"label": "CPO", "strength": 88}],
                "intraday": {"ready": [], "confirm": [], "avoid": []},
                "after_close_plan": [],
            }
            report = daily_report.generate_daily_report(date=date, theme=theme)
        finally:
            daily_report.build_advisor_report = original_advisor

        markdown = daily_report.report_to_markdown(report)
        required = [
            "STRONG",
            "AI",
            "Buy StockA after confirmation",
            "Sell StockB if it loses support",
            "Avoid chasing overheated names",
            "AI summary: stay with mainline leaders",
            "LeadAnalyst",
            "Do not chase weak VWAP names.",
        ]
        for text in required:
            _assert(text in markdown, f"post-market digest missing: {text}")

    print("\nAll post-market digest tests passed.")


if __name__ == "__main__":
    run_tests()
