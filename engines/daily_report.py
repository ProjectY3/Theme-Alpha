"""Daily Report Engine — 收盘复盘日报生成器"""
from datetime import datetime, timedelta
from typing import Optional

import pandas as pd

from theme_alpha.database.db import (
    init_db, get_latest_market_status, query_signals,
    query_stock_scores, query_theme_strength, query_theme_index,
    query_analyst_insights
)
from theme_alpha.engines.advisor import build_advisor_report
from theme_alpha.engines.analyst_insights import summarize_analyst_insights


def _market_section(date: str) -> dict:
    status = get_latest_market_status()
    if not status:
        return {"status": "UNKNOWN", "detail": "无市场数据"}
    return {
        "status": status["status"],
        "date": status["date"],
        "detail": status.get("detail", ""),
        "indices": {
            "sh": status.get("sh_change"),
            "hs300": status.get("hs300_change"),
            "zz500": status.get("zz500_change"),
            "zz1000": status.get("zz1000_change"),
            "cyb": status.get("cyb_change"),
        },
    }


def _theme_strength_section(top_n: int = 3) -> list:
    df = query_theme_strength()
    if df.empty:
        return []
    rows = df.head(top_n).to_dict(orient="records")
    for r in rows:
        idx_df = query_theme_index(r["theme"])
        latest_change = None
        if not idx_df.empty:
            latest_change = float(idx_df.sort_values("date").iloc[-1]["change_pct"])
        r["index_change"] = latest_change
    return rows


def _signals_section(date: str) -> dict:
    today_df = query_signals(days=1)
    if today_df.empty:
        return {"buy": [], "sell": [], "risk": [], "counts": {"buy": 0, "sell": 0, "risk": 0}}

    today_df = today_df[today_df["date"] == date] if date else today_df

    def _top(stype, n=5):
        sub = today_df[today_df["signal_type"] == stype]
        return sub.head(n)[["theme", "code", "name", "content", "level"]].to_dict(orient="records")

    return {
        "buy": _top("buy"),
        "sell": _top("sell"),
        "risk": _top("risk"),
        "counts": {
            "buy": int((today_df["signal_type"] == "buy").sum()),
            "sell": int((today_df["signal_type"] == "sell").sum()),
            "risk": int((today_df["signal_type"] == "risk").sum()),
        },
    }


def _rating_changes_section(theme: str, today: str, yesterday: str) -> dict:
    today_df = query_stock_scores(theme, today)
    yest_df = query_stock_scores(theme, yesterday)

    if today_df.empty or yest_df.empty:
        return {"upgraded": [], "downgraded": []}

    merged = today_df[["code", "name", "rating"]].merge(
        yest_df[["code", "rating"]].rename(columns={"rating": "rating_prev"}),
        on="code", how="inner"
    )
    rating_order = {"AAA": 5, "AA": 4, "A": 3, "B": 2, "C": 1}

    upgraded = []
    downgraded = []
    for _, r in merged.iterrows():
        cur = rating_order.get(r["rating"], 0)
        prev = rating_order.get(r["rating_prev"], 0)
        if cur > prev:
            upgraded.append({
                "code": r["code"], "name": r["name"],
                "from": r["rating_prev"], "to": r["rating"],
            })
        elif cur < prev:
            downgraded.append({
                "code": r["code"], "name": r["name"],
                "from": r["rating_prev"], "to": r["rating"],
            })
    return {"upgraded": upgraded, "downgraded": downgraded}



def _advisor_section(
    theme: str, date: str, initialize_schema: bool = True
) -> dict | None:
    try:
        report = build_advisor_report(
            theme, date, initialize_schema=initialize_schema
        )
        intraday = report.get("intraday", {})
        return {
            "summary": report.get("summary"),
            "confidence": report.get("confidence"),
            "mainlines": report.get("mainlines", []),
            "ready": intraday.get("ready", []),
            "confirm": intraday.get("confirm", []),
            "avoid": intraday.get("avoid", []),
            "after_close_plan": report.get("after_close_plan", []),
        }
    except Exception as exc:
        print(f"[DailyReport] advisor section failed: {exc}")
        return None


def _analyst_insights_section(theme: str, date: str) -> list:
    df = query_analyst_insights(theme=theme, date=date, limit=5)
    if df.empty:
        return []
    return summarize_analyst_insights(df, limit=5)


