"""Post-market review: collect all evidence for 2026-07-01."""
import sqlite3, json, sys
sys.path.insert(0, r'E:\CC-test')

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()
today = "2026-07-01"

# ═══ 1. Setup Records ═══
print("=" * 70)
print("① SETUP_RECORDS — 今日所有推送记录")
print("=" * 70)
c.execute("""SELECT push_time, code, name, setup_type, trigger_reason, push_price, stop_loss_price 
             FROM setup_records WHERE push_date=? ORDER BY push_time""", (today,))
records = c.fetchall()
print(f"总数: {len(records)}")
if records:
    unique_codes = len(set(r[1] for r in records))
    unique_types = len(set(r[3] for r in records))
    first = records[0]
    last = records[-1]
    print(f"唯一标的: {unique_codes} 只")
    print(f"Setup类型: {unique_types} 种")
    print(f"时间范围: {first[0]} → {last[0]}")
    print(f"价格范围: {min(r[5] for r in records):.2f} → {max(r[5] for r in records):.2f}")
    
    # By type
    by_type = {}
    for r in records:
        t = r[3]
        by_type[t] = by_type.get(t, 0) + 1
    print(f"按类型: {by_type}")
    
    # Duplicate check
    signatures = {}
    for r in records:
        sig = f"{r[1]}_{r[3]}_{r[6]}"
        if sig not in signatures:
            signatures[sig] = []
        signatures[sig].append(r[0])
    duplicates = {k: v for k, v in signatures.items() if len(v) > 1}
    if duplicates:
        print(f"\n⚠️ 重复推送: {len(duplicates)} 个 signature 被多次推送")
        for sig, times in duplicates.items():
            print(f"  {sig}: {len(times)} 次 ({times[0]} ~ {times[-1]})")
    else:
        print(f"\n✅ 无重复推送 (按 signature 去重)")

# ═══ 2. Setup States ═══
print(f"\n{'='*70}")
print("② SETUP_STATES — 状态机")
print("=" * 70)
c.execute("SELECT * FROM setup_states")
states = c.fetchall()
cols = [d[0] for d in c.description]
print(f"总记录: {len(states)}")
for r in states:
    d = dict(zip(cols, r))
    print(f"  {d.get('code')} {d.get('name')} | {d.get('setup_type')} | state={d.get('state')} | "
          f"pushed_at={d.get('pushed_at','N/A')[:19] if d.get('pushed_at') else 'N/A'}")

# ═══ 3. Market summary ═══
print(f"\n{'='*70}")
print("③ MARKET — 今日行情")
print("=" * 70)
c.execute(f"SELECT COUNT(*), AVG(change_pct) FROM stock_daily WHERE date=?", (today,))
total, avg = c.fetchone()
print(f"监控池: {total} 只 | 平均涨跌: {avg:+.2f}%")

c.execute(f"SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct > 0", (today,))
up = c.fetchone()[0]
c.execute(f"SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct < 0", (today,))
dn = c.fetchone()[0]
print(f"上涨: {up} | 下跌: {dn} | 平: {total-up-dn}")

for threshold, label in [(5, "≥5%"), (3, "≥3%"), (-3, "≤-3%"), (-5, "≤-5%")]:
    op = ">=" if threshold > 0 else "<="
    c.execute(f"SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct {op} {abs(threshold)}", (today,))
    count = c.fetchone()[0]
    print(f"  涨跌{label}: {count} 只")

# Top 5 gainers & losers
c.execute(f"SELECT code, name, change_pct FROM stock_daily WHERE date=? ORDER BY change_pct DESC LIMIT 5", (today,))
print(f"\n涨幅 Top 5:")
for r in c.fetchall():
    print(f"  {r[0]} {r[1]}: {r[2]:+.2f}%")

c.execute(f"SELECT code, name, change_pct FROM stock_daily WHERE date=? ORDER BY change_pct ASC LIMIT 5", (today,))
print(f"跌幅 Top 5:")
for r in c.fetchall():
    print(f"  {r[0]} {r[1]}: {r[2]:+.2f}%")

# ═══ 4. Cross-reference: pushed stocks vs market ═══
print(f"\n{'='*70}")
print("④ 推送 vs 行情 交叉验证")
print("=" * 70)
# Stocks that were pushed
c.execute(f"SELECT DISTINCT code FROM setup_records WHERE push_date=?", (today,))
pushed_codes = {r[0] for r in c.fetchall()}

# Their actual performance
for code in pushed_codes:
    c.execute(f"SELECT name, change_pct, open, close, high, low FROM stock_daily WHERE code=? AND date=?", (code, today))
    row = c.fetchone()
    if row:
        name, pct, open_p, close_p, high_p, low_p = row
        pnl_high = (high_p / open_p - 1) * 100
        pnl_low = (low_p / open_p - 1) * 100
        print(f"  {code} {name}: 涨跌{pct:+.2f}% | 日内: {pnl_low:+.1f}% ~ {pnl_high:+.1f}%")

# ═══ 5. Production log analysis ═══
print(f"\n{'='*70}")
print("⑤ PRODUCTION LOG")
print("=" * 70)
try:
    with open("logs/production_debug_2026-07-01.json") as f:
        log = json.load(f)
    print(f"Scans: {len(log.get('scans', []))}")
    for s in log.get('scans', []):
        print(f"  {s['timestamp']} | id={s['scan_id']} | found={s['setups_found']} | pushed={s['setups_pushed']}")
    
    print(f"\nSetups in log: {len(log.get('setups', []))}")
    for s in log.get('setups', []):
        print(f"  {s.get('timestamp','?')} | {s.get('code','?')} {s.get('name','?')} | "
              f"type={s.get('setup_type','?')} | decision={s.get('decision','?')} | "
              f"pushed={s.get('pushed','?')} | reason={s.get('reason','?')}")
    
    # Check anomalies
    print(f"\n异常检查:")
    # Missing fields
    setups = log.get('setups', [])
    n_a_fields = sum(1 for s in setups if s.get('signature') == 'N/A')
    print(f"  Signature='N/A': {n_a_fields} 条" if n_a_fields else f"  Signature: 全部正常")
    
    n_a_state = sum(1 for s in setups if s.get('state') == 'N/A')
    print(f"  State='N/A': {n_a_state} 条" if n_a_state else f"  State: 全部正常")
    
    # Confirm failed but pushed
    cf_pushed = [s for s in setups if not s.get('is_confirmed') and s.get('pushed')]
    print(f"  Confirm Failed 但仍推送: {len(cf_pushed)} 条" if cf_pushed else "  ✅ 无 Confirm Failed 推送")
    
except Exception as e:
    print(f"  日志读取失败: {e}")

# ═══ 6. QA Report summary ═══
print(f"\n{'='*70}")
print("⑥ QA REPORT")
print("=" * 70)
try:
    with open("logs/qa_report_2026-07-01.json") as f:
        qa = json.load(f)
    print(f"判定: {qa.get('verdict')}")
    print(f"扫描: {qa['evidence'].get('scan_count')} 次 | Setup: {qa['evidence'].get('setup_count')} | 推送: {qa['evidence'].get('push_count')}")
    print(f"P0: {qa.get('p0_checks')}")
    for w in qa.get('warnings', []):
        print(f"  ⚠️  {w}")
except:
    print("  未找到 QA Report")

conn.close()
