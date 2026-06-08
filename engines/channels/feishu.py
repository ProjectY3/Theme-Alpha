"""飞书机器人通道"""
import os
import json
import urllib.request
import urllib.error

from theme_alpha.engines.channels.base import NotificationChannel

LEVEL_COLOR = {
    "info": "blue",
    "warning": "orange",
    "critical": "red",
}

SIGNAL_TYPE_TITLE = {
    "market": "市场状态",
    "buy": "买入信号",
    "sell": "卖出信号",
    "risk": "风险预警",
    "theme": "主题信号",
    "summary": "收盘复盘",
}


class FeishuChannel(NotificationChannel):
    name = "feishu"

    def __init__(self, webhook_url: str = None, webhook_env: str = "FEISHU_WEBHOOK_URL"):
        self.webhook_url = webhook_url or os.environ.get(webhook_env)

    def _build_card(self, signal: dict) -> dict:
        signal_type = signal.get("signal_type", "info")
        level = signal.get("level", "info")
        title = signal.get("title") or SIGNAL_TYPE_TITLE.get(signal_type, "Theme Alpha 通知")
        content = signal.get("content", "")

        return {
            "msg_type": "interactive",
            "card": {
                "header": {
                    "title": {"tag": "plain_text", "content": f"📊 {title}"},
                    "template": LEVEL_COLOR.get(level, "blue"),
                },
                "elements": [
                    {
                        "tag": "div",
                        "text": {"tag": "lark_md", "content": content}
                    }
                ],
            }
        }

    def send(self, signal: dict) -> tuple:
        if not self.webhook_url:
            return False, "FEISHU_WEBHOOK_URL 未配置"

        payload = self._build_card(signal)
        data = json.dumps(payload).encode("utf-8")

        req = urllib.request.Request(
            self.webhook_url,
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                body = resp.read().decode("utf-8")
                result = json.loads(body)
                if result.get("StatusCode") == 0 or result.get("code") == 0:
                    return True, body
                return False, body
        except urllib.error.URLError as e:
            return False, str(e)
        except Exception as e:
            return False, str(e)
