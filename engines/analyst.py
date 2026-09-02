"""Analyst Report Engine — AI 执行简报生成

基于系统数据生成专业分析师风格的执行简报，并推送到飞书。
核心原则：准确性来自数据和规则，不来自 LLM 自由发挥。
"""
import os
from datetime import datetime
from pathlib import Path
from typing import Optional
import pandas as pd

from theme_alpha.config import load_analyst_config, BASE_DIR, REPORTS_DIR
from theme_alpha.database.db import (
    query_label_strength, query_execution_signals,
    query_stock_scores, get_latest_market_status, get_connection
)
from theme_alpha.engines.rotation import build_rotation_summary


def collect_analyst_data_pack(theme: str, date: str = None) -> dict:
    """收集分析师报告数据包

    Args:
        theme: 主题名
        date: 日期，None = 最新

    Returns:
        Analyst Data Pack 字典
    """
    cfg = load_analyst_config()
    limits = cfg['data_pack']

    # 如果未指定日期，查询最新日期
    if date is None:
        conn = get_connection()
        cursor = conn.execute(
            "SELECT MAX(date) FROM execution_signals WHERE theme = ?", (theme,)
        )
        row = cursor.fetchone()
        date = row[0] if row and row[0] else None
        conn.close()

        if not date:
            return {'error': '暂无数据，请先运行主流程', 'date': None, 'theme': theme}

    # 市场状态（优先按报告日期读取）
    market_status = None
    if date:
        try:
            conn = get_connection()
            query = "SELECT * FROM market_status WHERE date = ?"
            df = pd.read_sql_query(query, conn, params=[date])
            conn.close()
            if not df.empty:
                market_status = df.iloc[0].to_dict()
        except Exception as e:
            print(f"[Analyst] 按日期读取 market_status 失败: {e}")

    # Fallback 到最新市场状态
    if not market_status:
        market_status = get_latest_market_status()

    # Top Labels
    labels_df = query_label_strength(theme, date, limit=limits['top_labels_limit'])
    top_labels = labels_df.to_dict('records') if not labels_df.empty else []

    # Execution Signals 分类
    ready_df = query_execution_signals(theme, date, action='READY', limit=limits['ready_limit'])
    confirm_df = query_execution_signals(theme, date, action='CONFIRM', limit=limits['confirm_limit'])
    wait_df = query_execution_signals(theme, date, action='WAIT', limit=limits['wait_limit'])
    avoid_df = query_execution_signals(theme, date, action='AVOID', limit=limits['avoid_limit'])

    ready_stocks = ready_df.to_dict('records') if not ready_df.empty else []
    confirm_stocks = confirm_df.to_dict('records') if not confirm_df.empty else []
    wait_stocks = wait_df.to_dict('records') if not wait_df.empty else []
    avoid_stocks = avoid_df.to_dict('records') if not avoid_df.empty else []

    # Top Scores
    scores_df = query_stock_scores(theme, date)
    if not scores_df.empty:
        scores_df = scores_df.nlargest(limits['top_scores_limit'], 'final_score')
    top_scores = scores_df.to_dict('records') if not scores_df.empty else []

    # Risk Notes（从 AVOID 和 signals 表提取风险信号）
    risk_notes = []
    for stock in avoid_stocks:
        risk_notes.append({
            'code': stock['code'],
            'name': stock['name'],
            'reason': stock['reason'],
            'score': stock['execution_score']
        })

    # 查询 risk 信号（按 theme 过滤）
    try:
        conn = get_connection()
        query = """
            SELECT code, name, content
            FROM signals
            WHERE signal_type = 'risk' AND date = ?
            AND (theme = ? OR theme IS NULL OR theme = '')
            ORDER BY created_at DESC LIMIT 5
        """
        risk_signals_df = pd.read_sql_query(query, conn, params=[date, theme])
        conn.close()

        for _, row in risk_signals_df.iterrows():
            risk_notes.append({
                'code': row['code'],
                'name': row['name'],
                'reason': row['content']
            })
    except Exception as e:
        print(f"[Analyst] 读取 risk signals 失败: {e}")

    # 主题强度
    theme_strength = None
    try:
        conn = get_connection()
        query = "SELECT * FROM theme_strength WHERE theme = ? AND date = ?"
        df = pd.read_sql_query(query, conn, params=[theme, date])
        conn.close()
        if not df.empty:
            theme_strength = df.iloc[0].to_dict()
    except Exception as e:
        print(f"[Analyst] 读取 theme_strength 失败: {e}")

    # Phase D: Market Flow / Rotation
    rotation_summary = None
    try:
        rotation_summary = build_rotation_summary(theme, date)
    except Exception as e:
        print(f"[Analyst] 构建 rotation_summary 失败: {e}")

    return {
        'date': date,
        'theme': theme,
        'market_status': market_status,
        'theme_strength': theme_strength,
        'top_labels': top_labels,
        'ready_stocks': ready_stocks,
        'confirm_stocks': confirm_stocks,
        'wait_stocks': wait_stocks,
        'avoid_stocks': avoid_stocks,
        'top_scores': top_scores,
        'risk_notes': risk_notes,
        'rotation': rotation_summary  # Phase D
    }


