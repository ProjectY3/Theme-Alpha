"""Phase E Advisor Engine.

Aggregates existing Theme Alpha signals into practical intraday and after-close advice.
The engine is deterministic in Phase E: it summarizes existing data and never invents stocks.
"""
import os
from datetime import datetime
from pathlib import Path
from typing import Any

from theme_alpha.config import BASE_DIR, load_advisor_config
from theme_alpha.engines.analyst import collect_analyst_data_pack
from theme_alpha.database.db import init_db, query_human_insights, query_news_signals
from theme_alpha.engines.insight import summarize_human_insights
from theme_alpha.engines.news import summarize_news_signals


def _t(text: str) -> str:
    """Decode ASCII-safe unicode strings and pass through already-decoded text."""
    try:
        return text.encode("ascii").decode("unicode_escape")
    except UnicodeEncodeError:
        return text


def _as_float(value: Any, default: float = 0.0) -> float:
    try:
        if value is None:
            return default
        return float(value)
    except (TypeError, ValueError):
        return default


def _stock_item(stock: dict, primary_labels: list[str] | None = None) -> dict:
    primary_labels = primary_labels or []
    labels = stock.get("labels") or []
    primary_overlap = sum(1 for label in labels if label in primary_labels)
    return {
        "code": stock.get("code"),
        "name": stock.get("name"),
        "action": stock.get("action"),
        "score": _as_float(stock.get("score", stock.get("execution_score"))),
        "execution_score": _as_float(stock.get("execution_score", stock.get("score"))),
        "reason": stock.get("reason") or _t("\u7cfb\u7edf\u4fe1\u53f7\u5339\u914d"),
        "labels": labels,
        "primary_label_count": int(stock.get("primary_label_count") or primary_overlap),
        "trigger": _trigger_for_action(stock),
        "risk": _risk_for_stock(stock),
    }


def _trigger_for_action(stock: dict) -> str:
    action = stock.get("action")
    amount_ratio = _as_float(stock.get("amount_ratio"))
    ma20_deviation = _as_float(stock.get("ma20_deviation"))
    if action == "READY":
        if amount_ratio and amount_ratio < 1.2:
            return _t("\u9700\u8981\u91cf\u80fd\u7ee7\u7eed\u653e\u5927\uff0c\u5426\u5219\u4e0d\u8ffd")
        return _t("\u8d8b\u52bf\u4e0e\u4f4d\u7f6e\u5df2\u786e\u8ba4\uff0c\u7b49\u76d8\u4e2d\u56de\u8e29\u6216\u7a81\u7834\u786e\u8ba4")
    if action == "CONFIRM":
        if ma20_deviation > 0.08:
            return _t("\u7b49\u5f85\u56de\u8e29\u4e0d\u7834 MA20 \u6216\u91cf\u80fd\u518d\u786e\u8ba4")
        return _t("\u653e\u91cf\u7a81\u7834\u6216\u7ad9\u7a33\u77ed\u671f\u5747\u7ebf\u540e\u518d\u8f6c READY")
    if action == "WAIT":
        return _t("\u7b49\u5f85\u8d8b\u52bf\u4fee\u590d\u548c\u91cf\u80fd\u56de\u5347")
    if action == "AVOID":
        return _t("\u4e0d\u63d0\u524d\u8ffd\u9ad8\uff0c\u7b49\u98ce\u9669\u4fe1\u53f7\u89e3\u9664")
    return _t("\u7b49\u5f85\u66f4\u660e\u786e\u7684\u6280\u672f\u89e6\u53d1")


def _risk_for_stock(stock: dict) -> str:
    reason = stock.get("reason") or ""
    action = stock.get("action")
    if action == "AVOID":
        return reason or _t("\u5df2\u89e6\u53d1\u98ce\u9669\u6761\u4ef6")
    gain_5d = _as_float(stock.get("gain_5d"))
    if gain_5d > 0.15:
        return _t("5\u65e5\u6da8\u5e45\u504f\u9ad8\uff0c\u9632\u6b62\u8ffd\u9ad8")
    return _t("\u82e5\u8dcc\u7834\u5173\u952e\u5747\u7ebf\u6216\u4e3b\u7ebf\u8d70\u5f31\uff0c\u964d\u4f4e\u4f18\u5148\u7ea7")


