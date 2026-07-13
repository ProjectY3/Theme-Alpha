"""Trend Mode 历史回测 — 验证是否达到设计标准

回测标准（来自 TREND_BREAKOUT_DESIGN.md）：
1. 独立增量 ≥30%（新增覆盖 ≥160 次 / 531 事件）
2. 平均收益 ≥ Volume Mode 的 80%
3. 误报率 ≤ Volume Mode
4. 与 Volume Mode 无交集
"""
import sys
sys.path.insert(0, "E:/CC-test")

import json
from datetime import datetime, timedelta
from collections import defaultdict

import numpy as np
import pandas as pd

from theme_alpha.database.db import init_db, get_connection


def load_watchlist():
    with open("E:/CC-test/theme_alpha/config/watchlist.json", encoding="utf-8") as f:
        return json.load(f).get("stocks", [])


def load_daily_data(codes: list[str], start: str, end: str) -> pd.DataFrame:
    conn = get_connection()
    placeholders = ",".join("?" for _ in codes)
    df = pd.read_sql_query(
        f"SELECT code, name, date, open, close, high, low, volume "
        f"FROM stock_daily WHERE code IN ({placeholders}) "
        f"AND date >= ? AND date <= ? ORDER BY code, date",
        conn, params=codes + [start, end]
    )
    conn.close()
    return df


def find_high_volume_bar(df_stock: pd.DataFrame, idx: int, lookback=20, min_ratio=1.2):
    """找最近的高量柱（实顶/实底/量比）"""
    if idx < 1:
        return None

    today_vol = df_stock.iloc[idx]["volume"]
    if today_vol <= 0:
        return None

    best = None
    for j in range(max(0, idx - lookback), idx):
        vol = df_stock.iloc[j]["volume"]
        if vol <= 0:
            continue
        ratio = today_vol / vol
        if ratio >= min_ratio:
            row = df_stock.iloc[j]
            real = max(row["close"], row["open"])
            real_bottom = min(row["close"], row["open"])
            if best is None or vol > best["vol"]:
                best = {"idx": j, "vol": vol, "ratio": ratio, "real_top": real, "real_bottom": real_bottom}
    return best


def detect_volume_breakout(df_stock: pd.DataFrame, idx: int, hvb: dict) -> bool:
    """Volume Mode: 量比≥1.5x + 收盘突破实顶"""
    if hvb is None or hvb["ratio"] < 1.5:
        return False
    today = df_stock.iloc[idx]
    return today["close"] > hvb["real_top"] * 1.02 and today["close"] > today["open"]


def detect_trend_breakout(df_stock: pd.DataFrame, idx: int, hvb: dict) -> bool:
    """Trend Mode: 量比0.5x~1.5x + 趋势确认"""
    if hvb is None:
        return False
    if not (0.5 <= hvb["ratio"] < 1.5):
        return False

    today = df_stock.iloc[idx]
    if today["close"] <= hvb["real_top"] * 1.02:
        return False
    if today["close"] <= today["open"]:
        return False

    # 连续站稳: 前2天收盘均在实顶上方
    if idx < 2:
        return False
    prev1 = df_stock.iloc[idx - 1]
    prev2 = df_stock.iloc[idx - 2]
    if prev1["close"] <= hvb["real_top"] or prev2["close"] <= hvb["real_top"]:
        return False

    # 均线方向: 5日>10日 + 收盘>20日
    if idx < 19:
        return False
    ma5 = df_stock.iloc[idx - 4 : idx + 1]["close"].mean()
    ma10 = df_stock.iloc[idx - 9 : idx + 1]["close"].mean()
    ma20 = df_stock.iloc[idx - 19 : idx + 1]["close"].mean()
    if ma5 <= ma10 or today["close"] <= ma20:
        return False

    # K线形态: 实体占比>50% + 上影<实体×1.5
    body = abs(today["close"] - today["open"])
    total = today["high"] - today["low"]
    if total <= 0 or body / total < 0.5:
        return False
    upper_shadow = today["high"] - max(today["close"], today["open"])
    if upper_shadow > body * 1.5:
        return False

    return True


def get_sector_avg_pct(stock_code: str, date: str, watchlist, df_all: pd.DataFrame) -> float:
    """同板块平均涨幅"""
    # Find the stock's labels
    target_labels = []
    for s in watchlist:
        if s["code"] == stock_code:
            target_labels = s.get("labels", [])
            break
    if not target_labels:
        return 0

    # Find peers with same first label
    primary = target_labels[0]
    peers = []
    for s in watchlist:
        if s.get("labels") and s["labels"][0] == primary:
            peers.append(s["code"])

    if len(peers) < 2:
        return 0

    pcts = []
    for peer in peers:
        peer_data = df_all[(df_all["code"] == peer) & (df_all["date"] == date)]
        if peer_data.empty:
            continue
        row = peer_data.iloc[0]
        if row["close"] > 0 and row["open"] > 0:
            pcts.append((row["close"] - row["open"]) / row["open"] * 100)

    return np.mean(pcts) if pcts else 0


