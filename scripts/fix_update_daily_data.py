"""紧急修复：更新今日行情到数据库

问题：stock_daily 表最新数据停留在 2026-06-29
原因：data/fetcher.py 使用 baostock，可能需要手动运行
目标：确保今日（2026-07-01）行情能够入库

解决方案：
1. 运行 fetch_theme_stocks() 更新历史数据
2. 检查是否成功写入今日数据
"""
import sys
import os
from datetime import datetime

# 添加项目路径
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from theme_alpha.data.fetcher import fetch_theme_stocks
from theme_alpha.database.db import get_connection


def check_latest_data():
    """检查数据库最新日期"""
    conn = get_connection()
    cursor = conn.cursor()

    cursor.execute("SELECT MAX(date) FROM stock_daily")
    latest = cursor.fetchone()[0]

    cursor.execute("SELECT COUNT(DISTINCT code) FROM stock_daily WHERE date = ?", (latest,))
    count = cursor.fetchone()[0]

    conn.close()

    return latest, count


def main():
    print("\n" + "="*80)
    print("数据库更新 - 紧急修复")
    print("="*80 + "\n")

    # 检查当前状态
    print("[Step 1] 检查数据库当前状态...")
    latest_date, stock_count = check_latest_data()
    print(f"  最新日期: {latest_date}")
    print(f"  股票数量: {stock_count}")

    today = datetime.now().strftime("%Y-%m-%d")
    print(f"  今天日期: {today}")

    if latest_date == today:
        print(f"  ✅ 数据已是最新，无需更新")
        return

    print(f"  ⚠️  数据过期，需要更新")

    # 更新数据
    print(f"\n[Step 2] 更新主题数据...")
    print(f"  从 {latest_date} 更新到 {today}")
    print(f"  数据源: baostock")
    print()

    try:
        # 更新 AI 主题（包含监控池所有股票）
        fetch_theme_stocks("AI", days=30)

        print(f"\n[Step 3] 检查更新结果...")
        new_latest, new_count = check_latest_data()
        print(f"  更新后最新日期: {new_latest}")
        print(f"  更新后股票数量: {new_count}")

        if new_latest == today:
            print(f"\n  ✅ 数据更新成功")
        elif new_latest > latest_date:
            print(f"\n  ⚠️  数据已更新，但未到今日")
            print(f"  可能原因:")
            print(f"    - 今天是休市日")
            print(f"    - baostock 数据延迟")
            print(f"    - 当前时间早于收盘")
        else:
            print(f"\n  ❌ 数据更新失败")

    except Exception as e:
        print(f"\n  ❌ 更新失败: {e}")
        import traceback
        traceback.print_exc()

    print("\n" + "="*80 + "\n")


if __name__ == "__main__":
    main()
