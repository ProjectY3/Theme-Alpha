"""
Volume-Price Signal Engine — 量价关系操盘策略信号引擎

基于《量价笔记新6.17》全套策略框架，实现：
1. 高量柱识别与三天跟踪
2. 量价关系 16 型分类
3. 39 条量价铁律中可代码化的规则
4. 龙回头形态检测
5. 三线保护体系（风险线/安全线/底线）
6. 连红 ≥4 见绿放量卖出
7. 梯量风险检测
8. 缩量阳线持股 / 缩量阴线风控

所有信号通过 save_signal() 入库，与现有 signal.py 协同工作。
"""
import json
from datetime import datetime, timedelta
from typing import Optional

import pandas as pd
import numpy as np

from theme_alpha.database.db import init_db, save_signal, query_stock_daily, query_stock_scores
from theme_alpha.config import load_signals_config


# ═══════════════════════════════════════════════════════════════════
# 一、高量柱识别
# ═══════════════════════════════════════════════════════════════════

def detect_high_volume_pillars(code: str, lookback: int = 120,
                                vol_multiplier: float = 1.5) -> list[dict]:
    """
    识别高量柱：当日成交量 > 前3日最大量 × vol_multiplier

    返回高量柱列表，每个元素包含:
      date, open, close, high, low, volume, change_pct,
      vol_ratio (与前3日最大量的比值),
      body (实体绝对值), upper_shadow, lower_shadow,
      is_bullish, is_bearish, is_doji
    """
    df = query_stock_daily(code)
    if df.empty or len(df) < 10:
        return []
    df = df.sort_values("date").reset_index(drop=True)

    # 计算前3日滚动最大量
    df["vol_prev3_max"] = df["volume"].shift(1).rolling(3, min_periods=1).max()
    df["vol_ratio"] = df["volume"] / df["vol_prev3_max"]

    # 实体的关键价位
    df["body"] = abs(df["close"] - df["open"])
    df["upper_shadow"] = df["high"] - df[["open", "close"]].max(axis=1)
    df["lower_shadow"] = df[["open", "close"]].min(axis=1) - df["low"]
    df["is_bullish"] = df["close"] > df["open"]
    df["is_bearish"] = df["close"] < df["open"]
    df["is_doji"] = df["body"] < (df["high"] - df["low"]) * 0.15

    # 高量柱筛选
    hv_mask = df["vol_ratio"] >= vol_multiplier
    pillars = df[hv_mask].tail(lookback)

    return pillars[[
        "date", "open", "close", "high", "low", "volume",
        "change_pct", "vol_ratio", "body", "upper_shadow",
        "lower_shadow", "is_bullish", "is_bearish", "is_doji"
    ]].to_dict("records")


def get_latest_high_volume(code: str) -> Optional[dict]:
    """获取最近一根高量柱"""
    pillars = detect_high_volume_pillars(code, lookback=60)
    return pillars[-1] if pillars else None


def get_recent_high_volumes(code: str, n: int = 5) -> list[dict]:
    """获取最近 N 根高量柱"""
    pillars = detect_high_volume_pillars(code, lookback=120)
    return pillars[-n:] if pillars else []


# ═══════════════════════════════════════════════════════════════════
# 二、量价关系 16 型分类
# ═══════════════════════════════════════════════════════════════════

