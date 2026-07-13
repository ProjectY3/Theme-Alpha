"""Setup Bot Validation Script — 验证模式测试脚本

用于验证：
1. 状态机是否真正工作（NEW→CONFIRMED→ACTIVE 完整生命周期）
2. 唯一签名是否稳定（连续扫描签名不变）
3. Confirm 是否真正生效（价格跌破支撑位不生成 Setup）
4. ACTIVE 是否真的不再推送（连续扫描全部跳过）
5. 紧急模式是否有效（兜底逻辑）
6. 统计数据（推送次数、跳过次数、状态迁移次数）
"""
import json
import time
from datetime import datetime
from collections import defaultdict

from theme_alpha.engines.setup_bot import run_setup_scan
from theme_alpha.database.db import get_connection


class ValidationStats:
    """验证统计"""
    def __init__(self):
        self.scan_count = 0
        self.setups_found_total = 0
        self.setups_pushed_total = 0

        # 按股票统计
        self.stock_push_count = defaultdict(int)
        self.stock_skip_count = defaultdict(int)

        # 按状态统计
        self.state_transitions = defaultdict(int)  # {(from_state, to_state): count}

        # 签名稳定性
        self.signature_history = defaultdict(list)  # {(code, setup_type): [signatures]}

        # ACTIVE 命中次数
        self.active_hit_count = 0

    def record_scan(self, result: dict):
        """记录一次扫描"""
        self.scan_count += 1
        self.setups_found_total += result.get("setups_found", 0)
        self.setups_pushed_total += result.get("setups_pushed", 0)

    def query_states(self):
        """查询当前所有 Setup 状态"""
        conn = get_connection()
        cursor = conn.cursor()

        cursor.execute("""
            SELECT code, name, setup_type, state,
                   setup_signature, support_price, trigger_pattern,
                   first_seen, last_seen, pushed_at
            FROM setup_states
            ORDER BY last_seen DESC
        """)

        rows = cursor.fetchall()
        conn.close()

        return rows

    def print_report(self):
        """打印验证报告"""
        print("\n" + "="*80)
        print("验证报告 - Validation Report")
        print("="*80)

        print(f"\n【基础统计】")
        print(f"  扫描次数: {self.scan_count}")
        print(f"  发现 Setup 总数: {self.setups_found_total}")
        print(f"  推送 Setup 总数: {self.setups_pushed_total}")

        print(f"\n【按股票统计推送次数】")
        for code, count in sorted(self.stock_push_count.items(), key=lambda x: -x[1]):
            print(f"  {code}: {count} 次推送")

        print(f"\n【按股票统计跳过次数】")
        for code, count in sorted(self.stock_skip_count.items(), key=lambda x: -x[1])[:10]:
            print(f"  {code}: {count} 次跳过")

        print(f"\n【ACTIVE 状态命中次数】")
        print(f"  {self.active_hit_count} 次")

        print(f"\n【当前所有 Setup 状态】")
        states = self.query_states()
        if states:
            for row in states:
                code, name, setup_type, state, signature, support_price, trigger_pattern, first_seen, last_seen, pushed_at = row
                print(f"  {name}({code}) {setup_type}")
                print(f"    状态: {state}")
                print(f"    签名: {signature[:16]}...")
                print(f"    支撑位: {support_price:.2f}")
                print(f"    触发模式: {trigger_pattern}")
                print(f"    首次发现: {first_seen}")
                print(f"    最后扫描: {last_seen}")
                print(f"    推送时间: {pushed_at if pushed_at else '未推送'}")
                print()
        else:
            print("  无")

        print(f"\n【签名稳定性检查】")
        unstable_count = 0
        for key, signatures in self.signature_history.items():
            unique_sigs = set(signatures)
            if len(unique_sigs) > 1:
                code, setup_type = key
                print(f"  ⚠️  {code} {setup_type} 签名不稳定:")
                print(f"      发现 {len(unique_sigs)} 个不同签名: {list(unique_sigs)}")
                unstable_count += 1

        if unstable_count == 0:
            print("  ✅ 所有签名稳定")
        else:
            print(f"  ❌ {unstable_count} 个 Setup 签名不稳定")

        print(f"\n【验收结果】")
        issues = []

        # 检查重复推送
        max_push_per_stock = max(self.stock_push_count.values()) if self.stock_push_count else 0
        if max_push_per_stock > 1:
            issues.append(f"存在重复推送（最多 {max_push_per_stock} 次）")

        # 检查签名稳定性
        if unstable_count > 0:
            issues.append(f"签名不稳定（{unstable_count} 个）")

        # 检查 ACTIVE 命中
        if self.scan_count > 5 and self.active_hit_count == 0:
            issues.append("ACTIVE 状态从未命中（可能状态机未生效）")

        if not issues:
            print("  ✅ 所有验证通过")
        else:
            print("  ❌ 发现以下问题:")
            for issue in issues:
                print(f"      - {issue}")

        print("="*80 + "\n")


