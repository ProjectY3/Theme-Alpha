"""Setup Formatter — 投研服务语气卡片。

用户端 Setup 名称：突破放量→强势确认，突破平量→趋势确认，低吸→回踩确认。
"""
from theme_alpha.engines.trade_setup import TradeSetup
from theme_alpha.engines.trading_calendar import display_setup_type


_SECTOR_HIERARCHY = {
    "机器人电机": "电力设备 · 电机 · 机器人电机",
    "机器人减速器": "机械设备 · 通用设备 · 机器人减速器",
    "机器人": "机械设备 · 自动化设备 · 机器人",
    "液冷/热管理": "机械设备 · 通用设备 · 液冷/热管理",
    "AI芯片": "电子 · 半导体 · AI芯片",
    "半导体设备": "电子 · 半导体 · 半导体设备",
    "半导体封测": "电子 · 半导体 · 封装测试",
    "半导体材料": "电子 · 半导体 · 半导体材料",
    "存储芯片": "电子 · 半导体 · 存储芯片",
    "模拟芯片": "电子 · 半导体 · 模拟芯片",
    "CPO/光模块": "通信 · 通信设备 · 光模块",
    "PCB/封装基板": "电子 · 元件 · PCB",
    "MLCC/被动元件": "电子 · 元件 · MLCC",
    "覆铜板": "电子 · 元件 · 覆铜板",
    "AI应用": "计算机 · 软件开发 · AI应用",
    "AI服务器": "计算机 · 计算机设备 · AI服务器",
    "AI算力": "计算机 · 计算机设备 · AI算力",
    "工业自动化": "机械设备 · 自动化设备 · 工业自动化",
    "消费电子": "电子 · 消费电子 · 消费电子",
    "稀土永磁": "有色金属 · 磁性材料 · 稀土永磁",
    "光伏": "电力设备 · 光伏设备 · 光伏",
    "商业航天": "国防军工 · 航天装备 · 商业航天",
    "军工": "国防军工 · 军工电子 · 军工",
    "通信设备": "通信 · 通信设备 · 通信设备",
    "新能源": "电力设备 · 新能源 · 新能源",
    "电力": "公用事业 · 电力 · 电力",
    "煤炭": "煤炭 · 煤炭开采 · 煤炭",
    "化工": "基础化工 · 化学制品 · 化工",
    "工业软件": "计算机 · 软件开发 · 工业软件",
    "激光设备": "机械设备 · 自动化设备 · 激光设备",
    "数控机床": "机械设备 · 通用设备 · 数控机床",
    "安防": "计算机 · 计算机设备 · 安防",
}


def _sector_full(sector: str) -> str: return _SECTOR_HIERARCHY.get(sector, sector)


def _dist_label(cp: float, support: float) -> tuple[str, float, str]:
    if not support or support <= 0: return ("值得关注", 0, "")
    dist = (cp - support) / support * 100
    if dist < -3: return ("暂不建议参与", dist, "已跌破参考位置，等待企稳")
    elif dist <= 3: return ("值得关注", dist, "紧贴关键位置，处于较好的观察窗口")
    elif dist <= 7: return ("等待更好位置", dist, "距关键位置较近，回调风险可控")
    elif dist <= 15: return ("等待更好位置", dist, "已有一定涨幅，更适合等待回踩确认")
    else: return ("暂不建议参与", dist, "已远离参考位置，当前位置不追")


def _why_remind(setup: TradeSetup, judgment: str, dist: float) -> str:
    """为什么提醒 — 一句话说清楚今天的独特性。"""
    if setup.setup_type == "突破":
        if judgment == "值得关注":
            return f"放量站上关键位置仅{dist:.0f}%，处于趋势启动初期。"
        else:
            rel = getattr(setup, 'relative_edge', '') or ''
            if '量比板块第一' in rel:
                return f"今天在板块中量能最突出，说明资金关注度集中在这只标的上。"
            elif '领涨' in rel:
                return f"今天同板块涨幅领先，成交量也高于板块平均。"
            return f"已确认站上关键位置，趋势方向明确。"
    elif setup.setup_type == "低吸":
        if judgment == "值得关注":
            return f"缩量回到关键位置附近，抛压释放充分，反弹概率较高。"
        return f"在关键位置上方企稳，回调空间有限。"
    return ""


