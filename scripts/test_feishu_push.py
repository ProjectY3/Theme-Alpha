"""测试飞书群机器人连通性"""
import sys, os

# 读 .env
env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
if os.path.exists(env_path):
    with open(env_path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, val = line.split("=", 1)
                os.environ[key.strip()] = val.strip()

# 确保在 E:\CC-test
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if "E:\\CC-test" not in sys.path:
    sys.path.insert(0, "E:\\CC-test")

from theme_alpha.engines.channels.feishu import send_card_via_api

# 测试卡片
card = {
    "header": {
        "title": {"tag": "plain_text", "content": "🔌 连通性测试"},
        "template": "green"
    },
    "elements": [
        {
            "tag": "div",
            "text": {
                "tag": "lark_md",
                "content": "✅ Theme Alpha 飞书机器人连通正常！\n\n测试时间：2026-06-30\n推送通道：API 模式\n目标群：云阳雨"
            }
        }
    ]
}

ok = send_card_via_api(card)
if ok:
    print("✅ 飞书推送成功！群里应该收到了")
else:
    print("❌ 飞书推送失败，检查凭证或网络")

# 打印通道配置信息
from theme_alpha.engines.channels.feishu import FeishuChannel
ch = FeishuChannel()
print(f"通道模式: {ch.mode}")
print(f"Chat ID: {ch.chat_id}")
print(f"App ID: {ch.app_id[:10]}..." if ch.app_id else "App ID: 未配置")
