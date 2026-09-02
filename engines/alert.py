"""Phase H Intraday Alert Engine.

This module converts the structured Advisor report into deduplicated alert events.
It is intentionally backend-only: no UI assumptions and no trading execution.
"""
from __future__ import annotations

import hashlib
import json
import os
from datetime import date as date_type
from typing import Any
from urllib import request, error

from theme_alpha.config import load_alert_config
from theme_alpha.database.db import init_db, save_alert_events
from theme_alpha.engines.advisor import build_advisor_report


def _t(text: str) -> str:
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


def _as_int(value: Any, default: int = 0) -> int:
    try:
        if value is None:
            return default
        return int(value)
    except (TypeError, ValueError):
        return default


def _dedupe_key(theme: str, date: str, alert_type: str, code: str | None, title: str) -> str:
    raw = "|".join([theme or "", date or "", alert_type or "", code or "", title or ""])
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


def _alert(theme: str, date: str, alert_type: str, title: str, *, severity: str = "info",
           code: str | None = None, name: str | None = None, content: str = "",
           reason: str = "", source: str = "advisor", payload: dict | None = None) -> dict:
    return {
        "date": date,
        "theme": theme,
        "alert_type": alert_type,
        "severity": severity,
        "code": code,
        "name": name,
        "title": title,
        "content": content,
        "reason": reason,
        "source": source,
        "dedupe_key": _dedupe_key(theme, date, alert_type, code, title),
        "payload": payload or {},
        "status": "new",
    }


def _stock_label(stock: dict) -> str:
    name = stock.get("name") or ""
    code = stock.get("code") or ""
    return f"{name} {code}".strip()


def _append_unique(alerts: list[dict], item: dict, seen: set[str]) -> None:
    key = item["dedupe_key"]
    if key not in seen:
        alerts.append(item)
        seen.add(key)


def generate_alerts_from_report(report: dict, cfg: dict | None = None) -> list[dict]:
    """Generate normalized alert rows from one Advisor report."""
    cfg = cfg or load_alert_config()
    limits = cfg.get("limits", {})
    thresholds = cfg.get("thresholds", {})
    theme = report.get("theme") or ""
    actual_date = report.get("date") or date_type.today().isoformat()
    alerts: list[dict] = []
    seen: set[str] = set()

    for item in (report.get("mainlines") or [])[: int(limits.get("mainline_limit", 3))]:
        strength = _as_float(item.get("strength"))
        if strength < _as_float(thresholds.get("mainline_strength_min", 60)):
            continue
        label = item.get("label") or ""
        if not label:
            continue
        rank_change = _as_int(item.get("rank_change"))
        leaders = ", ".join(item.get("leader_names") or [])
        title = _t("\u4e3b\u7ebf\u63d0\u9192") + f": {label}"
        content = _t("\u5f3a\u5ea6") + f" {strength:.1f}, rank_change {rank_change:+d}"
        if leaders:
            content += _t("\uff0c\u9f99\u5934\uff1a") + leaders
        _append_unique(alerts, _alert(
            theme, actual_date, "MAINLINE", title,
            severity="info", content=content, reason="mainline strength",
            source="rotation", payload=item,
        ), seen)

    intraday = report.get("intraday") or {}
    for stock in (intraday.get("ready") or [])[: int(limits.get("ready_limit", 5))]:
        score = _as_float(stock.get("execution_score", stock.get("score")))
        title = "READY: " + _stock_label(stock)
        severity = "critical" if score >= _as_float(thresholds.get("critical_score_min", 90)) else "info"
        _append_unique(alerts, _alert(
            theme, actual_date, "READY_STOCK", title,
            severity=severity, code=stock.get("code"), name=stock.get("name"),
            content=stock.get("trigger", ""), reason=stock.get("reason", ""),
            source="execution", payload=stock,
        ), seen)

    for stock in (intraday.get("confirm") or [])[: int(limits.get("confirm_limit", 5))]:
        title = "CONFIRM: " + _stock_label(stock)
        _append_unique(alerts, _alert(
            theme, actual_date, "CONFIRM_WATCH", title,
            severity="info", code=stock.get("code"), name=stock.get("name"),
            content=stock.get("trigger", ""), reason=stock.get("reason", ""),
            source="execution", payload=stock,
        ), seen)

    for stock in (intraday.get("avoid") or [])[: int(limits.get("avoid_limit", 5))]:
        title = "AVOID: " + _stock_label(stock)
        _append_unique(alerts, _alert(
            theme, actual_date, "RISK_AVOID", title,
            severity="warning", code=stock.get("code"), name=stock.get("name"),
            content=stock.get("trigger", ""), reason=stock.get("reason", ""),
            source="execution", payload=stock,
        ), seen)

    for item in (report.get("news_signals") or [])[: int(limits.get("news_limit", 5))]:
        impact = _as_float(item.get("impact_score"))
        if impact < _as_float(thresholds.get("news_impact_min", 60)):
            continue
        sentiment = item.get("sentiment") or "neutral"
        severity = "warning" if sentiment == "negative" else "info"
        title = _t("\u65b0\u95fb\u63d0\u9192") + f": {item.get('title', '')}"
        content = item.get("implication") or item.get("summary") or ""
        _append_unique(alerts, _alert(
            theme, actual_date, "NEWS", title,
            severity=severity, content=content, reason=f"impact_score {impact:.1f}",
            source="news", payload=item,
        ), seen)

    for item in (report.get("human_insights") or [])[: int(limits.get("insight_limit", 5))]:
        conviction = _as_int(item.get("conviction"))
        impact = _as_float(item.get("impact_score"))
        if conviction < _as_int(thresholds.get("insight_conviction_min", 4)):
            continue
        if impact < _as_float(thresholds.get("insight_impact_min", 60)):
            continue
        view = item.get("view") or "neutral"
        severity = "warning" if view == "bearish" else "info"
        title = _t("\u4eba\u5de5\u89c2\u70b9") + f": {item.get('title', '')}"
        content = item.get("content") or ""
        reason = f"{view} conviction {conviction}, impact_score {impact:.1f}"
        _append_unique(alerts, _alert(
            theme, actual_date, "INSIGHT", title,
            severity=severity, content=content, reason=reason,
            source="human_insight", payload=item,
        ), seen)

    return alerts


