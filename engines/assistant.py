"""Phase I-B AI Assistant Message Layer.

This module translates existing Advisor and Alert outputs into plain-language
assistant messages. It does not invent stocks and does not execute trades.
"""
from __future__ import annotations

import hashlib
import json
import os
from datetime import date as date_type, datetime, time
from typing import Any
from urllib import error, request

import pandas as pd

from theme_alpha.config import load_assistant_config
from theme_alpha.database.db import (
    get_latest_assistant_push_time,
    init_db,
    mark_assistant_messages_pushed,
    query_alert_events,
    query_unpushed_assistant_messages,
    save_assistant_messages,
)
from theme_alpha.engines.advisor import build_advisor_report


def _as_records(rows: Any) -> list[dict]:
    if rows is None:
        return []
    if isinstance(rows, pd.DataFrame):
        return rows.to_dict(orient="records")
    return list(rows or [])


def _payload(value: Any) -> dict:
    if isinstance(value, dict):
        return value
    if isinstance(value, str) and value:
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, dict) else {}
        except json.JSONDecodeError:
            return {}
    return {}


def _dedupe_key(theme: str, date: str, session: str, source: str, code: str | None, title: str) -> str:
    def key_part(value: Any) -> str:
        if value is None or pd.isna(value):
            return ""
        return str(value)

    raw = "|".join(key_part(value) for value in (theme, date, session, source, code, title))
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


def _message(
    *,
    theme: str,
    date: str,
    session: str,
    priority: str,
    title: str,
    body: str,
    action: str,
    reason: str,
    source: str,
    code: str | None = None,
    name: str | None = None,
    payload: dict | None = None,
) -> dict:
    return {
        "date": date,
        "theme": theme,
        "session": session,
        "priority": priority,
        "title": title,
        "body": body,
        "action": action,
        "reason": reason,
        "code": code,
        "name": name,
        "source": source,
        "dedupe_key": _dedupe_key(theme, date, session, source, code, title),
        "payload": payload or {},
        "status": "new",
    }


def _stock_label(stock: dict) -> str:
    name = stock.get("name") or ""
    code = stock.get("code") or ""
    return f"{name} {code}".strip()


def _actual_date(report: dict, fallback: str | None = None) -> str:
    return report.get("date") or fallback or date_type.today().isoformat()


def resolve_assistant_session(now: datetime | None = None) -> str:
    """Resolve the assistant session from a China A-share trading clock."""
    current = (now or datetime.now()).time()
    if current < time(9, 30):
        return "pre_market"
    if current < time(15, 0):
        return "intraday"
    return "post_market"


def generate_pre_market_messages(report: dict) -> list[dict]:
    """Build pre-market planning messages from an Advisor report."""
    theme = report.get("theme") or "AI"
    actual_date = _actual_date(report)
    intraday = report.get("intraday") or {}
    ready = intraday.get("ready") or []
    confirm = intraday.get("confirm") or []
    mainlines = report.get("mainlines") or []

    if not ready and not confirm and not mainlines:
        return [_message(
            theme=theme,
            date=actual_date,
            session="pre_market",
            priority="warning",
            title="盘前数据不够，先保守",
            body="数据不够，今天先不要急着下判断。",
            action="先看大盘能不能站稳，再看主线有没有持续性，最后等个股给出确认。",
            reason="Advisor 没有给出明确主线或可观察个股。",
            source="system",
        )]

    messages = [
        _message(
            theme=theme,
            date=actual_date,
            session="pre_market",
            priority="info",
            title="盘前作战纪律",
            body=report.get("summary") or "今天先按系统信号做观察，不提前预设方向。",
            action="先看大盘能不能稳住，再看板块核心掉不掉队，最后看个股能不能站回关键位。",
            reason="盘前先定纪律，盘中按条件触发，不靠情绪追。",
            source="advisor",
            payload={"confidence": report.get("confidence")},
        )
    ]

    if mainlines:
        names = "、".join([item.get("label") for item in mainlines[:3] if item.get("label")])
        messages.append(_message(
            theme=theme,
            date=actual_date,
            session="pre_market",
            priority="info",
            title="今天先看这些主线",
            body=f"主线先看：{names}。" if names else "主线还不够集中。",
            action="只做主线里的强票，板块一旦掉队，个股也要降级。",
            reason="Advisor 主线强度排序。",
            source="advisor",
            payload={"mainlines": mainlines[:3]},
        ))

    for stock in (ready + confirm)[:5]:
        messages.append(_message(
            theme=theme,
            date=actual_date,
            session="pre_market",
            priority="info",
            title=f"观察：{_stock_label(stock)}",
            body=stock.get("reason") or "系统信号进入观察池。",
            action=stock.get("trigger") or "等盘中站稳关键位再看。",
            reason=stock.get("risk") or "跌破关键位就失效，不硬买。",
            source="advisor",
            code=stock.get("code"),
            name=stock.get("name"),
            payload=stock,
        ))

    return messages