def collect_advisor_inputs(
    theme: str,
    date: str | None = None,
    human_insights: list[dict] | None = None,
    news_signals: list[dict] | None = None,
    initialize_schema: bool = True,
) -> dict:
    """Collect the data pack used by Advisor Engine."""
    if initialize_schema:
        init_db()
    data_pack = collect_analyst_data_pack(theme, date)
    actual_date = data_pack.get("date") or date
    if human_insights is None:
        insight_df = query_human_insights(theme=theme, date=actual_date, active_only=True, limit=5)
        loaded_insights = summarize_human_insights(insight_df, limit=5) if not insight_df.empty else []
    else:
        loaded_insights = human_insights

    if news_signals is None:
        news_df = query_news_signals(theme=theme, date=actual_date, limit=5)
        loaded_news = summarize_news_signals(news_df, limit=5) if not news_df.empty else []
    else:
        loaded_news = news_signals

    return {
        "theme": theme,
        "date": actual_date,
        "analyst_data": data_pack,
        "human_insights": loaded_insights or [],
        "news_signals": loaded_news or [],
    }


def build_advisor_report(
    theme: str,
    date: str | None = None,
    human_insights: list[dict] | None = None,
    news_signals: list[dict] | None = None,
    initialize_schema: bool = True,
) -> dict:
    """Build structured trading advice from existing Theme Alpha data."""
    cfg = load_advisor_config()
    limits = cfg["limits"]
    inputs = collect_advisor_inputs(
        theme,
        date,
        human_insights,
        news_signals,
        initialize_schema=initialize_schema,
    )
    data = inputs["analyst_data"]

    if data.get("error"):
        report = {
            "date": inputs.get("date"),
            "theme": theme,
            "confidence": "low",
            "summary": data["error"],
            "market_view": {},
            "mainlines": [],
            "intraday": {"ready": [], "confirm": [], "wait": [], "avoid": []},
            "after_close_plan": [],
            "risk_notes": [],
            "human_insights": inputs["human_insights"],
            "news_signals": inputs["news_signals"],
        }
        report["markdown"] = advisor_to_markdown(report)
        return report

    rotation = data.get("rotation") or {}
    mainline = rotation.get("mainline") or {}
    market_style = mainline.get("market_style") or rotation.get("market_style") or {}
    primary_labels = mainline.get("primary_labels") or []
    primary_names = [label.get("label") for label in primary_labels if label.get("label")]

    stock_candidates = rotation.get("stock_candidates") or {}
    ready_source = stock_candidates.get("ready_candidates") or data.get("ready_stocks") or []
    confirm_source = stock_candidates.get("confirm_candidates") or data.get("confirm_stocks") or []
    wait_source = stock_candidates.get("wait_candidates") or data.get("wait_stocks") or []
    avoid_source = stock_candidates.get("avoid_candidates") or data.get("avoid_stocks") or []

    ready = [_stock_item(stock, primary_names) for stock in ready_source[:limits["ready_limit"]]]
    confirm = [_stock_item(stock, primary_names) for stock in confirm_source[:limits["confirm_limit"]]]
    wait = [_stock_item(stock, primary_names) for stock in wait_source[:limits["wait_limit"]]]
    avoid = [_stock_item(stock, primary_names) for stock in avoid_source[:limits["avoid_limit"]]]

    mainlines = []
    for item in primary_labels[:limits["mainline_limit"]]:
        mainlines.append({
            "label": item.get("label"),
            "strength": _as_float(item.get("strength")),
            "rank_change": int(item.get("rank_change") or 0),
            "confidence": item.get("confidence", "normal"),
            "leader_names": [x for x in (item.get("leader_names") or "").split(",") if x][:3],
        })

    after_close_plan = []
    for stock in confirm[:3]:
        after_close_plan.append({
            "code": stock["code"],
            "name": stock["name"],
            "plan": stock["trigger"],
            "source": "CONFIRM",
        })
    for stock in wait[:2]:
        after_close_plan.append({
            "code": stock["code"],
            "name": stock["name"],
            "plan": stock["trigger"],
            "source": "WAIT",
        })

    summary = _build_summary(theme, data, market_style, mainlines, ready, confirm, avoid)
    if inputs["news_signals"]:
        positive_news = sum(1 for item in inputs["news_signals"] if item.get("sentiment") == "positive")
        negative_news = sum(1 for item in inputs["news_signals"] if item.get("sentiment") == "negative")
        summary += _t("\u65b0\u95fb\u4fe1\u53f7\uff1a") + f"positive {positive_news}" + _t("\u6761\uff0cnegative ") + f"{negative_news}" + _t("\u6761\u3002")
    if inputs["human_insights"]:
        bullish_insights = sum(1 for item in inputs["human_insights"] if item.get("view") == "bullish")
        bearish_insights = sum(1 for item in inputs["human_insights"] if item.get("view") == "bearish")
        summary += _t("\u4eba\u5de5\u89c2\u70b9\uff1a") + f"bullish {bullish_insights}" + _t("\u6761\uff0cbearish ") + f"{bearish_insights}" + _t("\u6761\u3002")
    risk_notes = _build_risk_notes(data, avoid, mainline, inputs["human_insights"])

    confidence = "high" if ready and mainlines else "normal" if mainlines or ready or confirm else "low"
    if inputs["human_insights"] and confidence == "normal":
        bullish_high = any(item.get("view") == "bullish" and int(item.get("conviction") or 0) >= 4 for item in inputs["human_insights"])
        if bullish_high and (ready or mainlines):
            confidence = "high"
    if inputs["human_insights"] and any(item.get("view") == "bearish" and int(item.get("conviction") or 0) >= 4 for item in inputs["human_insights"]):
        if confidence == "high":
            confidence = "normal"
    report = {
        "date": inputs["date"],
        "theme": theme,
        "confidence": confidence,
        "summary": summary,
        "market_view": market_style,
        "mainlines": mainlines,
        "intraday": {
            "ready": ready,
            "confirm": confirm,
            "wait": wait,
            "avoid": avoid,
        },
        "after_close_plan": after_close_plan,
        "risk_notes": risk_notes,
        "human_insights": inputs["human_insights"],
        "news_signals": inputs["news_signals"],
    }
    report["markdown"] = advisor_to_markdown(report)
    return report


