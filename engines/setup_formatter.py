"""Setup Formatter — 决策助手卡片。

每张卡片回答三个问题：
1. 我今天应该关注它吗？（Alpha判断）
2. 为什么是它？（选择理由）
3. 我应该怎么做？（行动计划）
"""
from theme_alpha.engines.trade_setup import TradeSetup


# ── 板块层级映射 ──────────────────────────────────
_SECTOR_HIERARCHY = {
    "机器人电机": "电力设备 - 电机Ⅱ - 机器人电机",
    "机器人减速器": "机械设备 - 通用设备 - 机器人减速器",
    "机器人": "机械设备 - 自动化设备 - 机器人",
    "液冷/热管理": "机械设备 - 通用设备 - 液冷/热管理",
    "AI芯片": "电子 - 半导体 - AI芯片",
    "半导体设备": "电子 - 半导体 - 半导体设备",
    "半导体封测": "电子 - 半导体 - 封装测试",
    "半导体材料": "电子 - 半导体 - 半导体材料",
    "存储芯片": "电子 - 半导体 - 存储芯片",
    "模拟芯片": "电子 - 半导体 - 模拟芯片",
    "CPO/光模块": "通信 - 通信设备 - 光模块",
    "PCB/封装基板": "电子 - 元件 - PCB",
    "MLCC/被动元件": "电子 - 元件 - MLCC",
    "覆铜板": "电子 - 元件 - 覆铜板",
    "AI应用": "计算机 - 软件开发 - AI应用",
    "AI服务器": "计算机 - 计算机设备 - AI服务器",
    "AI算力": "计算机 - 计算机设备 - AI算力",
    "工业自动化": "机械设备 - 自动化设备 - 工业自动化",
    "消费电子": "电子 - 消费电子 - 消费电子",
    "稀土永磁": "有色金属 - 磁性材料 - 稀土永磁",
    "光伏": "电力设备 - 光伏设备 - 光伏",
    "商业航天": "国防军工 - 航天装备 - 商业航天",
    "军工": "国防军工 - 军工电子 - 军工",
    "通信设备": "通信 - 通信设备 - 通信设备",
    "新能源": "电力设备 - 新能源 - 新能源",
    "电力": "公用事业 - 电力 - 电力",
    "煤炭": "煤炭 - 煤炭开采 - 煤炭",
    "化工": "基础化工 - 化学制品 - 化工",
    "工业软件": "计算机 - 软件开发 - 工业软件",
    "激光设备": "机械设备 - 自动化设备 - 激光设备",
    "数控机床": "机械设备 - 通用设备 - 数控机床",
    "安防": "计算机 - 计算机设备 - 安防",
}


def _sector_full(sector: str) -> str:
    return _SECTOR_HIERARCHY.get(sector, sector)


def _dist_label(cp: float, support: float) -> tuple[str, float, str]:
    """距离分级。返回（判断、距离百分比、说明）。"""
    if not support or support <= 0:
        return ("可以观察", 0, "")
    dist = (cp - support) / support * 100
    if dist < -3:
        return ("暂不建议参与", dist, "已跌破支撑位，等待企稳")
    elif dist <= 3:
        return ("值得关注", dist, "紧贴关键位，处于最佳介入窗口")
    elif dist <= 7:
        return ("可以观察", dist, "距关键位较近，回调风险可控")
    elif dist <= 15:
        return ("可以观察", dist, "已有一定缓冲，更适合等待回踩")
    else:
        return ("暂不建议参与", dist, "已远离关键位，不建议当前价位介入")


def _spot_reason(setup: TradeSetup, judgment: str, dist: float, trigger: str) -> str:
    """为什么今天推它——回答为什么此刻值得行动。"""
    if setup.setup_type == "突破":
        if judgment == "值得关注":
            return f"刚刚突破关键位{dist:.0f}%，放量确认，处于趋势启动初期。"
        elif judgment == "可以观察" and "放量" in trigger:
            return f"放量站上关键位，趋势延续中。距关键位{dist:.0f}%，短期有回调风险但不改变趋势。"
        else:
            return f"已确认突破关键位，趋势方向明确。"
    elif setup.setup_type == "低吸":
        if judgment == "值得关注":
            return f"缩量回踩到关键位附近，抛压释放充分，反弹概率较高。"
        elif judgment == "可以观察":
            return f"关键位上方企稳，回调空间有限。距支撑{dist:.0f}%，入场位置较为安全。"
        else:
            return f"已从支撑位反弹，趋势转为向上。"
    return ""


