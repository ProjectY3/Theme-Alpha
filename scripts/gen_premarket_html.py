"""生成盘前报告 HTML 版本，适合手机上打开后全选复制粘贴到公众号编辑器。"""
import sys, os
sys.path.insert(0, r"E:\CC-test")

from theme_alpha.engines.pre_market_report import (
    generate_pre_market_report, _compute_changes, _get_index_data,
    _get_overseas, _get_signals_detail,
)
from theme_alpha.database.db import init_db
from theme_alpha.engines.sector_display import display_sector
from collections import defaultdict
from datetime import datetime

CSS = """body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:600px;margin:0 auto;padding:16px;color:#333;line-height:1.8;font-size:16px}
h2{color:#d4380d;border-bottom:2px solid #d4380d;padding-bottom:8px;margin-top:24px}
.section{margin:16px 0;padding:12px;background:#fafafa;border-radius:8px}
.up{color:#cf1322;font-weight:bold}
.down{color:#1677ff;font-weight:bold}
.stock{display:inline-block;margin:2px 4px;padding:2px 8px;background:#fff;border:1px solid #e8e8e8;border-radius:4px;font-size:14px}
.zt{background:#fff1f0;border-color:#ffa39e}
.dt{background:#e6f4ff;border-color:#91caff}
.highlight{background:#fff7e6;border-left:3px solid #fa8c16;padding:12px;margin:16px 0;border-radius:0 8px 8px 0}
.tag{display:inline-block;font-size:12px;padding:1px 6px;border-radius:3px;margin-right:4px}
.tag-up{background:#fff1f0;color:#cf1322}
.tag-down{background:#e6f4ff;color:#1677ff}
hr{border:none;border-top:1px dashed #e8e8e8;margin:16px 0}"""


def stock_tag(name, pct, is_limit=False):
    cls = "stock"
    if pct >= 9.8:
        cls += " zt"
    elif pct <= -9.8:
        cls += " dt"
    sign = "+" if pct > 0 else ""
    color = "up" if pct > 0 else "down"
    return f'<span class="{cls}">{name} <span class="{color}">{sign}{pct:.1f}%</span></span>'


def generate_html() -> str:
    init_db()
    now = datetime.now()
    changes = _compute_changes()
    indices = _get_index_data()
    overseas = _get_overseas()
    signals = _get_signals_detail()

    limit_up = [c for c in changes if c["pct_chg"] >= 9.8]
    big_up = [c for c in changes if 5 <= c["pct_chg"] < 9.8]
    limit_down = [c for c in changes if c["pct_chg"] <= -9.8]
    big_down = [c for c in changes if -9.8 < c["pct_chg"] <= -5]

    sector_hits = defaultdict(list)
    for c in limit_up + big_up:
        d = display_sector(c.get("labels", []))
        if c["name"] not in sector_hits[d]:
            sector_hits[d].append(c["name"])

    html = f"""<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Alpha盘前 {now.strftime('%m-%d')}</title>
<style>{CSS}</style></head><body>"""

    # 标题
    html += f'<h2>📋 Alpha盘前 {now.strftime("%m-%d %H:%M")}</h2>'

    # 大盘
    if indices:
        idx_date = indices.get("date", "")
        idx_status = indices.get("status", "")
        sh = indices.get("上证")
        cyb = indices.get("创业板")
        color = "#cf1322" if idx_status == "RED" else "#1677ff" if idx_status == "GREEN" else "#333"
        html += f'<div class="section">'
        html += f'<strong>昨日大盘</strong>（{idx_date} <span style="color:{color}">{idx_status}</span>）<br>'
        parts = []
        if sh is not None:
            cls = "up" if (sh or 0) > 0 else "down"
            parts.append(f'上证 <span class="{cls}">{sh:+.2f}%</span>')
        if cyb is not None:
            cls = "up" if (cyb or 0) > 0 else "down"
            parts.append(f'创业板 <span class="{cls}">{cyb:+.2f}%</span>')
        html += " &nbsp;|&nbsp; ".join(parts)
        html += '</div>'

    # 涨停
    if limit_up:
        html += '<div class="section"><strong>🚀 昨日涨停</strong><br>'
        html += "".join(stock_tag(c["name"], c["pct_chg"]) for c in limit_up)
        html += '<br><span style="font-size:13px;color:#999">关注今日能否连板</span></div>'

    # 大涨
    if big_up:
        html += '<div class="section"><strong>📈 大涨（5%~9.8%）</strong><br>'
        html += "".join(stock_tag(c["name"], c["pct_chg"]) for c in big_up[:8])
        html += '</div>'

    # 跌停
    if limit_down:
        html += '<div class="section"><strong>📉 昨日跌停</strong><br>'
        html += "".join(stock_tag(c["name"], c["pct_chg"]) for c in limit_down)
        html += '<br><span style="font-size:13px;color:#999">注意持续性风险</span></div>'

    # 大跌
    if big_down:
        html += '<div class="section"><strong>📉 大跌（-5%~-9.8%）</strong><br>'
        html += "".join(stock_tag(c["name"], c["pct_chg"]) for c in big_down[:8])
        html += '</div>'

    # 板块热点
    hot_sectors = [(k, v) for k, v in sector_hits.items() if len(v) >= 2]
    if hot_sectors:
        html += '<div class="section"><strong>🔥 板块热点</strong><br>'
        for sector, stocks in sorted(hot_sectors, key=lambda x: -len(x[1]))[:3]:
            html += f'<span class="tag tag-up">{sector}</span> {"、".join(stocks[:4])}<br>'
        html += '</div>'

    # 美股
    if overseas:
        html += f'<div class="section"><strong>🌏 美股</strong><br>{overseas}</div>'

    # 今日关注
    if limit_up or limit_down or big_up or big_down:
        html += '<div class="highlight"><strong>💡 今日关注</strong><br>'
        if limit_up:
            names = "、".join(c["name"] for c in limit_up)
            html += f"涨停 {len(limit_up)} 只：{names} —— 关注能否连板<br>"
        if limit_down:
            names = "、".join(c["name"] for c in limit_down)
            html += f"跌停 {len(limit_down)} 只：{names} —— 注意持续性风险<br>"
        if big_up:
            items = "、".join(f"{c['name']}{c['pct_chg']:+.1f}%" for c in big_up[:3])
            html += f"大涨：{items}<br>"
        if big_down:
            items = "、".join(f"{c['name']}{c['pct_chg']:+.1f}%" for c in big_down[:3])
            html += f"大跌：{items}<br>"
        html += '</div>'

    html += '<hr><div style="text-align:center;color:#999;font-size:13px">Theme Alpha · 辅助决策 · 不构成投资建议</div>'
    html += '</body></html>'
    return html


if __name__ == "__main__":
    output_path = sys.argv[1] if len(sys.argv) > 1 else "outputs/alpha_premarket.html"
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)
    html = generate_html()
    with open(output_path, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"HTML saved to {output_path}")
    print(f"File size: {len(html)} chars")