def _build_summary(theme: str, data: dict, market_style: dict, mainlines: list[dict], ready: list[dict], confirm: list[dict], avoid: list[dict]) -> str:
    style = market_style.get("style", "neutral")
    style_text = {
        "aggressive": _t("\u8fdb\u653b"),
        "defensive": _t("\u9632\u5b88"),
        "neutral": _t("\u4e2d\u6027"),
    }.get(style, style)
    if mainlines:
        mainline_text = " / ".join([m["label"] for m in mainlines if m.get("label")])
    else:
        mainline_text = _t("\u6682\u65e0\u660e\u786e\u4e3b\u7ebf")
    return _t("\u4eca\u65e5") + f" {theme} " + _t("\u89c6\u89d2\u4e0b\uff0c\u5e02\u573a\u98ce\u683c\u504f") + style_text + _t("\uff0c\u4e3b\u7ebf\u805a\u7126\uff1a") + mainline_text + _t("\u3002") + f"READY {len(ready)}" + _t("\u53ea\uff0cCONFIRM ") + f"{len(confirm)}" + _t("\u53ea\uff0cAVOID ") + f"{len(avoid)}" + _t("\u53ea\u3002")


def _build_risk_notes(data: dict, avoid: list[dict], mainline: dict, human_insights: list[dict] | None = None) -> list[dict]:
    notes = []
    for stock in avoid[:5]:
        notes.append({"code": stock["code"], "name": stock["name"], "reason": stock["risk"]})
    for note in data.get("risk_notes", [])[:5]:
        item = {"code": note.get("code"), "name": note.get("name"), "reason": note.get("reason")}
        if item not in notes:
            notes.append(item)
    for label in (mainline.get("avoid_labels") or [])[:3]:
        notes.append({"label": label.get("label"), "reason": _t("\u8be5\u65b9\u5411\u5f3a\u5ea6\u6216\u6392\u540d\u8d70\u5f31")})
    for insight in (human_insights or [])[:5]:
        if insight.get("view") == "bearish":
            target = "\u3001".join(insight.get("related_stocks") or insight.get("related_labels") or []) or insight.get("title")
            notes.append({"name": target, "reason": _t("\u4eba\u5de5\u89c2\u70b9\u504f\u8c28\u614e\uff1a") + (insight.get("title") or "")})
    return notes[:8]


