"""Pre-Market Report Generator — Alpha工作计划格式。

回答：今天重点扫描什么、为什么不扫描什么、昨天信号对今天的影响。
不回答：昨天发生了什么（那是行情软件的事）。
"""
from __future__ import annotations

import json, os, re, urllib.request
from datetime import datetime, timedelta
from collections import defaultdict

from theme_alpha.database.db import init_db, query_signals, get_connection
from theme_alpha.engines.sector_display import display_sector
from theme_alpha.engines.notification import notify


def _load_watchlist() -> list[dict]:
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "config", "watchlist.json")
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8") as f:
        return json.load(f).get("stocks", [])


def _fetch_sina(codes: list[str]) -> dict[str, dict]:
    if not codes:
        return {}
    url = "http://hq.sinajs.cn/list=" + ",".join(codes)
    req = urllib.request.Request(url, headers={"Referer": "https://finance.sina.com.cn"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read().decode("gbk")
    except Exception:
        return {}
    result = {}
    for line in raw.strip().split("\n"):
        m = re.search(r'hq_str_(\w+)="(.+)"', line)
        if not m: continue
        code, data_str = m.groups()
        fields = data_str.split(",")
        if len(fields) < 32: continue
        try:
            result[code] = {
                "name": fields[0], "open": float(fields[1]) if fields[1] else 0,
                "prev_close": float(fields[2]) if fields[2] else 0,
                "price": float(fields[3]) if fields[3] else 0,
                "high": float(fields[4]) if fields[4] else 0,
                "low": float(fields[5]) if fields[5] else 0,
            }
        except (ValueError, IndexError):
            continue
    return result


def _sina_code(stock: dict) -> str:
    code = stock["code"]
    return f"sh{code}" if code.startswith("6") else f"sz{code}"


def _compute_changes() -> list[dict]:
    watchlist = _load_watchlist()
    if not watchlist: return []
    wl_codes = [s["code"] for s in watchlist]
    code_to_info = {s["code"]: s for s in watchlist}
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT DISTINCT date FROM stock_daily ORDER BY date DESC LIMIT 1")
    row = cur.fetchone()
    if not row: conn.close(); return []
    last_date = row[0]
    placeholders = ",".join("?" for _ in wl_codes)
    cur.execute(
        f"SELECT code, change_pct FROM stock_daily WHERE date=? AND code IN ({placeholders})",
        [last_date] + wl_codes,
    )
    rows = cur.fetchall()
    conn.close()
    results = []
    for code, pct in rows:
        if pct is None: continue
        info = code_to_info.get(code)
        if not info: continue
        results.append({"code": code, "name": info["name"], "pct_chg": pct,
                        "labels": info.get("labels", [])})
    return results


def _get_index_data() -> dict:
    conn = get_connection()
    cur = conn.cursor()
    cur.execute("SELECT date, status, sh_change, hs300_change, zz500_change, cyb_change FROM market_status ORDER BY date DESC LIMIT 1")
    row = cur.fetchone()
    conn.close()
    if not row: return {}
    date, status, sh, hs300, zz500, cyb = row
    return {"date": date, "status": status, "上证": sh, "沪深300": hs300, "中证500": zz500, "创业板": cyb}


def _get_signals_detail() -> list[str]:
    try:
        df = query_signals(days=3)
    except Exception:
        return []
    if df.empty: return []
    signals = []
    for _, row in df.iterrows():
        name = row.get("name", "")
        stype = row.get("signal_type", "")
        if name and stype:
            signals.append(f"{name} {stype}")
    return signals


def _get_overseas() -> str:
    return ""


def generate_pre_market_report() -> str:
    """Alpha盘前 — 今天的工作计划。"""
    init_db()
    now = datetime.now()
    is_trading = now.weekday() < 5

    changes = _compute_changes()
    limit_up = [c for c in changes if c["pct_chg"] >= 9.8]
    big_up = [c for c in changes if 5 <= c["pct_chg"] < 9.8]
    limit_down = [c for c in changes if c["pct_chg"] <= -9.8]

    sector_strength = {}
    for c in changes:
        s = display_sector(c.get("labels", []))
        if s not in sector_strength:
            sector_strength[s] = {"count": 0, "total_pct": 0, "up_count": 0, "names": []}
        sector_strength[s]["count"] += 1
        sector_strength[s]["total_pct"] += c["pct_chg"]
        if c["pct_chg"] > 0:
            sector_strength[s]["up_count"] += 1
        sector_strength[s]["names"].append(c["name"])
    for s in sector_strength:
        sector_strength[s]["avg"] = sector_strength[s]["total_pct"] / max(sector_strength[s]["count"], 1)
    ranked = sorted(sector_strength.items(), key=lambda x: -x[1]["avg"])

    yesterday = (now - timedelta(days=1)).strftime("%Y-%m-%d")
    yesterday_pushes = []
    try:
        conn = get_connection()
        cur = conn.cursor()
        cur.execute("SELECT DISTINCT name, setup_type FROM setup_records WHERE push_date=?", (yesterday,))
        yesterday_pushes = cur.fetchall()
        conn.close()
    except Exception:
        pass

    lines = []
    lines.append("━━━━━━━━━━━━━━")
    lines.append(f"📋 Alpha盘前 {now.strftime('%m-%d %H:%M')}")

    lines.append(f"\n📌 Alpha今天重点扫描")
    if not is_trading:
        lines.append("   非交易日")
    else:
        count = 0
        for sector, info in ranked[:5]:
            if info["avg"] > 1 or (info["avg"] > 0 and len(info["names"]) >= 3):
                count += 1
                names_str = "、".join(info["names"][:3])
                lines.append(f"\n{count}. {sector}")
                up_count = info["up_count"]
                if up_count >= 3:
                    lines.append(f"   昨天{up_count}只上涨，资金集中度高。")
                elif info["avg"] > 5:
                    lines.append(f"   昨天均涨{info['avg']:.1f}%，属于强势方向。")
                else:
                    lines.append(f"   昨天均涨{info['avg']:.1f}%，有延续动力。")
                if info["avg"] > 5:
                    lines.append(f"   今天观察：能否持续放量，出现新的突破标的。如果高开太多，等回踩。")
                else:
                    lines.append(f"   今天观察：是否回到关键位附近形成新的低吸机会。")
                if count >= 3:
                    break
        if count == 0:
            lines.append("   昨天无明显强势方向。今天以观望为主，等待方向明确。")

    lines.append(f"\n⏸️ Alpha今天不主动扫描")
    skip_reasons = []
    accel = [c for c in limit_up + big_up if c["pct_chg"] >= 5]
    if accel:
        names = "、".join(c["name"] for c in accel[:3])
        skip_reasons.append(f"已经连续加速的股票（如{names}），因为距关键位较远，追高风险大。")
    if limit_down:
        names = "、".join(c["name"] for c in limit_down[:2])
        skip_reasons.append(f"昨天跌停的股票（如{names}），等企稳后再看。")
    if skip_reasons:
        for r in skip_reasons:
            lines.append(f"   {r}")
    else:
        lines.append("   昨天无明显需要回避的方向。")

    if yesterday_pushes:
        lines.append(f"\n🔄 昨天推送回顾")
        for name, stype in yesterday_pushes[:2]:
            lines.append(f"   {name}（{stype}）：今天关注是继续走强还是回踩关键位。")
            lines.append(f"   如果回踩且缩量企稳，可能是加仓机会；如果放量跌破关键位，本次信号失效。")

    lines.append("━━━━━━━━━━━━━━")
    return "\n".join(lines)


def _save_report_card(report_type: str, date: str, content: str):
    import os as _os
    _os.makedirs("logs", exist_ok=True)
    path = f"logs/push_cards_{date}.txt"
    with open(path, "a", encoding="utf-8") as f:
        f.write(f"=== {report_type} {date} ===\n")
        f.write(content)
        f.write("\n\n")


def push_pre_market_report():
    """推送盘前报告。每日最多推送一次。"""
    today = datetime.now().strftime("%Y-%m-%d")
    sentinel_path = "logs/.pre_market_sentinel"
    try:
        with open(sentinel_path) as f:
            if f.read().strip() == today:
                print(f"[PreMarket] 今日已推送过，跳过")
                return
    except FileNotFoundError:
        pass
    report = generate_pre_market_report()
    notify("pre_market", report, level="info", title="Alpha盘前")
    _save_report_card("pre_market", today, report)
    with open(sentinel_path, "w") as f:
        f.write(today)
    print("[PreMarket] 推送盘前报告")


if __name__ == "__main__":
    print(generate_pre_market_report())
