"""Weekend: root cause analysis — fixed future data leak."""
import sys, json, sqlite3, random
sys.path.insert(0, r'E:\CC-test')
from theme_alpha.engines.volume_price import _find_last_high_volume
import numpy as np

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

with open("config/watchlist.json") as f:
    wl = json.load(f)['stocks']
wl_codes = {s['code']: s for s in wl}

c.execute("SELECT date FROM stock_daily GROUP BY date HAVING COUNT(*)>=50 AND date>='2026-04-01' ORDER BY date")
all_dates = [r[0] for r in c.fetchall()]
random.seed(7)
dates = sorted(random.sample(all_dates, 20))

root_causes = {
    "not_in_watchlist": 0,
    "data_insufficient": 0,
    "L1_no_high_vol": 0,
    "L2_all_fail": 0,
    "detected_but_filtered": 0,
}
total_missed = 0
L2_detail = {"低吸失败": 0, "突破失败": 0, "龙回头失败": 0}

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
    gainers = c.fetchall()

    for code, name, pct in gainers:
        total_missed += 1

        if code not in wl_codes:
            root_causes["not_in_watchlist"] += 1
            continue

        sector = wl_codes[code].get("labels", ["未知"])[0]
        quote = quotes.get(code, {})

        # Get historical data UP TO replay date
        c.execute(f"SELECT date, open, close, high, low, volume FROM stock_daily WHERE code=? AND date<=? ORDER BY date DESC LIMIT 60", (code, date))
        rows = c.fetchall()
        rows.reverse()
        recent = [{"date": r[0], "open": r[1], "close": r[2], "high": r[3], "low": r[4], "volume": r[5]} for r in rows]

        if len(recent) < 20:
            root_causes["data_insufficient"] += 1
            continue

        hv = _find_last_high_volume(recent[:-1])
        if not hv:
            root_causes["L1_no_high_vol"] += 1
            continue

        # Has hv — check if it would pass L2 (approximate)
        risk = min(hv["open"], hv["close"])
        safety = max(hv["open"], hv["close"])
        today = recent[-1]
        cp = quote.get("price", today["close"])

        # Quick L2 check: low dip
        dip_ok = (-3 <= (cp/risk-1)*100 <= 5) and (cp >= risk*0.97)
        # Breakout
        avg_vol = np.mean([r["volume"] for r in recent[-6:-1]]) if len(recent)>=6 else today["volume"]
        brk_ok = (cp > safety) and (today["volume"]/avg_vol >= 1.5 if avg_vol else False)

        if dip_ok or brk_ok:
            root_causes["detected_but_filtered"] += 1
        else:
            root_causes["L2_all_fail"] += 1
            if not dip_ok: L2_detail["低吸失败"] += 1
            if not brk_ok: L2_detail["突破失败"] += 1

# Report
print(f"漏报根因 — 20天回放, {total_missed}次漏报 (涨≥5%未被检测)\n")
print(f"{'根因':<25} {'次数':>5} {'占比':>7}")
print("-" * 40)
for cause, count in sorted(root_causes.items(), key=lambda x: -x[1]):
    pct = count/total_missed*100 if total_missed else 0
    bar = "#" * int(pct/3)
    print(f"  {cause:<23} {count:>5} {pct:>6.1f}% {bar}")

print(f"\nLayer 2 细分 ({root_causes['L2_all_fail']}次全失败):")
for k, v in L2_detail.items():
    print(f"  {k}: {v}次")

# Top missed stocks
print(f"\n漏报最多的股票 (TOP 5):")
c.execute(f"""
    SELECT sd.code, sd.name, COUNT(*) as cnt 
    FROM stock_daily sd 
    WHERE sd.date IN ({','.join(['?']*len(dates))}) 
    AND sd.change_pct>=5 
    AND sd.code NOT IN (SELECT DISTINCT code FROM setup_records WHERE push_date IN ({','.join(['?']*len(dates))}))
    GROUP BY sd.code ORDER BY cnt DESC LIMIT 5
""", dates + dates)
for r in c.fetchall():
    print(f"  {r[0]} {r[1]}: {r[2]}次漏报")

conn.close()