def advisor_to_markdown(report: dict) -> str:
    """Render Advisor report as Markdown for Feishu and report files."""
    lines = [f"# Theme Alpha Advisor - {report.get('date') or 'N/A'}", ""]
    lines.append("## " + _t("\u6838\u5fc3\u7ed3\u8bba"))
    lines.append(report.get("summary") or _t("\u6682\u65e0\u660e\u786e\u7ed3\u8bba"))
    lines.append("")

    lines.append("## " + _t("\u4eca\u65e5\u4e3b\u7ebf"))
    if report.get("mainlines"):
        for line in report["mainlines"]:
            change = line.get("rank_change", 0)
            arrow = f" \u2191{change}" if change > 0 else f" \u2193{abs(change)}" if change < 0 else ""
            leaders = "\u3001".join(line.get("leader_names") or [])
            dragon_label = _t("\u9f99\u5934")
            strength_label = _t("\u5f3a\u5ea6")
            tail = f" | {dragon_label}: {leaders}" if leaders else ""
            lines.append(f"- {line.get('label')} | {strength_label} {line.get('strength', 0):.1f}{arrow}{tail}")
    else:
        lines.append("- " + _t("\u6682\u65e0\u660e\u786e\u4e3b\u7ebf"))
    lines.append("")

    intraday = report.get("intraday") or {}
    sections = [
        ("READY", _t("\u76d8\u4e2d\u53ef\u6267\u884c"), intraday.get("ready") or []),
        ("CONFIRM", _t("\u7b49\u786e\u8ba4"), intraday.get("confirm") or []),
        ("AVOID", _t("\u56de\u907f"), intraday.get("avoid") or []),
    ]
    for code, title, stocks in sections:
        lines.append(f"## {code} - {title}")
        if not stocks:
            lines.append("- " + _t("\u6682\u65e0"))
        for stock in stocks:
            lines.append(f"- {stock.get('name')}({stock.get('code')}) | {stock.get('reason')} | {stock.get('trigger')}")
        lines.append("")

    lines.append("## " + _t("\u660e\u65e5\u89c2\u5bdf\u8ba1\u5212"))
    if report.get("after_close_plan"):
        for item in report["after_close_plan"]:
            lines.append(f"- {item.get('name')}({item.get('code')}): {item.get('plan')}")
    else:
        lines.append("- " + _t("\u6682\u65e0\u660e\u786e\u89e6\u53d1\u6761\u4ef6\uff0c\u4ee5\u4e3b\u7ebf\u5f3a\u5ea6\u548c\u6267\u884c\u4fe1\u53f7\u4e3a\u51c6"))
    lines.append("")

    lines.append("## " + _t("\u4eba\u5de5\u89c2\u70b9"))
    insight_items = report.get("human_insights") or []
    if insight_items:
        for item in insight_items[:5]:
            labels = "\u3001".join(item.get("related_labels") or [])
            stocks = "\u3001".join(item.get("related_stocks") or [])
            target = labels or stocks or _t("\u76f8\u5173\u65b9\u5411")
            lines.append(f"- {item.get('author') or '-'} | {item.get('view')} | {target} | {item.get('title')}")
    else:
        lines.append("- " + _t("\u6682\u65e0\u7ed3\u6784\u5316\u4eba\u5de5\u89c2\u70b9"))
    lines.append("")

    lines.append("## " + _t("\u65b0\u95fb\u4e0e\u6d88\u606f\u9762"))
    news_items = report.get("news_signals") or []
    if news_items:
        for item in news_items[:5]:
            labels = "\u3001".join(item.get("related_labels") or [])
            stocks = "\u3001".join(item.get("related_stocks") or [])
            target = labels or stocks or _t("\u76f8\u5173\u65b9\u5411")
            lines.append(f"- {item.get('title')} | {item.get('sentiment')} | {target} | {item.get('implication')}")
    else:
        lines.append("- " + _t("\u6682\u65e0\u7ed3\u6784\u5316\u65b0\u95fb\u4fe1\u53f7"))
    lines.append("")

    lines.append("## " + _t("\u98ce\u9669\u6761\u4ef6"))
    risks = report.get("risk_notes") or []
    if risks:
        for risk in risks:
            name = risk.get("name") or risk.get("label") or "-"
            lines.append(f"- {name}: {risk.get('reason')}")
    else:
        lines.append("- " + _t("\u672a\u89c1\u989d\u5916\u98ce\u9669\u4fe1\u53f7"))
    lines.append("")
    lines.append(_t("\u4ee5\u4e0a\u4e3a\u7cfb\u7edf\u8f85\u52a9\u5206\u6790\uff0c\u4e0d\u6784\u6210\u6295\u8d44\u5efa\u8bae\u3002"))
    return "\n".join(lines)


