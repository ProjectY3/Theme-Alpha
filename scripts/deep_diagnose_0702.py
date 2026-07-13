"""7/2 Deep diagnosis: trace each miss/false through all 6 layers."""
import sqlite3, json, sys, numpy as np
sys.path.insert(0, r'E:\CC-test')

from theme_alpha.engines.volume_price import _find_last_high_volume
from theme_alpha.engines.trade_setup import detect_dip_buy_setup, detect_breakout_setup, detect_dragon_return_setup

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()
today = "2026-07-02"

# Load watchlist
with open("config/watchlist.json") as f:
    wl = json.load(f)
all_stocks = wl.get("stocks", [])
wl_codes = {s["code"]: s for s in all_stocks}

# Build quotes (using today's close as proxy for "during trading" price)
quotes = {}
c.execute(f"SELECT code, name, open, close, high, low, volume FROM stock_daily WHERE date=?", (today,))
for row in c.fetchall():
    code, name, op, cl, hi, lo, vol = row
    c.execute("SELECT close FROM stock_daily WHERE code=? AND date='2026-07-01'", (code,))
    prev = c.fetchone()
    prev_close = prev[0] if prev else cl
    quotes[code] = {"name": name, "price": cl, "prev_close": prev_close, "open": op, "high": hi, "low": lo, "volume": vol}

# Get today's gainers (>=3%)
c.execute(f"SELECT code, name, change_pct, open, close FROM stock_daily WHERE date=? AND change_pct >= 3 ORDER BY change_pct DESC", (today,))
gainers = c.fetchall()

# Get today's pushes
c.execute(f"SELECT code, name, setup_type, push_price, stop_loss_price, trigger_reason FROM setup_records WHERE push_date=? ORDER BY push_time", (today,))
pushes = {r[0]: r for r in c.fetchall()}

print("=" * 70)
print("7/2 逐票根因追踪")
print("=" * 70)

# ═══ MARKET SUMMARY ═══
c.execute(f"SELECT COUNT(*), AVG(change_pct) FROM stock_daily WHERE date=?", (today,))
total, avg = c.fetchone()
c.execute(f"SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct > 0", (today,))
up_count = c.fetchone()[0]
print(f"\n市场: {total}只 | {up_count}↑/{total-up_count}↓ | 均{-avg:.2f}% | 实际机会{len(gainers)}只(≥3%)")
print()

# ═══ FOR EACH GAINER: why missed? ═══
print("=== 漏报分析 (4只涨幅≥3%) ===\n")

for code, name, pct, op, cl in gainers:
    stock = wl_codes.get(code, {})
    sector = stock.get("labels", ["未知"])[0]
    quote = quotes.get(code, {})
    pushed = code in pushes
    
    print(f"{'✅ 已推送' if pushed else '❌ 漏报'}: {code} {name} | {sector} | {pct:+.2f}%")
    print(f"  开盘={op:.2f} 收盘={cl:.2f}")
    
    if pushed:
        p = pushes[code]
        print(f"  推送: {p[2]} @ {p[3]} | 止损={p[4]} | 推送后收益={(cl/p[3]-1)*100:+.2f}%")
        continue
    
    # Trace through layers
    c.execute(f"SELECT date, open, close, high, low, volume FROM stock_daily WHERE code=? ORDER BY date DESC LIMIT 50", (code,))
    rows = c.fetchall(); rows.reverse()
    recent = [{"date": r[0], "open": r[1], "close": r[2], "high": r[3], "low": r[4], "volume": r[5]} for r in rows]
    
    # Layer 1: High volume
    hv = _find_last_high_volume(recent)
    if not hv:
        print(f"  根因层: Layer 1 (高量柱) — 近20日无量比≥1.2x的高量柱")
        continue
    
    risk = min(hv["open"], hv["close"])
    safety = max(hv["open"], hv["close"])
    print(f"  Layer 1 ✅: 高量柱 {hv['date']} 实底={risk:.2f} 实顶={safety:.2f}")
    
    # Layer 2: Setup detection
    dip = detect_dip_buy_setup(code, name, quote, sector)
    brk = detect_breakout_setup(code, name, quote, sector)
    dragon = detect_dragon_return_setup(code, name, quote, sector)
    
    if dip:
        print(f"  Layer 2 ✅: 低吸 → 优先级={dip.priority}")
    elif brk:
        print(f"  Layer 2 ✅: 突破 → 优先级={brk.priority}")
    elif dragon:
        print(f"  Layer 2 ✅: 龙回头 → 优先级={dragon.priority}")
    else:
        # Detailed failure analysis
        body = abs(recent[-1]["close"] - recent[-1]["open"])
        lower_shadow = min(recent[-1]["open"], recent[-1]["close"]) - recent[-1]["low"]
        has_ls = lower_shadow > body * 2
        yesterday_row = recent[-2] if len(recent) >= 2 else None
        is_shrink = yesterday_row and recent[-1]["volume"] < yesterday_row["volume"] * 0.8
        is_red = recent[-1]["close"] > recent[-1]["open"]
        held = recent[-1]["close"] >= risk * 0.98
        dist = (cl / risk - 1) * 100
        in_range = -3 <= dist <= 5
        above = cl >= risk * 0.97
        
        avg_vol = np.mean([r["volume"] for r in recent[-5:]])
        vol_ratio = recent[-1]["volume"] / avg_vol if avg_vol > 0 else 0
        above_safety = recent[-1]["close"] > safety
        
        print(f"  Layer 2 ❌: 三种Setup全部失败")
        print(f"    低吸: 距离支撑 {dist:+.1f}% (需-3~+5%) | 企稳信号 {sum([has_ls,is_shrink,is_red,held])}/4 | 价格≥支撑{'✅' if above else '❌'}")
        if not above_safety:
            print(f"    突破: 收盘{cl:.2f} ≤ 实顶{safety:.2f} | 量比{vol_ratio:.2f}x")
        else:
            print(f"    突破: 收盘>{'✅' if above_safety else '❌'}实顶 | 量比{vol_ratio:.2f}x (需≥1.5)")
        print(f"    龙回头: 形态不匹配")
        print(f"  根因层: Layer 2 (Setup检测)")
        if dist > 5 and vol_ratio < 1.5:
            print(f"  原因: 价格已远离支撑({dist:+.1f}%)无法匹配低吸；量比{vol_ratio:.2f}x无法匹配突破")
        elif not above_safety and vol_ratio >= 1.5:
            print(f"  原因: 收盘未突破实顶({safety:.2f})无法匹配突破")
        elif above_safety and vol_ratio < 1.5:
            print(f"  原因: 价格突破实顶但量比{vol_ratio:.2f}x<1.5，无法匹配Volume Mode突破")
    print()