class VolumePriceType:
    """量价关系类型常量"""
    # 单根 K 线
    BULLISH_VOL_UP = "放量大阳"       # 量价齐升 → 看涨
    BULLISH_VOL_DOWN = "缩量大阳"     # 惜售控盘 → 看涨
    BEARISH_VOL_UP = "放量大阴"       # 抛压大 → 看跌
    BEARISH_VOL_DOWN = "缩量大阴"     # 恐慌一致看空 → 看跌
    DOJI_VOL_UP = "放量小阴阳"        # 分歧大 → 见顶/见底
    DOJI_VOL_DOWN = "缩量小阴阳"      # 横盘整理 → 无方向
    BIG_VOL_UP = "放量大阴阳"         # 趋势延续 → 顺势
    BIG_VOL_DOWN = "缩量大阴阳"       # 高位=出货，中途=洗盘

    # 多根 K 线组合
    PRICE_UP_VOL_DOWN = "价升量缩"    # 量价背离 → 要回踩
    MICRO_DOWN_VOL_DOWN = "量缩微跌"  # 洗盘 → 等企稳
    STAGNATION_VOL_UP = "放量滞涨"    # 抛压增大 → 要跌
    MICRO_DOWN_VOL_UP = "放量微跌"    # 有承接 → 见底信号
    SURGE_VOL_DOWN = "缩量大涨"       # 分歧转一致 → 还要涨
    PLUNGE_VOL_DOWN = "缩量大跌"      # 恐慌效应 → 还要跌
    SURGE_VOL_UP = "放量大涨"         # 量价齐升 → 继续涨
    PLUNGE_VOL_UP = "放量大跌"        # 空头肆虐 → 出货


def classify_volume_price(rows: list[dict]) -> str:
    """
    分类最近 3 天的量价关系。

    参数:
      rows: 最近 3 天的日线数据 [day-2, day-1, today]
    返回:
      量价类型字符串
    """
    if len(rows) < 3:
        return "数据不足"

    today = rows[-1]
    prev = rows[-2]
    prev2 = rows[-3]

    vol_today = today["volume"]
    vol_prev = prev["volume"]
    body_today = today["body"]
    body_ratio = body_today / (today["high"] - today["low"] + 0.001)
    is_up = today["close"] > today["open"]
    is_doji = body_ratio < 0.15

    vol_up = vol_today > vol_prev * 1.2   # 放量
    vol_down = vol_today < vol_prev * 0.8  # 缩量

    # 单根分类
    if is_doji:
        return VolumePriceType.DOJI_VOL_UP if vol_up else VolumePriceType.DOJI_VOL_DOWN
    if body_ratio > 0.6:  # 大阴阳
        if is_up:
            return VolumePriceType.BULLISH_VOL_UP if vol_up else VolumePriceType.BULLISH_VOL_DOWN
        else:
            return VolumePriceType.BEARISH_VOL_UP if vol_up else VolumePriceType.BEARISH_VOL_DOWN

    # 多根趋势分类
    if is_up and vol_up:
        return VolumePriceType.SURGE_VOL_UP
    if is_up and vol_down:
        return VolumePriceType.SURGE_VOL_DOWN if body_ratio > 0.4 else VolumePriceType.PRICE_UP_VOL_DOWN
    if not is_up and vol_up:
        return VolumePriceType.PLUNGE_VOL_UP
    if not is_up and vol_down:
        return VolumePriceType.PLUNGE_VOL_DOWN

    return "未分类"


# ═══════════════════════════════════════════════════════════════════
# 三、39 条铁律信号生成
# ═══════════════════════════════════════════════════════════════════

