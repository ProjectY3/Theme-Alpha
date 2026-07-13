"""Statistical analysis: classify all historical strong movers in watchlist
by volume pattern to determine if Trend Breakout is needed.

Question: Of all stocks that gained >=5% in a day, what % were:
  - 放量突破 (volume ratio >= 1.5x)
  - 平量突破 (0.8x <= vol < 1.5x)
  - 缩量突破 (vol < 0.8x)
"""
import sqlite3, json, sys
import numpy as np

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

# Load watchlist
with open("config/watchlist.json") as f:
    wl = json.load(f)
wl_codes = [s["code"] for s in wl.get("stocks", [])]

print(f"Watchlist: {len(wl_codes)} stocks")

# Get all daily data for watchlist stocks
placeholders = ','.join(['?'] * len(wl_codes))
c.execute(f"""SELECT code, name, date, open, close, high, low, volume, change_pct 
              FROM stock_daily 
              WHERE code IN ({placeholders})
              ORDER BY code, date""", wl_codes)
rows = c.fetchall()

# Group by stock
from collections import defaultdict
stock_data = defaultdict(list)
for row in rows:
    stock_data[row[0]].append({
        "code": row[0], "name": row[1], "date": row[2],
        "open": row[3], "close": row[4], "high": row[5], "low": row[6],
        "volume": row[7], "change_pct": row[8] or 0,
    })

print(f"Date range: {rows[0][2]} to {rows[-1][2]}")
print(f"Total records: {len(rows)}")

# For each stock, find big movers (>=5% single day)
big_movers = []
for code, data in stock_data.items():
    data.sort(key=lambda x: x["date"])
    for i, d in enumerate(data):
        if d["change_pct"] is None:
            continue
        if abs(d["change_pct"]) >= 5:
            # Calculate 20-day avg volume (excluding today)
            start = max(0, i - 20)
            prev_vols = [data[j]["volume"] for j in range(start, i) if data[j]["volume"]]
            avg_vol = np.mean(prev_vols) if prev_vols else d["volume"]
            vol_ratio = d["volume"] / avg_vol if avg_vol > 0 else 1.0
            
            # Also check prev day volume ratio
            prev_vol = data[i-1]["volume"] if i > 0 and data[i-1]["volume"] else d["volume"]
            prev_ratio = d["volume"] / prev_vol if prev_vol > 0 else 1.0
            
            # Classify
            if vol_ratio >= 1.5:
                vol_type = "放量"
            elif vol_ratio < 0.8:
                vol_type = "缩量"
            else:
                vol_type = "平量"
            
            direction = "涨" if d["change_pct"] > 0 else "跌"
            
            big_movers.append({
                **d,
                "avg_vol_20d": avg_vol,
                "vol_ratio": vol_ratio,
                "prev_ratio": prev_ratio,
                "vol_type": vol_type,
                "direction": direction,
            })

# Filter to gainers only
gainers = [m for m in big_movers if m["change_pct"] > 0]
losers = [m for m in big_movers if m["change_pct"] < 0]

print(f"\n=== 全量统计 (±5%以上) ===")
print(f"大涨(≥5%): {len(gainers)} 次")
print(f"大跌(≤-5%): {len(losers)} 次")

# Analysis by volume type
for label, subset in [("大涨(≥5%)", gainers), ("大跌(≤-5%)", losers)]:
    if not subset:
        continue
    vol_types = defaultdict(list)
    for m in subset:
        vol_types[m["vol_type"]].append(m)
    
    print(f"\n--- {label}: {len(subset)} 次 ---")
    for vt in ["放量", "平量", "缩量"]:
        items = vol_types.get(vt, [])
        if items:
            avg_gain = np.mean([m["change_pct"] for m in items])
            avg_vol_ratio = np.mean([m["vol_ratio"] for m in items])
            max_gain = max([m["change_pct"] for m in items])
            print(f"  {vt}: {len(items)}次 ({len(items)/len(subset)*100:.0f}%) "
                  f"| 平均涨幅{avg_gain:+.1f}% | 最高{max_gain:+.1f}% | 平均量比{avg_vol_ratio:.2f}x")

# Deep dive: 缩量上涨 stocks - what were they?
print(f"\n=== 缩量上涨 Top 20 (量比<0.8x, 涨幅排序) ===")
shrink_gainers = sorted(
    [m for m in gainers if m["vol_type"] == "缩量"],
    key=lambda x: x["change_pct"], reverse=True
)
for m in shrink_gainers[:20]:
    print(f"  {m['date']} {m['code']} {m['name']}: {m['change_pct']:+.1f}% "
          f"| 量比={m['vol_ratio']:.2f}x | vol={m['volume']:.0f} | avg_vol={m['avg_vol_20d']:.0f}")

# Check: how many of these 缩量 gainers would be caught by current Breakout setup?
# Current Breakout requires: close > high_volume_safety_line AND volume_ratio > 1.5
# So ALL 缩量 ones would be missed.

# Trend analysis by month
print(f"\n=== 月度趋势 ===")
by_month = defaultdict(lambda: {"total": 0, "放量": 0, "平量": 0, "缩量": 0, "shrink_pct": 0})
for m in gainers:
    month = m["date"][:7]
    by_month[month]["total"] += 1
    by_month[month][m["vol_type"]] += 1

for month in sorted(by_month.keys()):
    d = by_month[month]
    if d["total"] > 0:
        shrink_pct = d["缩量"] / d["total"] * 100
        print(f"  {month}: {d['total']}次大涨 | 放量={d['放量']} | 平量={d['平量']} | 缩量={d['缩量']}({shrink_pct:.0f}%)")

# Key metric: what % of big gainers would be MISSED by current Breakout?
print(f"\n=== 关键指标 ===")
# Current Breakout catches: 放量 AND close > safety_line
# We can't check safety_line without full pipeline, but volume alone eliminates:
vol_fail = len([m for m in gainers if m["vol_type"] in ("平量", "缩量")])
print(f"大涨(≥5%)总计: {len(gainers)} 次")
print(f"其中量比<1.5x (平量+缩量): {vol_fail} 次 ({vol_fail/len(gainers)*100:.0f}%)")
print(f"其中量比<0.8x (缩量): {len([m for m in gainers if m['vol_type']=='缩量'])} 次")

print(f"\n如果只保留放量≥1.5x: 检测率 = {(len(gainers)-vol_fail)/len(gainers)*100:.0f}%")
print(f"如果放宽到放量≥0.8x: 检测率 = {(len(gainers)-len([m for m in gainers if m['vol_type']=='缩量']))/len(gainers)*100:.0f}%")

# Strongest gainers - what volume type?
print(f"\n=== 涨幅 Top 20 的量比分类 ===")
top20 = sorted(gainers, key=lambda x: x["change_pct"], reverse=True)[:20]
for i, m in enumerate(top20, 1):
    tag = "🔴" if m['vol_ratio'] < 0.8 else ("🟢" if m['vol_ratio'] >= 1.5 else "🟡")
    print(f"  {i:>2}. {tag} {m['vol_type']:2s} | {m['date']} {m['code']} {m['name']}: {m['change_pct']:+.1f}% | 量比={m['vol_ratio']:.2f}x")

conn.close()
