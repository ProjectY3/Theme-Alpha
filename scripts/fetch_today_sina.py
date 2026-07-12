"""用 Sina API 抓取今日真实行情 —— 指数 + AI票池全量

可作为模块导入: from theme_alpha.scripts.fetch_today_sina import fetch_sina, parse_sina
独立运行时打印完整报告: python scripts/fetch_today_sina.py
"""
import json
import urllib.request
import time
import sys

SINA_URL = "http://hq.sinajs.cn/list="
HEADERS = {"Referer": "https://finance.sina.com.cn"}

def fetch_sina(codes):
    """批量抓取新浪行情，codes: ['sh600519', 'sz000858']"""
    url = SINA_URL + ",".join(codes)
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=10) as resp:
        # 手动解码 GBK
        raw = resp.read()
        # 尝试多种编码
        for enc in ['gbk', 'gb2312', 'utf-8']:
            try:
                text = raw.decode(enc)
                break
            except:
                continue
    return text

def parse_sina(text):
    """解析新浪返回，返回 {code: dict}"""
    results = {}
    for line in text.strip().split('\n'):
        if not line.strip() or '=' not in line:
            continue
        # var hq_str_sh600519="...";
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
            volume = float(fields[8]) if fields[8] else 0  # 成交量(股)
            amount = float(fields[9]) if fields[9] else 0  # 成交额
            date = fields[30]
            time_str = fields[31] if len(fields) > 31 else ''

            if current > 0 and prev_close > 0:
                pct_chg = round((current - prev_close) / prev_close * 100, 2)
            else:
                pct_chg = 0

            results[code_raw] = {
                'name': name,
                'open': open_price,
                'prev_close': prev_close,
                'current': current,
                'high': high,
                'low': low,
                'pct_chg': pct_chg,
                'volume': volume,
                'amount': amount,
                'date': date,
                'time': time_str,
            }
        except (ValueError, IndexError) as e:
            continue

    return results


if __name__ == "__main__":
    # === 1. 指数 ===
    print("=" * 60)
    print("📊 2026-06-22 (周一) A股收盘行情")
    print("=" * 60)

    index_codes = ['sh000001', 'sz399001', 'sz399006', 'sh000300', 'sh000905', 'sz000852']
    index_names_map = {
        'sh000001': '上证指数', 'sz399001': '深证成指', 'sz399006': '创业板指',
        'sh000300': '沪深300', 'sh000905': '中证500', 'sz000852': '中证1000',
    }

    print("\n### 大盘指数\n")
    index_data = fetch_sina(index_codes)
    parsed = parse_sina(index_data)

    changes = {}
    for code in index_codes:
        d = parsed.get(code)
        if d:
            arrow = '🟢' if d['pct_chg'] > 0 else '🔴' if d['pct_chg'] < 0 else '⚪'
            name = index_names_map.get(code, d['name'])
            vol_yi = d['amount'] / 1e8 if d['amount'] else 0
            print(f"  {arrow} {name:6s} {d['current']:>10.2f}  {d['pct_chg']:+.2f}%  "
                  f"成交{vol_yi:.0f}亿  区间{d['low']:.0f}-{d['high']:.0f}")
            changes[name] = d['pct_chg']

    # 加权平均
    weights = {"上证指数": 0.20, "沪深300": 0.40, "中证500": 0.20, "中证1000": 0.05, "创业板指": 0.15}
    weighted_avg = sum(changes.get(k, 0) * v for k, v in weights.items())
    print(f"\n  📊 加权平均: {weighted_avg:+.2f}%")
    if weighted_avg > 1.0:
        light = "🟢 GREEN (强势)"
    elif weighted_avg > 0.3:
        light = "🟡 YELLOW (偏强)"
    elif weighted_avg > -0.3:
        light = "🟠 ORANGE (震荡)"
    else:
        light = "🔴 RED (弱势)"
    print(f"  🚦 红绿灯: {light}")

    # === 2. AI 票池 ===
    print("\n" + "=" * 60)
    print("🤖 AI主题 票池 (91只成分股)")
    print("=" * 60)

    # 读取股票列表
    with open('themes/AI/stocks.json', 'r', encoding='utf-8') as f:
        config = json.load(f)

    stocks = config['stocks']
    print(f"\n  成分股: {len(stocks)} 只\n")

    # 构建 Sina codes
    sina_codes = [f"{s['market']}{s['code']}" for s in stocks]

    # 分批抓取（Sina 单次最多大概 50-80 个）
    all_results = {}
    batch_size = 50
    for i in range(0, len(sina_codes), batch_size):
        batch = sina_codes[i:i+batch_size]
        try:
            text = fetch_sina(batch)
            batch_results = parse_sina(text)
            all_results.update(batch_results)
            print(f"  [批次 {i//batch_size+1}] 抓取 {len(batch)} 只, 解析到 {len(batch_results)} 只")
        except Exception as e:
            print(f"  [批次 {i//batch_size+1}] 失败: {e}")
        time.sleep(0.3)

    # 统计
    valid = []
    for s in stocks:
        code = f"{s['market']}{s['code']}"
        d = all_results.get(code)
        if d and d['current'] > 0:
            valid.append({**s, **d, 'sina_code': code})

    print(f"\n  有效数据: {len(valid)}/{len(stocks)} 只\n")

    # Top 涨幅
    valid_sorted = sorted(valid, key=lambda x: x['pct_chg'], reverse=True)
    print("  📈 涨幅 Top 10:")
    for i, s in enumerate(valid_sorted[:10]):
        pct = s['pct_chg']
        arrow = '🟢' if pct > 0 else '🔴'
        print(f"    {i+1:>2}. {arrow} {s['name']}({s['code']})  {s['current']:.2f}  {pct:+.2f}%")

    print(f"\n  📉 跌幅 Top 5:")
    for i, s in enumerate(valid_sorted[-5:]):
        pct = s['pct_chg']
        print(f"    {i+1:>2}. 🔴 {s['name']}({s['code']})  {s['current']:.2f}  {pct:+.2f}%")

    # 全池统计
    pcts = [s['pct_chg'] for s in valid]
    up = sum(1 for p in pcts if p > 0)
    down = sum(1 for p in pcts if p < 0)
    flat = sum(1 for p in pcts if p == 0)
    avg = sum(pcts) / len(pcts) if pcts else 0
    print(f"\n  📊 全池: 涨{up} 跌{down} 平{flat}  平均{avg:+.2f}%")

    # 涨停/跌停
    limit_up = [s for s in valid if s['pct_chg'] >= 9.9]
    limit_down = [s for s in valid if s['pct_chg'] <= -9.9]
    if limit_up:
        names = ', '.join(s['name'] for s in limit_up)
        print(f"  🚀 涨停: {names}")
    if limit_down:
        names = ', '.join(s['name'] for s in limit_down)
        print(f"  💥 跌停: {names}")

    # 热门方向
    print(f"\n  💰 今日成交额 Top 5:")
    by_amount = sorted(valid, key=lambda x: x.get('amount', 0), reverse=True)[:5]
    for s in by_amount:
        amt_yi = s['amount'] / 1e8
        print(f"    {s['name']}({s['code']})  {amt_yi:.1f}亿  {s['pct_chg']:+.2f}%")

    print(f"\n✅ 数据抓取完成 (来源: Sina {parsed.get('sh000001', {}).get('date', '?')})")