def generate_volume_price_signals(theme: str, date: str = None,
                                   days: int = 120) -> dict:
    """
    基于 39 条量价铁律生成买卖和风险信号。

    返回:
      {"buy": [...], "sell": [...], "risk": [...]}
    """
    init_db()

    scores_df = query_stock_scores(theme, date)
    if scores_df.empty:
        print("[VP Engine] 无评分数据，跳过量价信号")
        return {"buy": [], "sell": [], "risk": []}

    actual_date = scores_df["date"].iloc[0]
    codes = scores_df["code"].unique().tolist()

    buy_signals = []
    sell_signals = []
    risk_signals = []

    for code in codes:
        name = scores_df[scores_df["code"] == code]["name"].iloc[0]
        df = query_stock_daily(code)
        if df.empty or len(df) < 10:
            continue
        df = df.sort_values("date").reset_index(drop=True)
        recent = df.tail(days).to_dict("records")

        # ── 规则 27: 连红 ≥4 见绿（放量）→ 卖出 ──
        signal_27 = _check_rule_27_consecutive_red(code, name, recent, actual_date, theme)
        if signal_27:
            sell_signals.append(signal_27)

        # ── 规则 11 & 34: 梯量风险（连续放量上涨）─
        signal_11 = _check_rule_11_ladder_volume_risk(code, name, recent, actual_date, theme)
        if signal_11:
            risk_signals.append(signal_11)

        # ── 规则 20: 连续三天高低点下移 → 下跌趋势 ──
        signal_20 = _check_rule_20_trend_lower(code, name, recent, actual_date, theme)
        if signal_20:
            sell_signals.append(signal_20)

        # ── 规则 22: 支撑线上方红三兵 → 买入 ──
        signal_22 = _check_rule_22_three_white_soldiers(code, name, recent, actual_date, theme)
        if signal_22:
            buy_signals.append(signal_22)

        # ── 规则 24/28: 上影线被阳线实体突破 → 买入 ──
        signal_24 = _check_rule_24_upper_shadow_breakout(code, name, recent, actual_date, theme)
        if signal_24:
            buy_signals.append(signal_24)

        # ── 规则 32: 上涨趋势高量大长腿 → 卖出 ──
        signal_32 = _check_rule_32_big_lower_shadow(code, name, recent, actual_date, theme)
        if signal_32:
            sell_signals.append(signal_32)

        # ── 规则 38: 量大实体小（高位）→ 卖出 ──
        signal_38 = _check_rule_38_small_body_big_volume(code, name, recent, actual_date, theme)
        if signal_38:
            sell_signals.append(signal_38)

        # ── 高量柱三线体系 ──
        hv_signals = _check_high_volume_three_line(code, name, recent, actual_date, theme)
        for s in hv_signals:
            if s["type"] == "buy":
                buy_signals.append(s)
            elif s["type"] == "sell":
                sell_signals.append(s)
            elif s["type"] == "risk":
                risk_signals.append(s)

        # ── 龙回头形态 ──
        dragon_signal = _check_dragon_return(code, name, recent, actual_date, theme)
        if dragon_signal:
            buy_signals.append(dragon_signal)

        # ── 缩量阳线持股过滤（不生成卖出信号） ──
        _apply_shrinking_volume_filters(code, name, recent, actual_date, theme,
                                        buy_signals, sell_signals)

    print(f"[VP Engine] {theme}: buy={len(buy_signals)} sell={len(sell_signals)} risk={len(risk_signals)}")
    return {"buy": buy_signals, "sell": sell_signals, "risk": risk_signals}


# ── 各规则的实现函数 ──

def _check_rule_27_consecutive_red(code, name, recent, date, theme) -> Optional[dict]:
    """规则 27: 连红 ≥4 天见绿（放量）→ 卖出"""
    if len(recent) < 6:
        return None
    # 找最近连续阳线
    red_count = 0
    i = len(recent) - 2  # 从倒数第二天开始
    while i >= 0 and recent[i]["close"] > recent[i]["open"]:
        red_count += 1
        i -= 1
    if red_count < 4:
        return None

    today = recent[-1]
    # 今天是阴线且放量
    if today["close"] < today["open"] and today["volume"] > recent[-2]["volume"] * 1.3:
        sid = save_signal(
            "sell", date, f"{name}({code}) 连红{red_count}天后放量收阴 [规则27]", "warning", theme=theme, code=code, name=name,
        )
        return {"id": sid, "code": code, "name": name, "content": f"{name} 连红{red_count}天放量阴线", "type": "sell"}
    return None


def _check_rule_11_ladder_volume_risk(code, name, recent, date, theme) -> Optional[dict]:
    """规则 11,34: 连续 3 天高量（梯量）→ 风险"""
    if len(recent) < 5:
        return None
    last3 = recent[-3:]
    vol_up = all(last3[i]["volume"] > last3[i - 1]["volume"] for i in range(1, 3))
    price_up = all(last3[i]["close"] > last3[i]["open"] for i in range(3))
    if vol_up and price_up:
        sid = save_signal("risk", date, f"{name}({code}) 梯量上涨连续3日 [规则11]", "warning", theme=theme, code=code, name=name,
            extra=json.dumps({"pattern": "ladder_volume", "days": 3}))
        return {"id": sid, "code": code, "name": name, "content": f"{name} 梯量上涨风险", "type": "risk"}
    return None


