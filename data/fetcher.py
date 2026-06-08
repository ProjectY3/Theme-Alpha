"""AkShare数据获取模块"""
import time
from datetime import datetime, timedelta

import akshare as ak
import pandas as pd

from theme_alpha.config import load_theme_config
from theme_alpha.database.db import init_db, upsert_daily_data, get_latest_date


_MARKET_CAP_CACHE: dict = {}


def fetch_market_cap_map() -> dict:
    """获取全市场最新总市值映射 code -> market_cap (单位:元)"""
    global _MARKET_CAP_CACHE
    if _MARKET_CAP_CACHE:
        return _MARKET_CAP_CACHE
    try:
        spot = ak.stock_zh_a_spot_em()
        if spot is None or spot.empty:
            print("  [WARN] 总市值spot数据为空")
            return {}
        if "代码" not in spot.columns or "总市值" not in spot.columns:
            print(f"  [WARN] spot列名异常: {list(spot.columns)[:10]}")
            return {}
        _MARKET_CAP_CACHE = dict(zip(spot["代码"].astype(str), spot["总市值"]))
        return _MARKET_CAP_CACHE
    except Exception as e:
        print(f"  [WARN] 获取总市值失败: {e}")
        return {}


def fetch_stock_daily(code: str, name: str, start_date: str, end_date: str,
                     market_cap: float = None) -> pd.DataFrame:
    try:
        df = ak.stock_zh_a_hist(
            symbol=code,
            period="daily",
            start_date=start_date.replace("-", ""),
            end_date=end_date.replace("-", ""),
            adjust="qfq"
        )

        if df is None or df.empty:
            print(f"  [WARN] {name}({code}) 无数据")
            return pd.DataFrame()

        result = pd.DataFrame({
            "code": code,
            "name": name,
            "date": pd.to_datetime(df["日期"]).dt.strftime("%Y-%m-%d"),
            "open": df["开盘"],
            "close": df["收盘"],
            "high": df["最高"],
            "low": df["最低"],
            "volume": df["成交量"],
            "amount": df["成交额"],
            "change_pct": df["涨跌幅"],
            "turnover": df["换手率"],
            "market_cap": market_cap,
        })

        return result

    except Exception as e:
        print(f"  [ERROR] {name}({code}): {e}")
        return pd.DataFrame()


def fetch_theme_stocks(theme_name: str, days: int = 120):
    init_db()
    config = load_theme_config(theme_name)
    stocks = config["stocks"]

    end_date = datetime.now().strftime("%Y-%m-%d")
    start_date = (datetime.now() - timedelta(days=days)).strftime("%Y-%m-%d")

    print(f"获取 {config['display_name']} 主题数据")
    print(f"时间范围: {start_date} ~ {end_date}")
    print(f"股票数量: {len(stocks)}")
    print("-" * 50)

    print("  获取总市值数据...", end="")
    cap_map = fetch_market_cap_map()
    if cap_map:
        print(f" {len(cap_map)}只")
    else:
        print(" 失败(市值将为空)")

    success_count = 0
    cap_miss = 0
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

        market_cap = cap_map.get(code)
        if market_cap is None:
            cap_miss += 1

        print(f"  [{i+1}/{len(stocks)}] {name}({code}) {actual_start}~{end_date} ...", end="")

        df = fetch_stock_daily(code, name, actual_start, end_date, market_cap=market_cap)
        if not df.empty:
            upsert_daily_data(df)
            print(f" {len(df)}条")
            success_count += 1
        else:
            print(" 失败")

        time.sleep(0.5)

    print("-" * 50)
    print(f"完成: {success_count}/{len(stocks)}")
    if cap_miss > 0:
        print(f"  [WARN] {cap_miss}只股票未获取到总市值")


if __name__ == "__main__":
    fetch_theme_stocks("AI")
