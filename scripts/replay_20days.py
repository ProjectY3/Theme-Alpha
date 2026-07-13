"""Intelligence Sprint — 20-day replay + product metrics."""
import sys, json, sqlite3, random
sys.path.insert(0, r'E:\CC-test')
from theme_alpha.engines.trade_setup import scan_trade_setups
from theme_alpha.engines.intelligence import add_intelligence
from datetime import datetime

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

with open("config/watchlist.json") as f:
    wl = json.load(f)['stocks']

# Get available dates with >=50 stocks
c.execute("SELECT date, COUNT(*) FROM stock_daily GROUP BY date HAVING COUNT(*)>=50 ORDER BY date DESC")
all_dates = [r[0] for r in c.fetchall() if r[0] >= '2026-04-01']
print(f"Pool: {len(all_dates)} trading days (Apr-Jul)")

# Pick 20 random
random.seed(7)
dates = sorted(random.sample(all_dates, min(20, len(all_dates))))
print(f"Replaying {len(dates)} days: {dates[0]} to {dates[-1]}\n")

# Metrics accumulator
metrics = {
    "top1_hits": 0, "top3_hits": 0, "total_days": 0,
    "a_count": 0, "b_count": 0, "c_count": 0, "d_count": 0,
    "total_selected": 0, "total_candidates": 0,
    "rank_stability": [],  # top1 score variance
}

print(f"{'Date':<12} {'Market':>8} {'N→M':>8} {'Top1':>10} {'Top3':>10} Top3_detail")
print("-" * 80)

for date in dates:
    quotes = {}
    c.execute(f"SELECT code,name,open,close,high,low,volume FROM stock_daily WHERE date=?", (date,))
    for row in c.fetchall():
        code = row[0]
        c.execute("SELECT close FROM stock_daily WHERE code=? AND date<? ORDER BY date DESC LIMIT 1", (code, date))
        prev = c.fetchone()
        quotes[code] = {'name': row[1], 'price': row[3], 'prev_close': prev[0] if prev else row[3],
                        'open': row[2], 'high': row[4], 'low': row[5], 'volume': row[6]}

    c.execute(f"SELECT AVG(change_pct) FROM stock_daily WHERE date=?", (date,))
    avg_chg = c.fetchone()[0] or 0
    c.execute(f"SELECT code, name, change_pct FROM stock_daily WHERE date=? AND change_pct>=5 ORDER BY change_pct DESC", (date,))
    gainers = {r[0]: r[2] for r in c.fetchall()}

    setups = scan_trade_setups(wl, quotes)
    ranked, report = add_intelligence(setups, wl, quotes)

    N = report['candidate_count']
    M = report['selected_count']
    metrics['total_candidates'] += N
    metrics['total_selected'] += M
    metrics['total_days'] += 1

    # Top1/Top3 hit check
    top3_names = []
    for i, s in enumerate(ranked[:3]):
        chg = gainers.get(s.code, None)
        grade = 'A'
        if chg is None:
            grade = 'C'
        elif chg >= 5:
            grade = 'A' if s.code in gainers else 'D'
        elif chg >= 3:
            grade = 'A' if s.code in gainers else 'B'
        elif chg >= 0:
            grade = 'C'
        else:
            grade = 'D'

        top3_names.append(f"{s.name}({grade})")
        if i == 0 and grade == 'A':
            metrics['top1_hits'] += 1
        if grade == 'A':
            pass  # counted in top3

    # Top3: at least one A in top3
    top3_grades = []
    for s in ranked[:3]:
        if s.code in gainers:
            top3_grades.append('A')
        else:
            chg = None
            c.execute(f"SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (s.code, date))
            r2 = c.fetchone()
            chg = r2[0] if r2 else 0
            top3_grades.append('A' if (chg and chg >= 5) else ('D' if (chg and chg < 0) else 'C'))

    if 'A' in top3_grades:
        metrics['top3_hits'] += 1

    # A/B/C/D for all selected
    for s in ranked:
        c.execute(f"SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (s.code, date))
        r3 = c.fetchone()
        chg = r3[0] if r3 else 0
        if chg is None: chg = 0
        if chg >= 5: metrics['a_count'] += 1
        elif chg >= 3: metrics['b_count'] += 1
        elif chg >= 0: metrics['c_count'] += 1
        else: metrics['d_count'] += 1

    mkt = f"{avg_chg:+.1f}%"
    top1_name = ranked[0].name if ranked else "?"
    top3_str = " ".join(top3_names)
    print(f"{date:<12} {mkt:>8} {N:>2}→{M:<2}   {top1_name:<10} {'✅' if 'A' in top3_grades else '❌':>10} {top3_str}")

# Final metrics
d = metrics['total_days']
ts = metrics['total_selected']
print(f"\n{'='*60}")
print(f"PRODUCT METRICS ({d} trading days)")
print(f"{'='*60}")
print(f"Top1 hit rate:  {metrics['top1_hits']}/{d} = {metrics['top1_hits']/d*100:.0f}%")
print(f"Top3 hit rate:  {metrics['top3_hits']}/{d} = {metrics['top3_hits']/d*100:.0f}%")
print(f"A-grade ratio:  {metrics['a_count']}/{ts} = {metrics['a_count']/ts*100:.0f}%" if ts else "N/A")
print(f"B-grade ratio:  {metrics['b_count']}/{ts} = {metrics['b_count']/ts*100:.0f}%" if ts else "")
print(f"C-grade ratio:  {metrics['c_count']}/{ts} = {metrics['c_count']/ts*100:.0f}%" if ts else "")
print(f"D-grade ratio:  {metrics['d_count']}/{ts} = {metrics['d_count']/ts*100:.0f}%" if ts else "")
comp_rate = (1 - ts/metrics['total_candidates'])*100 if metrics['total_candidates'] else 0
print(f"Compression:    {metrics['total_candidates']}→{ts} = {comp_rate:.0f}%")

conn.close()
