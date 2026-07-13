"""Offline simulation: replay 7 missed stocks through full 6-layer pipeline.

Uses today's stock_daily data (restored from Sina) to simulate what would
have happened if stock_daily had today's data during trading hours.
"""
import sqlite3, json, sys
sys.path.insert(0, r'E:\CC-test')

from theme_alpha.engines.trade_setup import (
    scan_trade_setups, detect_dip_buy_setup,
    detect_breakout_setup, detect_dragon_return_setup,
    _calculate_relative_edge,
)
from theme_alpha.engines.setup_state_machine import should_push_setup
from theme_alpha.engines.volume_price import _find_last_high_volume

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()
today = "2026-07-01"
prev = "2026-06-29"

# Load watchlist
with open("config/watchlist.json") as f:
    wl = json.load(f)
all_stocks = wl.get("stocks", [])
wl_codes = {s["code"]: s for s in all_stocks}

# Build quotes dict from stock_daily
# quote needs: name, price, prev_close, open, high, low, volume
quotes = {}
c.execute(f"SELECT code, name, open, close, high, low, volume FROM stock_daily WHERE date=?", (today,))
for row in c.fetchall():
    code, name, open_p, close_p, high_p, low_p, vol = row
    
    # Get prev_close from previous trading day
    c.execute("SELECT close FROM stock_daily WHERE code=? AND date=?", (code, prev))
    prev_row = c.fetchone()
    prev_close = prev_row[0] if prev_row else close_p
    
    quotes[code] = {
        "name": name,
        "price": close_p,        # Use close as the "current" price
        "prev_close": prev_close,
        "open": open_p,
        "high": high_p,
        "low": low_p,
        "volume": vol,
    }

print(f"Quotes built: {len(quotes)} stocks")
print()

# Scan ALL setups (needed for relative_edge calculation)
all_setups = scan_trade_setups(all_stocks, quotes)
setup_by_code = {}
for s in all_setups:
    if s.code not in setup_by_code:
        setup_by_code[s.code] = []
    setup_by_code[s.code].append(s)

print(f"Total setups found across all 64 stocks: {len(all_setups)}")
print()

# Target: the 7 missed gainers
targets = [
    ("002747", "埃斯顿"),
    ("002371", "北方华创"),
    ("600118", "中国卫星"),
    ("603823", "百合花"),
    ("688111", "金山办公"),
    ("603728", "鸣志电器"),
    ("000582", "北部湾港"),
]

