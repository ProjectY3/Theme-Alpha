"""Phase D Integration Test - 验证 Analyst Report 集成

测试 Phase D 是否正确集成到 Analyst Report 中。
"""
import pytest
from datetime import datetime

from theme_alpha.database.db import init_db, get_connection
from theme_alpha.engines.analyst import collect_analyst_data_pack, generate_report_template


@pytest.fixture(scope="module")
def setup_integration_data():
    """准备集成测试数据"""
    init_db()
    conn = get_connection()
    cursor = conn.cursor()

    theme = "AI"
    today = "2024-06-05"
    yesterday = "2024-06-04"

    # 清理旧数据
    cursor.execute("DELETE FROM label_strength WHERE theme = ? AND date IN (?, ?)", (theme, today, yesterday))
    cursor.execute("DELETE FROM execution_signals WHERE theme = ? AND date = ?", (theme, today))
    cursor.execute("DELETE FROM stock_daily WHERE date = ?", (today,))

    # 插入昨日 label_strength
    yesterday_labels = [
        ("CPO", 70.0, 3.0, 0.65, 4e8, 7, "000001,000002", "股票A,股票B", "normal"),
        ("光模块", 75.0, 3.5, 0.7, 5e8, 8, "000003", "股票C", "normal"),
        ("PCB", 60.0, 2.0, 0.55, 2.5e8, 5, "000004", "股票D", "normal"),
    ]
    for label_data in yesterday_labels:
        cursor.execute("""
            INSERT INTO label_strength
            (date, theme, label, strength_score, avg_change_pct, up_ratio, amount,
             stock_count, leader_codes, leader_names, confidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (yesterday, theme, *label_data))

    # 插入今日 label_strength（CPO 从第2升到第1）
    today_labels = [
        ("CPO", 85.0, 5.0, 0.85, 8e8, 10, "000001,000002,000007", "股票A,股票B,股票G", "high"),
        ("光模块", 72.0, 3.2, 0.7, 5e8, 7, "000003", "股票C", "normal"),
        ("PCB", 58.0, 1.8, 0.5, 2e8, 5, "000004", "股票D", "normal"),
        ("AI服务器", 45.0, 0.5, 0.4, 1.5e8, 3, "000006", "股票F", "low"),
    ]
    for label_data in today_labels:
        cursor.execute("""
            INSERT INTO label_strength
            (date, theme, label, strength_score, avg_change_pct, up_ratio, amount,
             stock_count, leader_codes, leader_names, confidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (today, theme, *label_data))

    # 插入今日股票行情
    stocks_data = [
        ("000001", "股票A", 150.0, 5.5, 8e8),
        ("000002", "股票B", 120.0, 5.0, 6e8),
        ("000003", "股票C", 100.0, 3.0, 4e8),
    ]
    for stock_data in stocks_data:
        cursor.execute("""
            INSERT INTO stock_daily
            (date, code, name, close, change_pct, amount)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (today, *stock_data))

    # 插入 execution_signals
    exec_signals = [
        ("000001", "股票A", "READY", 85.0, "MA5>MA20, 成交额放大"),
        ("000002", "股票B", "CONFIRM", 78.0, "等待回调"),
    ]
    for signal_data in exec_signals:
        cursor.execute("""
            INSERT INTO execution_signals
            (date, theme, code, name, action, execution_score, reason)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (today, theme, *signal_data))

    conn.commit()
    conn.close()

    yield theme, today

    # 清理
    conn = get_connection()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM label_strength WHERE theme = ? AND date IN (?, ?)", (theme, today, yesterday))
    cursor.execute("DELETE FROM execution_signals WHERE theme = ? AND date = ?", (theme, today))
    cursor.execute("DELETE FROM stock_daily WHERE date = ?", (today,))
    conn.commit()
    conn.close()


def test_data_pack_contains_rotation(setup_integration_data):
    """测试 data_pack 包含 rotation 数据"""
    theme, today = setup_integration_data

    data_pack = collect_analyst_data_pack(theme, today)

    assert "rotation" in data_pack
    assert data_pack["rotation"] is not None

    rotation = data_pack["rotation"]
    assert "mainline" in rotation
    assert "stock_candidates" in rotation
    assert "market_style" in rotation

    print("OK data_pack contains rotation")


def test_mainline_in_data_pack(setup_integration_data):
    """测试 mainline 数据正确"""
    theme, today = setup_integration_data

    data_pack = collect_analyst_data_pack(theme, today)
    mainline = data_pack["rotation"]["mainline"]

    assert "primary_labels" in mainline
    assert "secondary_labels" in mainline
    assert "market_style" in mainline

    # CPO 应该是 primary label
    primary_label_names = [l["label"] for l in mainline["primary_labels"]]
    assert "CPO" in primary_label_names

    print(f"OK mainline identified: {primary_label_names}")


def test_report_contains_market_flow(setup_integration_data):
    """测试报告包含市场风格与主线章节"""
    theme, today = setup_integration_data

    data_pack = collect_analyst_data_pack(theme, today)
    report = generate_report_template(data_pack)

    # 检查报告包含新章节
    assert "## 2. 市场风格与主线" in report
    assert "今日市场风格" in report
    assert "今日主线" in report

    # 检查 CPO 出现在报告中
    assert "CPO" in report

    # 检查排名变化符号
    assert "↑" in report or "↓" in report or "强度" in report

    print("OK report contains Market Flow / Rotation section")


def test_report_structure(setup_integration_data):
    """测试报告结构正确（章节编号）"""
    theme, today = setup_integration_data

    data_pack = collect_analyst_data_pack(theme, today)
    report = generate_report_template(data_pack)

    # 检查章节顺序
    assert "## 1. 今日结论" in report
    assert "## 2. 市场风格与主线" in report
    assert "## 3. Label 强度详情" in report
    assert "## 4. READY 观察池" in report
    assert "## 5. CONFIRM 观察池" in report
    assert "## 6. WAIT / AVOID 风险列表" in report
    assert "## 7. 明日触发条件" in report
    assert "## 8. 风险提示" in report

    # 确保章节顺序正确
    pos_1 = report.find("## 1. 今日结论")
    pos_2 = report.find("## 2. 市场风格与主线")
    pos_3 = report.find("## 3. Label 强度详情")
    pos_4 = report.find("## 4. READY 观察池")

    assert pos_1 < pos_2 < pos_3 < pos_4

    print("OK report structure correct")


def test_low_confidence_warning(setup_integration_data):
    """测试单股异动警告"""
    theme, today = setup_integration_data

    data_pack = collect_analyst_data_pack(theme, today)
    mainline = data_pack["rotation"]["mainline"]

    # AI服务器只有3只股票，应该不在 primary_labels 或被标记 low confidence
    all_labels = mainline["primary_labels"] + mainline["secondary_labels"]
    ai_server = next((l for l in all_labels if l["label"] == "AI服务器"), None)

    if ai_server:
        # 如果出现，应该是 low confidence
        assert ai_server["confidence"] == "low"

    print("OK low confidence handled")


if __name__ == "__main__":
    pytest.main([__file__, "-v", "-s"])
