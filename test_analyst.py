"""测试 Analyst Report Engine（Phase C）
使用 synthetic 测试数据，不依赖真实 AkShare
"""
import os
import sys
from pathlib import Path

# 支持直接运行
if __name__ == "__main__":
    project_root = Path(__file__).resolve().parent.parent
    if str(project_root) not in sys.path:
        sys.path.insert(0, str(project_root))

import tempfile
import pandas as pd
import json

# 设置输出编码
if sys.platform == "win32":
    import codecs
    sys.stdout = codecs.getwriter("utf-8")(sys.stdout.buffer, "strict")
    sys.stderr = codecs.getwriter("utf-8")(sys.stderr.buffer, "strict")

# 使用临时数据库
temp_dir = tempfile.mkdtemp()
TEST_DB = Path(temp_dir) / "test_analyst.db"
os.environ["THEME_ALPHA_DB_PATH"] = str(TEST_DB)

from theme_alpha.database.db import init_db, get_connection
from theme_alpha.engines.analyst import (
    collect_analyst_data_pack, generate_report_template,
    generate_feishu_card, generate_analyst_report
)

print("=" * 60)
print("  Analyst Report Phase C 测试")
print("=" * 60)
print(f"临时测试数据库：{TEST_DB}")
print()

# 初始化数据库
init_db()
print("✓ 数据库初始化完成")
print()

# === 准备 synthetic 测试数据 ===
print("[准备] 插入 synthetic 测试数据")
print("-" * 40)

conn = get_connection()
cursor = conn.cursor()

test_date = "2026-06-05"
theme = "test"

# 插入 label_strength
label_data = [
    ("AI芯片", 85.6, 4.23, 0.88, 12.5e9, 8, "300308,688256", "中际旭创,寒武纪", "normal"),
    ("云计算", 72.3, 2.15, 0.75, 8.3e9, 6, "600588,002230", "用友网络,科大讯飞", "normal"),
]
for label, score, change, up_ratio, amount, count, codes, names, confidence in label_data:
    cursor.execute("""
        INSERT INTO label_strength
        (date, theme, label, strength_score, avg_change_pct, up_ratio, amount,
         stock_count, leader_codes, leader_names, confidence)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (test_date, theme, label, score, change, up_ratio, amount, count, codes, names, confidence))

# 插入 execution_signals
exec_data = [
    ("300308", "中际旭创", "READY", 87.5, 90, 80, 85, 95, 156.78, 152, 148, 145, 138, 1.35, 0.08, 0.032, 0.125, "趋势+量能+位置均确认", "normal"),
    ("688256", "寒武纪", "READY", 82.3, 85, 75, 80, 92, 145.23, 142, 140, 137, 130, 1.28, 0.06, 0.025, 0.110, "趋势+量能+位置均确认", "normal"),
    ("600588", "用友网络", "CONFIRM", 68.5, 70, 65, 72, 85, 32.45, 31.8, 31.5, 31.2, 30.5, 1.05, 0.04, 0.015, 0.080, "趋势向上但量能待确认", "normal"),
    ("002230", "科大讯飞", "WAIT", 52.3, 55, 50, 58, 75, 48.67, 49.2, 49.5, 49.8, 48.5, 0.75, -0.02, -0.010, 0.045, "未站上MA20", "normal"),
    ("688041", "海光信息", "AVOID", 35.2, 40, 30, 42, 50, 85.34, 82, 79, 76, 70, 2.50, 0.35, 0.28, 0.65, "5日涨幅过热(28.0%)", "normal"),
]
for code, name, action, exec_score, trend, volume, position, risk, close, ma5, ma10, ma20, ma60, amt_ratio, ma20_dev, g5d, g20d, reason, conf in exec_data:
    cursor.execute("""
        INSERT INTO execution_signals
        (date, theme, code, name, action, execution_score, trend_score, volume_score,
         position_score, risk_score, close, ma5, ma10, ma20, ma60, amount_ratio,
         ma20_deviation, gain_5d, gain_20d, reason, confidence)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (test_date, theme, code, name, action, exec_score, trend, volume, position, risk,
          close, ma5, ma10, ma20, ma60, amt_ratio, ma20_dev, g5d, g20d, reason, conf))