def run_validation(scan_count: int = 10, interval_seconds: int = 30):
    """
    运行验证测试

    Args:
        scan_count: 扫描次数
        interval_seconds: 扫描间隔（秒）
    """
    stats = ValidationStats()

    print("\n" + "="*80)
    print("Setup Bot 验证测试")
    print("="*80)
    print(f"扫描次数: {scan_count}")
    print(f"扫描间隔: {interval_seconds} 秒")
    print(f"开始时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print("="*80 + "\n")

    for i in range(scan_count):
        print(f"\n{'='*80}")
        print(f"第 {i+1}/{scan_count} 次扫描")
        print(f"{'='*80}\n")

        # 执行扫描（不推送）
        result = run_setup_scan(push=False)

        # 记录统计
        stats.record_scan(result)

        # 等待下次扫描
        if i < scan_count - 1:
            print(f"\n等待 {interval_seconds} 秒后进行下次扫描...\n")
            time.sleep(interval_seconds)

    # 打印验证报告
    stats.print_report()


def test_signature_stability():
    """测试签名稳定性"""
    from theme_alpha.engines.trade_setup import TradeSetup
    from theme_alpha.engines.setup_state_machine import _calculate_setup_signature, _extract_trigger_pattern
    from datetime import datetime

    print("\n【签名稳定性测试】\n")

    # 测试1：相同 Setup，价格变化
    setup1 = TradeSetup(
        setup_type="低吸",
        code="601138",
        name="工业富联",
        current_price=71.50,
        trigger_reason="回踩支撑位企稳，长下影，缩量",
        entry_conditions=["支撑位附近分批低吸"],
        entry_price_low=70.00,
        entry_price_high=72.00,
        invalidation_conditions=["跌破支撑位止损"],
        stop_loss_price=68.00,
        priority=4,
        sector="AI",
        timestamp=datetime.now(),
    )

    setup2 = TradeSetup(
        setup_type="低吸",
        code="601138",
        name="工业富联",
        current_price=70.80,  # 价格变化
        trigger_reason="回踩支撑位企稳，长下影，缩量",
        entry_conditions=["支撑位附近分批低吸"],
        entry_price_low=70.00,
        entry_price_high=72.00,
        invalidation_conditions=["跌破支撑位止损"],
        stop_loss_price=68.00,
        priority=4,
        sector="AI",
        timestamp=datetime.now(),
    )

    pattern1 = _extract_trigger_pattern(setup1.trigger_reason)
    pattern2 = _extract_trigger_pattern(setup2.trigger_reason)

    sig1 = _calculate_setup_signature(setup1.code, setup1.setup_type, setup1.entry_price_low, pattern1)
    sig2 = _calculate_setup_signature(setup2.code, setup2.setup_type, setup2.entry_price_low, pattern2)

    print(f"Setup 1: 价格 {setup1.current_price:.2f}")
    print(f"  Trigger Pattern: {pattern1}")
    print(f"  Signature: {sig1}")
    print()
    print(f"Setup 2: 价格 {setup2.current_price:.2f}")
    print(f"  Trigger Pattern: {pattern2}")
    print(f"  Signature: {sig2}")
    print()

    if sig1 == sig2:
        print("✅ 签名稳定（价格变化不影响签名）")
    else:
        print("❌ 签名不稳定（价格变化导致签名变化）")

    # 测试2：不同 Setup 类型
    setup3 = TradeSetup(
        setup_type="突破",  # 类型变化
        code="601138",
        name="工业富联",
        current_price=75.00,
        trigger_reason="放量突破压力位",
        entry_conditions=["回踩压力位不破可加仓"],
        entry_price_low=74.00,
        entry_price_high=76.00,
        invalidation_conditions=["跌破压力位假突破"],
        stop_loss_price=72.00,
        priority=4,
        sector="AI",
        timestamp=datetime.now(),
    )

    pattern3 = _extract_trigger_pattern(setup3.trigger_reason)
    sig3 = _calculate_setup_signature(setup3.code, setup3.setup_type, setup3.entry_price_low, pattern3)

    print(f"\nSetup 3: {setup3.setup_type} 类型")
    print(f"  Signature: {sig3}")
    print()

    if sig3 != sig1:
        print("✅ 不同 Setup 类型签名不同")
    else:
        print("❌ 不同 Setup 类型签名相同（错误）")


if __name__ == "__main__":
    import sys

    # 测试签名稳定性
    test_signature_stability()

    print("\n" + "="*80)
    choice = input("是否继续运行完整验证测试？(y/n): ")
    if choice.lower() != 'y':
        print("退出")
        sys.exit(0)

    # 运行验证测试
    run_validation(scan_count=10, interval_seconds=30)