def generate_intraday_messages(alerts: list[dict] | pd.DataFrame, *, theme: str = "AI", date: str | None = None) -> list[dict]:
    """Translate alert rows into intraday assistant reminders."""
    rows = _as_records(alerts)
    actual_date = date or (rows[0].get("date") if rows else date_type.today().isoformat())
    if not rows:
        return [_message(
            theme=theme,
            date=actual_date,
            session="intraday",
            priority="info",
            title="盘中暂无新触发",
            body="现在没有新的强触发，不需要为了交易而交易。",
            action="继续等大盘、板块、个股三个条件同时出现。",
            reason="alert_events 暂无新事件。",
            source="system",
        )]

    messages = []
    for alert in rows:
        payload = _payload(alert.get("payload"))
        severity = alert.get("severity") or "info"
        priority = "critical" if severity == "critical" else "warning" if severity == "warning" else "info"
        alert_type = alert.get("alert_type") or ""
        content = alert.get("content") or alert.get("title") or ""
        if alert_type == "READY_STOCK":
            action = payload.get("trigger") or content or "可以小仓观察，但必须等站稳再动。"
            body = f"{alert.get('name') or alert.get('code')} 出现可执行提醒：{content}。"
        elif alert_type == "RISK_AVOID":
            action = "先别追，等风险解除或重新站回关键位。"
            body = f"{alert.get('name') or alert.get('code')} 进入回避提醒：{content}。"
        else:
            action = content or "只记录提醒，等下一步确认。"
            body = alert.get("title") or "盘中出现新提醒。"
        messages.append(_message(
            theme=alert.get("theme") or theme,
            date=alert.get("date") or actual_date,
            session="intraday",
            priority=priority,
            title=alert.get("title") or "盘中提醒",
            body=body,
            action=action,
            reason=alert.get("reason") or payload.get("risk") or "系统触发提醒。",
            source="alert",
            code=alert.get("code"),
            name=alert.get("name"),
            payload=payload or alert,
        ))
    return messages


def generate_post_market_messages(report: dict) -> list[dict]:
    """Build after-close review messages from an Advisor report."""
    theme = report.get("theme") or "AI"
    actual_date = _actual_date(report)
    messages = [
        _message(
            theme=theme,
            date=actual_date,
            session="post_market",
            priority="info",
            title="盘后总结",
            body=report.get("summary") or "今天没有明确结论，按低信心处理。",
            action="明天继续先看大盘，再看主线，最后看个股是否重新站回关键位。",
            reason="盘后把判断沉淀成明天的观察条件。",
            source="advisor",
            payload={"confidence": report.get("confidence")},
        )
    ]

    for item in (report.get("after_close_plan") or [])[:5]:
        messages.append(_message(
            theme=theme,
            date=actual_date,
            session="post_market",
            priority="info",
            title=f"明天观察：{_stock_label(item)}",
            body=item.get("plan") or "继续观察触发条件。",
            action="明天只在条件成立时看，不提前追。",
            reason=f"来源：{item.get('source') or 'advisor'}",
            source="advisor",
            code=item.get("code"),
            name=item.get("name"),
            payload=item,
        ))

    for risk in (report.get("risk_notes") or [])[:3]:
        messages.append(_message(
            theme=theme,
            date=actual_date,
            session="post_market",
            priority="warning",
            title=f"风险复盘：{risk.get('name') or risk.get('label') or '-'}",
            body=risk.get("reason") or "出现风险信号。",
            action="明天先观察是否修复，不把风险票当主买点。",
            reason="盘后风险条件。",
            source="advisor",
            code=risk.get("code"),
            name=risk.get("name"),
            payload=risk,
        ))

    return messages


def build_assistant_messages(
    theme: str = "AI",
    date: str | None = None,
    session: str = "all",
    persist: bool = True,
) -> list[dict]:
    """Build assistant messages for one session or all sessions."""
    init_db()
    report = build_advisor_report(theme, date)
    actual_date = _actual_date(report, date)
    requested = resolve_assistant_session() if session == "auto" else session or "all"
    messages: list[dict] = []

    if requested in ("all", "pre_market"):
        messages.extend(generate_pre_market_messages(report))
    if requested in ("all", "intraday"):
        alert_df = query_alert_events(theme=theme, date=actual_date, limit=50)
        messages.extend(generate_intraday_messages(alert_df, theme=theme, date=actual_date))
    if requested in ("all", "post_market"):
        messages.extend(generate_post_market_messages(report))

    if persist and messages:
        save_assistant_messages(theme, actual_date, messages)
    return messages