def generate_advisor_feishu_card(report: dict, report_path: str | None = None) -> dict:
    cfg = load_advisor_config()
    content = report.get("summary") or _t("\u6682\u65e0\u660e\u786e\u7ed3\u8bba")
    mainlines = report.get("mainlines") or []
    if mainlines:
        content += "\n\n**" + _t("\u4eca\u65e5\u4e3b\u7ebf") + "**\n"
        for item in mainlines[:3]:
            content += f"- {item.get('label')} ({item.get('strength', 0):.1f})\n"
    intraday = report.get("intraday") or {}
    ready = intraday.get("ready") or []
    if ready:
        content += "\n**READY**\n"
        for stock in ready[:3]:
            content += f"- {stock.get('name')}({stock.get('code')}): {stock.get('trigger')}\n"
    if report_path:
        content += "\n" + _t("\u5b8c\u6574\u62a5\u544a") + f": {report_path}"
    return {
        "msg_type": "interactive",
        "card": {
            "header": {"title": {"tag": "plain_text", "content": cfg["feishu"]["title"]}, "template": cfg["feishu"]["color"]},
            "elements": [
                {"tag": "div", "text": {"tag": "lark_md", "content": content}},
                {"tag": "note", "elements": [{"tag": "plain_text", "content": _t("\u5e02\u573a\u6709\u98ce\u9669\uff0c\u51b3\u7b56\u9700\u8c28\u614e\u3002")}]} ,
            ],
        },
    }


def send_advisor_feishu_card(card: dict) -> bool:
    cfg = load_advisor_config()
    webhook_url = os.environ.get(cfg["feishu"]["webhook_env_var"])
    if not webhook_url:
        print("[Advisor] Feishu webhook not configured, skip push")
        return False
    try:
        import requests

        response = requests.post(webhook_url, json=card, timeout=10)
        if response.status_code != 200:
            print(f"[Advisor] Feishu push failed: HTTP {response.status_code}")
            return False
        result = response.json()
        ok = result.get("StatusCode") == 0 or result.get("code") == 0
        if not ok:
            print(f"[Advisor] Feishu push failed: {result}")
        return ok
    except Exception as exc:
        print(f"[Advisor] Feishu push exception: {exc}")
        return False


def generate_advisor_report(theme: str, date: str | None = None, push_feishu: bool = False, output_path: str | None = None) -> str:
    cfg = load_advisor_config()
    report = build_advisor_report(theme, date)
    output_file = Path(output_path) if output_path else BASE_DIR / cfg["report"]["output_path"]
    output_file.parent.mkdir(parents=True, exist_ok=True)
    output_file.write_text(report["markdown"], encoding="utf-8")
    print(f"[Advisor] report saved: {output_file}")
    if push_feishu and cfg["feishu"].get("enabled", True):
        card = generate_advisor_feishu_card(report, str(output_file))
        send_advisor_feishu_card(card)
    return str(output_file)


if __name__ == "__main__":
    import sys

    theme_arg = sys.argv[1] if len(sys.argv) > 1 else "AI"
    print(advisor_to_markdown(build_advisor_report(theme_arg)))