for code, name in targets:
    stock = wl_codes.get(code, {})
    sector = stock.get("labels", ["未知"])[0]
    quote = quotes.get(code)
    
    c.execute("SELECT change_pct, open, close, high, low FROM stock_daily WHERE code=? AND date=?", (code, today))
    row = c.fetchone()
    pct = row[0] if row else 0
    
    print("=" * 70)
    print(f"🔬 {code} {name}  |  {sector}  |  今日 {pct:+.2f}%")
    print("=" * 70)
    
    if not quote:
        print("  ❌ 无行情数据 → 跳过\n")
        continue
    
    price = quote["price"]
    prev_close = quote["prev_close"]
    print(f"  行情: open={quote['open']:.2f} close={price:.2f} prev_close={prev_close:.2f} vol={quote['volume']:.0f}")
    
    # ═══ LAYER 1: 高量柱 ═══
    print(f"\n  ┌─ Layer 1: 高量柱")
    c.execute(f"SELECT date, open, close, high, low, volume FROM stock_daily WHERE code=? ORDER BY date DESC LIMIT 50", (code,))
    rows = c.fetchall(); rows.reverse()
    recent = [{"date": r[0], "open": r[1], "close": r[2], "high": r[3], "low": r[4], "volume": r[5]} for r in rows]
    
    hv = _find_last_high_volume(recent)
    if hv:
        risk_line = min(hv["open"], hv["close"])
        safety_line = max(hv["open"], hv["close"])
        print(f"  │  ✅ 高量柱 {hv['date']} | 实底={risk_line:.2f} 实顶={safety_line:.2f}")
    else:
        print(f"  │  ❌ 无高量柱 → 检测链中断")
        print(f"  └─ STOP\n")
        continue
    
    # ═══ LAYER 2: Setup Candidate ═══
    print(f"  ├─ Layer 2: Setup Candidate")
    
    # Check low dip
    dip = detect_dip_buy_setup(code, name, quote, sector)
    dip_passed = dip is not None
    
    # Check breakout
    breakout = detect_breakout_setup(code, name, quote, sector)
    brk_passed = breakout is not None
    
    # Check dragon
    dragon = detect_dragon_return_setup(code, name, quote, sector)
    drg_passed = dragon is not None
    
    print(f"  │  低吸: {'✅' if dip_passed else '❌'}  |  突破: {'✅' if brk_passed else '❌'}  |  龙回头: {'✅' if drg_passed else '❌'}")
    
    if not dip_passed:
        # Explain why low dip failed
        body = abs(recent[-1]["close"] - recent[-1]["open"])
        lower_shadow = min(recent[-1]["open"], recent[-1]["close"]) - recent[-1]["low"]
        has_ls = lower_shadow > body * 2
        yesterday_row = recent[-2] if len(recent) >= 2 else None
        is_shrink = yesterday_row and recent[-1]["volume"] < yesterday_row["volume"] * 0.8
        is_red = recent[-1]["close"] > recent[-1]["open"]
        held = recent[-1]["close"] >= risk_line * 0.98
        dist = (price / risk_line - 1) * 100
        in_range = -3 <= dist <= 5
        above_support = price >= risk_line * 0.97
        sc = sum([has_ls, is_shrink, is_red, held])
        prio = 3 + (1 if has_ls else 0) + (1 if sc >= 4 else 0)
        
        print(f"  │  低吸失败原因:")
        if not above_support:
            print(f"  │    ✗ 价格已跌破支撑 {price:.2f} < {risk_line*0.97:.2f}")
        if not in_range:
            print(f"  │    ✗ 距离支撑 {dist:.1f}% (需 -3%~+5%)")
        print(f"  │    企稳: 长下影={'✅' if has_ls else '❌'} 缩量={'✅' if is_shrink else '❌'} 收红={'✅' if is_red else '❌'} 守支撑={'✅' if held else '❌'} → {sc}/4")
        print(f"  │    优先级: {prio}/5 (需≥4)")
    
    if not brk_passed:
        import numpy as np
        # Explain why breakout failed
        t_row = recent[-1]
        avg_vol = np.mean([r["volume"] for r in recent[-5:]])
        vol_ratio = t_row["volume"] / avg_vol if avg_vol > 0 else 0
        above_safety = t_row["close"] > safety_line
        above_safety_pct = t_row["close"] > safety_line * 1.01
        above_pct = (t_row["close"] / safety_line - 1) * 100 if safety_line > 0 else 0
        brk_prio = 3 + (1 if vol_ratio >= 2 else 0) + (1 if t_row["close"] > safety_line * 1.03 else 0)
        
        print(f"  │  突破失败原因:")
        if not above_safety:
            print(f"  │    ✗ 收盘价 {t_row['close']:.2f} ≤ 实顶 {safety_line:.2f}")
        elif not above_safety_pct:
            print(f"  │    ✗ 收盘距突破仅 {above_pct:.1f}% (需 >1%)")
        if vol_ratio < 1.5:
            print(f"  │    ✗ 量比 {vol_ratio:.2f}x (需 >1.5x, avg_vol={avg_vol:.0f})")
        print(f"  │    优先级: {brk_prio}/5 (需≥4)")
    
    if not drg_passed:
        print(f"  │  龙回头失败原因: 形态不匹配 (无 dragon pattern)")
    
    # ═══ Check which setups actually made it through ═══
    candidates = setup_by_code.get(code, [])
    if not candidates:
        print(f"  ├─ Layer 2 结果: 无候选 Setup 通过（全部被检测条件或相对优势过滤）")
        print(f"  └─ STOP\n")
        continue
    
    for cand in candidates:
        print(f"  ├─ Layer 2 ✅ → {cand.setup_type} | 优先级={cand.priority} | {cand.trigger_reason}")
        
        # ═══ LAYER 3: Confirm ═══
        print(f"  ├─ Layer 3: Confirm")
        if cand.is_confirmed:
            reasons = cand.confirmation_reasons or []
            print(f"  │  ✅ 已确认: {' | '.join(reasons)}")
        else:
            print(f"  │  ❌ 未确认 → 过滤")
            continue
        
        # ═══ LAYER 4: Priority ═══
        print(f"  ├─ Layer 4: Priority")
        if cand.priority >= 4:
            print(f"  │  ✅ 优先级 {cand.priority}/5 ≥4 → 通过")
        else:
            print(f"  │  ❌ 优先级 {cand.priority}/5 <4 → 过滤")
            continue
        
        # ═══ LAYER 5: State Machine ═══
        print(f"  ├─ Layer 5: State Machine")
        should_push, reason, state_record = should_push_setup(cand, price)
        state_str = state_record.state if state_record else "N/A"
        if should_push:
            print(f"  │  ✅ 状态机允许 → state={state_str} | {reason}")
        else:
            print(f"  │  ❌ 状态机拒绝 → state={state_str} | {reason}")
            continue
        
        # ═══ LAYER 6: Push ═══
        print(f"  ├─ Layer 6: Push")
        print(f"  │  🟢 WOULD PUSH: {cand.name} {cand.setup_type} @ ¥{price:.2f}")
        print(f"  │     相对优势: {cand.relative_edge}")
        print(f"  │     执行条件: {' | '.join(cand.entry_conditions)}")
        print(f"  │     失效条件: {' | '.join(cand.invalidation_conditions)}")
        print(f"  │     止损价: {cand.stop_loss_price:.2f}")
    
    print()

# Summary
print("=" * 70)
print("📊 模拟汇总")
print("=" * 70)
total = len(targets)
passed_l1 = 0
passed_l2 = 0
passed_l6 = 0
for code, _ in targets:
    stock = wl_codes.get(code, {})
    sector = stock.get("labels", ["未知"])[0]
    quote = quotes.get(code)
    if not quote: continue
    
    c.execute(f"SELECT date, open, close, high, low, volume FROM stock_daily WHERE code=? ORDER BY date DESC LIMIT 50", (code,))
    rows = c.fetchall(); rows.reverse()
    recent = [{"date": r[0], "open": r[1], "close": r[2], "high": r[3], "low": r[4], "volume": r[5]} for r in rows]
    
    hv = _find_last_high_volume(recent)
    if not hv: continue
    passed_l1 += 1
    
    candidates = setup_by_code.get(code, [])
    if not candidates: continue
    passed_l2 += 1
    
    for cand in candidates:
        if cand.priority >= 4 and cand.is_confirmed:
            should_push, reason, _ = should_push_setup(cand, quote["price"])
            if should_push:
                passed_l6 += 1
                break

print(f"Layer 1 (高量柱):    {passed_l1}/{total} 通过")
print(f"Layer 2 (候选Setup):  {passed_l2}/{total} 通过")
print(f"Layer 6 (最终推送):   {passed_l6}/{total} 通过")
print()
if passed_l6 > 0:
    print(f"✅ 修复有效: {passed_l6} 只漏报股票现在能通过完整 Pipeline")
else:
    print(f"⚠️  Layer 2 或后续层仍有阻断，需要进一步分析")

conn.close()
