"""抓取今日财经数据 v2 — 修正函数名，全量抓取"""
import sys
sys.path.insert(0, 'E:/CC-test')

import json
from datetime import datetime

def main():
    now = datetime.now()
    print(f"📅 {now.strftime('%Y-%m-%d %H:%M')} 周{['一','二','三','四','五','六','日'][now.weekday()]}")
    print()

    # === 1. 大盘红绿灯 ===
    print("=" * 55)
    print("1️⃣ 大盘红绿灯 (5大指数涨跌幅)")
    print("=" * 55)
    try:
        from theme_alpha.engines.market import fetch_index_change, classify_status
        from theme_alpha.config import load_market_config
        
        config = load_market_config()
        indices = config.get("indices", {})
        
        changes = {}
        details = []
        for code, info in indices.items():
            chg = fetch_index_change(code)
            changes[code] = chg
            name = info.get("name", code)
            if chg is not None:
                arrow = '🔴' if chg < 0 else '🟢' if chg > 0 else '⚪'
                details.append(f"  {arrow} {name}({code}) {chg:+.2f}%")
            else:
                details.append(f"  ⚪ {name}({code}) 数据缺失")
        
        for d in details:
            print(d)
        
        status, reason = classify_status(changes, config)
        print(f"\n  🚦 大盘状态: {status} ({reason})")
    except Exception as e:
        import traceback
        print(f"❌ 大盘: {e}")
        traceback.print_exc()

    # === 2. 新浪实时行情（指数）===
    print("\n" + "=" * 55)
    print("2️⃣ 新浪实时行情")
    print("=" * 55)
    try:
        from theme_alpha.data.fetcher import fetch_realtime_quotes
        codes = ['sh000001', 'sz399001', 'sz399006', 'sh000300', 'sh000905', 'sz000852']
        quotes = fetch_realtime_quotes(codes)
        if quotes:
            for code, data in quotes.items():
                name = data.get('name', code)
                price = data.get('price', 'N/A')
                prev_close = data.get('prev_close', None)
                if prev_close and price != 'N/A' and float(prev_close) > 0:
                    pct = round((float(price) - float(prev_close)) / float(prev_close) * 100, 2)
                    arrow = '🔴' if pct < 0 else '🟢'
                    print(f"  {arrow} {name} 现价:{price} ({pct:+.2f}%)")
                else:
                    print(f"  ⚪ {name} 现价:{price}")
        else:
            print("  ⚠️ 已收盘(15:10)，新浪实时行情已停止推送")
    except Exception as e:
        print(f"❌ 新浪: {e}")

    # === 3. AI主题票池概况 ===
    print("\n" + "=" * 55)
    print("3️⃣ AI主题 票池统计")
    print("=" * 55)
    try:
        from theme_alpha.config import load_theme_config
        from theme_alpha.database.db import query_theme_stocks_daily
        
        config = load_theme_config('AI')
        stocks = config.get('stocks', [])
        print(f"  成分股数量: {len(stocks)}")
        
        # 获取最近5个交易日的涨跌幅
        df = query_theme_stocks_daily([s['code'] for s in stocks])
        if not df.empty:
            # 取最后一个日期
            latest_date = df['date'].max()
            today_df = df[df['date'] == latest_date]
            print(f"  最新数据日: {latest_date}")
            
            # Top 涨幅
            top_up = today_df.nlargest(5, 'change_pct')
            print(f"\n  📈 今日涨幅 Top 5:")
            for _, row in top_up.iterrows():
                name = row.get('name', '')
                print(f"    🟢 {name}({row['code']}) {row['change_pct']:+.2f}%")
            
            # Top 跌幅
            top_down = today_df.nsmallest(5, 'change_pct')
            print(f"\n  📉 今日跌幅 Top 5:")
            for _, row in top_down.iterrows():
                name = row.get('name', '')
                print(f"    🔴 {name}({row['code']}) {row['change_pct']:+.2f}%")
            
            # 全池统计
            avg = today_df['change_pct'].mean()
            up_count = (today_df['change_pct'] > 0).sum()
            down_count = (today_df['change_pct'] < 0).sum()
            flat_count = (today_df['change_pct'] == 0).sum()
            print(f"\n  📊 全池统计: 涨{up_count} 跌{down_count} 平{flat_count}  平均{avg:+.2f}%")
        else:
            print("  ⚠️ 票池日线数据为空（需先跑 run_pre_market.py）")
    except Exception as e:
        import traceback
        print(f"❌ AI票池: {e}")
        traceback.print_exc()

    # === 4. 各主题指数 ===
    print("\n" + "=" * 55)
    print("4️⃣ 四大主题指数最新变化")
    print("=" * 55)
    try:
        from theme_alpha.scoring.theme_index import calculate_theme_index
        
        for theme in ['AI', 'medical', 'robotics', 'semiconductor']:
            try:
                df = calculate_theme_index(theme)
                if not df.empty:
                    last = df.iloc[-1]
                    chg = round(float(last['change_pct']), 2)
                    idx_val = round(float(last['index_value']), 1)
                    cov = round(float(last['coverage_ratio'])*100, 0)
                    arrow = '🟢' if chg > 0 else '🔴'
                    print(f"  {arrow} {theme:15s} 指数:{idx_val:>8.1f}  变化:{chg:+.2f}%  覆盖率:{cov:.0f}%")
                else:
                    print(f"  ⚪ {theme:15s} 无数据")
            except Exception as theme_err:
                print(f"  ⚪ {theme:15s} 计算失败: {theme_err}")
    except Exception as e:
        print(f"❌ 主题指数: {e}")

    print("\n✅ 数据抓取完成")

if __name__ == '__main__':
    main()
