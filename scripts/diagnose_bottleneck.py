"""Re-run bottleneck diagnostic using the ACTUAL _find_last_high_volume from volume_price.py."""
import sqlite3, sys
sys.path.insert(0, r'E:\CC-test')

from theme_alpha.engines.volume_price import _find_last_high_volume

conn = sqlite3.connect("data/theme_alpha.db")
c = conn.cursor()

today = "2026-07-01"

c.execute("""SELECT code, name, change_pct FROM stock_daily 
             WHERE date=? AND change_pct >= 3 ORDER BY change_pct DESC""", (today,))
gainers = c.fetchall()

print("=" * 70)
print(f"修复后验证: _find_last_high_volume() — 窗口20天, 阈值1.2x")
print("=" * 70)

found_count = 0
for code, name, pct in gainers:
    c.execute("""SELECT date, open, close, high, low, volume 
                 FROM stock_daily WHERE code=? ORDER BY date DESC LIMIT 50""", (code,))
    rows = c.fetchall()
    rows.reverse()
    recent = [{"date": r[0], "open": r[1], "close": r[2], "high": r[3], "low": r[4], "volume": r[5]} for r in rows]
    
    hv = _find_last_high_volume(recent)
    if hv:
        found_count += 1
        risk = min(hv["open"], hv["close"])
        safety = max(hv["open"], hv["close"])
        print(f"✅ {code} {name} ({pct:+.2f}%) → 高量柱 {hv['date']}, 实底={risk:.2f}, 实顶={safety:.2f}")
    else:
        print(f"❌ {code} {name} ({pct:+.2f}%) → 20天内无高量柱")

# Also check 工业富联
c.execute("""SELECT date, open, close, high, low, volume 
             FROM stock_daily WHERE code='601138' ORDER BY date DESC LIMIT 50""", ())
rows = c.fetchall(); rows.reverse()
recent = [{"date": r[0], "open": r[1], "close": r[2], "high": r[3], "low": r[4], "volume": r[5]} for r in rows]
hv = _find_last_high_volume(recent)
if hv:
    risk = min(hv["open"], hv["close"])
    safety = max(hv["open"], hv["close"])
    print(f"\n对比: 601138 工业富联 (-2.98%) → 高量柱 {hv['date']}, 实底={risk:.2f}")

print(f"\n修复前: 1/7 通过")
print(f"修复后: {found_count}/7 通过 _find_last_high_volume()")

if found_count > 1:
    print(f"\n✅ 检测率改善: +{found_count-1} 只")
    print("  注意: 通过 _find_last_high_volume 不等于一定会生成 Setup")
    print("  每只票还需要通过各 Setup 类型的独立条件（企稳/放量/龙回头）")
else:
    print(f"\n⚠️  即使扩大窗口+降阈值，仍只有 {found_count} 只通过")
    print("  这说明部分股票的 20 天量比确实全部 <1.2x")
    print("  需要进一步扩大窗口或降低阈值，或新增不依赖高量柱的检测路径")

conn.close()
