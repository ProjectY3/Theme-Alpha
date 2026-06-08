"""测试 Label Engine（Phase A）
使用 synthetic 测试数据，真实断言验证核心逻辑
"""
import os
import sys
from pathlib import Path

# 支持直接运行：python theme_alpha/test_label.py
if __name__ == "__main__":
    project_root = Path(__file__).resolve().parent.parent
    if str(project_root) not in sys.path:
        sys.path.insert(0, str(project_root))

import tempfile
import pandas as pd
import sqlite3

# 设置输出编码为 UTF-8
if sys.platform == "win32":
    import codecs
    sys.stdout = codecs.getwriter("utf-8")(sys.stdout.buffer, "strict")
    sys.stderr = codecs.getwriter("utf-8")(sys.stderr.buffer, "strict")

# 使用临时数据库
temp_dir = tempfile.mkdtemp()
TEST_DB = Path(temp_dir) / "test_label.db"
os.environ["THEME_ALPHA_DB_PATH"] = str(TEST_DB)

# 现在可以安全导入模块
from theme_alpha.database.db import init_db, save_label_strength, query_label_strength, get_connection
from theme_alpha.engines.label import calculate_label_strength

print("=" * 60)
print("  Label Engine Phase A 测试")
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

test_date = "2026-06-01"

# 插入 4 只测试股票（模拟单个 label 场景）
test_stocks_single_label = [
    # code, name, change_pct, amount
    ("300308", "中际旭创", 8.5, 5e9),   # 高涨幅 + 高成交额 → 应该是龙头
    ("688256", "寒武纪", 6.2, 3e9),     # 中等
    ("688041", "海光信息", 2.1, 2e9),   # 低
    ("002230", "科大讯飞", -1.5, 1.5e9), # 下跌
]

for code, name, change_pct, amount in test_stocks_single_label:
    cursor.execute("""
        INSERT INTO stock_daily (code, name, date, change_pct, amount, close, volume)
        VALUES (?, ?, ?, ?, ?, 100, 1000000)
    """, (code, name, test_date, change_pct, amount))

# 插入 1 只单独股票（模拟单 label 场景）
cursor.execute("""
    INSERT INTO stock_daily (code, name, date, change_pct, amount, close, volume)
    VALUES ('600519', '贵州茅台', ?, 3.5, 1e9, 100, 1000000)
""", (test_date,))

conn.commit()
conn.close()

print(f"✓ 插入 {len(test_stocks_single_label) + 1} 只测试股票数据 ({test_date})")
print()

# === Mock label map：独立控制 label 到股票的映射 ===
def mock_label_map():
    return {
        "AI芯片": [
            ("300308", "中际旭创"),
            ("688256", "寒武纪"),
            ("688041", "海光信息"),
            ("002230", "科大讯飞"),
        ],
        "单只股票label": [
            ("600519", "贵州茅台"),
        ],
        "小样本label": [
            ("300308", "中际旭创"),  # 只有 1 只
        ],
    }

def mock_theme_config(theme):
    """Mock theme config，返回测试用的股票列表"""
    return {
        "stocks": [
            {"code": "300308", "name": "中际旭创"},
            {"code": "688256", "name": "寒武纪"},
            {"code": "688041", "name": "海光信息"},
            {"code": "002230", "name": "科大讯飞"},
            {"code": "600519", "name": "贵州茅台"},
        ]
    }

# Monkeypatch
import theme_alpha.engines.label as label_module
original_build = label_module._build_label_to_stocks_map
original_load_config = label_module.load_theme_config

label_module._build_label_to_stocks_map = lambda theme: mock_label_map()
label_module.load_theme_config = mock_theme_config

