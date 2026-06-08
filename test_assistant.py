"""Phase I-B AI Assistant Message Layer tests."""
import importlib.util
import os
import sys
import tempfile
import types
from datetime import datetime
from pathlib import Path

import pandas as pd


def _assert(condition, message):
    if not condition:
        raise AssertionError(message)


def _install_fastapi_stub_if_needed():
    if importlib.util.find_spec("fastapi") is not None:
        return

    fastapi_stub = types.ModuleType("fastapi")

    class APIRouter:
        def get(self, *args, **kwargs):
            return lambda fn: fn

        def post(self, *args, **kwargs):
            return lambda fn: fn

    fastapi_stub.APIRouter = APIRouter
    sys.modules["fastapi"] = fastapi_stub


def _install_akshare_stub_if_needed():
    if importlib.util.find_spec("akshare") is not None:
        return
    sys.modules["akshare"] = types.ModuleType("akshare")


def _install_scipy_stub_if_needed():
    if importlib.util.find_spec("scipy") is not None:
        return
    scipy_stub = types.ModuleType("scipy")
    stats_stub = types.ModuleType("scipy.stats")
    scipy_stub.stats = stats_stub
    sys.modules["scipy"] = scipy_stub
    sys.modules["scipy.stats"] = stats_stub


def _sample_advisor_report():
    return {
        "date": "2026-06-05",
        "theme": "AI",
        "confidence": "high",
        "summary": "AI 主线偏强，先看大盘能不能站稳，再看核心票能不能站回关键位。",
        "market_view": {"style": "aggressive"},
        "mainlines": [
            {"label": "光通信", "strength": 88.5, "rank_change": 2, "leader_names": ["中天科技", "亨通光电"]},
            {"label": "商业航天", "strength": 76.0, "rank_change": 1, "leader_names": ["信维通信"]},
        ],
        "intraday": {
            "ready": [
                {
                    "code": "000001",
                    "name": "顺络电子",
                    "score": 91.2,
                    "execution_score": 91.2,
                    "reason": "趋势和量能确认",
                    "trigger": "回踩 VWAP 不破再看",
                    "risk": "跌破 VWAP 后不追",
                }
            ],
            "confirm": [
                {
                    "code": "000002",
                    "name": "信维通信",
                    "score": 72.5,
                    "execution_score": 72.5,
                    "reason": "商业航天资金强",
                    "trigger": "103-105 横住，或放量突破 107",
                    "risk": "跌破 101.2 VWAP 失效",
                }
            ],
            "wait": [],
            "avoid": [
                {
                    "code": "000003",
                    "name": "烽火通信",
                    "score": 35.0,
                    "execution_score": 35.0,
                    "reason": "涨停附近温度偏高",
                    "trigger": "不新追",
                    "risk": "追高风险",
                }
            ],
        },
        "after_close_plan": [
            {"code": "000002", "name": "信维通信", "plan": "明天继续看 103-105 能否横住", "source": "CONFIRM"}
        ],
        "risk_notes": [
            {"code": "000003", "name": "烽火通信", "reason": "涨停附近不舒服，只当温度计"}
        ],
    }


def _sample_alerts():
    return [
        {
            "date": "2026-06-05",
            "theme": "AI",
            "alert_type": "READY_STOCK",
            "severity": "critical",
            "code": "000001",
            "name": "顺络电子",
            "title": "READY: 顺络电子 000001",
            "content": "站回 VWAP",
            "reason": "趋势和量能确认",
            "source": "execution",
            "payload": {"trigger": "站回 VWAP", "risk": "跌破 VWAP 后不追"},
        },
        {
            "date": "2026-06-05",
            "theme": "AI",
            "alert_type": "RISK_AVOID",
            "severity": "warning",
            "code": "000003",
            "name": "烽火通信",
            "title": "AVOID: 烽火通信 000003",
            "content": "涨停附近温度偏高",
            "reason": "不新追",
            "source": "execution",
            "payload": {"risk": "追高风险"},
        },
    ]


