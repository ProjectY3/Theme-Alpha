"""Consolidation Breakout Signal — 红绿交织窄幅突破型.

Detects the pattern:
  1. 10–20 days of narrow-range consolidation (range ≤ 15%)
  2. Red-green candle alternation (至少 3 次红绿切换)
  3. Today's close breaks above the consolidation high
  4. Mild volume expansion (≥ 1.2× average)
  5. Close above consolidation high confirmed
"""

import json
from typing import Optional

import pandas as pd
import numpy as np

from theme_alpha.database.db import (
    init_db, save_signal, query_stock_daily, query_theme_stocks_daily,
)
from theme_alpha.config import load_theme_config


DEFAULT_LOOKBACK = 20
DEFAULT_MIN_FLIPS = 3
DEFAULT_MAX_RANGE_PCT = 15.0
DEFAULT_MIN_VOLUME_RATIO = 1.2
LABEL = "红绿交织窄幅突破型"


def _detect_single(code: str, name: str, lookback: int = DEFAULT_LOOKBACK) -> Optional[dict]:
    """Check one stock for consolidation breakout pattern.

    Returns dict with signal details if pattern detected, None otherwise.
    """
    df = query_stock_daily(code)
    if df.empty:
        return None

    df = df.sort_values("date")
    if len(df) < lookback + 1:
        return None

    # Split into consolidation window (history) + today
    history = df.iloc[-(lookback + 1):-1]
    today = df.iloc[-1]

    changes = history["change_pct"].values

    # 1. Not one-sided — must have both red and green days
    up_days = (changes > 0).sum()
    down_days = (changes < 0).sum()
    if up_days < 1 or down_days < 1:
        return None

    # 2. At least N red-green flips
    flips = int(np.sum(np.diff(np.sign(changes)) != 0))
    if flips < DEFAULT_MIN_FLIPS:
        return None

    # 3. Consolidation range ≤ 15%
    range_high = history["high"].max()
    range_low = history["low"].min()
    if range_low <= 0:
        return None
    range_pct = (range_high / range_low - 1) * 100
    if range_pct > DEFAULT_MAX_RANGE_PCT:
        return None

    # 4. Today breaks consolidation high
    if float(today["close"]) <= float(range_high):
        return None

    # 5. Volume expansion (mild)
    avg_vol = history["volume"].mean()
    if avg_vol <= 0:
        return None
    vol_ratio = float(today["volume"]) / float(avg_vol)
    if vol_ratio < DEFAULT_MIN_VOLUME_RATIO:
        return None

    # 6. Scoring
    breakout_pct = (float(today["close"]) / float(range_high) - 1) * 100
    score = min(100.0, max(0.0, breakout_pct * 8 + vol_ratio * 15 + 50))

    return {
        "code": code,
        "name": name,
        "label": LABEL,
        "score": round(score, 1),
        "breakout_pct": round(breakout_pct, 2),
        "volume_ratio": round(vol_ratio, 2),
        "range_pct": round(range_pct, 1),
        "flips": flips,
        "days": len(changes),
        "consolidation_high": round(float(range_high), 2),
        "today_close": round(float(today["close"]), 2),
    }


def generate_consolidation_breakout_signals(
    theme: str,
    date: str = None,
    min_score: float = 50.0,
    lookback: int = DEFAULT_LOOKBACK,
) -> list[dict]:
    """Scan all theme stocks for consolidation breakout patterns.

    Args:
        theme: Theme name (e.g. "AI")
        date: Trading date (None = latest available)
        min_score: Minimum signal score to include
        lookback: Consolidation window in days

    Returns:
        List of signal dicts with code, name, score, etc.
    """
    config = load_theme_config(theme)
    stocks = config.get("stocks", [])
    if not stocks:
        print(f"[Consolidation Breakout] {theme} 无成分股配置")
        return []

    codes = [s["code"] for s in stocks]

    # Determine date from data
    daily_df = query_theme_stocks_daily(codes)
    if daily_df.empty:
        print(f"[Consolidation Breakout] {theme} 无日线数据，跳过")
        return []

    if date is None:
        date = daily_df["date"].max()

    signals = []
    for stock in stocks:
        code = stock["code"]
        name = stock["name"]
        result = _detect_single(code, name, lookback=lookback)
        if result is None:
            continue
        if result["score"] < min_score:
            continue

        content = (
            f"🔍 {LABEL} | {name}({code})\n"
            f"震荡区间 {result['days']}日 波幅{result['range_pct']:.1f}% "
            f"红绿切换{result['flips']}次\n"
            f"今日突破 {result['breakout_pct']:.2f}% | "
            f"量比 {result['volume_ratio']:.1f}× | "
            f"信号分 {result['score']:.0f}"
        )

        sid = save_signal(
            signal_type="consolidation_breakout",
            date=date,
            content=content,
            level="info",
            theme=theme,
            code=code,
            name=name,
            extra=json.dumps(result, ensure_ascii=False),
        )
        signals.append({"id": sid, "code": code, "name": name, "content": content})

    print(
        f"[Consolidation Breakout] {theme} 扫描 {len(stocks)} 只, "
        f"命中 {len(signals)} 个信号"
    )
    return signals


if __name__ == "__main__":
    import sys

    init_db()
    theme = sys.argv[1] if len(sys.argv) > 1 else "AI"
    signals = generate_consolidation_breakout_signals(theme)
    for sig in signals:
        print(sig["content"])
        print()