def validate_report_constraints(report: str, data_pack: dict, cfg: dict) -> None:
    """校验报告约束条件

    Args:
        report: 生成的报告文本
        data_pack: Analyst Data Pack
        cfg: analyst 配置

    Raises:
        ValueError: 如果违反约束
    """
    constraints = cfg.get('constraints', {})

    # 1. 检查禁用词
    forbidden_words = constraints.get('forbidden_words', [])
    for word in forbidden_words:
        if word in report:
            print(f"[Analyst] ⚠️  报告包含禁用词: {word}")
            # 不抛出异常，只警告

    # 2. 检查报告中的股票必须来自 data_pack
    all_stock_names = set()
    for key in ['ready_stocks', 'confirm_stocks', 'wait_stocks', 'avoid_stocks']:
        for stock in data_pack.get(key, []):
            all_stock_names.add(stock.get('name', ''))

    # 简单检查：报告中不应该出现常见的非 data_pack 股票
    common_stocks = ['贵州茅台', '宁德时代', '比亚迪', '隆基绿能', '药明康德']
    for stock in common_stocks:
        if stock in report and stock not in all_stock_names:
            raise ValueError(f"报告包含未输入的股票: {stock}")

    # 3. 检查 READY/CONFIRM/AVOID 股票必须包含 reason 和 execution_score
    for category in ['ready_stocks', 'confirm_stocks', 'avoid_stocks']:
        for stock in data_pack.get(category, []):
            for field in ['reason', 'execution_score']:
                if field not in stock or stock[field] is None:
                    print(f"[Analyst] ⚠️  {category} 中 {stock.get('name', 'Unknown')} 缺少 {field}")