def render_assistant_messages_text(messages: list[dict], limit: int = 8) -> str:
    """Render assistant messages as concise chat-style text."""
    rows = _as_records(messages)
    if not rows:
        return "暂无新的助手提醒。"
    priority_icon = {"critical": "[紧急]", "warning": "[注意]", "info": "[观察]"}
    session_label = {"pre_market": "盘前", "intraday": "盘中", "post_market": "盘后"}
    lines: list[str] = []
    for item in rows[:limit]:
        prefix = priority_icon.get(item.get("priority"), "[观察]")
        session = session_label.get(item.get("session"), item.get("session") or "-")
        title = item.get("title") or "助手提醒"
        action = item.get("action") or item.get("body") or ""
        reason = item.get("reason") or ""
        line = f"{prefix} {session}｜{title}\n{action}".strip()
        if reason:
            line += f"\n原因：{reason}"
        lines.append(line)
    if len(rows) > limit:
        lines.append(f"... 还有 {len(rows) - limit} 条提醒")
    return "\n\n".join(lines)


def generate_assistant_feishu_card(messages: list[dict], theme: str, date: str | None = None) -> dict:
    """Build one Feishu card for assistant messages."""
    rows = _as_records(messages)
    actual_date = date or (rows[0].get("date") if rows else date_type.today().isoformat())
    has_critical = any(item.get("priority") == "critical" for item in rows)
    has_warning = any(item.get("priority") == "warning" for item in rows)
    color = "red" if has_critical else "orange" if has_warning else "blue"
    content = f"**{theme} {actual_date}**\n{render_assistant_messages_text(rows)}"
    return {
        "msg_type": "interactive",
        "card": {
            "header": {
                "title": {"tag": "plain_text", "content": "Theme Alpha AI Assistant"},
                "template": color,
            },
            "elements": [
                {"tag": "div", "text": {"tag": "lark_md", "content": content}},
                {"tag": "note", "elements": [{"tag": "plain_text", "content": "只做提醒和纪律约束，不构成投资建议。"}]},
            ],
        },
    }


def send_assistant_feishu_card(card: dict, webhook_env_var: str = "FEISHU_WEBHOOK_URL") -> bool:
    """Send an assistant Feishu card. Missing webhook is a safe no-op."""
    webhook_url = os.environ.get(webhook_env_var)
    if not webhook_url:
        print("[Assistant] FEISHU_WEBHOOK_URL not configured; skip push")
        return False
    data = json.dumps(card, ensure_ascii=False).encode("utf-8")
    req = request.Request(
        webhook_url,
        data=data,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with request.urlopen(req, timeout=10) as resp:
            body = resp.read().decode("utf-8", errors="ignore")
            print(f"[Assistant] Feishu response: {body[:200]}")
        return True
    except (error.URLError, TimeoutError) as exc:
        print(f"[Assistant] Feishu push failed: {exc}")
        return False


def is_assistant_push_cooling_down(latest_pushed_at: str | None, cooldown_minutes: int,
                                   now: datetime | None = None) -> bool:
    """Return True when the last push is still inside the cooldown window."""
    cooldown = int(cooldown_minutes or 0)
    if cooldown <= 0 or not latest_pushed_at:
        return False
    try:
        last_push = datetime.fromisoformat(str(latest_pushed_at))
    except ValueError:
        return False
    current = now or datetime.now()
    elapsed_minutes = (current - last_push).total_seconds() / 60
    return 0 <= elapsed_minutes < cooldown


def push_assistant_messages(messages: list[dict], theme: str, date: str | None = None) -> bool:
    """Push assistant messages to Feishu when a webhook is configured."""
    rows = _as_records(messages)
    if not rows:
        print("[Assistant] no assistant messages to push")
        return False
    card = generate_assistant_feishu_card(rows, theme=theme, date=date)
    return send_assistant_feishu_card(card)


def push_unpushed_assistant_messages(theme: str, date: str | None = None, limit: int | None = None) -> bool:
    """Push assistant messages that have not been delivered yet, then mark them sent."""
    cfg = load_assistant_config()
    delivery_cfg = cfg.get("delivery", {})
    actual_limit = int(limit if limit is not None else delivery_cfg.get("limit", 20) or 20)
    cooldown_minutes = int(delivery_cfg.get("cooldown_minutes", 0) or 0)
    latest_pushed_at = get_latest_assistant_push_time(theme=theme, date=date)
    if is_assistant_push_cooling_down(latest_pushed_at, cooldown_minutes):
        print("[Assistant] push cooldown active; skip delivery")
        return False

    rows = _as_records(query_unpushed_assistant_messages(theme=theme, date=date, limit=actual_limit))
    if not rows:
        print("[Assistant] no unpushed assistant messages")
        return False
    pushed = push_assistant_messages(rows, theme=theme, date=date)
    if pushed:
        message_ids = [row.get("id") for row in rows if row.get("id") is not None]
        mark_assistant_messages_pushed(message_ids)
    return pushed


if __name__ == "__main__":
    for item in build_assistant_messages():
        print(f"[{item['session']}] {item['title']} - {item['action']}")
