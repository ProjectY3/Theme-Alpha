"""Execution Engine — 交易执行评分

评估候选股票当前是否适合执行，输出 READY/CONFIRM/WAIT/AVOID 四类建议。
基于简单技术指标和规则引擎，不做复杂模型。
"""
from datetime import datetime
import pandas as pd
import numpy as np

from theme_alpha.config import load_execution_config, load_theme_config
from theme_alpha.database.db import (
    init_db, query_theme_stocks_daily, query_stock_scores,
    save_execution_signals
)


def _calculate_ma(df: pd.DataFrame, period: int) -> pd.Series:
    """计算移动平均"""
    return df['close'].rolling(window=period, min_periods=1).mean()


def _calculate_technical_indicators(stock_data: pd.DataFrame, cfg: dict) -> dict:
    """计算单只股票的技术指标

    Args:
        stock_data: 单只股票的历史行情，按日期升序
        cfg: execution 配置

    Returns:
        技术指标字典
    """
    if len(stock_data) < cfg['technical']['min_days']:
        return {'insufficient_data': True}

    # 最新数据
    latest = stock_data.iloc[-1]

    # 移动平均
    ma5 = _calculate_ma(stock_data, 5).iloc[-1] if len(stock_data) >= 5 else None
    ma10 = _calculate_ma(stock_data, 10).iloc[-1] if len(stock_data) >= 10 else None
    ma20 = _calculate_ma(stock_data, 20).iloc[-1] if len(stock_data) >= 20 else None
    ma60 = _calculate_ma(stock_data, 60).iloc[-1] if len(stock_data) >= 60 else None

    # 成交额比率
    amount_window = min(cfg['technical']['amount_window'], len(stock_data))
    avg_amount = stock_data['amount'].tail(amount_window).mean()
    amount_ratio = latest['amount'] / avg_amount if avg_amount > 0 else 1.0

    # MA20 偏离度
    ma20_deviation = ((latest['close'] - ma20) / ma20) if ma20 else 0

    # N日涨跌幅
    gain_5d = ((latest['close'] - stock_data.iloc[-6]['close']) / stock_data.iloc[-6]['close']) if len(stock_data) >= 6 else 0
    gain_20d = ((latest['close'] - stock_data.iloc[-21]['close']) / stock_data.iloc[-21]['close']) if len(stock_data) >= 21 else 0

    # 近20日最高收盘价位置
    high_window = min(cfg['technical']['high_window'], len(stock_data))
    high20 = stock_data['close'].tail(high_window).max()
    high20_position = latest['close'] / high20 if high20 > 0 else 1.0

    confidence = 'normal' if len(stock_data) >= 20 else 'low'

    return {
        'close': latest['close'],
        'ma5': ma5,
        'ma10': ma10,
        'ma20': ma20,
        'ma60': ma60,
        'amount_ratio': amount_ratio,
        'ma20_deviation': ma20_deviation,
        'gain_5d': gain_5d,
        'gain_20d': gain_20d,
        'high20_position': high20_position,
        'confidence': confidence,
        'insufficient_data': False
    }