def generate_report_template(data_pack: dict) -> str:
    """生成模板报告（无 LLM fallback）

    Args:
        data_pack: Analyst Data Pack

    Returns:
        Markdown 格式报告
    """
    if 'error' in data_pack:
        return f"# {data_pack['error']}\n\n主题：{data_pack['theme']}\n日期：{data_pack.get('date', 'N/A')}\n"

    cfg = load_analyst_config()
    date = data_pack['date']
    theme = data_pack['theme']
    market = data_pack.get('market_status') or {}

    lines = []
    lines.append(f"# Theme Alpha AI 执行简报")
    lines.append(f"\n**主题**: {theme}")
    lines.append(f"**日期**: {date}")
    lines.append(f"**市场状态**: {market.get('status', 'N/A')} (强度: {market.get('strength', 0):.1f})")
    lines.append(f"\n---\n")

    # 1. 今日结论
    lines.append("## 1. 今日结论\n")
    ready_count = len(data_pack['ready_stocks'])
    confirm_count = len(data_pack['confirm_stocks'])
    avoid_count = len(data_pack['avoid_stocks'])

    if ready_count > 0:
        lines.append(f"- 当前有 **{ready_count}** 只股票满足执行条件（READY），可关注进场时机")
    if confirm_count > 0:
        lines.append(f"- 有 **{confirm_count}** 只股票待确认（CONFIRM），建议观察后续量能和技术位")
    if avoid_count > 0:
        lines.append(f"- ⚠️ 有 **{avoid_count}** 只股票存在风险（AVOID），短期不适合追高")

    if ready_count == 0 and confirm_count == 0:
        lines.append("- 当前无明确执行机会，建议等待更好位置")

    lines.append("")

    # 2. 市场风格与主线（Phase D）
    lines.append("## 2. 市场风格与主线\n")
    rotation = data_pack.get('rotation')
    if rotation:
        mainline = rotation.get('mainline', {})
        market_style = mainline.get('market_style', {})

        # 市场风格
        style = market_style.get('style', 'neutral')
        large_vs_small = market_style.get('large_vs_small', 'balanced')
        divergence = market_style.get('divergence', 'mixed')

        style_desc = {
            'aggressive': '进攻',
            'defensive': '防守',
            'neutral': '中性'
        }.get(style, style)

        cap_desc = {
            'large_cap': '大票占优',
            'small_cap': '小票活跃',
            'balanced': '大小均衡'
        }.get(large_vs_small, large_vs_small)

        div_desc = {
            'concentrated': '分化严重',
            'broad': '普涨',
            'mixed': '轮动'
        }.get(divergence, divergence)

        lines.append(f"**今日市场风格**: {style_desc} | {cap_desc} | {div_desc}\n")

        # 主线 labels
        primary_labels = mainline.get('primary_labels', [])
        if primary_labels:
            lines.append("**今日主线**:")
            for label_info in primary_labels:
                label = label_info['label']
                strength = label_info['strength']
                rank_change = label_info.get('rank_change', 0)
                confidence = label_info.get('confidence', 'normal')
                leaders = label_info.get('leader_names', '').split(',')[:3]

                rank_arrow = ""
                if rank_change > 0:
                    rank_arrow = f" ↑{rank_change}"
                elif rank_change < 0:
                    rank_arrow = f" ↓{abs(rank_change)}"

                conf_mark = ""
                if confidence == "low":
                    conf_mark = " (⚠️单股异动)"

                lines.append(f"- **{label}** (强度: {strength:.1f}{rank_arrow}{conf_mark})")
                lines.append(f"  - 龙头: {', '.join(leaders)}")

        # 次强观察方向
        secondary_labels = mainline.get('secondary_labels', [])
        if secondary_labels:
            lines.append("\n**次强观察方向**:")
            for label_info in secondary_labels[:3]:
                lines.append(f"- {label_info['label']} (强度: {label_info['strength']:.1f})")

        # 明显走弱方向
        avoid_labels = mainline.get('avoid_labels', [])
        if avoid_labels:
            lines.append("\n**⚠️ 明显走弱方向**:")
            for label_info in avoid_labels[:3]:
                rank_change = label_info.get('rank_change', 0)
                lines.append(f"- {label_info['label']} (强度: {label_info['strength']:.1f}, 排名变化: {rank_change})")
    else:
        lines.append("暂无 Market Flow 数据\n")

    lines.append("")

    # 3. Label 强度详情（保留原有表格）
    lines.append("## 3. Label 强度详情\n")
    top_labels = data_pack['top_labels']
    if top_labels:
        lines.append("| Label | 强度 | 平均涨幅 | 上涨率 | 龙头股 |")
        lines.append("|-------|------|----------|--------|--------|")
        for label in top_labels[:5]:
            lines.append(
                f"| {label['label']} | "
                f"{label['strength_score']:.1f} | "
                f"{label['avg_change_pct']:.2f}% | "
                f"{label['up_ratio']*100:.0f}% | "
                f"{label['leader_names'][:30]}... |"
            )
    else:
        lines.append("暂无 Label 数据\n")

    lines.append("")

    # 4. READY 观察池
    lines.append("## 4. READY 观察池\n")
    ready = data_pack['ready_stocks']
    if ready:
        lines.append("以下股票趋势+量能+位置均确认，可关注执行时机：\n")
        for stock in ready:
            lines.append(f"### {stock['name']} ({stock['code']})")
            lines.append(f"- **执行评分**: {stock['execution_score']:.1f}")
            lines.append(f"- **理由**: {stock['reason']}")
            close = stock.get('close') or 0
            ma20 = stock.get('ma20') or 0
            amount_ratio = stock.get('amount_ratio') or 0
            gain_5d = stock.get('gain_5d') or 0
            lines.append(f"- **技术位置**: 收盘 {close:.2f}, MA20 {ma20:.2f}")
            lines.append(f"- **量能**: 成交额比 {amount_ratio:.2f}x")
            lines.append(f"- **5日涨幅**: {gain_5d*100:.2f}%")
            lines.append("")
    else:
        lines.append("当前无 READY 股票\n")

    # 5. CONFIRM 观察池
    lines.append("## 5. CONFIRM 观察池\n")
    confirm = data_pack['confirm_stocks']
    if confirm:
        lines.append("以下股票方向不错，但需进一步确认：\n")
        for stock in confirm:
            lines.append(f"### {stock['name']} ({stock['code']})")
            lines.append(f"- **执行评分**: {stock['execution_score']:.1f}")
            lines.append(f"- **待确认**: {stock['reason']}")
            close = stock.get('close') or 0
            ma20_deviation = stock.get('ma20_deviation') or 0
            lines.append(f"- **当前位置**: 收盘 {close:.2f}, 偏离MA20 {ma20_deviation*100:.2f}%")
            lines.append("")
    else:
        lines.append("当前无 CONFIRM 股票\n")

    # 6. WAIT / AVOID 风险列表
    lines.append("## 6. WAIT / AVOID 风险列表\n")
    avoid = data_pack['avoid_stocks']
    if avoid:
        lines.append("⚠️ 以下股票短期不适合追高：\n")
        for stock in avoid[:5]:
            lines.append(f"- **{stock['name']} ({stock['code']})**: {stock['reason']} (评分: {stock['execution_score']:.1f})")
    else:
        lines.append("当前无明显风险股票\n")

    lines.append("")

    # 7. 明日触发条件
    lines.append("## 7. 明日触发条件\n")
    if confirm:
        lines.append("CONFIRM 池股票关注：")
        for stock in confirm[:3]:
            amount_ratio = stock.get('amount_ratio') or 0
            if amount_ratio < 1.2:
                lines.append(f"- {stock['name']}: 若明日放量突破，可转为 READY")
            else:
                lines.append(f"- {stock['name']}: 若明日回调不破支撑，可转为 READY")

    wait = data_pack['wait_stocks']
    if wait:
        lines.append("\nWAIT 池股票关注：")
        for stock in wait[:3]:
            lines.append(f"- {stock['name']}: 若站上 MA20 且量能回升，可转为 CONFIRM")

    if not confirm and not wait:
        lines.append("当前无明确触发条件，继续观察")

    lines.append("")

    # 8. 风险提示
    lines.append("## 8. 风险提示\n")
    lines.append("- 以上建议基于技术面和量能分析，不构成投资建议")
    lines.append("- 市场有风险，投资需谨慎，请结合个人情况决策")
    lines.append("- 追高风险大，建议等待回调或突破确认后再进场")

    risk_notes = data_pack['risk_notes']
    if risk_notes:
        lines.append("\n当前风险点：")
        for note in risk_notes[:5]:
            lines.append(f"- {note['name']}: {note['reason']}")

    lines.append("")
    lines.append("---")
    lines.append(f"\n*报告生成时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}*")

    return "\n".join(lines)


