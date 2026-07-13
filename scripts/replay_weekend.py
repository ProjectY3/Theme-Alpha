"""Replay Weekend — 历史交易日 Intelligence 决策质量回放"""
import sys, json, sqlite3
sys.path.insert(0, r'E:\CC-test')
from theme_alpha.engines.trade_setup import scan_trade_setups
from theme_alpha.engines.intelligence import add_intelligence
from datetime import datetime

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

with open("config/watchlist.json") as f:
    wl = json.load(f)['stocks']

dates = ["2026-06-03", "2026-06-29"]

for date in dates:
    print(f"\n{'='*60}")
    print(f"REPLAY: {date}")
    print(f"{'='*60}")

    # Build quotes from that day's stock_daily
    quotes = {}
    c.execute(f"SELECT code, name, open, close, high, low, volume FROM stock_daily WHERE date=?", (date,))
    for row in c.fetchall():
        code, name, op, cl, hi, lo, vol = row
        c.execute("SELECT close FROM stock_daily WHERE code=? AND date<? ORDER BY date DESC LIMIT 1", (code, date))
        prev = c.fetchone()
        quotes[code] = {'name': name, 'price': cl, 'prev_close': prev[0] if prev else cl,
                        'open': op, 'high': hi, 'low': lo, 'volume': vol}

    # Market stats
    c.execute(f"SELECT COUNT(*), AVG(change_pct) FROM stock_daily WHERE date=?", (date,))
    total, avg = c.fetchone()
    c.execute(f"SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct>=5", (date,))
    up5 = c.fetchone()[0]
    c.execute(f"SELECT code, name, change_pct FROM stock_daily WHERE date=? AND change_pct>=5 ORDER BY change_pct DESC", (date,))
    gainers = c.fetchall()
    print(f"Market: {total} stocks, avg {avg:+.2f}%, >=5%: {up5}")

    # Detection
    setups = scan_trade_setups(wl, quotes)
    print(f"Detection: {len(setups)} candidates")

    # Intelligence
    compressed, report = add_intelligence(setups, wl, quotes)
    print(f"Intelligence: {report['candidate_count']}→{report['selected_count']} "
          f"(rejected {report['rejected_count']}: {report['rejection_reasons']})")

    # Decision quality: what % of selected setups were real gainers?
    selected_codes = {s.code for s in compressed}
    gainer_codes = {g[0] for g in gainers}
    caught = selected_codes & gainer_codes
    missed = gainer_codes - selected_codes

    print(f"\nDecision Quality:")
    print(f"  {len(caught)}/{len(gainer_codes)} gainers caught by Intelligence")
    print(f"  {len(missed)} gainers missed (never detected or compressed out)")

    # Show what Intelligence selected
    print(f"\nIntelligence selected ({len(compressed)}):")
    for s in compressed:
        c.execute(f"SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (s.code, date))
        chg = c.fetchone()
        chg_str = f"{chg[0]:+.1f}%" if chg else "?"
        print(f"  {'✅' if s.code in gainer_codes else '❌'} {s.name} {s.setup_type} | {chg_str} | {s.relative_edge}")

    # Show rejected
    rejected_codes = {s.code for s in setups} - selected_codes
    if rejected_codes:
        print(f"\nIntelligence rejected ({len(rejected_codes)}):")
        for s in setups:
            if s.code in rejected_codes:
                c.execute(f"SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (s.code, date))
                chg = c.fetchone()
                chg_str = f"{chg[0]:+.1f}%" if chg else "?"
                print(f"  {'⚠️' if s.code in gainer_codes else '✅'} {s.name} {s.setup_type} | {chg_str} | edge={s.relative_edge or 'N/A'}")

conn.close()
