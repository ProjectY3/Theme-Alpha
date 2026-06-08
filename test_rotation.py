"""Tests for Phase D Market Flow / Rotation Engine."""
import json
from pathlib import Path

import pytest

from theme_alpha.database.db import init_db, get_connection
from theme_alpha.engines.rotation import (
    build_rotation_summary,
    calculate_label_rotation,
    calculate_market_style,
    filter_stocks_with_rotation,
    identify_mainline,
)


@pytest.fixture
def setup_test_data(tmp_path, monkeypatch):
    """Prepare isolated synthetic data without touching real theme configs."""
    init_db()

    theme = "TEST_ROTATION"
    today = "2024-06-04"
    yesterday = "2024-06-03"
    codes = [f"00000{i}" for i in range(1, 9)]

    themes_root = tmp_path / "themes"
    theme_dir = themes_root / theme
    theme_dir.mkdir(parents=True)

    stocks = [
        {"code": "000001", "name": "StockA"},
        {"code": "000002", "name": "StockB"},
        {"code": "000003", "name": "StockC"},
        {"code": "000004", "name": "StockD"},
        {"code": "000005", "name": "StockE"},
        {"code": "000006", "name": "StockF"},
        {"code": "000007", "name": "StockG"},
        {"code": "000008", "name": "StockH"},
    ]
    (theme_dir / "stocks.json").write_text(
        json.dumps({"theme_name": theme, "stocks": stocks}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    (theme_dir / "concepts.json").write_text(
        json.dumps(
            {
                "StockA": ["CPO", "Optics"],
                "StockB": ["CPO", "Compute"],
                "StockC": ["Optics"],
                "StockD": ["PCB"],
                "StockE": ["Compute"],
                "StockF": ["Server"],
                "StockG": ["CPO"],
                "StockH": ["Compute", "Server"],
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    import theme_alpha.config as config_module

    monkeypatch.setattr(config_module, "THEMES_DIR", themes_root)

    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM label_strength WHERE theme = ?", (theme,))
    cursor.execute("DELETE FROM execution_signals WHERE theme = ?", (theme,))
    cursor.execute(
        f"DELETE FROM stock_daily WHERE code IN ({','.join(['?'] * len(codes))})",
        codes,
    )

    yesterday_labels = [
        ("Optics", 90.0, 4.0, 0.75, 5e8, 7, "000003", "StockC", "normal"),
        ("CPO", 75.0, 3.5, 0.70, 5e8, 8, "000001,000002", "StockA,StockB", "normal"),
        ("PCB", 65.0, 2.5, 0.60, 3e8, 6, "000004", "StockD", "normal"),
        ("Compute", 60.0, 2.0, 0.55, 2.5e8, 5, "000005", "StockE", "low"),
        ("Server", 55.0, 1.5, 0.50, 2e8, 4, "000006", "StockF", "normal"),
    ]
    today_labels = [
        ("CPO", 85.5, 5.2, 0.85, 8e8, 10, "000001,000002,000007", "StockA,StockB,StockG", "high"),
        ("Compute", 80.0, 4.8, 0.80, 7e8, 8, "000005,000008", "StockE,StockH", "normal"),
        ("Optics", 72.0, 3.2, 0.70, 5e8, 7, "000003", "StockC", "normal"),
        ("PCB", 60.0, 2.0, 0.55, 3e8, 6, "000004", "StockD", "normal"),
        ("Server", 45.0, 0.5, 0.40, 1.5e8, 3, "000006", "StockF", "low"),
    ]
    for label_date, rows in [(yesterday, yesterday_labels), (today, today_labels)]:
        for label_data in rows:
            cursor.execute(
                """
                INSERT INTO label_strength
                (date, theme, label, strength_score, avg_change_pct, up_ratio, amount,
                 stock_count, leader_codes, leader_names, confidence)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (label_date, theme, *label_data),
            )

    previous_market_days = ["2024-05-30", "2024-05-31", yesterday]
    for market_date in previous_market_days:
        for i, code in enumerate(codes, start=1):
            cursor.execute(
                """
                INSERT OR REPLACE INTO stock_daily
                (date, code, name, close, change_pct, amount, market_cap)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (market_date, code, f"Stock{chr(64 + i)}", 90 + i, 0.5, 1e8 + i * 1e7, 40e9 + i * 2e9),
            )

    today_stocks = [
        ("000001", "StockA", 150.0, 5.5, 8e8, 120e9),
        ("000002", "StockB", 120.0, 5.0, 6e8, 100e9),
        ("000003", "StockC", 100.0, 3.0, 4e8, 90e9),
        ("000004", "StockD", 80.0, 2.0, 3e8, 70e9),
        ("000005", "StockE", 90.0, 4.5, 5e8, 50e9),
        ("000006", "StockF", 70.0, 0.5, 2e8, 45e9),
        ("000007", "StockG", 60.0, -1.0, 1.5e8, 30e9),
        ("000008", "StockH", 50.0, 4.0, 4e8, 28e9),
    ]
    for stock_data in today_stocks:
        cursor.execute(
            """
            INSERT OR REPLACE INTO stock_daily
            (date, code, name, close, change_pct, amount, market_cap)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (today, *stock_data),
        )

    today_signals = [
        ("000001", "StockA", "READY", 85.0, "trend and volume confirmed"),
        ("000002", "StockB", "READY", 82.0, "trend confirmed"),
        ("000005", "StockE", "CONFIRM", 78.0, "wait for confirmation"),
        ("000003", "StockC", "READY", 75.0, "trend confirmed"),
        ("000004", "StockD", "WAIT", 60.0, "position is extended"),
        ("000006", "StockF", "AVOID", 45.0, "weak trend"),
    ]
    yesterday_signals = [
        ("000004", "StockD", "READY", 88.0, "yesterday pcb ready"),
    ]
    for signal_date, rows in [(today, today_signals), (yesterday, yesterday_signals)]:
        for signal_data in rows:
            cursor.execute(
                """
                INSERT INTO execution_signals
                (date, theme, code, name, action, execution_score, reason)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (signal_date, theme, *signal_data),
            )

    conn.commit()
    conn.close()

    yield theme, today, yesterday

    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM label_strength WHERE theme = ?", (theme,))
    cursor.execute("DELETE FROM execution_signals WHERE theme = ?", (theme,))
    cursor.execute(
        f"DELETE FROM stock_daily WHERE code IN ({','.join(['?'] * len(codes))})",
        codes,
    )
    conn.commit()
    conn.close()


def test_calculate_market_style(setup_test_data):
    theme, today, _ = setup_test_data

    style = calculate_market_style(theme, today)

    assert style["style"] in ["aggressive", "defensive", "neutral"]
    assert style["large_vs_small"] in ["large_cap", "small_cap", "balanced"]
    assert style["volume_trend"] in ["surge", "normal", "shrink", "unknown"]
    assert style["confidence"] in ["high", "normal", "low"]
    assert style["metrics"]["date"] == today
    assert style["metrics"]["cap_basis"] == "market_cap"
    assert style["metrics"]["amount_ratio"] is not None


def test_calculate_label_rotation(setup_test_data):
    theme, today, _ = setup_test_data

    df_rotation = calculate_label_rotation(theme, today)

    assert not df_rotation.empty
    assert {"label", "rank", "rank_change", "amount_flow_score", "amount_ratio"}.issubset(df_rotation.columns)

    cpo_row = df_rotation[df_rotation["label"] == "CPO"].iloc[0]
    assert cpo_row["rank"] == 1
    assert cpo_row["rank_change"] == 1
    assert cpo_row["amount_ratio"] == pytest.approx(1.6)

    compute_row = df_rotation[df_rotation["label"] == "Compute"].iloc[0]
    assert compute_row["rank"] == 2
    assert compute_row["rank_change"] == 2


def test_explicit_date_uses_requested_label_date(setup_test_data):
    theme, _, yesterday = setup_test_data

    df_rotation = calculate_label_rotation(theme, yesterday)

    assert not df_rotation.empty
    assert df_rotation.iloc[0]["label"] == "Optics"
    assert set(df_rotation["date"]) == {yesterday}


def test_single_stock_surge_low_confidence(setup_test_data):
    theme, today, _ = setup_test_data

    mainline = identify_mainline(theme, today)
    primary_label_names = [label["label"] for label in mainline["primary_labels"]]

    assert "Server" not in primary_label_names


def test_amount_surge_identification(setup_test_data):
    theme, today, _ = setup_test_data

    df_rotation = calculate_label_rotation(theme, today)
    cpo_row = df_rotation[df_rotation["label"] == "CPO"].iloc[0]

    assert cpo_row["amount_ratio"] == pytest.approx(1.6)
    assert cpo_row["amount_flow_score"] > 60


def test_rank_change_calculation(setup_test_data):
    theme, today, _ = setup_test_data

    df_rotation = calculate_label_rotation(theme, today)

    compute_row = df_rotation[df_rotation["label"] == "Compute"].iloc[0]
    assert compute_row["rank_change"] == 2

    server_row = df_rotation[df_rotation["label"] == "Server"].iloc[0]
    assert server_row["rank_change"] == 0


def test_small_sample_low_confidence(setup_test_data):
    theme, today, _ = setup_test_data

    df_rotation = calculate_label_rotation(theme, today)

    server_row = df_rotation[df_rotation["label"] == "Server"].iloc[0]
    assert server_row["confidence"] == "low"
    assert server_row["stock_count"] == 3


def test_empty_data_no_crash():
    theme = "NONEXISTENT_THEME_XYZ"

    try:
        style = calculate_market_style(theme, "2024-06-04")
        assert style["confidence"] == "low"
    except (FileNotFoundError, KeyError):
        pass

    df_rotation = calculate_label_rotation(theme, "2024-06-04")
    assert df_rotation.empty

    try:
        mainline = identify_mainline(theme, "2024-06-04")
        assert mainline["confidence"] == "low"
        assert len(mainline["primary_labels"]) == 0
    except (FileNotFoundError, KeyError):
        pass


def test_identify_mainline(setup_test_data):
    theme, today, _ = setup_test_data

    mainline = identify_mainline(theme, today)

    assert "primary_labels" in mainline
    assert "secondary_labels" in mainline
    assert "avoid_labels" in mainline
    assert "market_style" in mainline

    primary_label_names = [label["label"] for label in mainline["primary_labels"]]
    assert "CPO" in primary_label_names
    assert "Compute" in primary_label_names


def test_filter_stocks_with_rotation(setup_test_data):
    theme, today, _ = setup_test_data

    candidates = filter_stocks_with_rotation(theme, today)

    assert len(candidates["ready_candidates"]) > 0
    first = candidates["ready_candidates"][0]
    assert "primary_label_count" in first
    assert "labels" in first


def test_filter_stocks_uses_requested_execution_date(setup_test_data):
    theme, _, yesterday = setup_test_data

    candidates = filter_stocks_with_rotation(theme, yesterday)

    assert [stock["code"] for stock in candidates["ready_candidates"]] == ["000004"]


def test_build_rotation_summary(setup_test_data):
    theme, today, _ = setup_test_data

    summary = build_rotation_summary(theme, today)

    assert "mainline" in summary
    assert "stock_candidates" in summary
    assert "market_style" in summary
    assert len(summary["mainline"]["primary_labels"]) > 0
    assert len(summary["stock_candidates"]["ready_candidates"]) > 0


def test_real_ai_theme_config_not_synthetic():
    repo_root = Path(__file__).parent
    stocks_path = repo_root / "themes" / "AI" / "stocks.json"
    data = json.loads(stocks_path.read_text(encoding="utf-8"))
    names = [stock["name"] for stock in data.get("stocks", [])]

    assert "\u4e2d\u9645\u65ed\u521b" in names
    assert names[:8] != ["StockA", "StockB", "StockC", "StockD", "StockE", "StockF", "StockG", "StockH"]


if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s"])
