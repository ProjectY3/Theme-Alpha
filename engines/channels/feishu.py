"""飞书机器人通道 — 支持 Webhook 和 API 两种模式"""
import os
import json
import time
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

# Token 缓存
_token_cache = {"token": None, "expires_at": 0}


def _get_tenant_access_token(app_id: str, app_secret: str) -> str:
    """获取 tenant_access_token（带缓存）"""
    now = time.time()
    if _token_cache["token"] and now < _token_cache["expires_at"] - 60:
        return _token_cache["token"]

    url = "https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal"
    data = json.dumps({"app_id": app_id, "app_secret": app_secret}).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=10) as resp:
        result = json.loads(resp.read().decode("utf-8"))
    token = result.get("tenant_access_token", "")
    expire = result.get("expire", 7200)
    _token_cache["token"] = token
    _token_cache["expires_at"] = now + expire
    return token


class FeishuChannel(NotificationChannel):
    name = "feishu"

    def __init__(self, webhook_url: str = None, webhook_env: str = "FEISHU_WEBHOOK_URL",
                 app_id: str = None, app_secret: str = None, chat_id: str = None):
        # Webhook 模式
        self.webhook_url = webhook_url or os.environ.get(webhook_env)
        # API 模式
        self.app_id = app_id or os.environ.get("FEISHU_APP_ID")
        self.app_secret = app_secret or os.environ.get("FEISHU_APP_SECRET")
        self.chat_id = chat_id or os.environ.get("FEISHU_CHAT_ID")

    @property
    def mode(self) -> str:
        # API 模式优先（有 app_id + chat_id 就走 API，不管 webhook 是否残留）
        if self.app_id and self.app_secret and self.chat_id:
            return "api"
        if self.webhook_url:
            return "webhook"
        if self.app_id and self.app_secret:
            return "api"  # 有凭证但缺 chat_id，仍算 api 模式
        return "none"

    def _build_card(self, signal: dict) -> dict:
        signal_type = signal.get("signal_type", "info")
        level = signal.get("level", "info")
        title = signal.get("title") or SIGNAL_TYPE_TITLE.get(signal_type, "Theme Alpha 通知")
        content = signal.get("content", "")

        return {
            "header": {
                "title": {"tag": "plain_text", "content": f"📊 {title}"},
                "template": LEVEL_COLOR.get(level, "blue"),
            },
            "elements": [
                {"tag": "div", "text": {"tag": "lark_md", "content": content}}
            ],
        }

    def _send_webhook(self, signal: dict) -> tuple:
        payload = {"msg_type": "interactive", "card": self._build_card(signal)}
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(self.webhook_url, data=data,
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                body = resp.read().decode("utf-8")
                result = json.loads(body)
                if result.get("StatusCode") == 0 or result.get("code") == 0:
                    return True, body
                return False, body
        except urllib.error.URLError as e:
            return False, str(e)

    def _send_api(self, signal: dict) -> tuple:
        if not self.chat_id:
            return False, "FEISHU_CHAT_ID 未配置"

        try:
            token = _get_tenant_access_token(self.app_id, self.app_secret)
        except Exception as e:
            return False, f"获取 token 失败: {e}"

        card = self._build_card(signal)
        payload = {
            "receive_id": self.chat_id,
            "msg_type": "interactive",
            "content": json.dumps(card),
        }
        url = "https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id"
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(url, data=data,
                                     headers={"Content-Type": "application/json",
                                              "Authorization": f"Bearer {token}"},
                                     method="POST")
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                body = resp.read().decode("utf-8")
                result = json.loads(body)
                if result.get("code") == 0:
                    return True, body
                return False, body
        except urllib.error.URLError as e:
            return False, str(e)

    def send(self, signal: dict) -> tuple:
        m = self.mode
        if m == "webhook":
            return self._send_webhook(signal)
        if m == "api":
            return self._send_api(signal)
        return False, "飞书通道未配置：请设置 FEISHU_WEBHOOK_URL 或 FEISHU_APP_ID + FEISHU_APP_SECRET"


# ── 独立工具函数（供 analyst/advisor/alert/assistant 等引擎复用） ──

def send_card_via_api(card: dict) -> bool:
    """通过飞书 API 发送卡片消息（自动使用 .env 中的凭证）。

    所有引擎统一调用此函数，无需各自处理 token / webhook。
    优先级：API 模式 > Webhook 模式

    参数兼容：
    - 如果传入完整payload {"msg_type": "interactive", "card": {...}}，自动提取card
    - 如果传入裸card {...}，直接使用
    """
    ch = FeishuChannel()
    m = ch.mode

    # 兼容性处理：如果是完整payload，提取card
    actual_card = card
    if isinstance(card, dict) and "msg_type" in card and "card" in card:
        actual_card = card["card"]

    if m == "api":
        # actual_card 必须是完整的飞书卡片 JSON（含 header / elements）
        token = _get_tenant_access_token(ch.app_id, ch.app_secret)
        payload = {
            "receive_id": ch.chat_id,
            "msg_type": "interactive",
            "content": json.dumps(actual_card),
        }
        url = "https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=chat_id"
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(url, data=data,
                                     headers={"Content-Type": "application/json",
                                              "Authorization": f"Bearer {token}"},
                                     method="POST")
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                result = json.loads(resp.read().decode("utf-8"))
                return result.get("code") == 0
        except Exception:
            return False

    if m == "webhook":
        # 兼容性处理：如果已经是完整payload，直接使用；否则包装
        if isinstance(card, dict) and "msg_type" in card and "card" in card:
            payload = card  # 已经是完整payload
        else:
            payload = {"msg_type": "interactive", "card": actual_card}

        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(ch.webhook_url, data=data,
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                result = json.loads(resp.read().decode("utf-8"))
                return result.get("StatusCode") == 0 or result.get("code") == 0
        except Exception:
            return False

    return False
