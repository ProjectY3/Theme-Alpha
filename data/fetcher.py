"""数据获取模块 — baostock (历史日线) + Sina (实时行情)."""
import time
from datetime import datetime, timedelta

import baostock as bs
import pandas as pd
import requests

from theme_alpha.config import load_theme_config
from theme_alpha.database.db import init_db, upsert_daily_data, get_latest_date


def _baostock_login():
    """Login to baostock. Call once per session."""
    lg = bs.login()
    if lg.error_code != '0':
        raise ConnectionError(f"baostock login failed: {lg.error_msg}")


def _baostock_code(code: str) -> str:
    """Convert numeric code to baostock format (sh.600xxx / sz.000xxx)."""
    return f"{'sh' if code.startswith('6') else 'sz'}.{code}"


def fetch_stock_daily(code: str, name: str, start_date: str, end_date: str,
                     market_cap: float = None) -> pd.DataFrame:
    """Fetch daily kline data for one stock via baostock."""
    try:
        bs_code = _baostock_code(code)
        rs = bs.query_history_k_data_plus(
            bs_code,
            "date,open,close,high,low,volume,amount,turn,pctChg",
            start_date=start_date,
            end_date=end_date,
            frequency="d",
            adjustflag="2",  # 前复权
        )
        if rs.error_code != '0':
            print(f"  [WARN] {name}({code}) baostock error: {rs.error_msg}")
            return pd.DataFrame()

        rows = []
        while rs.next():
            rows.append(rs.get_row_data())

        if not rows:
            print(f"  [WARN] {name}({code}) 无数据")
            return pd.DataFrame()

        df = pd.DataFrame(rows, columns=["date", "open", "close", "high", "low",
                                          "volume", "amount", "turn", "pctChg"])
        df["code"] = code
        df["name"] = name
        df["open"] = df["open"].astype(float)
        df["close"] = df["close"].astype(float)
        df["high"] = df["high"].astype(float)
        df["low"] = df["low"].astype(float)
        df["volume"] = df["volume"].astype(float)
        df["amount"] = df["amount"].astype(float)
        df["change_pct"] = df["pctChg"].astype(float)
        df["turnover"] = df["turn"].astype(float)
        df["market_cap"] = market_cap
        df = df.drop(columns=["turn", "pctChg"])

        return df

    except Exception as e:
        print(f"  [ERROR] {name}({code}): {e}")
        return pd.DataFrame()


def fetch_theme_stocks(theme_name: str, days: int = 120):
    """Fetch daily kline for all stocks in a theme."""
    init_db()
    config = load_theme_config(theme_name)
    stocks = config["stocks"]

    end_date = datetime.now().strftime("%Y-%m-%d")
    start_date = (datetime.now() - timedelta(days=days)).strftime("%Y-%m-%d")

    print(f"获取 {config['display_name']} 主题数据")
    print(f"时间范围: {start_date} ~ {end_date}")
    print(f"股票数量: {len(stocks)}")
    print(f"数据源: baostock")
    print("-" * 50)

    _baostock_login()

    success_count = 0
    for i, stock in enumerate(stocks):
        code = stock["code"]
        name = stock["name"]

        latest = get_latest_date(code)
        actual_start = start_date
        if latest:
            next_day = (datetime.strptime(latest, "%Y-%m-%d") + timedelta(days=1)).strftime("%Y-%m-%d")
            if next_day > end_date:
                print(f"  [{i+1}/{len(stocks)}] {name}({code}) 已是最新")
                success_count += 1
                continue
            actual_start = next_day

        print(f"  [{i+1}/{len(stocks)}] {name}({code}) {actual_start}~{end_date} ...", end="")
        df = fetch_stock_daily(code, name, actual_start, end_date)
        if not df.empty:
            upsert_daily_data(df)
            print(f" {len(df)}条")
            success_count += 1
        else:
            print(" 失败")
        time.sleep(0.3)

    bs.logout()
    print("-" * 50)
    print(f"完成: {success_count}/{len(stocks)}")


# ---- Real-time quotes via Sina ----

_SINA_HEADERS = {"Referer": "https://finance.sina.com.cn"}


def _sina_code(code: str) -> str:
    """Convert numeric code to Sina format (sh600519 / sz000001)."""
    prefix = "sh" if code.startswith("6") else "sz"
    return f"{prefix}{code}"


def fetch_realtime_quotes(codes: list[str]) -> dict:
    """Fetch real-time quotes from Sina.

    Args:
        codes: List of stock codes (e.g. ['000001', '600519'])

    Returns:
        Dict of code -> {name, price, open, high, low, change_pct, volume, amount, time}
    """
    if not codes:
        return {}

    sina_codes = [_sina_code(c) for c in codes]
    url = "http://hq.sinajs.cn/list=" + ",".join(sina_codes)

    try:
        r = requests.get(url, headers=_SINA_HEADERS, timeout=10)
        r.encoding = "gbk"
    except Exception as e:
        print(f"[Sina] 请求失败: {e}")
        return {}

    results = {}
    for line in r.text.strip().split("\n"):
        if not line.strip() or "=" not in line:
            continue
        # Parse: var hq_str_sh600519="name,open,close,high,low,..."
        parts = line.split('="')
        if len(parts) != 2:
            continue
        code_str = parts[0].replace("var hq_str_", "").strip()
        # code_str is like 'sh600519', convert back
        code = code_str[2:]  # strip sh/sz prefix
        data = parts[1].rstrip('";').split(",")
        if len(data) < 32:
            continue

        results[code] = {
            "name": data[0],
            "open": float(data[1]) if data[1] else 0,
            "prev_close": float(data[2]) if data[2] else 0,  # 昨日收盘
            "price": float(data[3]) if data[3] else 0,       # 当前价
            "high": float(data[4]) if data[4] else 0,
            "low": float(data[5]) if data[5] else 0,
            "volume": float(data[8]) if data[8] else 0,
            "amount": float(data[9]) if data[9] else 0,
            "time": data[31] if len(data) > 31 else "",
        }

    return results


if __name__ == "__main__":
    import sys
    theme = sys.argv[1] if len(sys.argv) > 1 else "AI"
    fetch_theme_stocks(theme)
