"""Market Risk Engine — 大盘监控与红绿灯状态机"""
from datetime import datetime
from typing import Optional

import akshare as ak
import pandas as pd

from theme_alpha.config import load_market_config
from theme_alpha.database.db import (
    init_db, save_market_status, get_latest_market_status, query_market_status
)


def fetch_index_change(code: str) -> Optional[float]:
    """获取指数最新涨跌幅。失败返回 None"""
    try:
        df = ak.stock_zh_index_daily_em(symbol=code)
        if df is None or df.empty:
            return None
        df = df.sort_values("date")
        last = df.iloc[-1]
        prev = df.iloc[-2] if len(df) >= 2 else None
        if prev is None:
            return None
        change = (last["close"] - prev["close"]) / prev["close"] * 100
        return round(float(change), 2)
    except Exception as e:
        print(f"  [WARN] 指数 {code} 获取失败: {e}")
        return None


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


def evaluate_market() -> dict:
    """评估当前市场状态并保存"""
    init_db()
    config = load_market_config()
    indices = config["indices"]

    print("[Market Engine] 获取大盘指数...")
    changes = {}
    for key, info in indices.items():
        change = fetch_index_change(info["code"])
        if change is not None:
            print(f"  {info['name']}({info['code']}): {change:+.2f}%")
        changes[key] = change

    status, detail = classify_status(changes, config)
    date = datetime.now().strftime("%Y-%m-%d")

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