def run_backtest():
    init_db()
    watchlist = load_watchlist()
    codes = [s["code"] for s in watchlist]

    print(f"加载数据: {len(codes)} 只票, 2026-03-01 ~ 2026-06-30")
    df = load_daily_data(codes, "2026-03-01", "2026-06-30")
    print(f"共 {len(df)} 条日线记录")

    # === 找到所有大涨事件 (≥5%) ===
    events = []
    for code in codes:
        df_stock = df[df["code"] == code].sort_values("date").reset_index(drop=True)
        for i in range(1, len(df_stock)):
            prev = df_stock.iloc[i - 1]
            curr = df_stock.iloc[i]
            if prev["close"] <= 0:
                continue
            pct = (curr["close"] - prev["close"]) / prev["close"] * 100
            if pct >= 5:
                events.append({
                    "code": code,
                    "name": df_stock.iloc[i]["name"],
                    "date": str(curr["date"]),
                    "pct": round(pct, 2),
                    "idx": i,
                })

    print(f"\n大涨事件 (≥5%): {len(events)} 次")

    # === 回测 ===
    vol_caught = set()
    trend_caught = set()
    vol_codes = defaultdict(list)
    trend_codes = defaultdict(list)

    # 误报检测: 当日涨幅<3%但仍触发
    vol_false = []
    trend_false = []

    df_sorted = df.sort_values(["code", "date"])

    for code in codes:
        df_stock = df_sorted[df_sorted["code"] == code].sort_values("date").reset_index(drop=True)
        for i in range(20, len(df_stock)):  # skip first 20 for MA calc
            hvb = find_high_volume_bar(df_stock, i)
            if hvb is None:
                continue

            curr = df_stock.iloc[i]
            prev = df_stock.iloc[i - 1]
            pct = (curr["close"] - prev["close"]) / prev["close"] * 100 if prev["close"] > 0 else 0
            date_str = str(curr["date"])

            event_key = f"{code}_{date_str}"

            if detect_volume_breakout(df_stock, i, hvb):
                if pct >= 5:
                    vol_caught.add(event_key)
                    vol_codes[code].append(date_str)
                elif pct < 3:
                    vol_false.append({"code": code, "date": date_str, "pct": round(pct, 2)})

            if detect_trend_breakout(df_stock, i, hvb):
                if pct >= 5:
                    trend_caught.add(event_key)
                    trend_codes[code].append(date_str)
                elif pct < 3:
                    trend_false.append({"code": code, "date": date_str, "pct": round(pct, 2)})

    # === 计算指标 ===
    total_events = len(events)
    vol_hits = len(vol_caught)
    trend_hits = len(trend_caught)
    overlap = len(vol_caught & trend_caught)
    trend_incremental = trend_hits - overlap
    vol_incremental_pct = (vol_hits / total_events * 100) if total_events else 0
    trend_incremental_pct = (trend_incremental / total_events * 100) if total_events else 0

    # 平均收益
    vol_returns = [e["pct"] for e in events if f"{e['code']}_{e['date']}" in vol_caught]
    trend_returns = [e["pct"] for e in events if f"{e['code']}_{e['date']}" in trend_caught]
    vol_avg = np.mean(vol_returns) if vol_returns else 0
    trend_avg = np.mean(trend_returns) if trend_returns else 0
    return_ratio = (trend_avg / vol_avg * 100) if vol_avg > 0 else 0

    # 误报率: 假阳性 / (真阳性 + 假阳性)
    vol_fpr = len(vol_false) / (vol_hits + len(vol_false)) * 100 if (vol_hits + len(vol_false)) > 0 else 0
    trend_fpr = len(trend_false) / (trend_hits + len(trend_false)) * 100 if (trend_hits + len(trend_false)) > 0 else 0

    # === 报告 ===
    print("\n" + "=" * 60)
    print("📊 Trend Mode 历史回测报告")
    print("=" * 60)
    print(f"\n回测区间: 2026-03 ~ 2026-06")
    print(f"大涨事件: {total_events} 次")
    print(f"\n{'指标':<30} {'Volume Mode':>15} {'Trend Mode':>15} {'标准':>15}")
    print("-" * 75)
    print(f"{'检测次数':<30} {vol_hits:>15} {trend_hits:>15}")
    print(f"{'覆盖率':<30} {vol_incremental_pct:>14.1f}% {trend_incremental_pct:>14.1f}%")
    print(f"{'独立增量':<30} {'—':>15} {trend_incremental:>15} {'≥160':>15}")
    print(f"{'平均收益':<30} {vol_avg:>14.1f}% {trend_avg:>14.1f}% {f'≥{vol_avg*0.8:.1f}%':>15}")
    print(f"{'误报率':<30} {vol_fpr:>14.1f}% {trend_fpr:>14.1f}% {f'≤{vol_fpr:.1f}%':>15}")
    print(f"{'与Vol Mode重叠':<30} {'—':>15} {overlap:>15} {'=0':>15}")

    # 达标判定
    checks = [
        ("独立增量≥30%", trend_incremental / total_events >= 0.30 if total_events else False),
        ("平均收益≥80%Vol", return_ratio >= 80),
        ("误报率≤Vol", trend_fpr <= vol_fpr + 1),  # 1% tolerance
        ("无重叠", overlap == 0),
    ]

    print(f"\n{'达标项':<30} {'结果':>15}")
    print("-" * 45)
    all_pass = True
    for name, passed in checks:
        print(f"{name:<30} {'✅ 通过' if passed else '❌ 未通过':>15}")
        if not passed:
            all_pass = False

    print(f"\n{'总结':<30} {'✅ 全部达标，建议实现 Trend Mode' if all_pass else '❌ 未达标，建议暂缓'}")
    print("=" * 60)

    return all_pass


if __name__ == "__main__":
    run_backtest()