def _calculate_execution_score(indicators: dict, cfg: dict) -> dict:
    """计算执行评分

    Returns:
        包含各项分数的字典
    """
    weights = cfg['weights']
    trend_bonuses = cfg['trend_bonuses']
    position_bonuses = cfg['position_bonuses']
    risk_penalties = cfg['risk_penalties']
    volume_buckets = cfg['volume_buckets']

    # Trend Score (0-100)
    trend_score = 50.0
    close = indicators['close']
    ma5, ma10, ma20, ma60 = indicators['ma5'], indicators['ma10'], indicators['ma20'], indicators['ma60']

    if close and ma5 and close > ma5:
        trend_score += trend_bonuses['close_above_ma5']
    if ma5 and ma10 and ma5 > ma10:
        trend_score += trend_bonuses['ma5_above_ma10']
    if close and ma10 and close > ma10:
        trend_score += trend_bonuses['close_above_ma10']
    if close and ma20 and close > ma20:
        trend_score += trend_bonuses['close_above_ma20']
    if close and ma60 and close > ma60:
        trend_score += trend_bonuses['close_above_ma60']

    # Volume Score (0-100)
    amount_ratio = indicators['amount_ratio']
    volume_score = 20  # 默认最低分
    for bucket in volume_buckets:
        if amount_ratio >= bucket['min']:
            volume_score = bucket['score']
            break

    # Position Score (0-100)
    ma20_dev = abs(indicators['ma20_deviation'])
    gain_5d = indicators['gain_5d']

    position_score = 50.0
    if 0 <= gain_5d <= 0.15:
        position_score += position_bonuses['gain_5d_optimal']
    elif gain_5d < 0:
        position_score += position_bonuses['gain_5d_negative']

    if ma20_dev < position_bonuses['ma20_dev_tight_threshold']:
        position_score += position_bonuses['ma20_dev_tight']
    elif ma20_dev < position_bonuses['ma20_dev_ok_threshold']:
        position_score += position_bonuses['ma20_dev_ok']

    # Risk Score (0-100, 风险越高分数越低)
    risk_score = 100.0

    if gain_5d > 0.25:
        risk_score -= risk_penalties['gain_5d_overheat_major']
    elif gain_5d > risk_penalties['gain_5d_overheat_minor_threshold']:
        risk_score -= risk_penalties['gain_5d_overheat_minor']

    if indicators['gain_20d'] > 0.60:
        risk_score -= risk_penalties['gain_20d_overheat']

    if ma20_dev > 0.30:
        risk_score -= risk_penalties['ma20_deviation_extreme']
    elif ma20_dev > risk_penalties['ma20_deviation_high_threshold']:
        risk_score -= risk_penalties['ma20_deviation_high']

    if gain_5d < -0.15:
        risk_score -= risk_penalties['loss_5d']

    if close and ma60 and close < ma60:
        risk_score -= risk_penalties['below_ma60']

    risk_score = max(0, risk_score)

    # 加权总分
    execution_score = (
        trend_score * weights['trend'] +
        volume_score * weights['volume'] +
        position_score * weights['position'] +
        risk_score * weights['risk']
    )

    return {
        'execution_score': round(execution_score, 2),
        'trend_score': round(trend_score, 2),
        'volume_score': round(volume_score, 2),
        'position_score': round(position_score, 2),
        'risk_score': round(risk_score, 2)
    }


def _determine_action(indicators: dict, scores: dict, cfg: dict) -> tuple[str, str]:
    """判断执行动作

    Returns:
        (action, reason)
    """
    rules = cfg['rules']
    thresholds = cfg['thresholds']

    close = indicators['close']
    ma5, ma10, ma20, ma60 = indicators['ma5'], indicators['ma10'], indicators['ma20'], indicators['ma60']
    amount_ratio = indicators['amount_ratio']
    gain_5d = indicators['gain_5d']
    gain_20d = indicators['gain_20d']
    ma20_dev = indicators['ma20_deviation']
    exec_score = scores['execution_score']

    # AVOID 优先级最高
    avoid_rules = rules['avoid']

    if close and ma60 and close < ma60:
        return 'AVOID', '跌破MA60'

    if gain_5d > avoid_rules['gain_5d_overheat']:
        return 'AVOID', f'5日涨幅过热({gain_5d:.1%})'

    if gain_20d > avoid_rules['gain_20d_overheat'] and amount_ratio > avoid_rules['gain_20d_amount_ratio']:
        return 'AVOID', f'20日涨幅过热({gain_20d:.1%})且放量'

    if abs(ma20_dev) > avoid_rules['ma20_deviation_max']:
        return 'AVOID', f'偏离MA20过大({ma20_dev:.1%})'

    if gain_5d < avoid_rules['loss_5d_threshold']:
        return 'AVOID', f'5日大跌({gain_5d:.1%})'

    # READY
    ready_rules = rules['ready']
    if (exec_score >= thresholds['ready_score'] and
        close and ma5 and ma10 and ma20 and
        close > ma5 and ma5 > ma10 and close > ma20 and
        amount_ratio >= ready_rules['amount_ratio_min'] and
        ready_rules['gain_5d_min'] <= gain_5d <= ready_rules['gain_5d_max'] and
        abs(ma20_dev) <= ready_rules['ma20_deviation_max']):
        return 'READY', '趋势+量能+位置均确认'

    # CONFIRM
    confirm_rules = rules['confirm']
    if exec_score >= thresholds['confirm_score']:
        if close and ma20 and close > ma20:
            if amount_ratio < confirm_rules['amount_ratio_confirm']:
                return 'CONFIRM', '趋势向上但量能待确认'
            elif gain_5d > ready_rules['gain_5d_max']:
                return 'CONFIRM', '涨幅偏高需次日确认'
            else:
                return 'CONFIRM', '方向不错待进一步确认'
        else:
            return 'CONFIRM', '综合分数尚可待确认'

    # WAIT
    if exec_score >= thresholds['wait_score']:
        if close and ma20 and close < ma20:
            return 'WAIT', '未站上MA20'
        elif amount_ratio < 0.8:
            return 'WAIT', '量能不足'
        elif ma5 and ma10 and ma5 < ma10:
            return 'WAIT', '短期趋势偏弱'
        else:
            return 'WAIT', '等待更好位置'

    # 默认 AVOID
    return 'AVOID', f'综合评分过低({exec_score:.1f})'


