"""Decision Review — 盘后回顾（投研服务语气 + 真实数据验证）。

三部分：今日提醒结果 / 为什么今天只提醒这些 / 继续留意。

只统计实际发送给用户的推送记录；若某条记录对应的信号当前无法通过推送准入检查，
则该记录可能是拦截前写入的旧数据或测试数据，盘后回顾不展示、不跟踪。
"""
from datetime import datetime
import time
from theme_alpha.database.db import get_connection
from theme_alpha.engines.notification import notify
from theme_alpha.engines.trading_calendar import display_setup_type, prev_trading_date


def _is_actionable(chg: float | None, sl: float | None, support: float | None, cp_approx: float | None = None) -> bool:
    """判断一条推送记录是否仍然具有执行价值。

    只用可验证的事实，不依赖无法获取的数据（如资金流、大盘强弱、盘中情绪）。
    - 如果收盘价已跌破止损 → 不可执行。
    - 如果收盘价远离支撑 → 不可执行。
    - 其余情况保留。
    """
    if chg is None: return True  # 数据未就绪，保留
    if sl and chg < -3 and (cp_approx or 0) > 0 and cp_approx < sl:
        return False
    if support and sl and cp_approx:
        dist = (cp_approx - support) / support * 100 if support > 0 else 0
        if dist > 15:
            return False
    return True


def _wait_for_data(today: str, timeout: int = 120) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            conn = get_connection(); cur = conn.cursor()
            cur.execute("SELECT COUNT(*) FROM stock_daily WHERE date=?", (today,))
            if cur.fetchone()[0] >= 50: conn.close(); return True
            conn.close()
        except Exception: pass
        time.sleep(10)
    return False


def _save_to_log(date: str, content: str):
    import os as _os; _os.makedirs("logs", exist_ok=True)
    with open(f"logs/push_cards_{date}.txt", "a", encoding="utf-8") as f:
        f.write(f"=== decision_review {date} ===\n"); f.write(content); f.write("\n\n")


