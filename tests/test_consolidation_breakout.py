"""Tests for consolidation breakout signal detection."""
import os
import sys
import tempfile
from pathlib import Path

# Ensure theme_alpha is on the path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import pandas as pd
import numpy as np
import pytest

from theme_alpha.engines.consolidation_breakout import (
    _detect_single,
    generate_consolidation_breakout_signals,
    DEFAULT_LOOKBACK,
    DEFAULT_MIN_FLIPS,
    DEFAULT_MAX_RANGE_PCT,
    DEFAULT_MIN_VOLUME_RATIO,
    LABEL,
)


def _make_daily(code: str, name: str, rows: list[dict]) -> pd.DataFrame:
    """Build a stock_daily DataFrame from row dicts."""
    df = pd.DataFrame(rows)
    df["code"] = code
    df["name"] = name
    return df


def _patch_query(func, df):
    """Monkey-patch query_stock_daily to return synthetic data."""
    import theme_alpha.engines.consolidation_breakout as mod
    original = mod.query_stock_daily
    mod.query_stock_daily = lambda c, **kw: df if c == df["code"].iloc[0] else pd.DataFrame()
    return original


def _make_consolidation_pattern(
    code: str = "000001",
    name: str = "测试股",
    lookback: int = DEFAULT_LOOKBACK,
    range_pct: float = 10.0,
    flips: int = 5,
    vol_ratio: float = 1.5,
    breakout_pct: float = 2.0,
) -> tuple[pd.DataFrame, dict]:
    """Generate synthetic consolidation + breakout data.

    Args:
        range_pct: Consolidation range in percent
        flips: Number of red-green alternations
        vol_ratio: Today volume / average volume
        breakout_pct: How much today's close exceeds consolidation high
    """
    np.random.seed(42)
    base_price = 100.0
    half_range = range_pct / 2 / 100  # e.g. 5% → 0.025

    rows = []
    dates = pd.date_range(end="2026-06-18", periods=lookback + 1, freq="B")

    # Build consolidation days with oscillation
    for i in range(lookback):
        # Oscillate between -half_range and +half_range
        direction = 1 if (i // (lookback // flips)) % 2 == 0 else -1
        noise = np.random.uniform(-0.005, 0.005)
        change = direction * (half_range / (flips / 2)) + noise
        close = base_price * (1 + change)
        high = close * (1 + abs(noise) * 2)
        low = close * (1 - abs(noise) * 2)
        vol = 1_000_000 + np.random.uniform(-200_000, 200_000)

        rows.append({
            "date": dates[i].strftime("%Y-%m-%d"),
            "open": base_price,
            "close": close,
            "high": high,
            "low": low,
            "volume": vol,
            "amount": vol * close,
            "change_pct": (close / base_price - 1) * 100,
            "turnover": 1.0,
            "market_cap": 1e10,
        })
        base_price = close

    # Today: breakout
    consolidation_high = max(r["high"] for r in rows)
    today_close = consolidation_high * (1 + breakout_pct / 100)
    avg_vol = np.mean([r["volume"] for r in rows])
    today_vol = avg_vol * vol_ratio

    rows.append({
        "date": dates[-1].strftime("%Y-%m-%d"),
        "open": consolidation_high,
        "close": today_close,
        "high": today_close * 1.01,
        "low": consolidation_high * 0.99,
        "volume": today_vol,
        "amount": today_vol * today_close,
        "change_pct": (today_close / consolidation_high - 1) * 100,
        "turnover": 2.0,
        "market_cap": 1e10,
    })

    df = pd.DataFrame(rows)
    df["code"] = code
    df["name"] = name
    expected = {
        "label": LABEL,
        "breakout_pct": round(breakout_pct, 2),
        "volume_ratio": round(vol_ratio, 2),
    }
    return df, expected


def test_detect_basic_consolidation_breakout():
    """Should detect a textbook consolidation breakout."""
    df, expected = _make_consolidation_pattern("000001", "测试股")
    original = _patch_query("000001", df)

    try:
        result = _detect_single("000001", "测试股")
        assert result is not None, "Should detect the pattern"
        assert result["label"] == LABEL
        assert result["breakout_pct"] == pytest.approx(expected["breakout_pct"], abs=0.1)
        assert result["volume_ratio"] == pytest.approx(expected["volume_ratio"], abs=0.1)
        assert result["score"] >= 50, f"Score too low: {result['score']}"
    finally:
        import theme_alpha.engines.consolidation_breakout as mod
        mod.query_stock_daily = original


def test_reject_one_sided_rally():
    """Should reject stocks that only go up (no consolidation)."""
    df, _ = _make_consolidation_pattern("000002", "单边涨", flips=1)
    original = _patch_query("000002", df)

    try:
        result = _detect_single("000002", "单边涨")
        assert result is None, "Should reject one-sided rally"
    finally:
        import theme_alpha.engines.consolidation_breakout as mod
        mod.query_stock_daily = original


def test_reject_wide_range():
    """Should reject consolidation with range > 15%."""
    df, _ = _make_consolidation_pattern("000003", "宽幅震荡", range_pct=20.0)
    original = _patch_query("000003", df)

    try:
        result = _detect_single("000003", "宽幅震荡")
        assert result is None, "Should reject range > 15%"
    finally:
        import theme_alpha.engines.consolidation_breakout as mod
        mod.query_stock_daily = original


def test_reject_no_breakout():
    """Should reject if today doesn't break consolidation high."""
    df, _ = _make_consolidation_pattern("000004", "没突破", breakout_pct=-1.0)
    original = _patch_query("000004", df)

    try:
        result = _detect_single("000004", "没突破")
        assert result is None, "Should reject if no breakout"
    finally:
        import theme_alpha.engines.consolidation_breakout as mod
        mod.query_stock_daily = original


def test_reject_low_volume():
    """Should reject if volume expansion is too weak."""
    df, _ = _make_consolidation_pattern("000005", "无量突破", vol_ratio=1.05)
    original = _patch_query("000005", df)

    try:
        result = _detect_single("000005", "无量突破")
        assert result is None, "Should reject weak volume"
    finally:
        import theme_alpha.engines.consolidation_breakout as mod
        mod.query_stock_daily = original


def test_score_strong_breakout():
    """Strong breakout with high volume should score higher."""
    df_weak, _ = _make_consolidation_pattern("000006", "弱突破", breakout_pct=0.5, vol_ratio=1.3)
    df_strong, _ = _make_consolidation_pattern("000007", "强突破", breakout_pct=5.0, vol_ratio=3.0)

    orig6 = _patch_query("000006", df_weak)
    result_weak = _detect_single("000006", "弱突破")
    import theme_alpha.engines.consolidation_breakout as mod
    mod.query_stock_daily = orig6

    orig7 = _patch_query("000007", df_strong)
    result_strong = _detect_single("000007", "强突破")
    mod.query_stock_daily = orig7

    assert result_weak is not None
    assert result_strong is not None
    assert result_strong["score"] > result_weak["score"], (
        f"Strong breakout should score higher: {result_strong['score']} vs {result_weak['score']}"
    )


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
