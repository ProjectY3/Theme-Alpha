"""Analyst insights archive and daily report tests."""
import json
import os
import tempfile
from pathlib import Path


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def run_tests():
    print("=" * 60)
    print("  Analyst insights tests")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp = Path(tmp_dir)
        os.environ["THEME_ALPHA_DB_PATH"] = str(tmp / "analyst_insights_test.db")

        import theme_alpha.config as config_module
        config_module.THEMES_DIR = tmp / "themes"
        theme = "TEST_ANALYST"
        date = "2026-06-05"
        theme_dir = config_module.THEMES_DIR / theme
        theme_dir.mkdir(parents=True)
        (theme_dir / "stocks.json").write_text(json.dumps({
            "stocks": [{"code": "000001", "name": "StockA"}]
        }), encoding="utf-8")
        (theme_dir / "concepts.json").write_text(json.dumps({
            "StockA": ["CPO"]
        }), encoding="utf-8")

        from theme_alpha.database.db import init_db, query_analyst_insights, query_human_insights
        from theme_alpha.engines.analyst_insights import (
            build_and_save_analyst_insights,
            load_analyst_insights_from_json,
            summarize_analyst_insights,
        )
        from theme_alpha.engines.daily_report import generate_daily_report, report_to_markdown

        init_db()

        insight = {
            "date": date,
            "theme": theme,
            "analyst": "LeadAnalyst",
            "title": "CPO mainline stays strong",
            "content": "StockA breaks out with CPO as the mainline.",
            "theme_view": "bullish",
            "theme_judgment": "CPO is still the primary line.",
            "risk_tip": "Do not chase if it loses VWAP.",
            "conviction": 5,
            "source_type": "manual",
        }

        print("[1] save analyst insights into permanent archive")
        df = build_and_save_analyst_insights([insight], theme=theme, date=date)
        _assert(len(df) == 1, "expected one normalized analyst insight")
        saved = query_analyst_insights(theme=theme, date=date, limit=10)
        _assert(len(saved) == 1, f"expected one archived analyst insight, got {len(saved)}")
        _assert(saved.iloc[0]["analyst"] == "LeadAnalyst", "analyst name was not archived")
        _assert(saved.iloc[0]["theme_judgment"] == "CPO is still the primary line.", "theme judgment missing")
        _assert(saved.iloc[0]["risk_tip"] == "Do not chase if it loses VWAP.", "risk tip missing")
        _assert(saved.iloc[0]["impact_score"] > 50, "impact score should preserve conviction")

        print("[2] mirror analyst insights into advisor context")
        mirrored = query_human_insights(theme=theme, date=date, active_only=True, limit=10)
        _assert(len(mirrored) == 1, "analyst insight should mirror into human insight context")
        _assert(mirrored.iloc[0]["author"] == "LeadAnalyst", "mirrored author mismatch")

        print("[3] load analyst insights from json")
        json_path = tmp / "analyst_insights.json"
        json_path.write_text(json.dumps({"analyst_insights": [insight]}, ensure_ascii=False), encoding="utf-8")
        loaded = load_analyst_insights_from_json(json_path)
        _assert(len(loaded) == 1 and loaded[0]["analyst"] == "LeadAnalyst", "json analyst insight loader failed")

        print("[4] summarize insights for post-market report")
        summary = summarize_analyst_insights(saved)
        _assert(summary[0]["analyst"] == "LeadAnalyst", "summary analyst missing")
        _assert(summary[0]["risk_tip"] == "Do not chase if it loses VWAP.", "summary risk tip missing")

        print("[5] daily report includes analyst insights")
        report = generate_daily_report(date=date, theme=theme)
        _assert(len(report["analyst_insights"]) == 1, "daily report should include analyst insights")
        markdown = report_to_markdown(report)
        _assert("LeadAnalyst" in markdown, "daily markdown should include analyst name")
        _assert("Do not chase if it loses VWAP." in markdown, "daily markdown should include risk tip")

        print("[6] standalone analyst insight input script")
        from theme_alpha.scripts.add_analyst_insight import import_analyst_insights

        second = dict(insight)
        second["title"] = "Second archive item"
        second_path = tmp / "analyst_insights_second.json"
        second_path.write_text(json.dumps([second], ensure_ascii=False), encoding="utf-8")
        imported = import_analyst_insights(second_path, theme=theme, date=date)
        _assert(imported["imported"] == 1, "standalone script should import one insight")
        saved_after_script = query_analyst_insights(theme=theme, date=date, limit=10)
        _assert(len(saved_after_script) == 2, "script import should persist another analyst insight")

        print("[7] bundled analyst insight template is importable")
        template_path = Path(__file__).resolve().parent / "docs" / "analyst_insights.template.json"
        template_items = load_analyst_insights_from_json(template_path)
        _assert(len(template_items) >= 1, "analyst insight template should contain at least one item")
        _assert("risk_tip" in template_items[0], "analyst insight template should include risk_tip")

    print("\nAll analyst insights tests passed.")


if __name__ == "__main__":
    run_tests()
