import json
import os
from datetime import datetime

from theme_alpha.database.db import init_db, get_connection
from theme_alpha.engines.notification import notify


def generate_post_market_report() -> str:
    """生成 Theme Alpha 系统日报（非市场日报）

    只回答：
    - 今天扫描/Setup/推送统计
    - 命中/漏报/误报详情
    - 今日最佳/最差
    """
    init_db()
    today = datetime.now().strftime("%Y-%m-%d")

    # === 1. 扫描统计（从生产日志） ===
    scan_count = 0
    setup_found_count = 0
    push_count = 0
    try:
        log_path = os.path.join("logs", f"production_debug_{today}.json")
        if os.path.exists(log_path):
            with open(log_path, encoding="utf-8") as f:
                log = json.load(f)
            scans = log.get("scans", [])
            scan_count = len(scans)
            setup_found_count = sum(s.get("setups_found", 0) for s in scans)
            push_count = sum(s.get("setups_pushed", 0) for s in scans)
    except Exception:
        pass

    # === 2. 推送详情（从 setup_records） ===
    pushed_details = []
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute("""
            SELECT code, name, setup_type, push_price, push_time, trigger_reason
            FROM setup_records WHERE push_date = ? ORDER BY push_time
        """, (today,))
        pushed_details = cur.fetchall()
        conn.close()
    except Exception:
        pass

    # === 3. 推送后表现（交叉 stock_daily） ===
    push_results = []
    for pd_row in pushed_details:
        code, name, stype, price, ptime, reason = pd_row
        try:
            conn = get_connection()
            cur = conn.cursor()
            cur.execute(
                "SELECT change_pct, close FROM stock_daily WHERE code=? AND date=?",
                (code, today))
            row = cur.fetchone()
            conn.close()
            if row and row[1]:
                chg = row[0] or 0
                pnl = (row[1] / price - 1) * 100 if price > 0 else 0
                push_results.append({
                    "code": code, "name": name, "setup_type": stype,
                    "push_price": price, "push_time": ptime,
                    "return_pct": chg, "pnl_from_push": pnl,
                    "trigger_reason": reason,
                })
        except Exception:
            pass

    # === 4. 漏报（涨≥5% 但未推送） ===
    missed = []
    today_data_available = False
    try:
        conn = get_connection()
        cur = conn.cursor()
        # Check if today's data exists
        cur.execute("SELECT COUNT(*) FROM stock_daily WHERE date=?", (today,))
        today_rows = cur.fetchone()[0]
        today_data_available = today_rows > 0
        if today_data_available:
            cur.execute(
                "SELECT code, name, change_pct FROM stock_daily WHERE date=? AND change_pct >= 5 ORDER BY change_pct DESC",
                (today,))
            gainers = cur.fetchall()
            pushed_codes = {r["code"] for r in push_results}
            for code, name, pct in gainers:
                if code not in pushed_codes:
                    missed.append({"code": code, "name": name, "change_pct": pct})
        conn.close()
    except Exception:
        pass

    # === 5. 误报（推送了但跌 >2%） ===
    false_positives = [r for r in push_results if r["return_pct"] < -2]

    # === 6. 生成报告 ===
    lines = []
    lines.append("━━━━━━━━━━━━━━")
    lines.append(f"📊 Alpha 系统日报 {today}")
    lines.append("")

    # 统计（统一从 setup_records 计算）
    from theme_alpha.database.db import get_connection as _gc
    try:
        _conn = _gc()
        _cur = _conn.cursor()
        _cur.execute("SELECT COUNT(*) FROM setup_records WHERE push_date=?", (today,))
        real_push_count = _cur.fetchone()[0]
        _cur.execute("SELECT COUNT(DISTINCT setup_type) FROM setup_records WHERE push_date=?", (today,))
        real_setup_types = _cur.fetchone()[0]
        _conn.close()
    except Exception:
        real_push_count = len(pushed_details)
        real_setup_types = len(set(r["setup_type"] for r in push_results))

    lines.append(f"📡 扫描：{scan_count} 次 | 监控池 64 只")
    lines.append(f"🎯 Setup类型：{real_setup_types} 种 | 推送：{real_push_count} 条")
    lines.append("")

    # Data availability note
    if not today_data_available:
        lines.append("⚠️ 今日收盘数据尚未同步，以下统计基于实时推送数据\n")

    # 推送详情
    if push_results:
        lines.append("📤 今日推送：")
        for r in sorted(push_results, key=lambda x: x["push_time"] if x["push_time"] else ""):
            emoji = "🟢" if r["return_pct"] > 2 else "🔴" if r["return_pct"] < -2 else "🟡"
            lines.append(
                f"  {emoji} {r['name']} {r['setup_type']} | "
                f"推送 {r['push_price']:.0f} → 收 {r['return_pct']:+.1f}%"
            )
        lines.append("")

    # 命中统计
    if push_results:
        hits = [r for r in push_results if r["return_pct"] > 2]
        lines.append(f"✅ 命中（涨>2%）：{len(hits)}/{len(push_results)} 条")
        if hits:
            for r in hits:
                lines.append(f"  {r['name']} {r['return_pct']:+.1f}%")
    else:
        lines.append("✅ 命中（涨>2%）：无推送数据")

    # 漏报
    if missed:
        lines.append(f"\n❌ 漏报（涨≥5%未推送）：{len(missed)} 只")
        for m in missed:
            lines.append(f"  {m['name']} {m['change_pct']:+.1f}%")
    elif not today_data_available:
        lines.append(f"\n⏳ 漏报统计：等待收盘数据同步")
    else:
        lines.append(f"\n✅ 无漏报")

    # 误报
    if false_positives:
        lines.append(f"\n⚠️ 误报（推送后跌>2%）：{len(false_positives)} 条")
        for r in false_positives:
            lines.append(f"  {r['name']} 推送{r['push_price']:.0f}→收{r['return_pct']:+.1f}%")
    elif not today_data_available:
        lines.append(f"\n⏳ 误报统计：等待收盘数据同步")
    else:
        lines.append(f"\n✅ 无误报")

    # 最佳/最差
    if push_results:
        by_return = sorted(push_results, key=lambda x: x["return_pct"], reverse=True)
        best = by_return[0]
        worst = by_return[-1]
        lines.append(f"\n🏆 今日最佳：{best['name']} {best['setup_type']} {best['return_pct']:+.1f}%")
        lines.append(f"💀 今日最差：{worst['name']} {worst['setup_type']} {worst['return_pct']:+.1f}%")
    elif missed:
        best_missed = missed[0]
        lines.append(f"\n💡 今日最值得推（未推送）：{best_missed['name']} {best_missed['change_pct']:+.1f}%")

    lines.append("")
    lines.append("━━━━━━━━━━━━━━")
    return "\n".join(lines)


def push_post_market_report():
    """生成系统日报，仅保存到日志，不推送给用户。"""
    report = generate_post_market_report()
    # Save to log file only (internal ops)
    from datetime import datetime
    import os as _os
    today = datetime.now().strftime("%Y-%m-%d")
    _os.makedirs("logs", exist_ok=True)
    with open(f"logs/push_cards_{today}.txt", "a", encoding="utf-8") as f:
        f.write(f"=== daily_report {today} ===\n")
        f.write(report)
        f.write("\n\n")
    with open(f"logs/internal_daily_{today}.txt", "w", encoding="utf-8") as f:
        f.write(report)
    print("[PostMarket] 系统日报已保存到内部日志（未推送用户）")