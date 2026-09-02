"""Market Risk Engine — 大盘监控与红绿灯状态机"""
import math
from datetime import datetime
from typing import Optional

import akshare as ak
import pandas as pd

from theme_alpha.config import load_market_config
from theme_alpha.database.db import (
    init_db, save_market_status, get_latest_market_status, query_market_status
)


class MarketDataIncompleteError(RuntimeError):
    """Raised when the configured market index set is not current and complete."""


def _sina_index_symbol(code: str) -> str:
    return f"sz{code}" if code.startswith("399") else f"sh{code}"


def _calculate_index_change(
    df: pd.DataFrame, expected_date: str
) -> Optional[float]:
    if df is None or df.empty or not {"date", "close"}.issubset(df.columns):
        return None
    normalized = df[["date", "close"]].copy()
    normalized["date"] = pd.to_datetime(
        normalized["date"], errors="coerce"
    ).dt.strftime("%Y-%m-%d")
    normalized["close"] = pd.to_numeric(normalized["close"], errors="coerce")
    normalized = normalized.dropna().sort_values("date").reset_index(drop=True)
    current_rows = normalized[normalized["date"] == expected_date]
    previous_rows = normalized[normalized["date"] < expected_date]
    if current_rows.empty or previous_rows.empty:
        return None
    current_close = float(current_rows.iloc[-1]["close"])
    previous_close = float(previous_rows.iloc[-1]["close"])
    if (
        not math.isfinite(current_close)
        or not math.isfinite(previous_close)
        or previous_close <= 0
    ):
        return None
    return round((current_close - previous_close) / previous_close * 100, 2)


def _fetch_index_change_with_provider(
    code: str, expected_date: str
) -> tuple[Optional[float], Optional[str]]:
    primary_reason = "unknown"
    try:
        df = ak.stock_zh_index_daily_em(symbol=code)
        change = _calculate_index_change(df, expected_date)
        if change is not None:
            return change, "eastmoney"
        primary_reason = f"missing_expected_date={expected_date}"
    except Exception as exc:
        primary_reason = f"{type(exc).__name__}: {exc}"

    print(
        f"  primary_provider=eastmoney index={code} status=failed "
        f"reason={primary_reason}"
    )
    try:
        fallback_df = ak.stock_zh_index_daily(symbol=_sina_index_symbol(code))
        change = _calculate_index_change(fallback_df, expected_date)
        if change is not None:
            print(f"  fallback_provider=sina index={code} status=success")
            return change, "sina"
        print(
            f"  fallback_provider=sina index={code} status=failed "
            f"reason=missing_expected_date={expected_date}"
        )
    except Exception as exc:
        print(
            f"  fallback_provider=sina index={code} status=failed "
            f"reason={type(exc).__name__}: {exc}"
        )
    return None, None


def fetch_index_change(
    code: str, expected_date: str | None = None
) -> Optional[float]:
    """获取指数指定日期涨跌幅；主源失败或不完整时使用新浪。"""
    expected_date = expected_date or datetime.now().strftime("%Y-%m-%d")
    change, _provider = _fetch_index_change_with_provider(code, expected_date)
    return change


def classify_status(changes: dict, config: dict) -> tuple:
    """根据涨跌幅分类市场状态"""
    thresholds = config["thresholds"]
    indices = config["indices"]

    valid = {k: v for k, v in changes.items() if v is not None}
    if not valid:
        return "UNKNOWN", "无指数数据"

    if config["rules"].get("weighted_average_change"):
        weighted_sum = sum(v * indices[k]["weight"] for k, v in valid.items() if k in indices)
        weight_total = sum(indices[k]["weight"] for k in valid if k in indices)
        weighted_avg = weighted_sum / weight_total if weight_total > 0 else 0
    else:
        weighted_avg = sum(valid.values()) / len(valid)

    min_change = min(valid.values())

    if min_change <= thresholds["RED"]["min_change"] or weighted_avg < -2.5:
        status = "RED"
    elif min_change <= thresholds["ORANGE"]["min_change"]:
        status = "ORANGE"
    elif min_change <= thresholds["YELLOW"]["min_change"]:
        status = "YELLOW"
    else:
        status = "GREEN"

    detail_parts = [f"{k}={v:+.2f}%" for k, v in valid.items()]
    detail_parts.append(f"weighted_avg={weighted_avg:+.2f}%")
    detail = " | ".join(detail_parts)

    return status, detail


def evaluate_market(expected_date: str | None = None) -> dict:
    """评估当前市场状态并保存"""
    init_db()
    config = load_market_config()
    indices = config["indices"]
    expected_date = expected_date or datetime.now().strftime("%Y-%m-%d")

    print("[Market Engine] 获取大盘指数...")
    changes = {}
    provider_counts = {"eastmoney": 0, "sina": 0}
    for key, info in indices.items():
        change, provider = _fetch_index_change_with_provider(
            info["code"], expected_date
        )
        if change is not None:
            print(f"  {info['name']}({info['code']}): {change:+.2f}%")
            provider_counts[provider] += 1
        changes[key] = change

    valid_count = sum(value is not None for value in changes.values())
    print(
        f"index_coverage={valid_count}/{len(indices)} "
        f"primary_provider=eastmoney primary_success={provider_counts['eastmoney']} "
        f"fallback_provider=sina fallback_success={provider_counts['sina']}"
    )
    if valid_count != len(indices):
        missing = ",".join(key for key, value in changes.items() if value is None)
        raise MarketDataIncompleteError(
            f"market index coverage incomplete for {expected_date}: "
            f"{valid_count}/{len(indices)} current; missing={missing}"
        )

    status, detail = classify_status(changes, config)
    date = expected_date

    print(f"[Market Engine] 当前状态: {status}")
    print(f"  详情: {detail}")

    save_market_status(date, status, changes, detail)

    return {
        "date": date,
        "status": status,
        "changes": changes,
        "detail": detail,
    }


def is_buy_blocked() -> bool:
    """判断当前是否禁止买入（RED 状态）"""
    config = load_market_config()
    if not config["rules"].get("block_buy_in_red"):
        return False

    latest = get_latest_market_status()
    if not latest:
        return False
    return latest["status"] == "RED"


def get_current_status() -> dict:
    """获取当前市场状态（不重新计算）"""
    return get_latest_market_status()


if __name__ == "__main__":
    result = evaluate_market()
    print(f"\n结果: {result}")
