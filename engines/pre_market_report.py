"""Pre-Market Report — 投研服务语气。

三部分：今天重点留意 / 今天尽量回避 / 触发条件。
"""
from __future__ import annotations

import json, os, re, urllib.request
from datetime import datetime, timedelta
from collections import defaultdict

from theme_alpha.database.db import init_db, query_signals, get_connection
from theme_alpha.engines.sector_display import display_sector
from theme_alpha.engines.trading_calendar import day_label, prev_trading_date
from theme_alpha.engines.notification import notify


def _load_watchlist() -> list[dict]:
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "config", "watchlist.json")
    if not os.path.exists(path): return []
    with open(path, encoding="utf-8") as f: return json.load(f).get("stocks", [])


def _compute_changes() -> list[dict]:
    watchlist = _load_watchlist()
    if not watchlist: return []
    wl_codes = [s["code"] for s in watchlist]
    code_to_info = {s["code"]: s for s in watchlist}
    conn = get_connection(); cur = conn.cursor()
    cur.execute("SELECT DISTINCT date FROM stock_daily ORDER BY date DESC LIMIT 1")
    row = cur.fetchone()
    if not row: conn.close(); return []
    last_date = row[0]
    placeholders = ",".join("?" for _ in wl_codes)
    cur.execute(f"SELECT code, change_pct FROM stock_daily WHERE date=? AND code IN ({placeholders})", [last_date] + wl_codes)
    rows = cur.fetchall(); conn.close()
    results = []
    for code, pct in rows:
        if pct is None: continue
        info = code_to_info.get(code)
        if not info: continue
        results.append({"code": code, "name": info["name"], "pct_chg": pct, "labels": info.get("labels", [])})
    return results


def _get_overseas() -> str: return ""


def generate_pre_market_report() -> str:
    init_db()
    now = datetime.now()
    is_trading = now.weekday() < 5
    prev_label = day_label(now)
    prev_date = prev_trading_date(now)

    changes = _compute_changes()
    limit_up = [c for c in changes if c["pct_chg"] >= 9.8]
    big_up = [c for c in changes if 5 <= c["pct_chg"] < 9.8]
    limit_down = [c for c in changes if c["pct_chg"] <= -9.8]

    sector_strength = {}
    for c in changes:
        s = display_sector(c.get("labels", []))
        if s not in sector_strength:
            sector_strength[s] = {"count": 0, "total_pct": 0, "up_count": 0, "names": [], "zt_count": 0}
        sector_strength[s]["count"] += 1
        sector_strength[s]["total_pct"] += c["pct_chg"]
        if c["pct_chg"] > 0: sector_strength[s]["up_count"] += 1
        if c["pct_chg"] >= 9.8: sector_strength[s]["zt_count"] += 1
        sector_strength[s]["names"].append(c["name"])
    for s in sector_strength:
        sector_strength[s]["avg"] = sector_strength[s]["total_pct"] / max(sector_strength[s]["count"], 1)
    ranked = sorted(sector_strength.items(), key=lambda x: -x[1]["avg"])

    yesterday_pushes = []
    try:
        conn = get_connection(); cur = conn.cursor()
        cur.execute("SELECT DISTINCT name, setup_type FROM setup_records WHERE push_date=?", (prev_date,))
        yesterday_pushes = cur.fetchall()
        conn.close()
    except Exception: pass

    lines = []
    lines.append(f"📋 盘前 | {now.strftime('%m月%d日')}")

    # 今天重点留意
    lines.append(f"\n今天重点留意")
    if not is_trading:
        lines.append("  非交易日")
    else:
        count = 0
        for sector, info in ranked[:5]:
            if info["avg"] > 1 or (info["avg"] > 0 and len(info["names"]) >= 3):
                count += 1
                zt_str = f"，其中{info['zt_count']}只涨停" if info["zt_count"] >= 2 else ""
                lines.append(f"\n{count}. {sector}")
                lines.append(f"   {prev_label}该方向{info['up_count']}只上涨{zt_str}。")
                if info["avg"] > 5:
                    lines.append(f"   今天关注是否持续放量——如果能站稳且不出现大幅回落，容易形成新的确认信号。")
                else:
                    lines.append(f"   今天留意能否回到关键位置附近——如果回调到位且缩量企稳，可能出现低吸机会。")
                if count >= 2: break
        if count == 0:
            lines.append(f"   {prev_label}没有明显主线方向。今天以观望为主，如果盘中出现方向选择再跟进。")

    # 今天尽量回避
    lines.append(f"\n今天尽量回避")
    skip_reasons = []
    accel = [c for c in limit_up + big_up if c["pct_chg"] >= 5]
    if accel:
        names = "、".join(c["name"] for c in accel[:3])
        skip_reasons.append(f"连续加速的品种（如{names}），当前距离参考位置较远，不适合在这个位置追入。")
    if limit_down:
        names = "、".join(c["name"] for c in limit_down[:2])
        skip_reasons.append(f"仍然在跌停附近的品种（如{names}），等止跌企稳后再重新评估。")
    if yesterday_pushes:
        pushed_out = []
        for name, stype in yesterday_pushes:
            pushed_out.append(f"{name}")
        if pushed_out:
            skip_reasons.append(f"{prev_label}提醒过的{'、'.join(pushed_out[:2])}，如果今天盘中回到合理位置且形成新确认，系统会重新评估。")
    if skip_reasons:
        for r in skip_reasons:
            lines.append(f"   {r}")
    else:
        lines.append(f"   {prev_label}没有明显需要回避的方向。")

    # 触发条件
    lines.append(f"\n触发条件")
    lines.append(f"   今天只有出现回踩确认或强势确认时才会提醒。")
    lines.append(f"   没有合适机会则不推送。")

    return "\n".join(lines)


def _save_report_card(report_type: str, date: str, content: str):
    import os as _os; _os.makedirs("logs", exist_ok=True)
    with open(f"logs/push_cards_{date}.txt", "a", encoding="utf-8") as f:
        f.write(f"=== {report_type} {date} ===\n"); f.write(content); f.write("\n\n")


def push_pre_market_report():
    today = datetime.now().strftime("%Y-%m-%d")
    sentinel_path = "logs/.pre_market_sentinel"
    try:
        with open(sentinel_path) as f:
            if f.read().strip() == today: print(f"[PreMarket] 今日已推送过，跳过"); return
    except FileNotFoundError: pass
    report = generate_pre_market_report()
    notify("pre_market", report, level="info", title="盘前")
    _save_report_card("pre_market", today, report)
    with open(sentinel_path, "w") as f: f.write(today)
    print("[PreMarket] 推送盘前报告")


if __name__ == "__main__":
    print(generate_pre_market_report())