def generate_feishu_card(data_pack: dict, report_path: str = None) -> dict:
    """生成飞书卡片消息

    Args:
        data_pack: Analyst Data Pack
        report_path: 完整报告路径（可选）

    Returns:
        飞书卡片 JSON
    """
    if 'error' in data_pack:
        return {
            "msg_type": "interactive",
            "card": {
                "header": {
                    "title": {"tag": "plain_text", "content": "Theme Alpha AI 执行简报"},
                    "template": "red"
                },
                "elements": [
                    {"tag": "div", "text": {"tag": "plain_text", "content": data_pack['error']}}
                ]
            }
        }

    cfg = load_analyst_config()
    date = data_pack['date']
    theme = data_pack['theme']
    market = data_pack.get('market_status') or {}

    ready_count = len(data_pack['ready_stocks'])
    confirm_count = len(data_pack['confirm_stocks'])
    avoid_count = len(data_pack['avoid_stocks'])

    # 构建卡片元素
    elements = []

    # 今日结论
    conclusion = []
    if ready_count > 0:
        conclusion.append(f"✅ READY: {ready_count}只")
    if confirm_count > 0:
        conclusion.append(f"🔍 CONFIRM: {confirm_count}只")
    if avoid_count > 0:
        conclusion.append(f"⚠️ AVOID: {avoid_count}只")

    elements.append({
        "tag": "div",
        "text": {
            "tag": "lark_md",
            "content": f"**日期**: {date}\n**主题**: {theme}\n**市场**: {market.get('status', 'N/A')}\n\n**今日结论**: {' | '.join(conclusion)}"
        }
    })

    elements.append({"tag": "hr"})

    # Phase D: Market Flow / Rotation summary
    rotation = data_pack.get('rotation') or {}
    mainline = rotation.get('mainline') or {}
    market_style = mainline.get('market_style') or rotation.get('market_style') or {}
    primary_labels = mainline.get('primary_labels') or []
    if market_style or primary_labels:
        style_desc = {
            'aggressive': '\u8fdb\u653b',
            'defensive': '\u9632\u5b88',
            'neutral': '\u4e2d\u6027'
        }.get(market_style.get('style', 'neutral'), market_style.get('style', 'neutral'))
        cap_desc = {
            'large_cap': '\u5927\u7968\u5360\u4f18',
            'small_cap': '\u5c0f\u7968\u6d3b\u8dc3',
            'balanced': '\u5927\u5c0f\u5747\u8861'
        }.get(market_style.get('large_vs_small', 'balanced'), market_style.get('large_vs_small', 'balanced'))
        div_desc = {
            'concentrated': '\u5206\u5316\u660e\u663e',
            'broad': '\u666e\u6da8',
            'mixed': '\u8f6e\u52a8'
        }.get(market_style.get('divergence', 'mixed'), market_style.get('divergence', 'mixed'))

        rotation_text = f"**\u5e02\u573a\u98ce\u683c\u4e0e\u4e3b\u7ebf**:\n{style_desc} | {cap_desc} | {div_desc}\n"
        if primary_labels:
            for label_info in primary_labels[:3]:
                rank_change = label_info.get('rank_change', 0) or 0
                if rank_change > 0:
                    rank_text = f" \u2191{rank_change}"
                elif rank_change < 0:
                    rank_text = f" \u2193{abs(rank_change)}"
                else:
                    rank_text = ""
                confidence_text = " \u4f4e\u53ef\u4fe1" if label_info.get('confidence') == 'low' else ""
                leaders = (label_info.get('leader_names') or '').split(',')[:2]
                leader_names = ', '.join([x for x in leaders if x])
                leader_text = f"\uff0c\u9f99\u5934: {leader_names}" if leader_names else ""
                rotation_text += (
                    f"- {label_info.get('label')} "
                    f"(\u5f3a\u5ea6: {float(label_info.get('strength') or 0):.1f}{rank_text}{confidence_text}{leader_text})\n"
                )
        elements.append({"tag": "div", "text": {"tag": "lark_md", "content": rotation_text}})
        elements.append({"tag": "hr"})

    # Top Labels
    top_labels = data_pack['top_labels'][:3]
    if top_labels:
        labels_text = "**当前最强方向**:\n"
        for i, label in enumerate(top_labels, 1):
            labels_text += f"{i}. {label['label']} (强度: {label['strength_score']:.1f}, 涨幅: {label['avg_change_pct']:.2f}%)\n"
        elements.append({"tag": "div", "text": {"tag": "lark_md", "content": labels_text}})
        elements.append({"tag": "hr"})

    # READY Top 3
    ready = data_pack['ready_stocks'][:3]
    if ready:
        ready_text = "**READY 观察池** (Top 3):\n"
        for stock in ready:
            ready_text += f"• {stock['name']} ({stock['code']}): {stock['reason']} (评分: {stock['execution_score']:.1f})\n"
        elements.append({"tag": "div", "text": {"tag": "lark_md", "content": ready_text}})
        elements.append({"tag": "hr"})

    # AVOID Top 3
    avoid = data_pack['avoid_stocks'][:3]
    if avoid:
        avoid_text = "**⚠️ AVOID 风险** (Top 3):\n"
        for stock in avoid:
            avoid_text += f"• {stock['name']} ({stock['code']}): {stock['reason']}\n"
        elements.append({"tag": "div", "text": {"tag": "lark_md", "content": avoid_text}})
        elements.append({"tag": "hr"})

    # 风险提示
    elements.append({
        "tag": "note",
        "elements": [
            {"tag": "plain_text", "content": "市场有风险，投资需谨慎。以上建议基于技术面分析，不构成投资建议。"}
        ]
    })

    # 完整报告路径
    if report_path:
        elements.append({
            "tag": "div",
            "text": {"tag": "plain_text", "content": f"完整报告: {report_path}"}
        })

    return {
        "msg_type": "interactive",
        "card": {
            "header": {
                "title": {"tag": "plain_text", "content": cfg['feishu']['title']},
                "template": cfg['feishu']['color']
            },
            "elements": elements
        }
    }


