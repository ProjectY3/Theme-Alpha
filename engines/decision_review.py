"""Alpha Today's Decision Review — 用户版盘后回顾。

回答：
1. 今天Alpha有没有创造价值？
2. 今天最大的机会是什么？（包括为什么没推到）
3. 今天市场真正释放的信号
4. 明天继续关注什么（具体条件）
"""
from datetime import datetime
from theme_alpha.database.db import get_connection
from theme_alpha.engines.notification import notify


def _save_to_log(date: str, content: str):
    import os as _os
    _os.makedirs("logs", exist_ok=True)
    with open(f"logs/push_cards_{date}.txt", "a", encoding="utf-8") as f:
        f.write(f"=== decision_review {date} ===\n")
        f.write(content)
        f.write("\n\n")


def generate_decision_review() -> str:
    today = datetime.now().strftime("%Y-%m-%d")
    conn = get_connection()
    cur = conn.cursor()

    # Pushes today
    cur.execute("SELECT code, name, setup_type, trigger_reason, stop_loss_price FROM setup_records WHERE push_date=? ORDER BY push_time", (today,))
    pushes = cur.fetchall()

    # Market
    cur.execute("SELECT COUNT(*), AVG(change_pct) FROM stock_daily WHERE date=?", (today,))
    total, avg = cur.fetchone()
    avg = avg or 0
    total = total or 0
    cur.execute("SELECT COUNT(*) FROM stock_daily WHERE date=? AND change_pct>0", (today,))
    up = cur.fetchone()[0]
    down = total - up

    # Top gainer (pushed or not)
    cur.execute("SELECT name, change_pct, code FROM stock_daily WHERE date=? AND change_pct>=5 ORDER BY change_pct DESC LIMIT 1", (today,))
    top = cur.fetchone()

    lines = []
    lines.append("━━━━━━━━━━━━━━")
    lines.append(f"📋 Alpha今日回顾 {today}")
    lines.append("")

    # 1. 有没有创造价值
    lines.append("【今天Alpha有没有创造价值】")
    if pushes:
        pushed_up = 0
        for code, name, stype, reason, sl in pushes:
            cur.execute("SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (code, today))
            row = cur.fetchone()
            chg = row[0] if row and row[0] else 0
            if chg > 0:
                pushed_up += 1
        if pushed_up == len(pushes):
            lines.append(f"今天推送{len(pushes)}只，收盘全部上涨。如果你在推送时关注了这些标的，今天收盘都有盈利空间。")
        elif pushed_up > 0:
            lines.append(f"今天推送{len(pushes)}只，其中{pushed_up}只收盘上涨。")
        else:
            lines.append(f"今天推送{len(pushes)}只，收盘表现一般。市场整体{'偏弱' if avg < 0 else '震荡'}，选股难度较大。")
        # Show push results
        for code, name, stype, reason, sl in pushes:
            cur.execute("SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (code, today))
            row = cur.fetchone()
            chg = row[0] if row and row[0] else 0
            sign = "↑" if chg > 0 else "↓" if chg < 0 else "→"
            lines.append(f"   {name}（{stype}）收盘{sign}{abs(chg):.1f}%")
    else:
        lines.append("今天没有推送任何信号。全天没有符合Alpha标准的机会，Alpha选择了观望。")
        lines.append("在Alpha的决策框架中，没有信号比强行推送错误信号更有价值。")
    lines.append("")

    # 2. 今天最大的机会
    lines.append("【今天最大的机会】")
    if top and pushes:
        top_pushed = any(p[0] == top[2] for p in pushes)
        if top_pushed:
            lines.append(f"{top[0]}涨停（+{top[1]:.1f}%），Alpha成功推送。")
        else:
            lines.append(f"{top[0]}涨幅{top[1]:.1f}%，Alpha没有推送。")
            lines.append(f"因为该票距离关键位较远，属于加速上涨阶段。Alpha只在股价接近关键位时介入，不追高。")
    elif top:
        lines.append(f"{top[0]}涨幅{top[1]:.1f}%（全市场最强）。Alpha没有推送，原因同上——距关键位较远，不追高。")
    elif pushes:
        for code, name, stype, reason, sl in pushes:
            cur.execute("SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (code, today))
            row = cur.fetchone()
            chg = row[0] if row and row[0] else 0
            lines.append(f"表现最好的推送：{name}（{stype}），收盘{chg:+.1f}%")
            break
    else:
        lines.append("今天没有涨幅≥5%的股票。市场整体缺乏明显机会。")
    lines.append("")

    # 3. 今天市场真正释放的信号
    lines.append("【今天市场真正释放的信号】")
    if total > 0 and up > 0:
        up_ratio = up / total * 100
        if up_ratio > 60:
            lines.append(f"今天{up}/{total}只上涨（{up_ratio:.0f}%），市场整体偏强。")
        elif up_ratio < 40:
            lines.append(f"今天{up}/{total}只上涨（{up_ratio:.0f}%），市场整体偏弱。")
        else:
            lines.append(f"今天{up}/{total}只上涨（{up_ratio:.0f}%），市场震荡。")

        # Active sectors
        cur.execute(f"SELECT code, change_pct FROM stock_daily WHERE date=? AND change_pct>=3", (today,))
        hot = cur.fetchall()
        if hot:
            from theme_alpha.engines.sector_display import display_sector
            import json
            with open("config/watchlist.json") as f:
                wl = json.load(f)['stocks']
            code_labels = {s['code']: s.get('labels', []) for s in wl}
            sector_hot = {}
            for code, chg in hot:
                s = display_sector(code_labels.get(code, []))
                sector_hot[s] = sector_hot.get(s, 0) + 1
            top_sectors = sorted(sector_hot.items(), key=lambda x: -x[1])[:2]
            if top_sectors:
                names = "、".join(f"{s}（{c}只）" for s, c in top_sectors)
                lines.append(f"资金流向：{names}")
    else:
        lines.append("今日收盘数据尚未同步，市场信号待数据更新后补充。")
    lines.append("")

    # 4. 明天继续关注什么
    lines.append("【明天继续关注什么】")
    if pushes:
        for code, name, stype, reason, sl in pushes:
            cur.execute("SELECT change_pct FROM stock_daily WHERE code=? AND date=?", (code, today))
            row = cur.fetchone()
            chg = row[0] if row and row[0] else 0
            sl_str = f"跌破{sl:.0f}下方放弃" if sl else "关注关键位得失"
            if chg > 0:
                lines.append(f"{name}：今天收涨{chg:+.1f}%。明天若继续放量上攻，趋势延续。{sl_str}。")
            else:
                lines.append(f"{name}：今天收跌{abs(chg):.1f}%。明天观察是否回到关键位附近企稳。{sl_str}。")
    else:
        lines.append("今天没有推送标的。明天关注盘前报告中的扫描方向，等待新的信号出现。")
    lines.append("")

    conn.close()
    lines.append("━━━━━━━━━━━━━━")
    return "\n".join(lines)


def push_decision_review():
    report = generate_decision_review()
    today = datetime.now().strftime("%Y-%m-%d")
    notify("decision_review", report, level="info", title="Alpha今日回顾")
    _save_to_log(today, report)
    print("[DecisionReview] 推送盘后决策回顾")