def generate_alert_feishu_card(alerts: list[dict], theme: str, date: str) -> dict:
    """Build one batched Feishu card for alert events."""
    cfg = load_alert_config()
    limit = int(cfg.get("limits", {}).get("feishu_alert_limit", 8))
    severity_icon = {"critical": "[CRITICAL]", "warning": "[RISK]", "info": "[INFO]"}
    lines = []
    for item in alerts[:limit]:
        prefix = severity_icon.get(item.get("severity"), "[INFO]")
        lines.append(f"{prefix} {item.get('title')} - {item.get('reason') or item.get('content') or ''}".strip())
    if len(alerts) > limit:
        lines.append(f"... +{len(alerts) - limit} more")
    text = "\n".join(lines) if lines else "No new alerts."
    return {
        "msg_type": "interactive",
        "card": {
            "header": {
                "title": {"tag": "plain_text", "content": cfg.get("feishu", {}).get("title", "Theme Alpha Intraday Alerts")},
                "template": cfg.get("feishu", {}).get("color", "blue"),
            },
            "elements": [
                {"tag": "div", "text": {"tag": "lark_md", "content": f"**{theme} {date}**\n{text}"}},
            ],
        },
    }


def send_alert_feishu_card(card: dict) -> bool:
    cfg = load_alert_config()
    webhook_url = os.environ.get(cfg.get("feishu", {}).get("webhook_env_var", "FEISHU_WEBHOOK_URL"))
    if not webhook_url:
        print("[Alert] FEISHU_WEBHOOK_URL not configured; skip push")
        return False
    data = json.dumps(card, ensure_ascii=False).encode("utf-8")
    req = request.Request(webhook_url, data=data, headers={"Content-Type": "application/json; charset=utf-8"}, method="POST")
    try:
        with request.urlopen(req, timeout=10) as resp:
            body = resp.read().decode("utf-8", errors="ignore")
            print(f"[Alert] Feishu response: {body[:200]}")
        return True
    except (error.URLError, TimeoutError) as exc:
        print(f"[Alert] Feishu push failed: {exc}")
        return False


def build_and_save_intraday_alerts(theme: str = "AI", date: str | None = None, push_feishu: bool = False) -> list[dict]:
    """Build Advisor-based alert events, persist them, and optionally push one Feishu card."""
    init_db()
    report = build_advisor_report(theme, date)
    alerts = generate_alerts_from_report(report)
    actual_date = report.get("date") or date or date_type.today().isoformat()
    if alerts:
        inserted = save_alert_events(theme, actual_date, alerts)
        print(f"[Alert] generated {len(alerts)} alerts, inserted {inserted} new rows")
        cfg = load_alert_config()
        if push_feishu and cfg.get("feishu", {}).get("enabled", True) and inserted > 0:
            card = generate_alert_feishu_card(alerts, theme, actual_date)
            send_alert_feishu_card(card)
    else:
        print("[Alert] no alerts generated")
    return alerts


if __name__ == "__main__":
    build_and_save_intraday_alerts()
