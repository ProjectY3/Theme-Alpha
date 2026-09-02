"""AkShare数据获取模块"""
import math
import time
from datetime import datetime, timedelta

import akshare as ak
import pandas as pd

from theme_alpha.config import load_theme_config
from theme_alpha.database.db import (
    get_latest_date,
    init_db,
    query_stock_daily,
    upsert_daily_data,
)


_MARKET_CAP_CACHE: dict = {}
REQUIRED_DAILY_FIELDS = (
    "open",
    "close",
    "high",
    "low",
    "volume",
    "amount",
    "change_pct",
    "turnover",
)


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


def _normalize_eastmoney_daily(
    df: pd.DataFrame,
    code: str,
    name: str,
    start_date: str,
    end_date: str,
    market_cap: float | None,
) -> pd.DataFrame:
    source_fields = {
        "日期",
        "开盘",
        "收盘",
        "最高",
        "最低",
        "成交量",
        "成交额",
        "涨跌幅",
        "换手率",
    }
    if df is None or df.empty or not source_fields.issubset(df.columns):
        return pd.DataFrame()

    result = pd.DataFrame(
        {
            "code": code,
            "name": name,
            "date": pd.to_datetime(df["日期"], errors="coerce").dt.strftime(
                "%Y-%m-%d"
            ),
            "open": df["开盘"],
            "close": df["收盘"],
            "high": df["最高"],
            "low": df["最低"],
            "volume": df["成交量"],
            "amount": df["成交额"],
            "change_pct": df["涨跌幅"],
            "turnover": df["换手率"],
            "market_cap": market_cap,
        }
    )
    result = result[
        (result["date"] >= start_date) & (result["date"] <= end_date)
    ].copy()
    for field in REQUIRED_DAILY_FIELDS:
        result[field] = pd.to_numeric(result[field], errors="coerce")
    return result.reset_index(drop=True)


def _sina_symbol(code: str) -> str:
    if code.startswith(("6", "9")):
        return f"sh{code}"
    if code.startswith(("4", "8")):
        return f"bj{code}"
    return f"sz{code}"


def _normalize_sina_daily(
    df: pd.DataFrame,
    code: str,
    name: str,
    start_date: str,
    end_date: str,
    market_cap: float | None,
) -> pd.DataFrame:
    required = {
        "date",
        "open",
        "close",
        "high",
        "low",
        "volume",
        "amount",
        "turnover",
    }
    if df is None or df.empty or not required.issubset(df.columns):
        return pd.DataFrame()

    normalized = df.copy()
    normalized["date"] = pd.to_datetime(
        normalized["date"], errors="coerce"
    ).dt.strftime("%Y-%m-%d")
    for field in required - {"date"}:
        normalized[field] = pd.to_numeric(normalized[field], errors="coerce")
    normalized = normalized.sort_values("date").reset_index(drop=True)
    normalized["change_pct"] = (
        normalized["close"].pct_change(fill_method=None) * 100
    )
    normalized["turnover"] = normalized["turnover"] * 100
    normalized = normalized[
        (normalized["date"] >= start_date) & (normalized["date"] <= end_date)
    ].copy()
    normalized = normalized[
        normalized["change_pct"].map(math.isfinite)
    ].copy()
    if normalized.empty:
        return pd.DataFrame()

    result = pd.DataFrame(
        {
            "code": code,
            "name": name,
            "date": normalized["date"],
            "open": normalized["open"],
            "close": normalized["close"],
            "high": normalized["high"],
            "low": normalized["low"],
            "volume": normalized["volume"],
            "amount": normalized["amount"],
            "change_pct": normalized["change_pct"].round(2),
            "turnover": normalized["turnover"],
            "market_cap": market_cap,
        }
    )
    return result.reset_index(drop=True)


def _validate_daily_result(df: pd.DataFrame, expected_date: str) -> tuple[bool, str]:
    if df is None or df.empty:
        return False, "empty_response"
    missing = [field for field in REQUIRED_DAILY_FIELDS if field not in df.columns]
    if missing:
        return False, f"missing_fields={','.join(missing)}"
    if expected_date not in set(df["date"].astype(str)):
        return False, f"missing_expected_date={expected_date}"
    for field in REQUIRED_DAILY_FIELDS:
        values = pd.to_numeric(df[field], errors="coerce")
        if values.isna().any() or not values.map(math.isfinite).all():
            return False, f"non_finite_field={field}"
    if (df[["open", "close", "high", "low"]] <= 0).any().any():
        return False, "non_positive_price"
    if (df[["volume", "amount", "turnover"]] < 0).any().any():
        return False, "negative_activity_field"
    return True, "ok"


def _target_row_is_complete(code: str, target_date: str) -> bool:
    current = query_stock_daily(code, start_date=target_date, end_date=target_date)
    valid, _reason = _validate_daily_result(current, target_date)
    return valid


