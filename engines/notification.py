"""Notification Engine — 统一推送架构"""
import os
from pathlib import Path
from typing import List

# 加载 .env（解决 bash source 不 export 导致子进程读不到环境变量的问题）
try:
    from dotenv import load_dotenv
    _env_path = Path(__file__).resolve().parent.parent / ".env"
    if _env_path.exists():
        load_dotenv(_env_path)
except ImportError:
    pass

from theme_alpha.config import load_notification_config
from theme_alpha.database.db import init_db, save_notification
from theme_alpha.engines.channels.base import NotificationChannel
from theme_alpha.engines.channels.feishu import FeishuChannel
from theme_alpha.engines.channels.email import EmailChannel

LEVEL_ORDER = {"info": 0, "warning": 1, "critical": 2}


class NotificationEngine:
    def __init__(self):
        self.channels: List[NotificationChannel] = []
        self.config = load_notification_config()
        self._init_channels()

    def _init_channels(self):
        cfg = self.config.get("channels", {})

        feishu_cfg = cfg.get("feishu", {})
        if feishu_cfg.get("enabled"):
            env_var = feishu_cfg.get("webhook_env", "FEISHU_WEBHOOK_URL")
            self.channels.append(FeishuChannel(webhook_env=env_var))

        email_cfg = cfg.get("email", {})
        if email_cfg.get("enabled") or os.environ.get("EMAIL_ON", "").lower() == "true":
            self.channels.append(EmailChannel())

    def register(self, channel: NotificationChannel):
        self.channels.append(channel)

    def _allowed_by_rules(self, signal: dict) -> bool:
        rules = self.config.get("rules", {})
        signal_type = signal.get("signal_type")
        level = signal.get("level", "info")

        min_level = rules.get("min_level", "info")
        if LEVEL_ORDER.get(level, 0) < LEVEL_ORDER.get(min_level, 0):
            return False

        type_rule_key = {
            "market": "send_market_change",
            "buy": "send_buy_signal",
            "sell": "send_sell_signal",
            "risk": "send_risk_signal",
            "summary": "send_daily_summary",
        }.get(signal_type)

        if type_rule_key and not rules.get(type_rule_key, True):
            return False
        return True

    def send(self, signal: dict, signal_id: int = None) -> dict:
        """
        signal 字段：signal_type, title, content, level, meta
        signal_id: 可选，会写入 notifications 表
        """
        if not self.channels:
            return {"sent": 0, "failed": 0, "skipped": "no_channels"}

        if not self._allowed_by_rules(signal):
            return {"sent": 0, "failed": 0, "skipped": "blocked_by_rules"}

        init_db()
        sent, failed = 0, 0
        results = []
        for channel in self.channels:
            ok, response = channel.send(signal)
            status = "sent" if ok else "failed"
            if signal_id is not None:
                save_notification(channel.name, signal_id, status, response)
            if ok:
                sent += 1
            else:
                failed += 1
            results.append({"channel": channel.name, "ok": ok, "response": response[:200]})

        return {"sent": sent, "failed": failed, "results": results}


_engine_instance = None


def get_engine() -> NotificationEngine:
    """获取全局单例"""
    global _engine_instance
    if _engine_instance is None:
        _engine_instance = NotificationEngine()
    return _engine_instance


def notify(signal_type: str, content: str, level: str = "info",
           title: str = None, signal_id: int = None, **meta) -> dict:
    """便捷调用"""
    engine = get_engine()
    return engine.send({
        "signal_type": signal_type,
        "title": title,
        "content": content,
        "level": level,
        "meta": meta,
    }, signal_id=signal_id)


if __name__ == "__main__":
    import os
    os.environ.setdefault("FEISHU_WEBHOOK_URL", "")
    result = notify(
        "market",
        "测试消息：市场状态 GREEN → YELLOW",
        level="warning",
    )
    print(result)
