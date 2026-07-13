"""Fetch today's market data from Sina for watchlist stocks and upsert into stock_daily."""
import json, os, time, sqlite3
import urllib.request

SINA_URL = "http://hq.sinajs.cn/list="
HEADERS = {"Referer": "https://finance.sina.com.cn"}

def fetch_sina(codes):
    url = SINA_URL + ",".join(codes)
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=10) as resp:
        raw = resp.read()
    for enc in ['gbk', 'gb2312', 'utf-8']:
        try:
            return raw.decode(enc)
        except:
            continue
    return ""

def parse_sina(text):
    results = {}
    for line in text.strip().split('\n'):
        if not line.strip() or '=' not in line:
            continue
        parts = line.split('=')
        code_raw = parts[0].replace('var hq_str_', '').strip()
        data_str = parts[1].strip('"; \n')
        fields = data_str.split(',')
        if len(fields) < 32:
            continue
        try:
            name = fields[0]
            open_price = float(fields[1]) if fields[1] else 0
            prev_close = float(fields[2]) if fields[2] else 0
            current = float(fields[3]) if fields[3] else 0
            high = float(fields[4]) if fields[4] else 0
            low = float(fields[5]) if fields[5] else 0
            volume = float(fields[8]) if fields[8] else 0
            amount = float(fields[9]) if fields[9] else 0
            date = fields[30]
            if current > 0 and prev_close > 0:
                pct_chg = round((current - prev_close) / prev_close * 100, 2)
            else:
                pct_chg = 0
            results[code_raw] = {
                'name': name, 'open': open_price, 'prev_close': prev_close,
                'close': current, 'high': high, 'low': low,
                'change_pct': pct_chg, 'volume': volume, 'amount': amount,
                'date': date,
            }
        except (ValueError, IndexError):
            continue
    return results

# Load watchlist
wl_path = "config/watchlist.json"
if not os.path.exists(wl_path):
    print("ERROR: watchlist.json not found")
    exit(1)

with open(wl_path) as f:
    wl = json.load(f)

stocks = wl.get("stocks", [])
print(f"Watchlist: {len(stocks)} stocks")

# Build Sina codes: need market prefix
# Code format: 6xxxxx -> sh, 0/3xxxxx -> sz
sina_codes = []
code_map = {}  # sina_code -> stock_info
for s in stocks:
    code = s["code"]
    if code.startswith("6"):
        sc = f"sh{code}"
    elif code.startswith("0") or code.startswith("3"):
        sc = f"sz{code}"
    else:
        print(f"  SKIP {code}: unknown market")
        continue
    sina_codes.append(sc)
    code_map[sc] = s

print(f"Sina codes: {len(sina_codes)}")

# Fetch in batches
all_results = {}
batch_size = 50
for i in range(0, len(sina_codes), batch_size):
    batch = sina_codes[i:i+batch_size]
    try:
        text = fetch_sina(batch)
        batch_results = parse_sina(text)
        all_results.update(batch_results)
        print(f"  Batch {i//batch_size+1}: fetched {len(batch)} -> parsed {len(batch_results)}")
    except Exception as e:
        print(f"  Batch {i//batch_size+1}: FAILED - {e}")
    time.sleep(0.3)

print(f"Total parsed: {len(all_results)}/{len(sina_codes)}")

# Connect to DB
conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

# Get today's date from Sina data
today = None
for r in all_results.values():
    if r['date']:
        today = r['date']
        break
if not today:
    today = time.strftime("%Y-%m-%d")
print(f"Date from Sina: {today}")

# Upsert into stock_daily
inserted = 0
updated = 0
for sc, data in all_results.items():
    stock_info = code_map.get(sc)
    if not stock_info:
        continue
    code = stock_info["code"]
    name = stock_info["name"]
    
    c.execute("SELECT 1 FROM stock_daily WHERE code=? AND date=?", (code, today))
    existing = c.fetchone()
    if existing:
        c.execute("""UPDATE stock_daily SET 
            open=?, high=?, low=?, close=?, volume=?, amount=?, 
            change_pct=?
            WHERE code=? AND date=?""",
            (data['open'], data['high'], data['low'], data['close'],
             data['volume'], data['amount'], data['change_pct'], 
             code, today))
        updated += 1
    else:
        c.execute("""INSERT INTO stock_daily 
            (code, name, date, open, high, low, close, volume, amount, change_pct)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (code, data['name'], today, data['open'], data['high'], data['low'],
             data['close'], data['volume'], data['amount'], data['change_pct']))
        inserted += 1

conn.commit()
print(f"\nstock_daily: {inserted} inserted, {updated} updated, {len(all_results)-inserted-updated} skipped")

# --- Update market_status for pre-market report ---
c.execute(f"SELECT AVG(change_pct) FROM stock_daily WHERE date=?", (today,))
avg_chg = c.fetchone()[0] or 0
c.execute(f"SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct>0", (today,))
up_count = c.fetchone()[0]
total_count = inserted + updated
status = "GREEN" if avg_chg > 1 else ("RED" if avg_chg < -1 else "YELLOW")
# Store pool average in detail column for reference, leave real index fields NULL
# (real index data not yet available — see RC-4)
c.execute("""INSERT OR REPLACE INTO market_status 
    (date, status, sh_change, hs300_change, zz500_change, cyb_change, detail)
    VALUES (?, ?, NULL, NULL, NULL, NULL, ?)""",
    (today, status, f"监控池{total_count}只 均{avg_chg:+.2f}% {up_count}↑"))
conn.commit()
print(f"market_status: {today} -> {status} (pool avg {avg_chg:+.2f}%, real index: N/A)")

# Verify
c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=?", (today,))
total = c.fetchone()[0]
c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct >= 3", (today,))
up3 = c.fetchone()[0]
c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct >= 5", (today,))
up5 = c.fetchone()[0]
c.execute("SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct <= -3", (today,))
dn3 = c.fetchone()[0]

# Top gainers
c.execute("SELECT code, name, change_pct FROM stock_daily WHERE date=? AND change_pct >= 3 ORDER BY change_pct DESC LIMIT 10", (today,))
top = c.fetchall()

print(f"\n=== STOCK_DAILY TODAY ===")
print(f"Total rows: {total}")
print(f"Up >=3%: {up3}")
print(f"Up >=5%: {up5}")
print(f"Down <=-3%: {dn3}")
if top:
    print("\nTop gainers (>=3%):")
    for r in top:
        print(f"  {r[0]} {r[1]}: {r[2]:.2f}%")
else:
    print("\nNo stocks with >=3% gain")

conn.close()
print("\nDone.")
