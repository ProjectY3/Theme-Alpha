"""盘中实时监控 —— 交易时段持续运行

用法：
  python scripts/run_intraday_monitor.py --theme AI --interval 180

interval: 扫描间隔（秒），默认 180 秒（3分钟）
可以放 cron 里，或者直接前台跑。
"""
import argparse
import sys
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))


# A股交易时段：9:30-11:30, 13:00-15:00
MORNING_START = (9, 30)
MORNING_END = (11, 30)
AFTERNOON_START = (13, 0)
AFTERNOON_END = (15, 0)


def is_trading_time() -> bool:
    """判断当前是否在 A 股交易时段"""
    now = datetime.now()
    t = (now.hour, now.minute)
    return (
        MORNING_START <= t <= MORNING_END
        or AFTERNOON_START <= t <= AFTERNOON_END
    )


def is_weekday() -> bool:
    """判断是否是工作日（周一到周五）"""
    return datetime.now().weekday() < 5


def wait_until_trading() -> None:
    """等到下一个交易时段开始"""
    while not (is_weekday() and is_trading_time()):
        if not is_weekday():
            print(f"[{datetime.now():%H:%M:%S}] 非交易日，等待中...")
            time.sleep(3600)
        else:
            now = datetime.now()
            t = (now.hour, now.minute)
            if t < MORNING_START:
                wait_sec = (MORNING_START[0] - now.hour) * 3600 + (MORNING_START[1] - now.minute) * 60
                print(f"[{now:%H:%M:%S}] 距开盘还有 {wait_sec // 60} 分钟，等待中...")
                time.sleep(min(wait_sec, 600))
            elif MORNING_END < t < AFTERNOON_START:
                wait_sec = (AFTERNOON_START[0] - now.hour) * 3600 + (AFTERNOON_START[1] - now.minute) * 60
                print(f"[{now:%H:%M:%S}] 午休中，距下午开盘还有 {wait_sec // 60} 分钟...")
                time.sleep(min(wait_sec, 600))
            else:
                time.sleep(60)


def run_intraday_loop(theme: str = "AI", interval: int = 180):
    """盘中监控主循环"""
    from theme_alpha.engines.intraday_monitor import run_intraday_scan

    print("=" * 60)
    print(f"  盘中实时监控 — {theme}")
    print(f"  扫描间隔: {interval} 秒")
    print("=" * 60)
    print()

    tick = 0
    while True:
        if not is_weekday():
            print(f"[{datetime.now():%H:%M:%S}] 非交易日，休眠 1 小时")
            time.sleep(3600)
            continue

        if not is_trading_time():
            wait_until_trading()
            continue

        tick += 1
        print(f"\n[{datetime.now():%H:%M:%S}] 第 {tick} 次扫描 ———————")
        try:
            result = run_intraday_scan(push=True)
            print(f"  扫描 {result['scanned']} 只, {len(result['decisions'])} 个决策, 推送 {result['pushed']}")
        except Exception as e:
            print(f"  [ERROR] 扫描异常: {e}")

        # 等到下次扫描
        time.sleep(interval)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="盘中实时监控")
    parser.add_argument("--theme", default="AI", help="主题名称")
    parser.add_argument("--interval", type=int, default=180, help="扫描间隔（秒），默认 180")
    parser.add_argument("--once", action="store_true", help="单次扫描后退出（供 cron 使用）")
    args = parser.parse_args()

    if args.once:
        if not is_weekday():
            print(f"[{datetime.now():%H:%M:%S}] 非交易日，跳过")
            sys.exit(0)
        if not is_trading_time():
            print(f"[{datetime.now():%H:%M:%S}] 非交易时段，跳过")
            sys.exit(0)
        from theme_alpha.engines.intraday_monitor import run_intraday_scan
        print(f"[{datetime.now():%H:%M:%S}] 盘中单次扫描 ———————")
        result = run_intraday_scan(push=True)
        print(f"  扫描 {result['scanned']} 只, {len(result['decisions'])} 个决策, 推送 {result['pushed']}")
        sys.exit(0)
    else:
        run_intraday_loop(theme=args.theme, interval=args.interval)
