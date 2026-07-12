"""快速语法检查"""
import sys
sys.path.insert(0, ".")

try:
    print("检查 config/__init__.py...")
    from theme_alpha.config import load_label_config
    print("✓ config 模块导入成功")

    print("检查 database/db.py...")
    from theme_alpha.database.db import save_label_strength, query_label_strength
    print("✓ db 模块导入成功")

    print("检查 engines/label.py...")
    from theme_alpha.engines.label import calculate_label_strength, build_and_save_label_strength
    print("✓ label 模块导入成功")

    print("\n所有模块语法检查通过 ✓")
except Exception as e:
    print(f"\n语法错误：{e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)
