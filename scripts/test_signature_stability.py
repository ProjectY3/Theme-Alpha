"""简化的签名稳定性测试（无需依赖）"""
import hashlib
import re
import sys

# 设置输出编码为 UTF-8
sys.stdout.reconfigure(encoding='utf-8') if hasattr(sys.stdout, 'reconfigure') else None


def _extract_trigger_pattern(trigger_reason: str) -> str:
    """提取触发模式（去除数字）"""
    # 去除所有数字和小数点
    pattern = re.sub(r'\d+\.?\d*', '', trigger_reason)
    # 去除标点和空格
    pattern = re.sub(r'[，,、\s]+', '', pattern)
    return pattern


def _calculate_setup_signature(code: str, setup_type: str, support_price: float, trigger_pattern: str) -> str:
    """计算 Setup 唯一签名"""
    key = f"{code}|{setup_type}|{support_price:.2f}|{trigger_pattern}"
    return hashlib.md5(key.encode()).hexdigest()


print("\n" + "="*80)
print("签名稳定性测试")
print("="*80 + "\n")

# 测试1：相同 Setup，价格变化
print("【测试1】相同 Setup，价格从 72.12 变到 71.50")
print("-" * 80)

trigger1 = "回踩支撑位72.00企稳，长下影，缩量"
trigger2 = "回踩支撑位71.50企稳，长下影，缩量"

pattern1 = _extract_trigger_pattern(trigger1)
pattern2 = _extract_trigger_pattern(trigger2)

sig1 = _calculate_setup_signature("601138", "低吸", 72.00, pattern1)
sig2 = _calculate_setup_signature("601138", "低吸", 72.00, pattern2)

print(f"Trigger 1: {trigger1}")
print(f"  Pattern: {pattern1}")
print(f"  Signature: {sig1}")
print()
print(f"Trigger 2: {trigger2}")
print(f"  Pattern: {pattern2}")
print(f"  Signature: {sig2}")
print()

if sig1 == sig2:
    print("[PASS] 签名稳定（trigger_reason 中的价格变化不影响签名）")
else:
    print("[FAIL] 签名不稳定")
    print(f"   原因: pattern1={pattern1}, pattern2={pattern2}")

# 测试2：support_price 变化
print("\n【测试2】支撑位从 72.00 变到 68.00")
print("-" * 80)

sig3 = _calculate_setup_signature("601138", "低吸", 68.00, pattern1)

print(f"Support Price 72.00: {sig1}")
print(f"Support Price 68.00: {sig3}")
print()

if sig3 != sig1:
    print("[PASS] 支撑位变化会产生不同签名（正确）")
else:
    print("[FAIL] 支撑位变化没有产生不同签名（错误）")

# 测试3：Setup 类型变化
print("\n【测试3】Setup 类型从低吸变到突破")
print("-" * 80)

sig4 = _calculate_setup_signature("601138", "突破", 72.00, pattern1)

print(f"低吸: {sig1}")
print(f"突破: {sig4}")
print()

if sig4 != sig1:
    print("[PASS] Setup 类型变化会产生不同签名（正确）")
else:
    print("[FAIL] Setup 类型变化没有产生不同签名（错误）")

# 测试4：模拟连续扫描
print("\n【测试4】模拟 10 次连续扫描，价格从 72.12 逐渐下跌到 71.04")
print("-" * 80)

prices = [72.12, 71.98, 71.85, 71.70, 71.58, 71.45, 71.30, 71.18, 71.10, 71.04]
signatures = []

for i, price in enumerate(prices):
    trigger = f"回踩支撑位{price:.2f}企稳，长下影，缩量"
    pattern = _extract_trigger_pattern(trigger)
    sig = _calculate_setup_signature("601138", "低吸", 72.00, pattern)
    signatures.append(sig)
    print(f"扫描 {i+1}: 价格 {price:.2f}, Pattern: {pattern}, Signature: {sig[:16]}...")

print()
unique_sigs = set(signatures)
if len(unique_sigs) == 1:
    print(f"[PASS] 签名完全稳定（10 次扫描签名完全相同）")
else:
    print(f"[FAIL] 签名不稳定（10 次扫描产生了 {len(unique_sigs)} 个不同签名）")
    print(f"   Unique signatures: {[s[:16] for s in unique_sigs]}")

print("\n" + "="*80)
print("测试完成")
print("="*80 + "\n")