def calculate_execution_signals(theme: str, date: str = None) -> tuple[pd.DataFrame, str]:
    """计算执行信号

    Args:
        theme: 主题名
        date: 指定日期，None = 最新交易日

    Returns:
        (DataFrame, actual_date)
    """
    cfg = load_execution_config()
    theme_cfg = load_theme_config(theme)

    all_codes = [s['code'] for s in theme_cfg['stocks']]

    # 查询历史行情（至少需要60天计算MA60）
    daily_df = query_theme_stocks_daily(all_codes)
    if daily_df.empty:
        return pd.DataFrame(), None

    # 取最新交易日
    if date is None:
        date = daily_df['date'].max()

    # 可选：筛选高分候选
    min_score = cfg.get('min_final_score', 60)
    candidate_limit = cfg.get('candidate_limit', 30)

    try:
        scores_df = query_stock_scores(theme, date)
        if not scores_df.empty:
            candidates = scores_df[scores_df['final_score'] >= min_score].nlargest(candidate_limit, 'final_score')
            candidate_codes = candidates['code'].tolist()
        else:
            candidate_codes = all_codes
    except Exception as e:
        print(f"[Execution] 读取 stock_scores 失败，回退全股票池: {e}")
        candidate_codes = all_codes

    # 计算每只候选股票的执行信号
    rows = []
    for code in candidate_codes:
        stock_data = daily_df[daily_df['code'] == code].sort_values('date')
        if stock_data.empty:
            continue

        # 只取到目标日期
        stock_data = stock_data[stock_data['date'] <= date]
        if stock_data.empty:
            continue

        # 检查最新行情日期是否等于目标日期
        latest_date = stock_data.iloc[-1]['date']
        if latest_date != date:
            name = stock_data.iloc[-1]['name']
            rows.append({
                'code': code,
                'name': name,
                'action': 'WAIT',
                'execution_score': 0,
                'reason': f'目标日期无行情，最近行情日为 {latest_date}',
                'confidence': 'low',
                **{k: None for k in ['trend_score', 'volume_score', 'position_score', 'risk_score',
                                      'close', 'ma5', 'ma10', 'ma20', 'ma60', 'amount_ratio',
                                      'ma20_deviation', 'gain_5d', 'gain_20d']}
            })
            continue

        name = stock_data.iloc[-1]['name']

        # 计算技术指标
        indicators = _calculate_technical_indicators(stock_data, cfg)

        if indicators.get('insufficient_data'):
            rows.append({
                'code': code,
                'name': name,
                'action': 'WAIT',
                'execution_score': 0,
                'reason': '数据不足',
                'confidence': 'low',
                **{k: None for k in ['trend_score', 'volume_score', 'position_score', 'risk_score',
                                      'close', 'ma5', 'ma10', 'ma20', 'ma60', 'amount_ratio',
                                      'ma20_deviation', 'gain_5d', 'gain_20d']}
            })
            continue

        # 计算评分
        scores = _calculate_execution_score(indicators, cfg)

        # 判断动作
        action, reason = _determine_action(indicators, scores, cfg)

        rows.append({
            'code': code,
            'name': name,
            'action': action,
            'reason': reason,
            'confidence': indicators['confidence'],
            **scores,
            **{k: indicators[k] for k in ['close', 'ma5', 'ma10', 'ma20', 'ma60',
                                           'amount_ratio', 'ma20_deviation', 'gain_5d', 'gain_20d']}
        })

    if not rows:
        return pd.DataFrame(), date

    df = pd.DataFrame(rows)
    df = df.sort_values('execution_score', ascending=False).reset_index(drop=True)

    return df, date


def build_and_save_execution_signals(theme: str, date: str = None) -> pd.DataFrame:
    """计算并持久化执行信号"""
    init_db()

    df, actual_date = calculate_execution_signals(theme, date)
    if df.empty:
        print(f"[Execution] {theme} 无执行信号可计算")
        return df

    save_execution_signals(theme, actual_date, df)

    print(f"[Execution] {theme} 保存 {len(df)} 只股票的执行信号 ({actual_date})")

    # 按 action 分组统计
    action_counts = df['action'].value_counts()
    for action in ['READY', 'CONFIRM', 'WAIT', 'AVOID']:
        count = action_counts.get(action, 0)
        if count > 0:
            subset = df[df['action'] == action].head(3)
            print(f"  {action}: {count}只")
            for _, row in subset.iterrows():
                print(f"    {row['name']}({row['code']}): score={row['execution_score']:.1f} - {row['reason']}")

    return df


if __name__ == "__main__":
    import sys
    theme = sys.argv[1] if len(sys.argv) > 1 else "AI"
    build_and_save_execution_signals(theme)
