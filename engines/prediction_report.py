"""预测 vs 实盘对比报表

每天盘后跑：拿昨天的 READY/CONFIRM 预测，对比今天的实际涨跌，
生成一目了然的命中率报告。

用法：
  from theme_alpha.engines.prediction_report import generate_prediction_report
  report = generate_prediction_report('AI')
"""
from __future__ import annotations

from datetime import date as date_type, timedelta

import pandas as pd

from theme_alpha.database.db import (
    init_db,
    query_execution_signals,
    query_theme_stocks_daily,
)
from theme_alpha.engines.notification import notify


def _get_prev_trading_day(date_str: str, daily_df: pd.DataFrame) -> str | None:
    """往前找最近一个有数据的交易日"""
    if daily_df.empty:
        return None
    dates = sorted(daily_df["date"].unique(), reverse=True)
    for d in dates:
        if d < date_str:
            return d
    return None


def generate_prediction_report(
    theme: str = "AI",
    date: str | None = None,
    push: bool = True,
) -> dict:
    """生成预测 vs 实盘对比报表

    拿昨天的 READY/CONFIRM 信号，看今天实际涨跌。
    """
    init_db()

    if date is None:
        date = date_type.today().isoformat()

    # 拿所有行情日期，找到昨天（前一个交易日）
    theme_codes = []  # Let's just query all codes from execution signals
    signals_yesterday = query_execution_signals(theme, date=None)
    if signals_yesterday.empty:
        return {"date": date, "total": 0, "hit_rate": 0, "message": "无历史信号"}

    # 拿到所有信号日期，找昨天是哪个交易日
    all_codes = signals_yesterday["code"].unique().tolist()
    daily_df = query_theme_stocks_daily(all_codes)
    prev_day = _get_prev_trading_day(date, daily_df)

    if prev_day is None:
        return {"date": date, "total": 0, "hit_rate": 0, "message": "找不到前一个交易日"}

    # 拿昨天的执行信号
    signals = query_execution_signals(theme, date=prev_day)
    watch = signals[signals["action"].isin(["READY", "CONFIRM"])]

    if watch.empty:
        return {
            "date": date,
            "prev_day": prev_day,
            "total": 0,
            "hit_rate": 0,
            "message": f"{prev_day} 无 READY/CONFIRM 信号",
        }

    # 对比今天实际涨跌
    today_prices = daily_df[daily_df["date"] == date]
    prev_prices = daily_df[daily_df["date"] == prev_day]

    results = []
    for _, row in watch.iterrows():
        code = row["code"]
        name = row.get("name", code)
        action = row["action"]

        prev_p = prev_prices[prev_prices["code"] == code]
        today_p = today_prices[today_prices["code"] == code]

        if prev_p.empty or today_p.empty:
            continue

        prev_close = float(prev_p.iloc[0]["close"])
        today_close = float(today_p.iloc[0]["close"])
        if prev_close == 0:
            continue

        change_pct = (today_close - prev_close) / prev_close * 100
        is_hit = change_pct > 0  # READY/CONFIRM 期望涨

        results.append({
            "code": code,
            "name": name,
            "action": action,
            "execution_score": row.get("execution_score", 0),
            "prev_close": prev_close,
            "today_close": today_close,
            "change_pct": round(change_pct, 2),
            "is_hit": is_hit,
        })

    if not results:
        return {"date": date, "prev_day": prev_day, "total": 0, "hit_rate": 0, "message": "无法对比（缺行情数据）"}

    # 排序：按涨跌幅
    results.sort(key=lambda x: x["change_pct"], reverse=True)

    total = len(results)
    hits = sum(1 for r in results if r["is_hit"])
    hit_rate = round(hits / total * 100, 1) if total > 0 else 0
    avg_return = round(sum(r["change_pct"] for r in results) / total, 2) if total > 0 else 0

    # 生成 Markdown 报表
    lines = [
        f"## 📊 预测 vs 实盘 — {prev_day} → {date}",
        f"",
        f"**命中率: {hits}/{total} ({hit_rate}%)** | 平均收益: {avg_return:+.2f}%",
        f"",
        f"| 股票 | 信号 | 昨日收盘 | 今日收盘 | 涨跌幅 | 结果 |",
        f"|------|------|----------|----------|--------|------|",
    ]

    for r in results:
        emoji = "✅" if r["is_hit"] else "❌"
        lines.append(
            f"| {r['name']}({r['code']}) | {r['action']} | {r['prev_close']:.2f} | {r['today_close']:.2f} | {r['change_pct']:+.2f}% | {emoji} |"
        )

    lines.append("")
    lines.append(f"> 盘前预测 {total} 只，命中 {hits} 只，命中率 {hit_rate}%")

    markdown = "\n".join(lines)

    # 推飞书
    if push and total > 0:
        notify(
            "prediction_report",
            markdown,
            level="info",
            title=f"预测 vs 实盘 — {theme} — {prev_day}→{date}",
            theme=theme,
            date=date,
        )

    return {
        "date": date,
        "prev_day": prev_day,
        "total": total,
        "hits": hits,
        "hit_rate": hit_rate,
        "avg_return": avg_return,
        "markdown": markdown,
        "results": results,
    }


if __name__ == "__main__":
    import json
    result = generate_prediction_report("AI", push=False)
    print(result.get("markdown", json.dumps(result, ensure_ascii=False, indent=2, default=str)))
