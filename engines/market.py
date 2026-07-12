"""Market Risk Engine — 大盘监控与红绿灯状态机"""
from datetime import datetime, timedelta
from typing import Optional

import baostock as bs
import pandas as pd

from theme_alpha.config import load_market_config
from theme_alpha.database.db import (
    init_db, save_market_status, get_latest_market_status, query_market_status
)


def _akshare_code_to_baostock(code: str) -> str:
    """akshare 的指数代码 → baostock 格式

    akshare: "000001" → baostock: "sh.000001"
    akshare: "399006" → baostock: "sz.399006"
    """
    if code.startswith("39"):
        return f"sz.{code}"
    return f"sh.{code}"


def fetch_index_change(code: str) -> Optional[float]:
    """获取指数最新涨跌幅。失败返回 None"""
    try:
        bs_code = _akshare_code_to_baostock(code)
        end_date = datetime.now().strftime("%Y-%m-%d")
        start_date = (datetime.now() - timedelta(days=10)).strftime("%Y-%m-%d")

        rs = bs.query_history_k_data_plus(
            bs_code,
            "date,close",
            start_date=start_date,
            end_date=end_date,
            frequency="d",
            adjustflag="3"
        )
        if rs.error_code != '0':
            print(f"  [WARN] baostock query error: {rs.error_msg}")
            return None

        df = rs.get_data()
        if df is None or df.empty:
            return None

        df = df.sort_values("date")
        if len(df) < 2:
            return None

        last = float(df.iloc[-1]["close"])
        prev = float(df.iloc[-2]["close"])
        if prev == 0:
            return None

        change = (last - prev) / prev * 100
        return round(change, 2)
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

    # baostock login
    lg = bs.login()
    if lg.error_code != '0':
        print(f"[Market Engine] baostock login failed: {lg.error_msg}")
        return {"date": datetime.now().strftime("%Y-%m-%d"), "status": "UNKNOWN", "error": lg.error_msg}

    try:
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
    finally:
        bs.logout()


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