def _check_rule_20_trend_lower(code, name, recent, date, theme) -> Optional[dict]:
    """规则 20: 连续三天高低点下移 → 下跌趋势"""
    if len(recent) < 4:
        return None
    last3 = recent[-3:]
    high_down = last3[0]["high"] > last3[1]["high"] > last3[2]["high"]
    low_down = last3[0]["low"] > last3[1]["low"] > last3[2]["low"]
    if high_down and low_down:
        sid = save_signal("sell", date, f"{name}({code}) 连续3天高低点下移 [规则20]", "warning", theme=theme, code=code, name=name)
        return {"id": sid, "code": code, "name": name, "content": f"{name} 高低点连续下移", "type": "sell"}
    return None


def _check_rule_22_three_white_soldiers(code, name, recent, date, theme) -> Optional[dict]:
    """规则 22: 支撑线上方红三兵 → 买入"""
    if len(recent) < 6:
        return None
    last3 = recent[-3:]
    all_bullish = all(d["close"] > d["open"] for d in last3)
    bodies_ok = all(abs(d["close"] - d["open"]) > abs(d["high"] - d["low"]) * 0.3 for d in last3)
    # 支撑线：前一根高量柱实底
    hv = _find_last_high_volume(recent[:-3])
    if hv and all_bullish and bodies_ok:
        support = min(hv["open"], hv["close"])
        if all(d["low"] > support for d in last3):
            sid = save_signal("buy", date, f"{name}({code}) 支撑线上方红三兵 [规则22]", "info", theme=theme, code=code, name=name)
            return {"id": sid, "code": code, "name": name, "content": f"{name} 支撑线红三兵", "type": "buy"}
    return None


def _check_rule_24_upper_shadow_breakout(code, name, recent, date, theme) -> Optional[dict]:
    """规则 24/28: 前日上影线被今日阳线实体突破 → 买入"""
    if len(recent) < 4:
        return None
    prev = recent[-2]
    today = recent[-1]
    prev_upper = prev["high"] - max(prev["open"], prev["close"])
    prev_body = abs(prev["close"] - prev["open"])
    if prev_upper > prev_body * 0.8:  # 明显上影线
        if today["close"] > today["open"] and today["close"] > prev["high"]:
            sid = save_signal("buy", date, f"{name}({code}) 阳线突破上影线高点 [规则24]", "info", theme=theme, code=code, name=name)
            return {"id": sid, "code": code, "name": name, "content": f"{name} 突破上影线", "type": "buy"}
    return None


def _check_rule_32_big_lower_shadow(code, name, recent, date, theme) -> Optional[dict]:
    """规则 32: 上涨趋势高量大长腿 → 卖出"""
    if len(recent) < 11:
        return None
    today = recent[-1]
    lower_shadow = min(today["open"], today["close"]) - today["low"]
    body = abs(today["close"] - today["open"])
    if lower_shadow > body * 1.5:
        uptrend = recent[-6]["close"] > recent[-11]["close"]
        if uptrend and today["volume"] > np.mean([d["volume"] for d in recent[-10:-1]]):
            sid = save_signal("sell", date, f"{name}({code}) 上涨趋势高量大长腿 [规则32]", "warning", theme=theme, code=code, name=name)
            return {"id": sid, "code": code, "name": name, "content": f"{name} 高量大长腿", "type": "sell"}
    return None