# 插入 stock_scores
score_data = [
    ("300308", "中际旭创", 87.5, 85, 78, 92),
    ("688256", "寒武纪", 82.3, 80, 75, 88),
]
for code, name, final, tech, value, corr in score_data:
    cursor.execute("""
        INSERT INTO stock_scores
        (date, theme, code, name, final_score, tech_score, value_score, correlation_score)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (test_date, theme, code, name, final, tech, value, corr))

conn.commit()
conn.close()

print(f"✓ 插入测试数据完成")
print()

try:
    # === 测试 1：收集 Data Pack ===
    print("[测试1] 收集 Analyst Data Pack")
    print("-" * 40)

    data_pack = collect_analyst_data_pack(theme, test_date)
    assert 'error' not in data_pack, "❌ Data Pack 不应该有 error"
    assert data_pack['date'] == test_date, f"❌ 日期不匹配"
    assert len(data_pack['top_labels']) == 2, f"❌ 应该有 2 个 labels"
    assert len(data_pack['ready_stocks']) == 2, f"❌ 应该有 2 只 READY 股票"
    assert len(data_pack['confirm_stocks']) == 1, f"❌ 应该有 1 只 CONFIRM 股票"
    assert len(data_pack['avoid_stocks']) == 1, f"❌ 应该有 1 只 AVOID 股票"

    print(f"✓ Data Pack 收集成功：{len(data_pack['ready_stocks'])} READY, {len(data_pack['confirm_stocks'])} CONFIRM, {len(data_pack['avoid_stocks'])} AVOID")
    print()

    # === 测试 2：生成模板报告 ===
    print("[测试2] 生成模板报告（无 LLM fallback）")
    print("-" * 40)

    report = generate_report_template(data_pack)
    assert "READY 观察池" in report, "❌ 报告应该包含 READY 观察池"
    assert "CONFIRM 观察池" in report, "❌ 报告应该包含 CONFIRM 观察池"
    assert "AVOID" in report, "❌ 报告应该包含 AVOID"
    assert "中际旭创" in report, "❌ 报告应该包含 READY 股票中际旭创"
    assert "海光信息" in report, "❌ 报告应该包含 AVOID 股票海光信息"

    print(f"✓ 模板报告生成成功，长度: {len(report)} 字符")
    print()

    # === 测试 3：报告不包含未输入股票 ===
    print("[测试3] 报告股票来自 Data Pack（不编造）")
    print("-" * 40)

    # 报告中不应该出现未输入的股票
    fake_stocks = ["贵州茅台", "宁德时代", "比亚迪"]
    for fake in fake_stocks:
        assert fake not in report, f"❌ 报告不应该包含未输入的股票: {fake}"

    print("✓ 报告股票均来自 Data Pack，未编造")
    print()

    # === 测试 4：飞书卡片结构 ===
    print("[测试4] 飞书卡片 payload 结构")
    print("-" * 40)

    card = generate_feishu_card(data_pack, "reports/analyst_report.md")
    assert card['msg_type'] == 'interactive', "❌ 卡片类型应该是 interactive"
    assert 'card' in card, "❌ 缺少 card 字段"
    assert 'header' in card['card'], "❌ 缺少 header"
    assert 'elements' in card['card'], "❌ 缺少 elements"
    assert len(card['card']['elements']) > 0, "❌ elements 不应该为空"

    # 检查卡片内容
    card_json = json.dumps(card, ensure_ascii=False)
    assert "READY" in card_json, "❌ 卡片应该包含 READY"
    assert "中际旭创" in card_json, "❌ 卡片应该包含 READY 股票"

    print("✓ 飞书卡片结构正确")
    print()

    # === 测试 5：空数据不崩溃 ===
    print("[测试5] 空数据场景")
    print("-" * 40)

    empty_pack = collect_analyst_data_pack("nonexistent", test_date)
    # 空数据可能返回 error 或者空列表，都应该能处理
    if 'error' not in empty_pack:
        # 如果没有 error，至少应该有空的数据结构
        assert len(empty_pack.get('ready_stocks', [])) == 0, "❌ 不存在的主题应该返回空列表"

    empty_report = generate_report_template(empty_pack)
    assert len(empty_report) > 0, "❌ 空数据也应该能生成报告"

    empty_card = generate_feishu_card(empty_pack)
    assert 'card' in empty_card, "❌ 空数据也应该能生成卡片"

    print("✓ 空数据场景不崩溃")
    print()

    # === 测试 6：完整报告生成 ===
    print("[测试6] 完整报告生成（不推送飞书）")
    print("-" * 40)

    # 使用临时路径，不写真实 reports 目录
    temp_report_path = Path(temp_dir) / "analyst_report.md"
    report_path = generate_analyst_report(theme, test_date, push_feishu=False, output_path=str(temp_report_path))
    assert Path(report_path).exists(), f"❌ 报告文件不存在: {report_path}"

    with open(report_path, 'r', encoding='utf-8') as f:
        content = f.read()
        assert "中际旭创" in content, "❌ 报告应该包含 READY 股票"
        assert "海光信息" in content, "❌ 报告应该包含 AVOID 股票"

    print(f"✓ 完整报告生成成功: {report_path}")
    print()

    # === 测试 7：Constraints 校验 ===
    print("[测试7] Constraints 校验")
    print("-" * 40)

    # 检查禁用词不在报告中
    with open(report_path, 'r', encoding='utf-8') as f:
        content = f.read()

    forbidden_words = ["必涨", "稳赚", "满仓", "重仓", "无脑买入", "保证收益", "绝对", "稳赢"]
    for word in forbidden_words:
        assert word not in content, f"❌ 报告不应该包含禁用词: {word}"

    # 检查报告中不应该出现未输入的股票
    fake_stocks = ["贵州茅台", "宁德时代", "比亚迪"]
    for fake in fake_stocks:
        assert fake not in content, f"❌ 报告不应该包含未输入的股票: {fake}"

    print("✓ Constraints 校验通过：无禁用词，无编造股票")
    print()

    print("=" * 60)
    print("  所有测试通过 ✓")
    print("=" * 60)
    print(f"临时测试数据库将被自动清理：{temp_dir}")

finally:
    # 清理
    import shutil
    shutil.rmtree(temp_dir, ignore_errors=True)
