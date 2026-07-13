"""
Replay Library — 近一年代表性行情回放
不改代码，只跑现有 scan_trade_setups + add_intelligence
每个阶段输出 Replay Report
"""
import sys, json, sqlite3, os
from collections import defaultdict
sys.path.insert(0, r'E:\CC-test')

from theme_alpha.engines.trade_setup import scan_trade_setups
from theme_alpha.engines.intelligence import add_intelligence

DB = "data/theme_alpha.db"
WL_PATH = "config/watchlist.json"
OUT_DIR = "team_workflow/replay"

os.makedirs(OUT_DIR, exist_ok=True)

with open(WL_PATH) as f:
    wl = json.load(f)['stocks']
wl_codes = {s['code'] for s in wl}

conn = sqlite3.connect(DB)
c = conn.cursor()

PHASES = {
    "AI主升行情": {
        "dates": ["2026-05-06","2026-05-07","2026-05-08","2026-05-11","2026-05-12","2026-05-13"],
        "desc": "AI板块连续上涨，5/6 avg+3.4%, 5/7 avg+3.4%, 最高14.1%涨停"
    },
    "机器人行情": {
        "dates": ["2026-05-20","2026-05-21","2026-05-22","2026-05-25","2026-05-26","2026-05-27","2026-05-28"],
        "desc": "监控池扩容至123只，机器人/设备多日大量涨停，5/25涨停39只"
    },
    "半导体行情": {
        "dates": ["2026-06-15","2026-06-16","2026-06-17","2026-06-18"],
        "desc": "半导体设备连续大涨，6/15 avg+4.5%涨停48只，6/16-18持续"
    },
    "大盘普跌-5月": {
        "dates": ["2026-05-29","2026-06-01"],
        "desc": "5/29 avg-3.8%跌停52只，6/1 avg-2.0%跌停38只，系统性风险"
    },
    "大盘普跌-6月": {
        "dates": ["2026-06-05","2026-06-08","2026-06-26"],
        "desc": "6/5 avg-1.2%跌30只，6/8 avg-3.1%跌44只，6/26 avg-3.1%跌46只"
    },
    "大盘普跌-7月": {
        "dates": ["2026-07-01","2026-07-02"],
        "desc": "7/1 avg-1.3%, 7/2 avg-5.1%跌36只，严重暴跌日"
    },
    "大盘普涨-4月": {
        "dates": ["2026-04-08"],
        "desc": "单日暴力反弹 avg+5.3%，涨停19只"
    },
    "大盘普涨-6月": {
        "dates": ["2026-06-09","2026-06-15"],
        "desc": "6/9 avg+3.8%涨停44只，6/15 avg+4.5%涨停48只"
    },
    "震荡行情-4月": {
        "dates": ["2026-04-07","2026-04-09","2026-04-10","2026-04-13","2026-04-14","2026-04-15","2026-04-16","2026-04-17"],
        "desc": "4月上旬窄幅震荡，avg在-0.4到+2.0之间波动"
    },
    "趋势行情-5月完整": {
        "dates": ["2026-05-06","2026-05-07","2026-05-08","2026-05-11","2026-05-12","2026-05-13","2026-05-14","2026-05-15","2026-05-18","2026-05-19","2026-05-20","2026-05-21","2026-05-22"],
        "desc": "完整的上涨→回调→再涨趋势，5/14(-2.6%)和5/21(-2.5%)为回调日"
    },
}

