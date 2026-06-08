"""
飞书推送测试脚本
用于验证webhook配置是否正确
"""
import os
import sys
from pathlib import Path
from dotenv import load_dotenv

# 添加项目根目录到路径
project_root = Path(__file__).parent.parent  # E:\CC-test
sys.path.insert(0, str(project_root))

from theme_alpha.engines.channels.feishu import FeishuChannel

def test_feishu_connection():
    """测试飞书连接"""
    print("=" * 60)
    print("Theme Alpha - 飞书推送测试")
    print("=" * 60)

    # 加载环境变量
    env_path = project_root / ".env"
    if not env_path.exists():
        print("[ERROR] .env 文件不存在")
        print(f"        请在 {env_path} 创建配置文件")
        return False

    load_dotenv(env_path)
    webhook_url = os.getenv("FEISHU_WEBHOOK_URL")

    if not webhook_url:
        print("[ERROR] FEISHU_WEBHOOK_URL 未配置")
        print("        请在 .env 文件中设置该变量")
        return False

    print("[OK] 环境变量已加载")
    print(f"     Webhook URL: {webhook_url[:50]}...")
    print()

    # 创建通知器实例
    notifier = FeishuChannel(webhook_url)

    # 发送测试消息
    print("正在发送测试消息...")
    test_signal = {
        "type": "market_status",
        "date": "2025-01-20",
        "status": "GREEN",
        "content": {
            "market_status": "良好",
            "total_signals": 10,
            "buy_signals": 6,
            "sell_signals": 2,
            "risk_signals": 2,
            "summary": "Theme Alpha 系统测试推送 - 如果你看到这条消息，说明飞书推送配置成功！"
        }
    }

    success = notifier.send(test_signal)

    if success:
        print()
        print("=" * 60)
        print("[SUCCESS] 测试成功！")
        print("=" * 60)
        print("请检查飞书群是否收到测试消息。")
        print()
        print("下一步：")
        print("  1. 运行完整Pipeline：python main.py --theme AI")
        print("  2. 启动后端API：cd api && uvicorn app:app --reload")
        print("  3. 启动前端：cd frontend && npm run dev")
        return True
    else:
        print()
        print("=" * 60)
        print("[FAILED] 测试失败")
        print("=" * 60)
        print("可能的原因：")
        print("  1. webhook URL 不正确")
        print("  2. 网络连接问题")
        print("  3. 飞书机器人权限不足")
        print()
        print("请检查：")
        print("  - webhook URL 是否完整且正确")
        print("  - 机器人是否已添加到目标群组")
        print("  - 网络是否可以访问 open.feishu.cn")
        return False

if __name__ == "__main__":
    test_feishu_connection()
