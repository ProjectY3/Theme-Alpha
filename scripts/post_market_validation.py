"""Post Market Validation Report — 收盘后验证报告生成

每个交易日收盘后自动生成验证报告：
- 扫描次数
- 生成 Setup 数量
- 实际推送数量
- ACTIVE 跳过次数
- Confirm Failed 次数
- 重复推送次数（必须为 0）
- 状态迁移次数
- 每个 Setup 的生命周期

验证标准：
- 重复推送次数 = 0
- Confirm Failed 的 Setup 没有推送
- ACTIVE 状态的 Setup 没有再次推送
"""
from theme_alpha.engines.production_logger import get_logger


def generate_post_market_validation_report():
    """生成收盘后验证报告"""
    logger = get_logger()

    print("\n" + "="*100)
    print("收盘后验证报告生成中...")
    print("="*100 + "\n")

    # 打印验证报告
    report = logger.print_validation_report()

    # 生成 Setup 生命周期报告
    print("\n【Setup 生命周期】")
    print("-" * 100)

    # 按 signature 分组
    setup_lifecycle = {}
    for record in logger.setup_records:
        sig = record["signature"]
        if sig not in setup_lifecycle:
            setup_lifecycle[sig] = []
        setup_lifecycle[sig].append(record)

    # 打印每个 Setup 的生命周期
    for sig, records in setup_lifecycle.items():
        if not records:
            continue

        first = records[0]
        print(f"\n{first['code']} ({first['name']}) {first['setup_type']}")
        print(f"  Signature: {sig}")
        print(f"  生命周期:")

        for i, r in enumerate(records):
            state_info = f"{r['state']}"
            decision_info = f"{r['decision']} ({r['reason']})"
            push_info = "✅ 推送成功" if r['pushed'] and r.get('push_success') else ("❌ 推送失败" if r['pushed'] else "")

            print(f"    {i+1}. {r['timestamp']} | 状态: {state_info:10} | 决策: {decision_info:30} | {push_info}")

    print("\n" + "="*100)
    print("验证报告生成完成")
    print("="*100 + "\n")

    return report


if __name__ == "__main__":
    generate_post_market_validation_report()
