"""Signal Engine — 买卖信号生成"""
import json
from datetime import datetime
from typing import Optional

import pandas as pd

from theme_alpha.config import load_signals_config
from theme_alpha.database.db import (
    init_db, save_signal, query_stock_scores, query_stock_daily,
    query_signals
)
from theme_alpha.engines.market import is_buy_blocked, get_current_status

RATING_ORDER = {"AAA": 5, "AA": 4, "A": 3, "B": 2, "C": 1}


def _is_above_ma(code: str, ma_period: int = 20) -> Optional[bool]:
    """判断个股是否在 N 日均线之上"""
    df = query_stock_daily(code)
    if df.empty or len(df) < ma_period:
        return None
    df = df.sort_values("date")
    ma = df["close"].rolling(window=ma_period).mean().iloc[-1]
    last_close = df["close"].iloc[-1]
    return bool(last_close > ma)


def _meets_rating(rating: str, min_rating: str) -> bool:
    return RATING_ORDER.get(rating, 0) >= RATING_ORDER.get(min_rating, 0)


def generate_buy_signals(theme: str, date: str = None) -> list:
    """根据评分生成买入信号"""
    config = load_signals_config()
    buy_cfg = config.get("buy", {})
    if not buy_cfg.get("enabled"):
        return []

    if buy_cfg.get("require_market_not_red") and is_buy_blocked():
        market = get_current_status()
        print(f"[Signal Engine] 市场 RED 状态，禁止生成买入信号 ({market['date']})")
        return []

    scores_df = query_stock_scores(theme, date)
    if scores_df.empty:
        print(f"[Signal Engine] {theme} 无评分数据")
        return []

    actual_date = scores_df["date"].iloc[0]
    min_rating = buy_cfg.get("min_rating", "AA")
    min_score = buy_cfg.get("min_final_score", 65)
    require_ma20 = buy_cfg.get("require_above_ma20", True)

    candidates = scores_df[
        scores_df["rating"].apply(lambda r: _meets_rating(r, min_rating))
        & (scores_df["final_score"] >= min_score)
    ]

    signals = []
    for _, row in candidates.iterrows():
        code = row["code"]
        if require_ma20:
            above = _is_above_ma(code, 20)
            if above is None or not above:
                continue

        content = (f"{row['name']}({code}) 评级 {row['rating']} "
                   f"综合分 {row['final_score']:.1f} | "
                   f"相关性 {row['correlation_score']:.1f} 技术 {row['tech_score']:.1f}")

        sid = save_signal(
            signal_type="buy",
            date=actual_date,
            content=content,
            level="info",
            theme=theme,
            code=code,
            name=row["name"],
            extra=json.dumps({
                "final_score": float(row["final_score"]),
                "rating": row["rating"],
            }, ensure_ascii=False),
        )
        signals.append({"id": sid, "code": code, "name": row["name"],
                        "content": content})

    print(f"[Signal Engine] {theme} 生成 {len(signals)} 个买入信号")
    return signals


def generate_sell_signals(theme: str, date: str = None) -> list:
    """根据评分降级生成卖出信号"""
    config = load_signals_config()
    sell_cfg = config.get("sell", {})
    if not sell_cfg.get("enabled"):
        return []

    scores_df = query_stock_scores(theme, date)
    if scores_df.empty:
        return []

    actual_date = scores_df["date"].iloc[0]
    drop_to = sell_cfg.get("rating_drop_to", ["B", "C"])
    require_below_ma60 = sell_cfg.get("below_ma60", True)

    candidates = scores_df[scores_df["rating"].isin(drop_to)]

    signals = []
    for _, row in candidates.iterrows():
        code = row["code"]
        if require_below_ma60:
            above = _is_above_ma(code, 60)
            if above is None or above:
                continue

        content = (f"{row['name']}({code}) 评级降至 {row['rating']} "
                   f"且跌破60日均线 | 综合分 {row['final_score']:.1f}")

        sid = save_signal(
            signal_type="sell",
            date=actual_date,
            content=content,
            level="warning",
            theme=theme,
            code=code,
            name=row["name"],
        )
        signals.append({"id": sid, "code": code, "name": row["name"],
                        "content": content})

    print(f"[Signal Engine] {theme} 生成 {len(signals)} 个卖出信号")
    return signals


def generate_risk_signals(theme: str) -> list:
    """生成个股风险信号（异常下跌）"""
    config = load_signals_config()
    risk_cfg = config.get("risk", {})
    if not risk_cfg.get("enabled"):
        return []

    scores_df = query_stock_scores(theme)
    if scores_df.empty:
        return []

    single_day_threshold = risk_cfg.get("single_day_drop_pct", -7.0)
    three_day_threshold = risk_cfg.get("three_day_drop_pct", -15.0)

    signals = []
    for _, row in scores_df.iterrows():
        code = row["code"]
        df = query_stock_daily(code)
        if df.empty or len(df) < 3:
            continue
        df = df.sort_values("date")
        last_change = df["change_pct"].iloc[-1]
        three_day_change = df["change_pct"].iloc[-3:].sum()

        triggered = None
        if last_change <= single_day_threshold:
            triggered = f"单日下跌 {last_change:.2f}%"
        elif three_day_change <= three_day_threshold:
            triggered = f"三日累计下跌 {three_day_change:.2f}%"

        if triggered:
            actual_date = df["date"].iloc[-1]
            content = f"{row['name']}({code}) 风险预警: {triggered}"
            sid = save_signal(
                signal_type="risk",
                date=actual_date,
                content=content,
                level="warning",
                theme=theme,
                code=code,
                name=row["name"],
            )
            signals.append({"id": sid, "code": code, "name": row["name"],
                            "content": content})

    print(f"[Signal Engine] {theme} 生成 {len(signals)} 个风险信号")
    return signals


def generate_market_signal(prev_status: str, curr_status: str, detail: str) -> Optional[dict]:
    """市场状态变化时生成信号"""
    if prev_status == curr_status:
        return None

    date = datetime.now().strftime("%Y-%m-%d")
    content = f"市场状态: {prev_status or '初始'} → {curr_status} | {detail}"
    level = "critical" if curr_status == "RED" else "warning" if curr_status == "ORANGE" else "info"

    sid = save_signal(
        signal_type="market",
        date=date,
        content=content,
        level=level,
        extra=json.dumps({"prev": prev_status, "curr": curr_status},
                         ensure_ascii=False),
    )
    print(f"[Signal Engine] 市场状态变化: {content}")
    return {"id": sid, "content": content, "level": level}


def run_all_signals(theme: str) -> dict:
    """运行所有信号生成"""
    init_db()
    print(f"[Signal Engine] 运行 {theme} 信号生成...")

    # 基础信号
    result = {
        "buy": generate_buy_signals(theme),
        "sell": generate_sell_signals(theme),
        "risk": generate_risk_signals(theme),
    }

    # 量价信号引擎
    from theme_alpha.engines.volume_price import generate_volume_price_signals
    vp_result = generate_volume_price_signals(theme)
    result["buy"].extend(vp_result["buy"])
    result["sell"].extend(vp_result["sell"])
    result["risk"].extend(vp_result["risk"])

    return result


if __name__ == "__main__":
    result = run_all_signals("AI")
    print(f"\n汇总: 买入 {len(result['buy'])} 个, 卖出 {len(result['sell'])} 个, 风险 {len(result['risk'])} 个")
