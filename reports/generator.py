"""报告生成模块"""
from datetime import datetime
from pathlib import Path

import pandas as pd

from theme_alpha.config import REPORTS_DIR
from theme_alpha.scoring.final import calculate_final_scores


def generate_excel_report(
    theme_name: str,
    expected_date: str | None = None,
) -> Path:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    df = calculate_final_scores(theme_name)
    if df.empty:
        print("[WARN] 无数据，跳过报告生成")
        return None

    report_date = expected_date or datetime.now().strftime("%Y%m%d")
    filename_date = report_date.replace("-", "")
    filename = f"{theme_name}_report_{filename_date}.xlsx"
    filepath = REPORTS_DIR / filename

    df_out = df.rename(columns={
        "code": "代码",
        "name": "股票",
        "final_score": "总分",
        "rating": "评级",
        "correlation_score": "相关性",
        "tech_score": "技术面",
        "overlap_score": "覆盖度",
        "value_score": "估值",
        "concept_count": "覆盖方向数",
    })

    with pd.ExcelWriter(str(filepath), engine="openpyxl") as writer:
        df_out.to_excel(writer, sheet_name="评分排名", index=False)

        summary = pd.DataFrame({
            "指标": ["主题", "日期", "股票数", "平均分", "AAA数量", "AA数量", "A数量"],
            "值": [
                theme_name,
                report_date,
                len(df),
                f"{df['final_score'].mean():.2f}",
                len(df[df["rating"] == "AAA"]),
                len(df[df["rating"] == "AA"]),
                len(df[df["rating"] == "A"]),
            ]
        })
        summary.to_excel(writer, sheet_name="概览", index=False)

    print(f"  Excel: {filepath}")
    return filepath


def generate_html_report(
    theme_name: str,
    expected_date: str | None = None,
) -> Path:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    df = calculate_final_scores(theme_name)
    if df.empty:
        return None

    report_date = expected_date or datetime.now().strftime("%Y%m%d")
    filename_date = report_date.replace("-", "")
    filename = f"{theme_name}_report_{filename_date}.html"
    filepath = REPORTS_DIR / filename

    rating_colors = {
        "AAA": "#e74c3c", "AA": "#e67e22", "A": "#f39c12",
        "B": "#3498db", "C": "#95a5a6"
    }

    rows_html = ""
    for i, row in df.iterrows():
        color = rating_colors.get(row["rating"], "#333")
        rows_html += f"""<tr>
            <td>{i+1}</td>
            <td>{row['name']}</td>
            <td>{row['code']}</td>
            <td><strong>{row['final_score']:.1f}</strong></td>
            <td style="color:{color};font-weight:bold">{row['rating']}</td>
            <td>{row['correlation_score']:.1f}</td>
            <td>{row['tech_score']:.1f}</td>
            <td>{row['overlap_score']:.1f}</td>
            <td>{row['value_score']:.1f}</td>
        </tr>\n"""

    html = f"""<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="utf-8">
<title>{theme_name} Theme Report - {report_date}</title>
<style>
body {{ font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 40px; background: #f5f5f5; }}
h1 {{ color: #2c3e50; }}
.meta {{ color: #666; margin-bottom: 20px; }}
table {{ border-collapse: collapse; width: 100%; background: white; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }}
th, td {{ padding: 10px 14px; text-align: left; border-bottom: 1px solid #eee; }}
th {{ background: #2c3e50; color: white; }}
tr:hover {{ background: #f8f9fa; }}
.stats {{ display: flex; gap: 20px; margin-bottom: 30px; }}
.stat-card {{ background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }}
.stat-card h3 {{ margin: 0; color: #666; font-size: 14px; }}
.stat-card p {{ margin: 5px 0 0; font-size: 24px; font-weight: bold; color: #2c3e50; }}
</style>
</head>
<body>
<h1>{theme_name} 主题排行榜</h1>
<p class="meta">生成时间: {datetime.now().strftime("%Y-%m-%d %H:%M")} | 权重: 相关性40% 技术面30% 覆盖度20% 估值10%</p>

<div class="stats">
<div class="stat-card"><h3>股票总数</h3><p>{len(df)}</p></div>
<div class="stat-card"><h3>平均分</h3><p>{df['final_score'].mean():.1f}</p></div>
<div class="stat-card"><h3>AAA</h3><p>{len(df[df['rating']=='AAA'])}</p></div>
<div class="stat-card"><h3>AA</h3><p>{len(df[df['rating']=='AA'])}</p></div>
</div>

<table>
<thead><tr>
<th>#</th><th>股票</th><th>代码</th><th>总分</th><th>评级</th>
<th>相关性</th><th>技术面</th><th>覆盖度</th><th>估值</th>
</tr></thead>
<tbody>
{rows_html}
</tbody>
</table>
</body>
</html>"""

    filepath.write_text(html, encoding="utf-8")
    print(f"  HTML: {filepath}")
    return filepath


def generate_reports(
    theme_name: str,
    expected_date: str | None = None,
):
    print(f"生成 {theme_name} 报告...")
    generate_excel_report(theme_name, expected_date=expected_date)
    generate_html_report(theme_name, expected_date=expected_date)


if __name__ == "__main__":
    generate_reports("AI")
