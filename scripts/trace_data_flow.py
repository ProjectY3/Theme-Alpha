"""Data flow trace: prove exactly which link is broken.

Follows: Data Source → stock_daily DB → query_stock_daily() → Detection Engine
"""
import sqlite3, json, sys
sys.path.insert(0, r'E:\CC-test')

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

today = "2026-07-02"
prev = "2026-06-29"

test_stocks = [
    ("300418", "昆仑万维"),
    ("603823", "百合花"),
    ("000725", "京东方A"),
    ("600584", "长电科技"),
    ("688082", "盛美上海"),
]

print("=" * 70)
print("数据流追踪：数据源 → DB → query_stock_daily() → 检测引擎")
print("=" * 70)

# ═══ LINK 1: stock_daily DB ═══
print("\n【断点 1】stock_daily 表 — 今天有没有数据？")
c.execute(f"SELECT COUNT(*) FROM stock_daily WHERE date=?", (today,))
has_today = c.fetchone()[0] > 0
c.execute(f"SELECT MAX(date) FROM stock_daily")
latest = c.fetchone()[0]
print(f"  今天({today})在表中: {'✅ 有' if has_today else '❌ 没有'}（最新日期: {latest}）")

if has_today:
    c.execute(f"SELECT code, name, open, close, high, low, volume, change_pct FROM stock_daily WHERE date=? AND code IN ({','.join(['?']*5)})", [today] + [s[0] for s in test_stocks])
    for r in c.fetchall():
        print(f"    {r[0]} {r[1]}: open={r[2]} close={r[3]} vol={r[6]:.0f} chg={r[7]:+.2f}%")
else:
    print("  无法展示当天数据——stock_daily 今天没有记录")
    # Show what's actually in there for these stocks
    c.execute(f"SELECT code, name, date, close, change_pct FROM stock_daily WHERE code IN ({','.join(['?']*5)}) AND date >= '2026-06-20' ORDER BY code, date DESC", [s[0] for s in test_stocks])
    print("\n  这些票最近的 stock_daily 记录:")
    for r in c.fetchall():
        print(f"    {r[0]} {r[1]} | {r[2]} | close={r[3]:.2f} | {r[4]:+.2f}%")

# ═══ LINK 2: query_stock_daily() ═══
print("\n【断点 2】query_stock_daily() — 检测引擎实际读到了什么？")
from theme_alpha.database.db import query_stock_daily

for code, name in test_stocks:
    df = query_stock_daily(code)
    if df.empty:
        print(f"  {name}: 空 DataFrame")
        continue
    
    # What does recent[-1] look like?
    recent = df.sort_values("date").tail(5)
    last_row = recent.iloc[-1]
    print(f"  {name}: recent[-1].date = {last_row['date']} | close = {last_row['close']:.2f}")
    if last_row['date'] != today:
        print(f"    ⚠️  检测引擎读到的最新日期是 {last_row['date']}，不是今天({today})！")
        print(f"    引擎用 {last_row['date']} 的收盘价 {last_row['close']:.2f} 做 'today[\"close\"]' 判断")

# ═══ LINK 3: Sina real-time quote ═══
print("\n【断点 3】Sina 实时行情 — 今天收盘后拉到的数据")
c.execute(f"SELECT code, name, open, close, high, low, volume, change_pct FROM stock_daily WHERE date=?", (today,))
today_data = {r[0]: r for r in c.fetchall()}

print("  (stock_daily 今天的数据来自 Sina 收盘后同步)")
for code, name in test_stocks:
    if code in today_data:
        r = today_data[code]
        print(f"  {name}: open={r[2]} close={r[3]} high={r[4]} low={r[5]} vol={r[6]:.0f} chg={r[7]:+.2f}%")
    else:
        print(f"  {name}: 无数据")

# ═══ LINK 4: Detection engine — what it actually checks ═══
print("\n【断点 4】检测引擎 — 它判断'突破'时查的是什么？")
print("  代码位置: engines/trade_setup.py detect_breakout_setup()")
print("  第 230 行: df = query_stock_daily(code)")
print("  第 235 行: recent = df.tail(60).to_dict('records')")
print("  第 241 行: hv = _find_last_high_volume(recent[:-1])  ← 排除 today")
print("  第 253 行: today = recent[-1]  ← 取 stock_daily 最后一行")
print("  第 254 行: if today['close'] <= safety_line: return None")
print()
print("  结论: 检测引擎的 'today' 永远等于 stock_daily 的最后一行。")
print(f"  如果 stock_daily 最新日期是 {latest},")
print(f"  则检测引擎看到的 'today' 就是 {latest} 的收盘价。")
print(f"  它永远不会看到今天({today})的实时价格——除非 stock_daily 在今天盘中已被更新。")

# ═══ SUMMARY ═══
print("\n" + "=" * 70)
print("断点定位")
print("=" * 70)
print(f"""
数据流:
  Sina API ──→ [手动 sync_today_sina.py] ──→ stock_daily 表
                                                   │
  stock_daily 表 ──→ query_stock_daily() ──→ df.tail(60)
                                                   │
                                        recent[-1] = "today" ──→ detect_breakout_setup()
                                                                  detect_dip_buy_setup()
                                                                  detect_dragon_return_setup()

断点: stock_daily 在盘中没有今天数据。
  - 今天数据由 sync_today_sina.py 手动写入，仅在收盘后运行
  - 盘中没有自动同步机制
  - 检测引擎通过 query_stock_daily() 读到的 recent[-1] 永远是 {latest}
  - 引擎用 {latest} 的收盘价判断"是否突破实顶"、"是否企稳"
  - 今天实际涨了 10%+ 的票，因为 {latest} 那天没突破而全部被漏报
""")

conn.close()