def _check_rule_38_small_body_big_volume(code, name, recent, date, theme) -> Optional[dict]:
    """规则 38: 量大实体小（高位）→ 卖出"""
    if len(recent) < 20:
        return None
    today = recent[-1]
    body = abs(today["close"] - today["open"])
    total_range = today["high"] - today["low"]
    avg_vol = np.mean([d["volume"] for d in recent[-20:-1]])
    if total_range > 0 and body < total_range * 0.3 and today["volume"] > avg_vol * 1.5:
        high_20 = max(d["high"] for d in recent[-20:])
        if today["close"] > high_20 * 0.95:
            sid = save_signal("sell", date, f"{name}({code}) 高位量大小实体 [规则38]", "warning", theme=theme, code=code, name=name)
            return {"id": sid, "code": code, "name": name, "content": f"{name} 高位量大小实体", "type": "sell"}
    return None


# ═══════════════════════════════════════════════════════════════════
# 四、高量柱三线体系
# ═══════════════════════════════════════════════════════════════════

def _find_last_high_volume(recent: list[dict]) -> Optional[dict]:
    """在最近数据中找到最后一根高量柱

    搜索最近约 20 根 K 线（原 8 根），量比阈值 1.2x（原 1.5x）。
    扩大窗口避免窄幅缩量期（如近期回调）完全找不到参考柱。
    """
    if len(recent) < 5:
        return None
    # 搜索最近约 20 根 K 线（排除今天和昨天）
    search_end = max(2, len(recent) - 22)
    for i in range(len(recent) - 2, search_end, -1):
        if i < 2:
            break
        d = recent[i]
        prev3_vol = sorted([recent[j]["volume"] for j in range(max(0, i - 3), i)])
        if prev3_vol and d["volume"] > max(prev3_vol) * 1.2:
            return d
    return None


def _check_high_volume_three_line(code, name, recent, date, theme) -> list[dict]:
    """
    高量柱三线体系检查：
    - 风险线 = 高量实底
    - 安全线 = 高量实顶
    - 今天 vs 三线
    """
    results = []
    hv = _find_last_high_volume(recent)
    if not hv:
        return results

    risk_line = min(hv["open"], hv["close"])  # 实底
    safety_line = max(hv["open"], hv["close"])  # 实顶
    today = recent[-1]
    hv_date = hv["date"]

    # 高量管三天：高量柱之后 1-3 天的走势判定
    hv_idx = next((i for i, d in enumerate(recent) if d["date"] == hv_date), -1)
    if hv_idx >= 0 and len(recent) - hv_idx <= 3:
        # 高量第 2-3 天：阳线站上支撑 → 买入机会
        if len(recent) - hv_idx >= 2:
            if today["close"] > today["open"] and today["low"] > risk_line:
                sid = save_signal("buy", date,
                    f"{name}({code}) 高量柱第{len(recent)-hv_idx}天阳线站上支撑 [规则2]", "info", theme=theme, code=code, name=name,
                    extra=json.dumps({"hv_date": hv_date, "risk_line": risk_line, "safety_line": safety_line}))
                results.append({"id": sid, "code": code, "name": name, "content": f"{name} 高量柱支撑确认", "type": "buy"})

        # 跌破高量实底 → 风险
        if today["close"] < risk_line:
            sid = save_signal("risk", date,
                f"{name}({code}) 跌破高量实底({risk_line:.2f}) [规则3]", "warning", theme=theme, code=code, name=name)
            results.append({"id": sid, "code": code, "name": name, "content": f"{name} 破高量实底", "type": "risk"})

    # 突破高量实顶 → 买入
    if today["close"] > safety_line and today["close"] > today["open"]:
        sid = save_signal("buy", date,
            f"{name}({code}) 突破高量实顶({safety_line:.2f}) [规则24]", "info", theme=theme, code=code, name=name)
        results.append({"id": sid, "code": code, "name": name, "content": f"{name} 突破高量实顶", "type": "buy"})

    return results


# ═══════════════════════════════════════════════════════════════════
# 五、龙回头形态
# ═══════════════════════════════════════════════════════════════════