def _selection_reason(setup: TradeSetup, judgment: str, dist: float) -> str:
    """为什么Alpha选择了它——解释候选筛选逻辑。"""
    parts = ["多只候选满足初筛条件，这只最终胜出："]
    criteria = []
    if judgment in ("值得关注", "可以观察"):
        criteria.append(f"距关键位最近（{dist:.0f}%）")
    edge = getattr(setup, 'relative_edge', '') or ''
    if '量比板块第一' in edge:
        criteria.append("量比板块最高")
    elif '领涨' in edge:
        criteria.append("涨幅领先板块")
    return "".join(parts) + "、".join(criteria)


def _stop_level(setup: TradeSetup) -> str:
    """止损位说明。"""
    sl = setup.stop_loss_price
    support = setup.entry_price_low or sl
    if sl and support and sl < support:
        pct = round((1 - sl / support) * 100)
        return f"{sl:.0f}（关键位下方{pct}%，跌破视为突破失败）"
    elif sl:
        return f"{sl:.0f}（跌破视为信号失效）"
    return ""


# ── 公开函数 ──────────────────────────────────────

def format_setup_message(setup: TradeSetup) -> str:
    icon = {"低吸": "🟢", "突破": "🔴", "龙回头": "🟡"}.get(setup.setup_type, "⚪")
    return f"{icon} {setup.name} {setup.setup_type} | {setup.trigger_reason}"


def format_setup_message_minimal(setup: TradeSetup) -> str:
    icon = {"低吸": "🟢", "突破": "🔴", "龙回头": "🟡"}.get(setup.setup_type, "⚪")
    lo = f"{setup.entry_price_low:.0f}" if setup.entry_price_low else "?"
    sl = f"{setup.stop_loss_price:.0f}" if setup.stop_loss_price else "?"
    return f"{icon} {setup.name} | 现价{setup.current_price:.0f} | 关键位{lo} | 放弃位{sl}"


def format_setup_message_card(setup: TradeSetup) -> str:
    """决策助手卡片。"""

    icon = {"低吸": "🟢", "突破": "🔴", "龙回头": "🟡"}.get(setup.setup_type, "⚪")
    cp = setup.current_price
    support = setup.entry_price_low or setup.stop_loss_price
    sl = setup.stop_loss_price
    sector_full = _sector_full(setup.sector or "未知")
    trigger = setup.trigger_reason

    judgment, dist, dist_note = _dist_label(cp, support)
    spot = _spot_reason(setup, judgment, dist, trigger)
    selection = _selection_reason(setup, judgment, dist)

    # 操作建议
    action = ""
    if setup.setup_type == "突破":
        if dist < 3:
            action = f"距关键位仅{dist:.0f}%，处于最佳介入窗口。可小仓参与，跌破关键位即离场。"
        elif dist <= 7:
            action = f"现价已高于关键位{dist:.0f}%。可小仓参与，回踩到关键位附近可加仓。"
        elif dist <= 15:
            action = f"现价高于关键位{dist:.0f}%。不建议追入，等待回踩到关键位附近再做判断。"
        else:
            action = f"已远离关键位{dist:.0f}%。不建议当前价位介入，仅作观察。"
    elif setup.setup_type == "低吸":
        if dist < 3:
            action = f"紧贴支撑位{dist:.0f}%，入场性价比最高。可分批关注。"
        elif dist <= 7:
            action = f"支撑位上方企稳，回调风险可控。可关注，回踩支撑位确认后再介入。"
        else:
            action = f"已从支撑位反弹{dist:.0f}%。不建议追入，等待下一次回踩。"
    else:
        action = "根据自身风险偏好判断。"

    # 风险
    risk = ""
    if sl and sl < cp:
        sl_dist = (cp / sl - 1) * 100
        risk = f"如果跌回{sl:.0f}下方（距现价{sl_dist:.0f}%），本次信号失效，不再关注。"

    # 关键价位行
    key_levels = f"突破：{support:.0f}（前压力位）" if setup.setup_type == "突破" else f"支撑：{support:.0f}（前支撑位）"
    key_levels += f"\n失效：{_stop_level(setup)}"

    msg = f"━━━━━━━━━━━━━━\n"
    msg += f"{icon} {setup.name}\n"
    msg += f"现价{cp:.0f} · {sector_full}\n\n"
    msg += f"【Alpha判断】\n{judgment}\n\n"
    msg += f"【为什么今天推它】\n{spot}\n\n"
    msg += f"【现在应该怎么做】\n{action}\n\n"
    msg += f"【为什么Alpha选择了它】\n{selection}\n\n"
    msg += f"【关键价位】\n{key_levels}\n\n"
    msg += f"【风险】\n{risk}\n"
    msg += f"━━━━━━━━━━━━━━"

    return msg