def _now_what(setup: TradeSetup, dist: float) -> str:
    """现在怎么处理 — 明确的操作指引。"""
    if setup.setup_type == "突破":
        if dist < 3: return f"当前位置可关注，小仓试探。如果跌破关键位置则离场。"
        elif dist <= 7: return f"可小仓关注。如果回踩到关键位置附近并企稳，可加仓。"
        elif dist <= 15: return f"等回踩到关键位置附近再做判断，当前不追。"
        else: return f"已脱离合理介入区间，仅观察不参与。"
    elif setup.setup_type == "低吸":
        if dist < 3: return f"紧贴支撑位，可分批关注。"
        elif dist <= 7: return f"支撑位上方企稳，回踩确认后可介入。"
        else: return f"已从支撑位反弹，等下一次回踩再判断。"
    return ""


def _risk_line(setup: TradeSetup) -> str:
    sl = setup.stop_loss_price
    support = setup.entry_price_low or sl
    if sl and support and sl < support:
        pct = round((1 - sl / support) * 100)
        return f"如果跌破{sl:.0f}（关键位置下方{pct}%），本次逻辑失效，不再跟踪。"
    elif sl:
        return f"如果跌破{sl:.0f}，信号失效。"
    return ""


def _key_levels(setup: TradeSetup) -> str:
    support = setup.entry_price_low or setup.stop_loss_price
    sl = setup.stop_loss_price
    parts = []
    if support:
        label = "突破位置" if setup.setup_type == "突破" else "支撑位置"
        parts.append(f"{label} {support:.0f}")
    if sl and sl != support: parts.append(f"失效 {sl:.0f}")
    return "  ".join(parts)


# ── 公开函数 ──────────────────────────────────────

def format_setup_message(setup: TradeSetup) -> str:
    return f"{setup.name} | {display_setup_type(setup.setup_type, setup.trigger_reason)} | {setup.trigger_reason}"


def format_setup_message_minimal(setup: TradeSetup) -> str:
    lo = f"{setup.entry_price_low:.0f}" if setup.entry_price_low else "?"
    sl = f"{setup.stop_loss_price:.0f}" if setup.stop_loss_price else "?"
    return f"{setup.name} | 现价{setup.current_price:.0f} | 关键位{lo} | 放弃位{sl}"


def format_setup_message_card(setup: TradeSetup) -> str:
    cp = setup.current_price
    support = setup.entry_price_low or setup.stop_loss_price
    sector_full = _sector_full(setup.sector or "未知")
    stype_user = display_setup_type(setup.setup_type, setup.trigger_reason)
    judgment, dist, dist_note = _dist_label(cp, support)

    why = _why_remind(setup, judgment, dist)
    what = _now_what(setup, dist)
    risk = _risk_line(setup)
    levels = _key_levels(setup)

    msg = f"{setup.name} | {stype_user}\n"
    msg += f"当前判断：{judgment}\n\n"

    if judgment == "值得关注":
        msg += f"为什么提醒\n{why}\n\n"
        msg += f"现在怎么处理\n{what}\n\n"
    elif judgment == "等待更好位置":
        msg += f"为什么提醒\n{why}\n\n"
        msg += f"现在怎么处理\n{what}\n\n"
    else:
        # 暂不建议参与 — 不推送给用户（Actionable Filter 拦截）
        msg += f"为什么提醒\n{why}\n\n"
        msg += f"现在怎么处理\n{what}\n\n"

    if levels:
        msg += f"关键位置\n{levels}\n\n"
    if risk:
        msg += f"风险\n{risk}"

    return msg


def should_push_setup(setup: TradeSetup) -> bool:
    """是否应该推送给用户。暂不建议参与的信号不推送。"""
    cp = setup.current_price
    support = setup.entry_price_low or setup.stop_loss_price
    judgment, _, _ = _dist_label(cp, support)
    return judgment != "暂不建议参与"