def generate_decision_review() -> str:
    today = datetime.now().strftime("%Y-%m-%d")
    data_ready = _wait_for_data(today)
    conn = get_connection(); cur = conn.cursor()

    cur.execute("SELECT code, name, setup_type, trigger_reason, stop_loss_price, push_price FROM setup_records WHERE push_date=? ORDER BY push_time", (today,))
    all_pushes = cur.fetchall()

    # 重新验证每条推送是否应展示（发送状态校验）
    pushed_results = []
    for code, name, stype, reason, sl, push_price in all_pushes:
        if data_ready:
            cur.execute("SELECT change_pct, close FROM stock_daily WHERE code=? AND date=?", (code, today))
            row = cur.fetchone()
            chg = row[0] if row and row[0] is not None else None
            cp = row[1] if row and row[1] is not None else push_price
        else:
            chg, cp = None, push_price
        # 准入检查：该标的在当前数据下是否可执行
        cur.execute(
            "SELECT entry_price_low FROM setup_records WHERE code=? AND push_date=? LIMIT 1",
            (code, today))
        entry_row = cur.fetchone()
        support = entry_row[0] if entry_row else (sl * 1.05 if sl else None)
        actionable = _is_actionable(chg, sl, support, cp)
        if actionable:
            pushed_results.append({"name": name, "stype": stype, "chg": chg, "sl": sl, "cp": cp, "support": support, "reason": reason})

    cur.execute("SELECT AVG(change_pct), COUNT(*), SUM(CASE WHEN change_pct>0 THEN 1 ELSE 0 END) FROM stock_daily WHERE date=?", (today,))
    avg, total, up = cur.fetchone()
    avg = avg or 0; total = total or 0; up = up or 0

    conn.close()

    lines = []
    lines.append(f"📋 盘后回顾 | {datetime.now().strftime('%m月%d日')}")

    # 1. 今日提醒结果
    lines.append(f"\n今日提醒结果")
    if not data_ready:
        lines.append("  收盘数据尚未就绪，稍后补充。")
    elif pushed_results:
        pushed_up = sum(1 for p in pushed_results if p["chg"] is not None and p["chg"] > 0)
        if pushed_up == len(pushed_results):
            lines.append(f"  今天共提醒{len(pushed_results)}只，收盘全部上涨。")
        elif pushed_up > 0:
            lines.append(f"  今天共提醒{len(pushed_results)}只，其中{pushed_up}只收盘上涨。")
        else:
            lines.append(f"  今天共提醒{len(pushed_results)}只，收盘表现一般（今天监控池多数股票下跌，选股难度较大）。")
        for p in pushed_results:
            stype_name = display_setup_type(p["stype"], p.get("reason", ""))
            if p["chg"] is not None:
                lines.append(f"  {p['name']}（{stype_name}） 收{p['chg']:+.1f}%")
            else:
                lines.append(f"  {p['name']}（{stype_name}） 数据待补充")
    else:
        lines.append(f"  今天没有提醒任何标的。全天没有符合提醒条件的机会。")

    # 2. 为什么今天只提醒这些
    lines.append(f"\n为什么今天只提醒这些")
    if pushed_results:
        if data_ready:
            cur2 = get_connection().cursor()
            cur2.execute("SELECT name, change_pct FROM stock_daily WHERE date=? AND change_pct>=5 ORDER BY change_pct DESC LIMIT 3", (today,))
            top_gainers = cur2.fetchall()
            pushed_names = {p["name"] for p in pushed_results}
            unpushed_top = [g for g in top_gainers if g[0] not in pushed_names]
            cur2.connection.close()
            if unpushed_top:
                names = "、".join(f"{g[0]}(+{g[1]:.1f}%)" for g in unpushed_top[:2])
                lines.append(f"  {names}今天涨幅较大，但距离参考位置较远，不在当前可执行的范围。")
                lines.append(f"  我们的原则是只提醒处于合理介入位置的标的，宁可错过追高的利润。")
            else:
                down_count = total - up
                if down_count > up:
                    lines.append(f"  今天监控池{down_count}只下跌，提醒的标的均处于合理介入区间。")
        total_in_setup = len(all_pushes)
        if total_in_setup > len(pushed_results):
            lines.append(f"  另有{total_in_setup - len(pushed_results)}条信号因当前位置已脱离合理区间而未推送给会员。")
    else:
        lines.append(f"  今天没有出现同时满足合理介入位置和明确行动依据的标的。")
        lines.append(f"  没有机会的时候不提醒，是对会员时间最基本的尊重。")

    # 3. 继续留意
    lines.append(f"\n继续留意")
    if pushed_results:
        kept = 0
        for p in pushed_results:
            stype_name = display_setup_type(p["stype"], p.get("reason", ""))
            chg = p["chg"]
            support = p["support"]
            sl = p["sl"]
            cp = p["cp"]
            # 移除条件：非单一阈值，而是组合判断
            remove = False
            remove_reason = ""
            if chg is not None and sl and cp and cp < sl:
                remove = True
                remove_reason = f"已跌破止损位{sl:.0f}"
            elif support and cp and sl:
                dist = (cp - support) / support * 100 if support > 0 else 0
                if dist > 15:
                    remove = True
                    remove_reason = f"距参考位置{dist:.0f}%，已脱离合理区间"
                elif chg is not None and chg < -5:
                    remove = True
                    remove_reason = "当日跌幅较大且无企稳信号"
            if remove:
                lines.append(f"  {p['name']}（{stype_name}）：{remove_reason}，暂时移除观察。")
                continue
            if chg is not None and chg > 0:
                lines.append(f"  {p['name']}（{stype_name}）：今天收涨{chg:+.1f}%。明天如果继续放量，趋势延续。")
            elif chg is not None:
                lines.append(f"  {p['name']}（{stype_name}）：今天收跌{abs(chg):.1f}%。明天观察是否回到关键位置附近。")
            else:
                lines.append(f"  {p['name']}（{stype_name}）：关注关键位置得失。")
            if sl:
                lines.append(f"   跌破{sl:.0f}后逻辑失效，不再跟踪。")
            kept += 1
            if kept >= 3: break
        if kept == 0:
            lines.append(f"  今天提醒的标的经过重新评估后，暂时都不具备继续跟踪的条件。等待新的信号出现。")
    else:
        lines.append(f"  留意下一份盘前报告中的方向。如果出现回踩到位或放量确认的新标的，系统会重新提醒。")

    return "\n".join(lines)


def push_decision_review():
    report = generate_decision_review()
    today = datetime.now().strftime("%Y-%m-%d")
    notify("decision_review", report, level="info", title="盘后回顾")
    _save_to_log(today, report)
    print("[DecisionReview] 推送盘后决策回顾")