# ═══ FALSE POSITIVE ═══
print("=== 误报分析 ===\n")
if pushes:
    for code, p in pushes.items():
        c.execute(f"SELECT change_pct, open, close, high, low FROM stock_daily WHERE code=? AND date=?", (code, today))
        perf = c.fetchone()
        if perf:
            pct, op, cl, hi, lo = perf
            push_price = p[3]
            pnl = (cl / push_price - 1) * 100
            
            # Trace WHY this was a false positive
            c.execute(f"SELECT date, open, close, high, low, volume FROM stock_daily WHERE code=? ORDER BY date DESC LIMIT 50", (code,))
            rows = c.fetchall(); rows.reverse()
            recent = [dict(zip(["date","open","close","high","low","volume"], r)) for r in rows]
            hv = _find_last_high_volume(recent)
            
            print(f"{code} {p[1]} | {p[2]} | push=¥{push_price} | close=¥{cl:.2f} ({pct:+.2f}%) | 推送后{pnl:+.2f}%")
            
            if hv:
                risk = min(hv["open"], hv["close"])
                safety = max(hv["open"], hv["close"])
                print(f"  Layer 1: 高量柱 {hv['date']} 实底={risk:.2f} 实顶={safety:.2f}")
                
                # Check conditions at push time (using opening price as proxy for 9:28 quote)
                push_quote = {"price": push_price, "prev_close": op, "open": op, "high": hi, "low": lo, "volume": recent[-1]["volume"]}
                stock_wl = wl_codes.get(code, {"labels":["未知"]})
                sector = stock_wl.get("labels",["未知"])[0]
                
                dip2 = detect_dip_buy_setup(code, p[1], push_quote, sector)
                if dip2:
                    print(f"  Layer 2: 低吸触发 → 优先级={dip2.priority} | {dip2.trigger_reason}")
                    dist2 = (push_price / risk - 1) * 100
                    print(f"  根因: 推送时价格{push_price}距支撑{risk:.2f}仅{dist2:+.1f}%，通过距离检查")
                    print(f"  但: 大盘暴跌-5%，个股从{push_price}→{cl:.2f}({pct:+.2f}%)，支撑位{risk:.2f}在暴跌中无效")
                else:
                    print(f"  Layer 2 ❌: 用收盘数据回测低吸未通过 — 但推送时(09:28)可能条件不同")
                    print(f"  根因层: 未知，需要09:28的实时行情回放")
            else:
                print(f"  Layer 1 ❌: 无高量柱 — 无法解释为何触发")
                print(f"  根因层: 未知，需要继续诊断")

# ═══ PRODUCTION LOG SCAN FREQUENCY ═══
print("\n=== 生产日志扫描频率 ===")
import os
log_path = "logs/production_debug_2026-07-02.log" if os.path.exists("logs/production_debug_2026-07-02.log") else "logs/production_debug_2026-07-02.json"
if os.path.exists("logs/production_debug_2026-07-02.json"):
    with open("logs/production_debug_2026-07-02.json") as f:
        log = json.load(f)
    scans = log.get("scans", [])
    jsons = log.get("setups", [])
    print(f"JSON记录: {len(scans)} scans, {len(jsons)} setups")
    if scans:
        times = [s["timestamp"] for s in scans]
        print(f"时间范围: {times[0]} → {times[-1]}")
        print(f"预期扫描: ~100次 (9:00-15:00 每3分钟)")
        print(f"实际扫描: {len(scans)}次 ⚠️ 日志严重缺失")

if os.path.exists("logs/production_debug_2026-07-02.log"):
    with open("logs/production_debug_2026-07-02.log") as f:
        lines = f.readlines()
    scan_starts = [l for l in lines if "SCAN START" in l]
    print(f"\n完整日志文件: {len(scan_starts)} scans")
else:
    print("\n完整日志文件不存在")

conn.close()