def _filter_daily_rows_for_write(
    df: pd.DataFrame,
    latest_date: str | None,
    start_date: str,
    target_date: str,
) -> pd.DataFrame:
    """Keep incremental rows and the target date; never replace older history."""
    if df is None or df.empty or "date" not in df.columns:
        return pd.DataFrame()
    filtered = df.copy()
    filtered["date"] = pd.to_datetime(
        filtered["date"], errors="coerce"
    ).dt.strftime("%Y-%m-%d")
    filtered = filtered[
        (filtered["date"] >= start_date) & (filtered["date"] <= target_date)
    ].copy()
    if latest_date:
        filtered = filtered[
            (filtered["date"] > latest_date)
            | (filtered["date"] == target_date)
        ].copy()
    filtered.attrs.update(df.attrs)
    return filtered.reset_index(drop=True)


def fetch_stock_daily(
    code: str,
    name: str,
    start_date: str,
    end_date: str,
    market_cap: float = None,
) -> pd.DataFrame:
    primary_reason = "unknown"
    try:
        df = ak.stock_zh_a_hist(
            symbol=code,
            period="daily",
            start_date=start_date.replace("-", ""),
            end_date=end_date.replace("-", ""),
            adjust="qfq",
        )
        primary = _normalize_eastmoney_daily(
            df, code, name, start_date, end_date, market_cap
        )
        valid, primary_reason = _validate_daily_result(primary, end_date)
        if valid:
            primary.attrs["provider"] = "eastmoney"
            return primary
    except Exception as exc:
        primary_reason = f"{type(exc).__name__}: {exc}"

    print(
        f"  primary_provider=eastmoney code={code} status=failed "
        f"reason={primary_reason}"
    )
    try:
        lookback_start = (
            datetime.strptime(start_date, "%Y-%m-%d") - timedelta(days=10)
        ).strftime("%Y%m%d")
        fallback_df = ak.stock_zh_a_daily(
            symbol=_sina_symbol(code),
            start_date=lookback_start,
            end_date=end_date.replace("-", ""),
            adjust="qfq",
        )
        fallback = _normalize_sina_daily(
            fallback_df, code, name, start_date, end_date, market_cap
        )
        valid, fallback_reason = _validate_daily_result(fallback, end_date)
        if valid:
            fallback.attrs["provider"] = "sina"
            print(
                f"  fallback_provider=sina code={code} status=success "
                f"rows={len(fallback)}"
            )
            return fallback
        print(
            f"  fallback_provider=sina code={code} status=failed "
            f"reason={fallback_reason}"
        )
    except Exception as exc:
        print(
            f"  fallback_provider=sina code={code} status=failed "
            f"reason={type(exc).__name__}: {exc}"
        )
    return pd.DataFrame()


def fetch_theme_stocks(
    theme_name: str,
    days: int = 120,
    expected_date: str | None = None,
):
    init_db()
    config = load_theme_config(theme_name)
    stocks = config["stocks"]

    target_date = (
        datetime.strptime(expected_date, "%Y-%m-%d")
        if expected_date
        else datetime.now()
    )
    end_date = target_date.strftime("%Y-%m-%d")
    start_date = (target_date - timedelta(days=days)).strftime("%Y-%m-%d")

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
    provider_counts = {"eastmoney": 0, "sina": 0}
    failed_codes = []
    for i, stock in enumerate(stocks):
        code = stock["code"]
        name = stock["name"]

        latest = get_latest_date(code)
        actual_start = start_date
        if latest:
            next_day = (datetime.strptime(latest, "%Y-%m-%d") + timedelta(days=1)).strftime("%Y-%m-%d")
            target_complete = latest == end_date and _target_row_is_complete(
                code, end_date
            )
            if latest > end_date or target_complete:
                print(f"  [{i+1}/{len(stocks)}] {name}({code}) 已是最新")
                success_count += 1
                continue
            actual_start = end_date if latest == end_date else next_day

        market_cap = cap_map.get(code)
        if market_cap is None:
            cap_miss += 1

        print(f"  [{i+1}/{len(stocks)}] {name}({code}) {actual_start}~{end_date} ...", end="")

        df = fetch_stock_daily(
            code, name, actual_start, end_date, market_cap=market_cap
        )
        write_df = _filter_daily_rows_for_write(
            df, latest, actual_start, end_date
        )
        if not write_df.empty:
            upsert_daily_data(write_df)
            print(f" {len(write_df)}条")
            success_count += 1
            provider = df.attrs.get("provider")
            if provider in provider_counts:
                provider_counts[provider] += 1
        else:
            print(" 失败")
            failed_codes.append(code)

        time.sleep(0.5)

    print("-" * 50)
    print(f"完成: {success_count}/{len(stocks)}")
    print(
        f"stock_coverage={success_count}/{len(stocks)} "
        f"primary_provider=eastmoney primary_success={provider_counts['eastmoney']} "
        f"fallback_provider=sina fallback_success={provider_counts['sina']} "
        f"failed={','.join(failed_codes) or 'none'}"
    )
    if cap_miss > 0:
        print(f"  [WARN] {cap_miss}只股票未获取到总市值")


if __name__ == "__main__":
    fetch_theme_stocks("AI")
