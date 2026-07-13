"""Trace: 49 detected_but_filtered — where exactly were they blocked?"""
import sys, json, sqlite3, random
sys.path.insert(0, r'E:\CC-test')
from theme_alpha.engines.trade_setup import scan_trade_setups
from theme_alpha.engines.intelligence import add_intelligence

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

with open("config/watchlist.json") as f:
    wl = json.load(f)['stocks']
wl_codes = {s['code']: s for s in wl}

c.execute("SELECT date FROM stock_daily GROUP BY date HAVING COUNT(*)>=50 AND date>='2026-04-01' ORDER BY date")
all_dates = [r[0] for r in c.fetchall()]
random.seed(7)
dates = sorted(random.sample(all_dates, 20))

# Filter stages to trace
stages = {
    "compression_rejected": 0,  # Intelligence compress rejected
    "compression_passed": 0,    # Passed compression (why not pushed?)
    "low_priority": 0,           # priority < 4
    "state_machine": 0,          # would be blocked by state machine
}

details = []

for date in dates:
    quotes = {}
    c.execute(f"SELECT code,name,open,close,high,low,volume FROM stock_daily WHERE date=?", (date,))
    for row in c.fetchall():
        code = row[0]
        c.execute("SELECT close FROM stock_daily WHERE code=? AND date<? ORDER BY date DESC LIMIT 1", (code, date))
        prev = c.fetchone()
        quotes[code] = {'name': row[1], 'price': row[3], 'prev_close': prev[0] if prev else row[3],
                        'open': row[2], 'high': row[4], 'low': row[5], 'volume': row[6]}

    c.execute(f"SELECT code, name, change_pct FROM stock_daily WHERE date=? AND change_pct>=5 ORDER BY change_pct DESC", (date,))
    gainers = {r[0]: r[2] for r in c.fetchall()}

    # Full pipeline
    setups = scan_trade_setups(wl, quotes)
    all_candidates = {s.code: s for s in setups}

    compressed, report = add_intelligence(setups, wl, quotes)
    passed_codes = {s.code for s in compressed}
    rejected_codes = all_candidates.keys() - passed_codes

    # For each gainer, trace where it was lost
    for code, pct in gainers.items():
        if code not in all_candidates:
            continue  # not in this category

        s = all_candidates[code]

        # Stage 1: Compression
        if code in rejected_codes:
            stages["compression_rejected"] += 1
            edge = s.relative_edge or "N/A"
            if len(details) < 15:
                details.append({
                    "date": date, "code": code, "name": s.name, "pct": pct,
                    "stage": "压缩淘汰",
                    "detail": f"edge={edge}, priority={s.priority}"
                })
            continue

        # Stage 2: Low priority
        if s.priority < 4:
            stages["low_priority"] += 1
            if len(details) < 15:
                details.append({
                    "date": date, "code": code, "name": s.name, "pct": pct,
                    "stage": "优先级不足",
                    "detail": f"priority={s.priority}, type={s.setup_type}"
                })
            continue

        # Stage 3: Would be blocked by state machine (if it ran before)
        stages["state_machine"] += 1
        if len(details) < 15:
            details.append({
                "date": date, "code": code, "name": s.name, "pct": pct,
                "stage": "状态机(模拟)",
                "detail": f"priority={s.priority}, type={s.setup_type}"
            })

        stages["compression_passed"] += 1

# Report
total = sum(stages.values())
print(f"检测到但被过滤 — {total} 次根因追踪\n")
print(f"{'阻断阶段':<20} {'次数':>5} {'占比':>7}")
print("-" * 40)
for stage, count in sorted(stages.items(), key=lambda x: -x[1]):
    pct = count/total*100 if total else 0
    bar = "#" * int(pct/3)
    print(f"  {stage:<18} {count:>5} {pct:>6.1f}% {bar}")

print(f"\n典型案例:")
for ex in details[:10]:
    print(f"  {ex['date']} {ex['code']} {ex['name']} +{ex['pct']:.1f}% → {ex['stage']}: {ex['detail']}")

conn.close()
