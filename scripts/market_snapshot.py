"""大盘红绿灯 & 今日行情 — 直接 baostock 取数"""
import baostock as bs
import datetime

today = datetime.date.today()
bs.login()

indices = {
    "sh.000001": "上证指数",
    "sh.000300": "沪深300",
    "sh.000905": "中证500",
    "sz.000852": "中证1000",
    "sz.399006": "创业板指",
}

print(f"=== 今日行情 {today} (周一) ===\n")

changes = {}
for code, name in indices.items():
    rs = bs.query_history_k_data_plus(
        code, "date,close,volume,amount",
        start_date=(today - datetime.timedelta(days=15)).strftime("%Y-%m-%d"),
        end_date=today.strftime("%Y-%m-%d"),
        frequency="d"
    )
    rows = []
    while rs.next():
        rows.append(rs.get_row_data())
    
    if len(rows) >= 2:
        close = float(rows[-1][1])
        prev_close = float(rows[-2][1])
        chg = round((close - prev_close) / prev_close * 100, 2)
        vol = rows[-1][2]
        amt = rows[-1][3]
        
        try:
            vol_wan = f"{int(float(vol)/10000)}"
            amt_yi = f"{float(amt)/1e8:.1f}"
        except:
            vol_wan, amt_yi = "N/A", "N/A"
        
        five_closes = [float(r[1]) for r in rows[-5:]]
        high_5d = max(five_closes)
        low_5d = min(five_closes)
        
        arrow = "🟢" if chg > 0 else "🔴" if chg < 0 else "⚪"
        print(f"{arrow} {name:6s} {close:>10.0f}  {chg:+.2f}%  "
              f"量:{vol_wan}万手 额:{amt_yi}亿  "
              f"5日区间:{low_5d:.0f}-{high_5d:.0f}")
        changes[name] = chg
    else:
        print(f"⚪ {name} 无足够数据 ({len(rows)}条)")

# 加权平均
weights = {"上证指数": 0.20, "沪深300": 0.40, "中证500": 0.20, "中证1000": 0.05, "创业板指": 0.15}
weighted_avg = sum(changes.get(k, 0) * v for k, v in weights.items())
print(f"\n📊 加权平均涨跌: {weighted_avg:+.2f}%")

if weighted_avg > 1.0:
    status = "🟢 GREEN (强势市场)"
elif weighted_avg > 0.3:
    status = "🟡 YELLOW (偏强)"
elif weighted_avg > -0.3:
    status = "🟠 ORANGE (震荡)"
else:
    status = "🔴 RED (弱势)"
print(f"🚦 大盘红绿灯: {status}")

# 涨跌比
up = sum(1 for v in changes.values() if v > 0)
down = sum(1 for v in changes.values() if v < 0)
print(f"   涨跌比: {up}:{down}")

bs.logout()