def replay_day(date, wl, c):
    quotes = {}
    c.execute("SELECT code,name,open,close,high,low,volume FROM stock_daily WHERE date=?", (date,))
    for row in c.fetchall():
        code = row[0]
        c.execute("SELECT close FROM stock_daily WHERE code=? AND date<? ORDER BY date DESC LIMIT 1", (code, date))
        prev = c.fetchone()
        quotes[code] = {'name': row[1], 'price': row[3], 'prev_close': prev[0] if prev else row[3],
                        'open': row[2], 'high': row[4], 'low': row[5], 'volume': row[6]}
    
    c.execute("SELECT COUNT(*), ROUND(AVG(change_pct),2) FROM stock_daily WHERE date=?", (date,))
    n, avg_chg = c.fetchone()
    c.execute("SELECT code,name,change_pct FROM stock_daily WHERE date=? AND change_pct>=5 ORDER BY change_pct DESC", (date,))
    gainers = c.fetchall()
    gainer_codes = {g[0] for g in gainers}
    
    setups = scan_trade_setups(wl, quotes)
    setups_in_pool = [s for s in setups if s.code in wl_codes]
    
    if setups_in_pool:
        compressed, report = add_intelligence(setups_in_pool, wl, quotes)
    else:
        compressed, report = [], {'candidate_count': 0, 'selected_count': 0, 'rejected_count': 0, 'rejection_reasons': {}}
    
    detected_codes = {s.code for s in setups}
    selected_codes = {s.code for s in compressed}
    caught = selected_codes & gainer_codes
    missed_in_pool = (gainer_codes & wl_codes) - detected_codes
    missed_by_intel = (gainer_codes & wl_codes & detected_codes) - selected_codes
    
    setup_details = []
    for s in compressed:
        c.execute("SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (s.code, date))
        chg = c.fetchone()
        chg_val = chg[0] if chg else None
        setup_details.append({
            'name': s.name, 'type': s.setup_type, 'code': s.code,
            'change': chg_val, 'is_gainer': s.code in gainer_codes,
            'priority': s.priority
        })
    
    all_detected = []
    for s in setups:
        if s.code in wl_codes:
            c.execute("SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (s.code, date))
            chg = c.fetchone()
            all_detected.append({
                'name': s.name, 'type': s.setup_type, 'code': s.code,
                'change': chg[0] if chg else None, 'is_gainer': s.code in gainer_codes,
                'selected': s.code in selected_codes
            })
    
    return {
        'date': date, 'n_stocks': n, 'avg_change': avg_chg,
        'gainers_count': len(gainers),
        'gainers': [{'name': g[1], 'code': g[0], 'chg': g[2]} for g in gainers[:10]],
        'detection_total': len(setups), 'detection_in_pool': len(setups_in_pool),
        'intel_candidates': report.get('candidate_count', 0),
        'intel_selected': report.get('selected_count', 0),
        'intel_rejected': report.get('rejected_count', 0),
        'caught': len(caught), 'missed_in_pool': len(missed_in_pool),
        'missed_by_intel': len(missed_by_intel),
        'selected_setups': setup_details,
        'all_detected': all_detected,
    }

all_reports = {}

for phase_name, phase_info in PHASES.items():
    print(f"\n{'='*70}")
    print(f"PHASE: {phase_name}")
    print(f"Desc: {phase_info['desc']}")
    print(f"{'='*70}")
    
    daily_results = []
    for date in phase_info['dates']:
        result = replay_day(date, wl, c)
        daily_results.append(result)
        
        gainer_names = [g['name'] for g in result['gainers'][:5]]
        print(f"\n  {date}: avg {result['avg_change']:+.1f}% | "
              f">=5%: {result['gainers_count']} | "
              f"Detect: {result['detection_in_pool']} | "
              f"Intel: {result['intel_candidates']}->{result['intel_selected']} | "
              f"Caught: {result['caught']}/{result['gainers_count']} | "
              f"Missed(pool): {result['missed_in_pool']} | Missed(intel): {result['missed_by_intel']}")
        print(f"    Top gainers: {', '.join(gainer_names)}")
        
        if result['selected_setups']:
            for s in result['selected_setups']:
                mark = '✅' if s['is_gainer'] else '❌'
                chg_str = f"{s['change']:+.1f}%" if s['change'] is not None else '?'
                print(f"    {mark} {s['name']}({s['type']}) | {chg_str} | pri={s['priority']}")
    
    total_days = len(daily_results)
    total_gainers = sum(d['gainers_count'] for d in daily_results)
    total_detected = sum(d['detection_in_pool'] for d in daily_results)
    total_selected = sum(d['intel_selected'] for d in daily_results)
    total_caught = sum(d['caught'] for d in daily_results)
    total_missed_pool = sum(d['missed_in_pool'] for d in daily_results)
    total_missed_intel = sum(d['missed_by_intel'] for d in daily_results)
    
    detection_rate = total_caught / total_gainers * 100 if total_gainers > 0 else 0
    compression = total_selected / total_detected * 100 if total_detected > 0 else 0
    
    phase_summary = {
        'phase': phase_name, 'description': phase_info['desc'],
        'days': total_days, 'total_gainers': total_gainers,
        'total_detected': total_detected, 'total_selected': total_selected,
        'total_caught': total_caught, 'total_missed_pool': total_missed_pool,
        'total_missed_intel': total_missed_intel,
        'detection_rate': round(detection_rate, 1),
        'compression_rate': round(compression, 1),
        'daily_results': daily_results
    }
    
    all_reports[phase_name] = phase_summary
    
    print(f"\n  >>> {phase_name} Summary: Detection Rate {detection_rate:.1f}% | Compression {compression:.1f}% | Caught {total_caught}/{total_gainers}")

with open(f"{OUT_DIR}/replay_raw.json", "w", encoding="utf-8") as f:
    json.dump(all_reports, f, ensure_ascii=False, indent=2, default=str)

print(f"\n\nSaved to {OUT_DIR}/replay_raw.json")
print(f"Total phases: {len(all_reports)}")
conn.close()
