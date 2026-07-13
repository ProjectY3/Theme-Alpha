"""Setup Bot 诊断脚本 — 追踪每一层过滤

不修改任何逻辑，只输出统计信息：
1. 扫描到多少只股票
2. 生成了多少个候选 Setup
3. 有多少个通过 Confirm
4. 有多少个通过 State Machine
5. 有多少个进入 Push 队列
6. 最终为什么没有发送到飞书

目标：定位是哪一层把所有 Setup 过滤掉了
"""
import sys
import os

# 添加项目路径
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from theme_alpha.data.fetcher import fetch_realtime_quotes
from theme_alpha.database.db import init_db
from theme_alpha.engines.trade_setup import scan_trade_setups, TradeSetup
from theme_alpha.engines.setup_state_machine import should_push_setup
import json


def load_watchlist():
    """加载监控池"""
    watchlist_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "config", "watchlist.json"
    )
    if not os.path.exists(watchlist_path):
        return []
    with open(watchlist_path, encoding="utf-8") as f:
        data = json.load(f)
    return data.get("stocks", [])


def diagnose_setup_pipeline():
    """诊断 Setup 处理流程"""
    init_db()

    print("\n" + "="*100)
    print("Setup Bot 诊断 - Pipeline Diagnosis")
    print("="*100 + "\n")

    # 第一层：监控池
    watchlist = load_watchlist()
    print(f"[Layer 1] 监控池股票数: {len(watchlist)}")

    if not watchlist:
        print("  ❌ 监控池为空，无法继续")
        return

    for i, stock in enumerate(watchlist[:5]):  # 显示前5个
        print(f"  - {stock.get('name', 'N/A')}({stock['code']})")
    if len(watchlist) > 5:
        print(f"  ... 还有 {len(watchlist) - 5} 只股票")

    # 第二层：获取行情
    print(f"\n[Layer 2] 拉取实时行情...")
    codes = [s["code"] for s in watchlist]
    quotes = fetch_realtime_quotes(codes)

    print(f"  行情数据获取: {len(quotes)}/{len(codes)} 只")

    if not quotes:
        print("  ❌ 行情为空，无法继续")
        return

    # 显示部分行情
    for i, (code, quote) in enumerate(list(quotes.items())[:3]):
        print(f"  - {code}: 价格 {quote.get('price', 'N/A')}, 昨收 {quote.get('prev_close', 'N/A')}")

    # 第三层：生成 Setup 候选
    print(f"\n[Layer 3] 扫描生成 Setup 候选...")
    setups = scan_trade_setups(watchlist, quotes)

    print(f"  生成 Setup 候选数: {len(setups)}")

    if not setups:
        print("  ❌ 未生成任何 Setup 候选")
        print("  可能原因:")
        print("    - 所有股票都不满足技术条件")
        print("    - 确认层过严")
        print("    - 行情数据不完整")
        return

    # 统计 Setup 类型
    setup_types = {}
    for setup in setups:
        setup_types[setup.setup_type] = setup_types.get(setup.setup_type, 0) + 1

    print(f"  Setup 类型分布:")
    for setup_type, count in setup_types.items():
        print(f"    - {setup_type}: {count} 个")

    # 第四层：Confirm 检查
    print(f"\n[Layer 4] Confirm 确认层检查...")
    confirmed_count = 0
    not_confirmed = []

    for setup in setups:
        is_confirmed = getattr(setup, 'is_confirmed', False)
        if is_confirmed:
            confirmed_count += 1
        else:
            not_confirmed.append(f"{setup.name}({setup.code}) {setup.setup_type}")

    print(f"  通过 Confirm: {confirmed_count}/{len(setups)}")

    if confirmed_count == 0:
        print(f"  ❌ 所有 Setup 都未通过 Confirm")
        print(f"  未通过的 Setup (显示前5个):")
        for item in not_confirmed[:5]:
            print(f"    - {item}")
        if len(not_confirmed) > 5:
            print(f"    ... 还有 {len(not_confirmed) - 5} 个")
        return

    # 第五层：优先级过滤
    print(f"\n[Layer 5] 优先级过滤 (priority >= 4)...")
    high_priority = [s for s in setups if s.priority >= 4]

    print(f"  高优先级 Setup: {len(high_priority)}/{len(setups)}")

    if len(high_priority) == 0:
        print(f"  ❌ 没有高优先级 Setup")
        print(f"  优先级分布:")
        priority_dist = {}
        for s in setups:
            priority_dist[s.priority] = priority_dist.get(s.priority, 0) + 1
        for p, count in sorted(priority_dist.items(), reverse=True):
            print(f"    - Priority {p}: {count} 个")
        return

    # 第六层：状态机检查
    print(f"\n[Layer 6] 状态机检查...")
    should_push_count = 0
    state_machine_reasons = {}

    for setup in high_priority:
        current_price = quotes.get(setup.code, {}).get("price", setup.current_price)
        should_push, reason, state_record = should_push_setup(setup, current_price)

        if should_push:
            should_push_count += 1

        # 统计拒绝原因
        if not should_push:
            state_machine_reasons[reason] = state_machine_reasons.get(reason, 0) + 1

    print(f"  通过状态机: {should_push_count}/{len(high_priority)}")

    if should_push_count == 0:
        print(f"  ❌ 所有 Setup 都被状态机拒绝")
        print(f"  拒绝原因:")
        for reason, count in sorted(state_machine_reasons.items(), key=lambda x: -x[1]):
            print(f"    - {reason}: {count} 个")
        return

    # 第七层：紧急模式检查
    print(f"\n[Layer 7] 紧急模式检查...")

    emergency_config_path = os.path.join(
        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
        "config", "setup_emergency.json"
    )

    emergency_enabled = False
    if os.path.exists(emergency_config_path):
        with open(emergency_config_path, encoding="utf-8") as f:
            config = json.load(f)
            emergency_enabled = config.get("emergency_mode", False)

    if emergency_enabled:
        print(f"  ⚠️  紧急模式已启用")
        print(f"  每只股票每天最多推送 1 次")
    else:
        print(f"  紧急模式未启用")

    # 总结
    print(f"\n" + "="*100)
    print("诊断总结")
    print("="*100)
    print(f"Layer 1 - 监控池: {len(watchlist)} 只")
    print(f"Layer 2 - 行情数据: {len(quotes)} 只")
    print(f"Layer 3 - Setup 候选: {len(setups)} 个")
    print(f"Layer 4 - 通过 Confirm: {confirmed_count} 个")
    print(f"Layer 5 - 高优先级: {len(high_priority)} 个")
    print(f"Layer 6 - 通过状态机: {should_push_count} 个")
    print(f"Layer 7 - 紧急模式: {'已启用' if emergency_enabled else '未启用'}")

    if should_push_count > 0:
        print(f"\n✅ 应该有 {should_push_count} 个 Setup 推送")
        print(f"如果实际未推送，请检查:")
        print(f"  - 飞书通知配置是否正确")
        print(f"  - notify() 函数是否返回 success")
        print(f"  - 日志中是否有推送失败记录")
    else:
        print(f"\n❌ 所有 Setup 都被过滤，无推送")
        print(f"瓶颈层:")
        if len(setups) == 0:
            print(f"  - Layer 3: Setup 生成")
        elif confirmed_count == 0:
            print(f"  - Layer 4: Confirm 确认层")
        elif len(high_priority) == 0:
            print(f"  - Layer 5: 优先级过滤")
        elif should_push_count == 0:
            print(f"  - Layer 6: 状态机")

    print("="*100 + "\n")


if __name__ == "__main__":
    diagnose_setup_pipeline()