def send_feishu_card(card: dict) -> bool:
    """发送飞书卡片消息

    Args:
        card: 飞书卡片 JSON

    Returns:
        是否发送成功
    """
    cfg = load_analyst_config()
    webhook_url = os.environ.get(cfg['feishu']['webhook_env_var'])

    if not webhook_url:
        print(f"[Analyst] 未配置 {cfg['feishu']['webhook_env_var']}，跳过飞书推送")
        return False

    try:
        import requests
        response = requests.post(webhook_url, json=card, timeout=10)
        if response.status_code == 200:
            result = response.json()
            if result.get('StatusCode') == 0 or result.get('code') == 0:
                print("[Analyst] 飞书卡片推送成功")
                return True
            else:
                print(f"[Analyst] 飞书推送失败: {result}")
                return False
        else:
            print(f"[Analyst] 飞书推送失败: HTTP {response.status_code}")
            return False
    except Exception as e:
        print(f"[Analyst] 飞书推送异常: {e}")
        return False


def generate_analyst_report(theme: str, date: str = None, push_feishu: bool = False, output_path: str = None) -> str:
    """生成分析师报告并推送

    Args:
        theme: 主题名
        date: 日期，None = 最新
        push_feishu: 是否推送飞书
        output_path: 自定义输出路径，None = 使用配置默认路径

    Returns:
        报告文件路径
    """
    cfg = load_analyst_config()

    # 1. 收集数据
    print(f"[Analyst] 收集 {theme} 分析数据...")
    data_pack = collect_analyst_data_pack(theme, date)

    if 'error' in data_pack:
        print(f"[Analyst] {data_pack['error']}")

    # 2. 生成报告（模板 fallback）
    print("[Analyst] 生成执行简报...")
    report_content = generate_report_template(data_pack)

    # 2.5. 校验报告约束
    try:
        validate_report_constraints(report_content, data_pack, cfg)
    except ValueError as e:
        print(f"[Analyst] ⚠️  报告校验失败: {e}")
        # 不阻止保存，只记录警告

    # 3. 保存报告
    if output_path:
        output_file = Path(output_path)
    else:
        output_file = BASE_DIR / cfg['report']['output_path']

    output_file.parent.mkdir(parents=True, exist_ok=True)

    with open(output_file, 'w', encoding='utf-8') as f:
        f.write(report_content)

    print(f"[Analyst] 报告已保存: {output_file}")

    # 4. 推送飞书
    if push_feishu and cfg['feishu']['enabled']:
        print("[Analyst] 生成飞书卡片...")
        card = generate_feishu_card(data_pack, str(output_file))
        send_feishu_card(card)

    return str(output_file)


if __name__ == "__main__":
    import sys
    theme = sys.argv[1] if len(sys.argv) > 1 else "AI"
    generate_analyst_report(theme)
