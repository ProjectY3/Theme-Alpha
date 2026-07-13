"""Full data flow diagnosis v2 — with today's market data restored."""
import sqlite3, json, os

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

today = "2026-07-01"

# === LAYER 1: MARKET DATA ===
print("=" * 70)
print("第 1 层：市场数据入口")
print("=" * 70)

c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=?", (today,))
total = c.fetchone()[0]

c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct >= 3", (today,))
up3 = c.fetchone()[0]
c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct >= 5", (today,))
up5 = c.fetchone()[0]
c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct <= -3", (today,))
dn3 = c.fetchone()[0]
c.execute("SELECT AVG(change_pct) FROM stock_daily WHERE date=?", (today,))
avg = c.fetchone()[0]

c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct > 0", (today,))
up_all = c.fetchone()[0]
c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct < 0", (today,))
dn_all = c.fetchone()[0]

print(f"监控池总票数: {total}")
print(f"上涨: {up_all} 只  |  下跌: {dn_all} 只  |  平均涨跌: {avg:+.2f}%")
print(f"涨≥3%: {up3} 只  |  涨≥5%: {up5} 只  |  跌≤-3%: {dn3} 只")
print(f"市场状态: {'偏强' if avg > 0.5 else '偏弱' if avg < -0.5 else '震荡'}")

print("\n涨幅榜 (全部, 按涨幅排序):")
c.execute(f"SELECT code, name, change_pct FROM stock_daily WHERE date=? ORDER BY change_pct DESC", (today,))
for i, r in enumerate(c.fetchall(), 1):
    emoji = "🟢" if r[2] > 0 else "🔴"
    print(f"  {i:>2}. {emoji} {r[0]} {r[1]}: {r[2]:+.2f}%")

# === LAYER 2: SETUP DETECTION ===
print("\n" + "=" * 70)
print("第 2 层：Setup 检测结果 vs 真实行情")
print("=" * 70)

c.execute("SELECT DISTINCT code FROM setup_records WHERE push_date=?", (today,))
detected_codes = {r[0] for r in c.fetchall()}
print(f"SetupBot 检测到的股票: {len(detected_codes)} 只 → {detected_codes}")

c.execute("SELECT code, name, change_pct FROM stock_daily WHERE date=? AND change_pct >= 3 ORDER BY change_pct DESC", (today,))
gainers = c.fetchall()

print(f"\n涨幅≥3% 的股票: {len(gainers)} 只")
missed = []
hit = []
for r in gainers:
    code, name, pct = r
    if code in detected_codes:
        hit.append(r)
    else:
        missed.append(r)

print(f"  ✅ SetupBot 检测到: {len(hit)}/{len(gainers)}")
for r in hit:
    print(f"     {r[0]} {r[1]}: {r[2]:+.2f}%")
print(f"  ❌ SetupBot 漏报: {len(missed)}/{len(gainers)}")
for r in missed:
    print(f"     {r[0]} {r[1]}: {r[2]:+.2f}%")

# What did SetupBot actually detect?
c.execute("SELECT code, name, setup_type, push_price, trigger_reason FROM setup_records WHERE push_date=? ORDER BY push_time LIMIT 5", (today,))
detected = c.fetchall()
print(f"\nSetupBot 检测到的内容 (前5条):")
for r in detected:
    print(f"  {r[0]} {r[1]} | {r[2]} | 价格={r[3]} | {r[4][:50]}")

# Is 工业富联 in the gainers?
c.execute("SELECT code, name, change_pct FROM stock_daily WHERE date=? AND code='601138'", (today,))
foxconn = c.fetchone()
if foxconn:
    print(f"\n工业富联今日行情: {foxconn[2]:+.2f}%")
    if foxconn[2] >= 3:
        print(f"  → 确实涨了 {foxconn[2]}%，但被重复推送 25 次")
    else:
        print(f"  → 涨幅 {foxconn[2]}% 不到 3%，却被推送了 25 次 → 伪 Setup")
else:
    print("\n工业富联今日无行情数据")

# === LAYER 3: DETECTION COVERAGE ===
print("\n" + "=" * 70)
print("第 3 层：检测覆盖率分析")
print("=" * 70)

# Check every watchlist stock: was it detected?
wl_path = "config/watchlist.json"
with open(wl_path) as f:
    wl = json.load(f)

wl_codes = {s["code"]: s for s in wl.get("stocks", [])}

# For each gainer, why wasn't it detected?
print("\n涨幅≥3%但未被检测到的股票 — 可能原因:")
for r in missed:
    code, name, pct = r
    stock = wl_codes.get(code, {})
    labels = stock.get("labels", [])
    
    # Check daily data for possible setup conditions
    c.execute("""SELECT open, high, low, close, volume FROM stock_daily 
                 WHERE code=? AND date=?""", (code, today))
    row = c.fetchone()
    if row:
        open_p, high_p, low_p, close_p, vol = row
        # Check if it was a gap-up (typical for breakout setups)
        c.execute("SELECT close FROM stock_daily WHERE code=? AND date='2026-06-29'", (code,))
        prev = c.fetchone()
        prev_close = prev[0] if prev else None
        
        if prev_close and open_p > prev_close * 1.02:
            reason = "可能: 高开突破形态，但 SetupBot 未触发突破检测"
        elif high_p / low_p < 1.03:
            reason = "可能: 单边上涨无回踩，低吸条件不满足"
        else:
            reason = "待查: 需分析 SetupBot 具体检测条件"
    else:
        reason = "无今日行情数据"
    
    print(f"  {code} {name} ({pct:+.2f}%) — {reason} — 板块: {labels[:3]}")

# === LAYER 4: FILTER CHAIN SUMMARY ===
print("\n" + "=" * 70)
print("第 4 层：过滤链概览")
print("=" * 70)
print(f"setup_records 总数: 25")
print(f"唯一标的: 1 (601138 工业富联)")
print(f"去重后实际应推送: 1 次")
print(f"实际推送次数 (DB): 25 次")
print(f"重复率: {(25-1)/1*100:.0f}%")

# Check emergency mode timing
print(f"\n紧急模式: 10:35 启用")
print(f"09:25-10:34: 24 次推送 (紧急模式未启用)")
print(f"10:35 后: 1 次被拦截")
print(f"14:57: 生产日志记录 0 次推送 (紧急模式拦截)")

conn.close()
print("\n诊断完成。")