def _check_dragon_return(code, name, recent, date, theme, dry_run: bool = False) -> Optional[dict]:
    """
    龙回头战法检测（dry_run=True 时不写入DB，供盘中扫描使用）
    """
    if len(recent) < 30:
        return None

    prices = [d["close"] for d in recent]
    high_idx = prices.index(max(prices[-25:])) if len(prices) >= 25 else -1
    if high_idx < 10:
        return None

    pre_high = prices[-30:-25] if len(prices) >= 30 else prices[:5]
    wave_up = (prices[high_idx] - min(pre_high)) / min(pre_high) if pre_high else 0
    if wave_up < 0.25:
        return None

    fall_segment = recent[high_idx:]
    if len(fall_segment) < 5:
        return None
    vols_falling = [d["volume"] for d in fall_segment[-5:]]
    vols_rising = [d["volume"] for d in recent[high_idx - 5:high_idx]] if high_idx >= 5 else [d["volume"] for d in recent[:high_idx]]
    if vols_rising and np.mean(vols_falling[-3:]) > np.mean(vols_rising) * 0.7:
        return None

    today = recent[-1]
    lower_shadow = min(today["open"], today["close"]) - today["low"]
    body = abs(today["close"] - today["open"])
    body_ratio = body / (today["high"] - today["low"] + 0.001)

    if lower_shadow < body * 1.8 or body_ratio < 0.1:
        return None

    if len(recent) < 2:
        return None
    prev = recent[-2]
    prev_chg = abs(prev["change_pct"]) if prev.get("change_pct") else 0
    if prev_chg > 2.5:
        return None

    if not dry_run:
        sid = save_signal("buy", date,
            f"{name}({code}) 龙回头形态: 首波{wave_up*100:.0f}%回落缩量+长下影 [龙回头]", "info", theme=theme, code=code, name=name,
            extra=json.dumps({"wave_pct": round(wave_up * 100, 1), "pattern": "dragon_return"}))
        return {"id": sid, "code": code, "name": name, "content": f"{name} 龙回头形态", "type": "buy"}
    else:
        return {"code": code, "name": name, "content": f"{name} 龙回头形态", "type": "buy", "wave_pct": round(wave_up * 100, 1)}


# ═══════════════════════════════════════════════════════════════════
# 六、缩量阳线持股 / 缩量阴线风控
# ═══════════════════════════════════════════════════════════════════

def _apply_shrinking_volume_filters(code, name, recent, date, theme,
                                     buy_signals, sell_signals):
    """
    缩量过滤：
    - 缩量阴线 → 今天不买入（删除 buy 信号中对应此 code 的）
    - 缩量阳线 → 今天不卖出（删除 sell 信号中对应此 code 的）
    """
    if len(recent) < 3:
        return
    today = recent[-1]
    prev = recent[-2]

    is_shrinking = today["volume"] < prev["volume"] * 0.85
    is_bullish = today["close"] > today["open"]
    is_bearish = today["close"] < today["open"]

    # 缩量阴线：删除买入信号
    if is_shrinking and is_bearish:
        removed = [s for s in buy_signals if s["code"] == code]
        for s in removed:
            buy_signals.remove(s)
        if removed:
            sid = save_signal("risk", date, f"{name}({code}) 缩量阴线风控过滤 [缩量阴线法]", "info", theme=theme, code=code, name=name)

    # 缩量阳线：删除卖出信号
    if is_shrinking and is_bullish:
        removed = [s for s in sell_signals if s["code"] == code]
        for s in removed:
            sell_signals.remove(s)


# ═══════════════════════════════════════════════════════════════════
# 七、统一入口
# ═══════════════════════════════════════════════════════════════════

def run_volume_price_engine(theme: str, date: str = None) -> dict:
    """运行量价信号引擎并返回结果"""
    print(f"[VP Engine] ======== 运行量价信号引擎: {theme} ========")
    result = generate_volume_price_signals(theme, date)
    return result


if __name__ == "__main__":
    result = run_volume_price_engine("AI")
    print(f"\n汇总: 买入 {len(result['buy'])} 个, 卖出 {len(result['sell'])} 个, 风险 {len(result['risk'])} 个")
    for cat, signals in result.items():
        if signals:
            print(f"\n--- {cat} ---")
            for s in signals[:5]:
                print(f"  {s['name']}({s['code']}): {s['content']}")
