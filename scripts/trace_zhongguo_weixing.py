"""Trace 中国卫星 (600118) — passed _find_last_high_volume but still not detected."""
import sqlite3, sys
sys.path.insert(0, r'E:\CC-test')

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

code = "600118"
name = "中国卫星"

# Get recent data
c.execute("""SELECT date, open, close, high, low, volume 
             FROM stock_daily WHERE code=? ORDER BY date DESC LIMIT 20""", (code,))
rows = c.fetchall()
rows.reverse()
recent = [{"date": r[0], "open": r[1], "close": r[2], "high": r[3], "low": r[4], "volume": r[5]} for r in rows]

# Find high volume
hv = None
for i in range(len(recent) - 2, max(len(recent) - 10, -1), -1):
    if i < 2: break
    d = recent[i]
    prev3_vol = sorted([recent[j]["volume"] for j in range(max(0, i - 3), i)])
    if prev3_vol and d["volume"] > max(prev3_vol) * 1.5:
        hv = d
        print(f"高量柱: {d['date']}, open={d['open']}, close={d['close']}, vol={d['volume']:.0f}")
        break

risk_line = min(hv["open"], hv["close"])
safety_line = max(hv["open"], hv["close"])
print(f"risk_line (实底) = {risk_line:.2f}")
print(f"safety_line (实顶) = {safety_line:.2f}")

# Today's data
today = recent[-1]
print(f"\n今日 (6/29, stock_daily最新): open={today['open']}, close={today['close']}, vol={today['volume']:.0f}")
print(f"今日实际行情 (7/1 from Sina): +4.39%")

# === 低吸检测 ===
print("\n--- 低吸 Setup 检查 ---")
current_price_sina = None  # We don't know the exact Sina price at detection time
# But we can estimate from today's close
c.execute("SELECT close, change_pct FROM stock_daily WHERE code=? AND date='2026-07-01'", (code,))
today_row = c.fetchone()
if today_row:
    today_close = today_row[0]
    today_pct = today_row[1]
    print(f"7/1 收盘价: {today_close:.2f}")

# 确认1: current price vs risk_line
# At detection time, price was around open or mid-day
# Let's use today's close as proxy
for test_price in [today_close]:
    if test_price < risk_line * 0.97:
        print(f"  ❌ 确认1: 价格 {test_price:.2f} < {risk_line*0.97:.2f} (支撑位97%) → 跌破支撑")
    else:
        print(f"  ✅ 确认1: 价格 {test_price:.2f} >= {risk_line*0.97:.2f}")

    distance = (test_price / risk_line - 1) * 100
    if -3 <= distance <= 5:
        print(f"  ✅ 确认2: 距离={distance:.1f}% (在[-3%, 5%]内)")
    else:
        print(f"  ❌ 确认2: 距离={distance:.1f}% (不在[-3%, 5%]内)")

# 企稳信号 (based on stock_daily latest = 6/29)
body = abs(today["close"] - today["open"])
lower_shadow = min(today["open"], today["close"]) - today["low"]
has_long_shadow = lower_shadow > body * 2
print(f"\n  企稳信号 (基于 6/29 数据):")
print(f"    实体: {body:.2f}, 下影: {lower_shadow:.2f}")
print(f"    长下影: {'✅' if has_long_shadow else '❌'} (需下影>实体2倍)")

yesterday = recent[-2] if len(recent) >= 2 else None
if yesterday:
    is_shrinking = today["volume"] < yesterday["volume"] * 0.8
    print(f"    缩量: {'✅' if is_shrinking else '❌'} ({today['volume']:.0f} vs {yesterday['volume']:.0f}, 需<0.8x)")
else:
    is_shrinking = False
    print("    缩量: ❌ 无前日数据")

is_red = today["close"] > today["open"]
print(f"    收红: {'✅' if is_red else '❌'} (close={today['close']} vs open={today['open']})")

yesterday_held = today["close"] >= risk_line * 0.98
print(f"    守住支撑位: {'✅' if yesterday_held else '❌'} (close={today['close']} vs {risk_line*0.98:.2f})")

stabilize_count = sum([has_long_shadow, is_shrinking, is_red, yesterday_held])
print(f"\n  企稳信号计数: {stabilize_count}/4 (需≥3)")

# Priority
priority = 3
if has_long_shadow: priority += 1
if stabilize_count >= 4: priority += 1
print(f"  优先级: {priority} (需≥4)")

if stabilize_count < 3:
    print(f"\n  ⛔ 低吸失败: 企稳信号不足 ({stabilize_count}/4)")
elif priority < 4:
    print(f"\n  ⛔ 低吸失败: 优先级不足 ({priority}<4)")
else:
    print(f"\n  ✅ 低吸应通过")

# === 突破检测 ===
print("\n--- 突破 Setup 检查 ---")
if today["close"] <= safety_line:
    print(f"  ❌ 收盘价 {today['close']} ≤ 实顶 {safety_line} → 未突破")
else:
    print(f"  ✅ 收盘价 {today['close']} > 实顶 {safety_line} → 突破")

# 放量
import numpy as np
avg_vol = np.mean([r["volume"] for r in recent[-5:]])
vol_ratio = today["volume"] / avg_vol if avg_vol > 0 else 0
if vol_ratio < 1.5:
    print(f"  ❌ 未放量: 量比={vol_ratio:.2f}x (需>1.5x)")
else:
    print(f"  ✅ 放量: {vol_ratio:.2f}x")

# === 龙回头 ===
print("\n--- 龙回头 Setup 检查 ---")
# Check if dragon pattern exists
from theme_alpha.engines import volume_price
from datetime import datetime
dragon = volume_price._check_dragon_return(
    code, name, recent,
    datetime.now().strftime("%Y-%m-%d"),
    "intraday",
    dry_run=True,
)
print(f"  龙回头形态: {'✅' if dragon else '❌'}")

conn.close()