def generate_daily_report(
    date: str = None, theme: str = "AI", initialize_schema: bool = True
) -> dict:
    """生成结构化日报字典"""
    if initialize_schema:
        init_db()
    if date is None:
        date = datetime.now().strftime("%Y-%m-%d")

    yesterday = (datetime.strptime(date, "%Y-%m-%d") - timedelta(days=1)).strftime("%Y-%m-%d")

    return {
        "date": date,
        "market": _market_section(date),
        "theme_strength_top": _theme_strength_section(top_n=3),
        "signals": _signals_section(date),
        "rating_changes": _rating_changes_section(theme, date, yesterday),
        "advisor": _advisor_section(
            theme, date, initialize_schema=initialize_schema
        ),
        "analyst_insights": _analyst_insights_section(theme, date),
    }


def report_to_markdown(report: dict) -> str:
    """字典版 → Markdown（用于飞书推送）"""
    lines = [f"# Theme Alpha 收盘复盘 — {report['date']}", ""]

    m = report["market"]
    lines.append(f"## 市场状态：{m['status']}")
    if m.get("detail"):
        lines.append(f"> {m['detail']}")
    lines.append("")

    lines.append("## 主题强度 TOP3")
    if not report["theme_strength_top"]:
        lines.append("- 暂无数据")
    else:
        for r in report["theme_strength_top"]:
            chg = r.get("index_change")
            chg_str = f" ({chg:+.2f}%)" if chg is not None else ""
            lines.append(
                f"- #{r['rank']} **{r['theme']}**{chg_str} | "
                f"强度 {r['strength_score']:.1f} "
                f"(动量 {r['momentum_score']:.0f} / 广度 {r['breadth_score']:.0f} / 量能 {r['volume_score']:.0f})"
            )
    lines.append("")

    s = report["signals"]
    counts = s["counts"]
    lines.append(f"## 当日信号 — 买 {counts['buy']} / 卖 {counts['sell']} / 风险 {counts['risk']}")
    if s["buy"]:
        lines.append("\n**买入信号：**")
        for sig in s["buy"]:
            lines.append(f"- {sig['content']}")
    if s["sell"]:
        lines.append("\n**卖出信号：**")
        for sig in s["sell"]:
            lines.append(f"- {sig['content']}")
    if s["risk"]:
        lines.append("\n**风险预警：**")
        for sig in s["risk"]:
            lines.append(f"- {sig['content']}")
    lines.append("")

    rc = report["rating_changes"]
    lines.append("## 评级变化")
    if rc["upgraded"]:
        lines.append("\n**升级：**")
        for r in rc["upgraded"]:
            lines.append(f"- {r['name']}({r['code']}) {r['from']} → **{r['to']}**")
    if rc["downgraded"]:
        lines.append("\n**降级：**")
        for r in rc["downgraded"]:
            lines.append(f"- {r['name']}({r['code']}) {r['from']} → **{r['to']}**")
    if not rc["upgraded"] and not rc["downgraded"]:
        lines.append("- 无变化")

    advisor = report.get("advisor") or {}
    lines.append("")
    lines.append("## AI Summary")
    if advisor.get("summary"):
        confidence = advisor.get("confidence") or "normal"
        lines.append(f"- Confidence: {confidence}")
        lines.append(f"- {advisor['summary']}")
    else:
        lines.append("- No AI summary available for this date.")

    insights = report.get("analyst_insights") or []
    lines.append("")
    lines.append("## Analyst Insights")
    if insights:
        for item in insights:
            analyst = item.get("analyst") or "-"
            title = item.get("title") or "-"
            view = item.get("theme_view") or "neutral"
            judgment = item.get("theme_judgment") or ""
            risk_tip = item.get("risk_tip") or ""
            lines.append(f"- **{analyst}** | {view} | {title}")
            if judgment:
                lines.append(f"  - Judgment: {judgment}")
            if risk_tip:
                lines.append(f"  - Risk: {risk_tip}")
    else:
        lines.append("- No archived analyst insights for this date.")

    return "\n".join(lines)


if __name__ == "__main__":
    report = generate_daily_report()
    print(report_to_markdown(report))