def _assert_known_codes(messages):
    known = {"000001", "000002", "000003", None, ""}
    unknown = {item.get("code") for item in messages if item.get("code") not in known}
    _assert(not unknown, f"assistant invented unknown codes: {unknown}")


def run_tests():
    print("=" * 60)
    print("  AI Assistant Message Layer Phase I-B tests")
    print("=" * 60)

    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp = Path(tmp_dir)
        os.environ["THEME_ALPHA_DB_PATH"] = str(tmp / "assistant_test.db")

        from theme_alpha.database.db import (
            init_db,
            mark_assistant_message_read,
            mark_assistant_messages_pushed,
            query_assistant_messages,
            query_unpushed_assistant_messages,
            save_assistant_messages,
            summarize_assistant_messages,
        )
        from theme_alpha.engines import assistant as assistant_engine
        from theme_alpha.engines.assistant import (
            build_assistant_messages,
            generate_assistant_feishu_card,
            generate_intraday_messages,
            generate_post_market_messages,
            generate_pre_market_messages,
            is_assistant_push_cooling_down,
            push_assistant_messages,
            push_unpushed_assistant_messages,
            resolve_assistant_session,
        )

        init_db()
        report = _sample_advisor_report()
        alerts = _sample_alerts()
        theme = report["theme"]
        date = report["date"]

        print("[0] resolve assistant session from market clock")
        _assert(resolve_assistant_session(datetime(2026, 6, 5, 8, 45)) == "pre_market", "08:45 should be pre-market")
        _assert(resolve_assistant_session(datetime(2026, 6, 5, 10, 30)) == "intraday", "10:30 should be intraday")
        _assert(resolve_assistant_session(datetime(2026, 6, 5, 15, 30)) == "post_market", "15:30 should be post-market")

        print("[1] assistant message persistence dedupes rows")
        duplicate_rows = [
            {
                "date": date,
                "theme": theme,
                "session": "intraday",
                "priority": "critical",
                "title": "顺络电子站回 VWAP",
                "body": "可以小仓观察，但跌破 VWAP 后不要硬买。",
                "action": "先看大盘，再看个股能不能站稳。",
                "reason": "趋势和量能确认",
                "code": "000001",
                "name": "顺络电子",
                "source": "alert",
                "dedupe_key": "same-key",
                "payload": {"trigger": "站回 VWAP"},
            },
            {
                "date": date,
                "theme": theme,
                "session": "intraday",
                "priority": "critical",
                "title": "顺络电子站回 VWAP",
                "body": "重复消息应该被去重。",
                "action": "不重复提醒。",
                "reason": "same signal",
                "code": "000001",
                "name": "顺络电子",
                "source": "alert",
                "dedupe_key": "same-key",
                "payload": {"trigger": "站回 VWAP"},
            },
        ]
        inserted = save_assistant_messages(theme, date, duplicate_rows)
        _assert(inserted == 1, f"expected 1 inserted row, got {inserted}")
        persisted = query_assistant_messages(theme=theme, date=date, session="intraday")
        _assert(len(persisted) == 1, f"expected 1 deduped row, got {len(persisted)}")
        marked = mark_assistant_message_read(int(persisted.iloc[0]["id"]))
        _assert(marked is True, "mark_assistant_message_read should update an existing row")
        read_back = query_assistant_messages(theme=theme, date=date, session="intraday", status="read")
        _assert(len(read_back) == 1, "marked assistant message should query as read")

        print("[2] generate pre-market messages")
        pre = generate_pre_market_messages(report)
        _assert(pre, "pre-market messages missing")
        _assert(all(item["session"] == "pre_market" for item in pre), "pre-market session mismatch")
        _assert(any("先看大盘" in item["action"] for item in pre), "plain-language market discipline missing")
        _assert(any(item.get("name") == "信维通信" for item in pre), "confirm watch stock missing")
        _assert_known_codes(pre)

        print("[3] generate intraday messages from alerts")
        intraday = generate_intraday_messages(alerts, theme=theme, date=date)
        _assert(intraday, "intraday messages missing")
        _assert(all(item["session"] == "intraday" for item in intraday), "intraday session mismatch")
        _assert(any(item["priority"] == "critical" for item in intraday), "critical alert priority missing")
        _assert(any("VWAP" in item["body"] or "VWAP" in item["action"] for item in intraday), "VWAP language missing")
        _assert_known_codes(intraday)

        print("[4] generate post-market messages")
        post = generate_post_market_messages(report)
        _assert(post, "post-market messages missing")
        _assert(all(item["session"] == "post_market" for item in post), "post-market session mismatch")
        _assert(any("明天" in item["action"] for item in post), "tomorrow action missing")
        _assert_known_codes(post)

        print("[5] build and persist all sessions")
        original_report = assistant_engine.build_advisor_report
        original_alerts = assistant_engine.query_alert_events
        try:
            assistant_engine.build_advisor_report = lambda theme, date=None: report
            assistant_engine.query_alert_events = lambda theme=None, date=None, limit=50, **kwargs: pd.DataFrame(alerts)
            built = build_assistant_messages(theme=theme, date=date, session="all", persist=True)
            auto_built = build_assistant_messages(theme=theme, date=date, session="auto", persist=False)
        finally:
            assistant_engine.build_advisor_report = original_report
            assistant_engine.query_alert_events = original_alerts
        _assert(len(built) >= len(pre) + len(intraday) + len(post), "build did not include all sessions")
        _assert(auto_built, "auto session should generate current-session messages")
        _assert(len({item["session"] for item in auto_built}) == 1, "auto session should generate one session only")
        stored = query_assistant_messages(theme=theme, date=date, limit=100)
        _assert(len(stored) >= len(built), "persisted assistant messages missing")
        summary = summarize_assistant_messages(theme=theme, date=date)
        _assert(summary["total"] >= len(built), "summary should count persisted messages")
        _assert(summary["unread"] >= len(built), "summary should count unread assistant messages")
        _assert(summary["critical_unread"] >= 1, "summary should count critical unread messages")
        _assert(summary["by_session"]["intraday"]["total"] >= 1, "summary should include intraday counts")
        _assert(summary["latest_date"] == date, "summary should echo the selected date")
        unpushed = query_unpushed_assistant_messages(theme=theme, date=date, limit=100)
        _assert(len(unpushed) >= len(built), "unpushed query should include new persisted messages")
        pushed_ids = [int(row_id) for row_id in unpushed["id"].tolist()]
        marked_pushed = mark_assistant_messages_pushed(pushed_ids)
        _assert(marked_pushed == len(pushed_ids), "push marker should update selected messages")
        unpushed_after = query_unpushed_assistant_messages(theme=theme, date=date, limit=100)
        _assert(len(unpushed_after) == 0, "pushed messages should not be returned as unpushed")
        _assert(
            is_assistant_push_cooling_down("2026-06-05 10:00:00", 30, now=datetime(2026, 6, 5, 10, 10)),
            "push should cool down inside the configured window",
        )
        _assert(
            not is_assistant_push_cooling_down("2026-06-05 10:00:00", 30, now=datetime(2026, 6, 5, 10, 45)),
            "push should resume after the cooldown window",
        )
        _assert(
            not is_assistant_push_cooling_down("2026-06-05 10:00:00", 0, now=datetime(2026, 6, 5, 10, 10)),
            "zero cooldown should preserve existing behavior",
        )

        print("[6] safe fallback without data")
        fallback = generate_pre_market_messages({"theme": theme, "date": date, "intraday": {}, "mainlines": []})
        _assert(len(fallback) == 1, "fallback should return one conservative message")
        _assert(fallback[0]["priority"] == "warning", "fallback should be warning priority")
        _assert("数据不够" in fallback[0]["body"], "fallback should explain insufficient data")

        print("[7] assistant API direct calls")
        _install_fastapi_stub_if_needed()
        from theme_alpha.api.routers import assistant as assistant_router

        listed = assistant_router.assistant_messages(theme=theme, date=date, limit=100)
        _assert(listed["total"] >= len(built), "API list should return persisted messages")
        api_summary = assistant_router.assistant_summary(theme=theme, date=date)
        _assert(api_summary["unread"] >= len(built), "API summary should return unread count")
        first_id = listed["messages"][0]["id"]
        acked = assistant_router.ack_assistant_message(first_id)
        _assert(acked["ok"] is True, "API ack should update an existing assistant message")
        try:
            assistant_engine.build_advisor_report = lambda theme, date=None: report
            assistant_engine.query_alert_events = lambda theme=None, date=None, limit=50, **kwargs: pd.DataFrame(alerts)
            generated = assistant_router.generate_assistant_messages(theme=theme, date=date, session="intraday")
        finally:
            assistant_engine.build_advisor_report = original_report
            assistant_engine.query_alert_events = original_alerts
        _assert(generated["total"] >= 1, "API generate should return messages")
        _assert(all(item["session"] == "intraday" for item in generated["messages"]), "API session filter failed")
        router_calls = []
        original_router_build = assistant_router.build_assistant_messages
        original_router_push = assistant_router.push_unpushed_assistant_messages
        try:
            assistant_router.build_assistant_messages = lambda theme, date=None, session="auto", persist=True: (
                router_calls.append(("build", theme, date, session, persist)) or [{"id": 1}, {"id": 2}]
            )
            assistant_router.push_unpushed_assistant_messages = lambda theme, date=None: (
                router_calls.append(("push", theme, date)) or True
            )
            run_result = assistant_router.run_assistant(theme=theme, date=date, session="auto", push=True)
        finally:
            assistant_router.build_assistant_messages = original_router_build
            assistant_router.push_unpushed_assistant_messages = original_router_push
        _assert(run_result["generated"] == 2, "API run should report generated count")
        _assert(run_result["pushed"] is True, "API run should report push status")
        _assert(run_result["session"] == "auto", "API run should echo session")
        _assert(run_result["summary"]["latest_date"] == date, "API run should include inbox summary")
        _assert(("build", theme, date, "auto", True) in router_calls, "API run should build current assistant messages")
        _assert(("push", theme, date) in router_calls, "API run should push unpushed messages when requested")

        print("[8] assistant messages render and safely skip push without webhook")
        card = generate_assistant_feishu_card(intraday + post, theme=theme, date=date)
        content = card["card"]["elements"][0]["text"]["content"]
        _assert("Theme Alpha AI Assistant" in card["card"]["header"]["title"]["content"], "assistant card title missing")
        _assert("READY" in content or "AVOID" in content, "assistant card should include actionable reminders")
        old_webhook = os.environ.pop("FEISHU_WEBHOOK_URL", None)
        try:
            pushed = push_assistant_messages(intraday, theme=theme, date=date)
        finally:
            if old_webhook is not None:
                os.environ["FEISHU_WEBHOOK_URL"] = old_webhook
        _assert(pushed is False, "push should safely skip when webhook is missing")
        try:
            assistant_engine.push_assistant_messages = lambda messages, theme, date=None: True
            unpushed_push = push_unpushed_assistant_messages(theme=theme, date=date)
        finally:
            assistant_engine.push_assistant_messages = push_assistant_messages
        _assert(unpushed_push is False, "no unpushed messages should skip delivery")
        save_assistant_messages(theme, date, [{
            "date": date,
            "theme": theme,
            "session": "intraday",
            "priority": "warning",
            "title": "cooldown test",
            "body": "cooldown should skip push",
            "action": "wait",
            "reason": "cooldown",
            "source": "system",
            "dedupe_key": "cooldown-test",
            "payload": {},
        }])
        cooldown_calls = []
        original_config = assistant_engine.load_assistant_config
        original_cooldown = assistant_engine.is_assistant_push_cooling_down
        try:
            assistant_engine.load_assistant_config = lambda: {"delivery": {"cooldown_minutes": 30}}
            assistant_engine.is_assistant_push_cooling_down = lambda latest, minutes: True
            assistant_engine.push_assistant_messages = lambda messages, theme, date=None: cooldown_calls.append("pushed") or True
            cooled = push_unpushed_assistant_messages(theme=theme, date=date)
        finally:
            assistant_engine.load_assistant_config = original_config
            assistant_engine.is_assistant_push_cooling_down = original_cooldown
            assistant_engine.push_assistant_messages = push_assistant_messages
        _assert(cooled is False, "cooldown should skip assistant push")
        _assert(cooldown_calls == [], "cooldown should not call the push channel")
        still_unpushed = query_unpushed_assistant_messages(theme=theme, date=date, limit=100)
        _assert(len(still_unpushed) == 1, "cooldown should leave messages unpushed for a later run")

        print("[9] main pipeline generates and pushes assistant messages after alerts")
        _install_akshare_stub_if_needed()
        _install_scipy_stub_if_needed()
        import theme_alpha.main as pipeline

        calls = []
        patches = {
            "init_db": lambda: calls.append("init_db"),
            "fetch_theme_stocks": lambda theme, days=120: calls.append("fetch_theme_stocks"),
            "build_and_save_theme_index": lambda theme: calls.append("theme_index"),
            "calculate_final_scores": lambda theme, persist=True: pd.DataFrame([{"code": "000001"}]),
            "build_and_save_label_strength": lambda theme: calls.append("label_strength"),
            "build_and_save_execution_signals": lambda theme: calls.append("execution"),
            "run_all_signals": lambda theme: {"buy": [], "sell": [], "risk": []},
            "build_and_save_theme_strength": lambda: calls.append("theme_strength"),
            "generate_analyst_report": lambda theme, push_feishu=True: calls.append("analyst"),
            "generate_advisor_report": lambda theme, push_feishu=True: calls.append("advisor"),
            "build_and_save_intraday_alerts": lambda theme, push_feishu=True: calls.append("alerts"),
            "build_assistant_messages": lambda theme, session="all", persist=True: (calls.append(("assistant", theme, session, persist)) or []),
            "push_unpushed_assistant_messages": lambda theme, date=None: calls.append(("assistant_push_unpushed", theme, date)),
            "generate_reports": lambda theme: calls.append("reports"),
            "run_post_market_close_loop": lambda theme, push_feishu=True, run_validation=True: (
                calls.append(("post_market", theme, push_feishu, run_validation)) or {"markdown": "daily markdown"}
            ),
        }
        originals = {}
        try:
            for name, value in patches.items():
                originals[name] = getattr(pipeline, name)
                setattr(pipeline, name, value)
            pipeline.run_pipeline(theme=theme, days=1, skip_market=True)
        finally:
            for name, value in originals.items():
                setattr(pipeline, name, value)
        _assert(("assistant", theme, "all", True) in calls, "pipeline should generate all assistant messages")
        _assert(calls.index("alerts") < calls.index(("assistant", theme, "all", True)), "assistant should run after alerts")
        _assert(("assistant_push_unpushed", theme, None) in calls, "pipeline should push only unpushed assistant messages")
        _assert(("post_market", theme, True, True) in calls, "pipeline should run post-market close loop")

        print("[10] standalone assistant runner supports scheduled auto session")
        from theme_alpha.scripts import run_assistant as assistant_runner

        runner_calls = []
        runner_original_build = assistant_runner.build_assistant_messages
        runner_original_push = assistant_runner.push_unpushed_assistant_messages
        try:
            assistant_runner.build_assistant_messages = lambda theme, date=None, session="auto", persist=True: (
                runner_calls.append(("build", theme, date, session, persist)) or [{"id": 1}]
            )
            assistant_runner.push_unpushed_assistant_messages = lambda theme, date=None: (
                runner_calls.append(("push", theme, date)) or True
            )
            runner_result = assistant_runner.run_assistant_once(theme=theme, date=date, session="auto", push=True)
        finally:
            assistant_runner.build_assistant_messages = runner_original_build
            assistant_runner.push_unpushed_assistant_messages = runner_original_push
        _assert(runner_result == {"generated": 1, "pushed": True, "session": "auto"}, "runner should report generated and pushed state")
        _assert(("build", theme, date, "auto", True) in runner_calls, "runner should build persisted assistant messages")
        _assert(("push", theme, date) in runner_calls, "runner should push unpushed messages")

    print("\nAll Phase I-B assistant tests passed.")


if __name__ == "__main__":
    run_tests()