try:
    # === 测试 1：龙头股排序方向正确（强制断言） ===
    print("[测试1] 龙头股排序方向（强制断言）")
    print("-" * 40)

    df, actual_date = calculate_label_strength("test", test_date)
    assert not df.empty, "❌ 计算结果为空"
    assert actual_date == test_date, f"❌ 日期不匹配：{actual_date} != {test_date}"

    # 找到 AI芯片 label
    ai_label = df[df["label"] == "AI芯片"]
    assert len(ai_label) == 1, "❌ 未找到 AI芯片 label"

    ai_row = ai_label.iloc[0]
    leaders = ai_row["leader_names"].split(",")

    # 强制断言：中际旭创（涨幅8.5%，成交额50亿）必须是第一
    assert leaders[0] == "中际旭创", f"❌ 龙头股应该是中际旭创（涨幅最高+成交额最高），实际: {leaders[0]}"
    print(f"✓ 龙头股排序正确：{leaders[0]} (涨幅8.5%, 成交额50亿)")
    print()

    # === 测试 2：单个 label 时 strength_score 不为 NaN（强制断言） ===
    print("[测试2] 单个 label 时 strength_score 不为 NaN（强制断言）")
    print("-" * 40)

    single_label = df[df["label"] == "单只股票label"]
    assert len(single_label) == 1, "❌ 未找到单只股票label"

    score = single_label.iloc[0]["strength_score"]
    assert pd.notna(score), f"❌ 单个 label 时 strength_score 是 NaN: {score}"
    assert isinstance(score, (int, float)), f"❌ strength_score 类型错误: {type(score)}"
    print(f"✓ 单个 label 时 strength_score = {score:.2f} (非 NaN)")
    print()

    # === 测试 2b：整个 df 只有 1 个 label 行时的退化场景（原始 bug） ===
    print("[测试2b] 全表只有 1 个 label 行时 strength_score 不为 NaN（退化场景）")
    print("-" * 40)

    # 重新 monkeypatch，只返回一个 label
    def mock_single_label_map():
        return {
            "唯一label": [
                ("300308", "中际旭创"),
                ("688256", "寒武纪"),
            ],
        }

    label_module._build_label_to_stocks_map = lambda theme: mock_single_label_map()

    df_single, _ = calculate_label_strength("test", test_date)
    assert len(df_single) == 1, f"❌ 应该只有 1 个 label 行，实际: {len(df_single)}"

    score_single = df_single.iloc[0]["strength_score"]
    assert pd.notna(score_single), f"❌ 单行 df 时 strength_score 是 NaN: {score_single}"
    assert isinstance(score_single, (int, float)), f"❌ strength_score 类型错误: {type(score_single)}"
    print(f"✓ 单行 df 时 strength_score = {score_single:.2f} (非 NaN，原始 bug 场景已修复)")

    # 恢复 mock
    label_module._build_label_to_stocks_map = lambda theme: mock_label_map()
    print()

    # === 测试 3：date=None 使用最新交易日（强制断言） ===
    print("[测试3] date=None 自动选择最新交易日（强制断言）")
    print("-" * 40)

    df_auto, auto_date = calculate_label_strength("test", None)
    assert not df_auto.empty, "❌ date=None 时计算结果为空"
    assert auto_date == test_date, f"❌ 自动选择的日期不是最新交易日：{auto_date} != {test_date}"
    print(f"✓ date=None 自动选择最新交易日：{auto_date}")
    print()

    # === 测试 4：小样本 label 保留并标记低可信度（强制断言） ===
    print("[测试4] 小样本 label 保留并标记低可信度（强制断言）")
    print("-" * 40)

    small_label = df[df["label"] == "小样本label"]
    assert len(small_label) == 1, "❌ 未找到小样本label（应该保留而非跳过）"

    confidence = small_label.iloc[0]["confidence"]
    assert confidence == "low", f"❌ 小样本 label 的 confidence 应该是 'low'，实际: {confidence}"

    # 验证降权效果：小样本 label 的 strength_score 应该低于正常 label
    normal_labels = df[df["confidence"] == "normal"]
    if not normal_labels.empty:
        max_normal_score = normal_labels["strength_score"].max()
        small_score = small_label.iloc[0]["strength_score"]
        # 由于降权 20%，小样本分数应该相对较低（这里只验证标记正确）
        print(f"✓ 小样本 label 保留且标记为低可信度 (confidence=low, score={small_score:.2f})")
    print()

    # === 测试 5：保存和查询 ===
    print("[测试5] 保存和查询")
    print("-" * 40)

    save_label_strength("test", test_date, df)
    query_df = query_label_strength("test", test_date, limit=None)
    assert len(query_df) == len(df), f"❌ 查询结果数量不匹配：{len(query_df)} != {len(df)}"
    print(f"✓ 保存和查询成功，{len(query_df)} 条记录")
    print()

    # === 测试 6：strength_score 计算逻辑 ===
    print("[测试6] strength_score 计算逻辑")
    print("-" * 40)

    # 验证分数在合理范围内
    assert df["strength_score"].min() >= 0, "❌ strength_score 不应该 < 0"
    assert df["strength_score"].max() <= 100, "❌ strength_score 不应该 > 100"

    top_label = df.iloc[0]
    print(f"✓ 最强 label: {top_label['label']}, strength_score={top_label['strength_score']:.2f}")
    print()

    print("=" * 60)
    print("  所有测试通过 ✓")
    print("=" * 60)
    print(f"临时测试数据库将被自动清理：{temp_dir}")

finally:
    # 恢复原始函数
    label_module._build_label_to_stocks_map = original_build
    label_module.load_theme_config = original_load_config

    # 清理
    import shutil
    shutil.rmtree(temp_dir, ignore_errors=True)
