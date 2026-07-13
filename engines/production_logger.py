"""Production Debug Logger — 生产环境调试日志

记录每次真实扫描的完整决策链：
- 扫描时间
- 股票代码、Setup 类型、Signature
- 当前状态（NEW/CONFIRMED/ACTIVE/INVALID）
- Confirm 检查结果
- 状态机决策
- 是否推送及原因
- 推送结果

每次飞书推送必须能在日志中找到完整决策链。
"""
import os
import json
from datetime import datetime
from pathlib import Path


class ProductionDebugLogger:
    """生产环境调试日志"""

    def __init__(self, log_dir: str = "logs"):
        self.log_dir = log_dir
        Path(log_dir).mkdir(parents=True, exist_ok=True)

        # 当日日志文件
        today = datetime.now().strftime("%Y-%m-%d")
        self.log_file = os.path.join(log_dir, f"production_debug_{today}.log")
        self.json_file = os.path.join(log_dir, f"production_debug_{today}.json")

        # 内存缓存（用于生成报告）
        self.scan_records = []
        self.setup_records = []
        self.push_records = []

    def log_scan_start(self, scan_id: str, watchlist_count: int):
        """记录扫描开始"""
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        msg = f"\n{'='*100}\n"
        msg += f"[SCAN START] {timestamp} | Scan ID: {scan_id}\n"
        msg += f"  Watchlist: {watchlist_count} stocks\n"
        msg += f"{'='*100}\n"

        self._write_log(msg)

        self.scan_records.append({
            "scan_id": scan_id,
            "timestamp": timestamp,
            "watchlist_count": watchlist_count,
            "setups_found": 0,
            "setups_pushed": 0,
        })

    def log_setup_decision(
        self,
        scan_id: str,
        code: str,
        name: str,
        setup_type: str,
        signature: str,
        current_price: float,
        support_price: float,
        trigger_reason: str,
        trigger_pattern: str,
        state: str,
        is_confirmed: bool,
        confirmation_reasons: list,
        decision: str,
        reason: str,
        pushed: bool,
        push_success: bool = None,
    ):
        """记录 Setup 决策链"""
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]

        msg = f"\n[SETUP] {timestamp} | {code} ({name}) {setup_type}\n"
        msg += f"  Signature: {signature}\n"
        msg += f"  Price: {current_price:.2f} | Support: {support_price:.2f}\n"
        msg += f"  Trigger: {trigger_reason}\n"
        msg += f"  Pattern: {trigger_pattern}\n"
        msg += f"  State: {state if state else 'NEW'}\n"
        msg += f"  Confirmed: {is_confirmed}\n"
        msg += f"  Confirmation Reasons: {confirmation_reasons}\n"
        msg += f"  Decision: {decision}\n"
        msg += f"  Reason: {reason}\n"
        msg += f"  Pushed: {pushed}\n"

        if pushed:
            msg += f"  Push Success: {push_success}\n"

        msg += f"{'-'*100}\n"

        self._write_log(msg)

        # 记录到内存
        record = {
            "scan_id": scan_id,
            "timestamp": timestamp,
            "code": code,
            "name": name,
            "setup_type": setup_type,
            "signature": signature,
            "current_price": current_price,
            "support_price": support_price,
            "trigger_reason": trigger_reason,
            "trigger_pattern": trigger_pattern,
            "state": state if state else "NEW",
            "is_confirmed": is_confirmed,
            "confirmation_reasons": confirmation_reasons,
            "decision": decision,
            "reason": reason,
            "pushed": pushed,
            "push_success": push_success,
        }

        self.setup_records.append(record)

        if pushed:
            self.push_records.append(record)

    def log_scan_end(self, scan_id: str, setups_found: int, setups_pushed: int):
        """记录扫描结束"""
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        msg = f"\n[SCAN END] {timestamp} | Scan ID: {scan_id}\n"
        msg += f"  Setups Found: {setups_found}\n"
        msg += f"  Setups Pushed: {setups_pushed}\n"
        msg += f"{'='*100}\n\n"

        self._write_log(msg)

        # 更新扫描记录
        for record in self.scan_records:
            if record["scan_id"] == scan_id:
                record["setups_found"] = setups_found
                record["setups_pushed"] = setups_pushed
                break

    def _write_log(self, msg: str):
        """写入日志文件"""
        with open(self.log_file, "a", encoding="utf-8") as f:
            f.write(msg)

    def save_json(self):
        """保存 JSON 格式（用于分析）"""
        data = {
            "scans": self.scan_records,
            "setups": self.setup_records,
            "pushes": self.push_records,
        }

        with open(self.json_file, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

    def generate_validation_report(self) -> dict:
        """生成验证报告"""
        report = {
            "date": datetime.now().strftime("%Y-%m-%d"),
            "scan_count": len(self.scan_records),
            "setup_count": len(self.setup_records),
            "push_count": len(self.push_records),
            "active_skip_count": 0,
            "confirm_failed_count": 0,
            "duplicate_push_count": 0,
            "state_transitions": {},
            "validation_result": "PASS",
            "failures": [],
        }

        # 统计 ACTIVE 跳过次数
        for record in self.setup_records:
            if record["state"] == "ACTIVE" and record["decision"] == "SKIP":
                report["active_skip_count"] += 1

        # 统计 Confirm Failed 次数
        for record in self.setup_records:
            if not record["is_confirmed"]:
                report["confirm_failed_count"] += 1
                # 检查是否仍然推送（严重错误）
                if record["pushed"]:
                    report["validation_result"] = "FAIL"
                    report["failures"].append(
                        f"Confirm Failed 但仍然推送: {record['code']} {record['setup_type']} at {record['timestamp']}"
                    )

        # 检查重复推送
        push_signatures = {}
        for record in self.push_records:
            sig = record["signature"]
            if sig in push_signatures:
                report["duplicate_push_count"] += 1
                report["validation_result"] = "FAIL"
                report["failures"].append(
                    f"重复推送: {record['code']} {record['setup_type']} "
                    f"(首次: {push_signatures[sig]}, 重复: {record['timestamp']})"
                )
            else:
                push_signatures[sig] = record["timestamp"]

        # 统计状态迁移
        state_transitions = {}
        for record in self.setup_records:
            key = f"{record['state']} -> {record['decision']}"
            state_transitions[key] = state_transitions.get(key, 0) + 1

        report["state_transitions"] = state_transitions

        return report

    def print_validation_report(self):
        """打印验证报告"""
        report = self.generate_validation_report()

        print("\n" + "="*100)
        print("生产环境验证报告 - Production Validation Report")
        print("="*100)
        print(f"\n日期: {report['date']}")
        print(f"\n【基础统计】")
        print(f"  扫描次数: {report['scan_count']}")
        print(f"  生成 Setup 数量: {report['setup_count']}")
        print(f"  实际推送数量: {report['push_count']}")

        print(f"\n【状态机统计】")
        print(f"  ACTIVE 跳过次数: {report['active_skip_count']}")
        print(f"  Confirm Failed 次数: {report['confirm_failed_count']}")

        print(f"\n【关键指标】")
        print(f"  重复推送次数: {report['duplicate_push_count']}")

        if report["duplicate_push_count"] > 0:
            print(f"    ❌ 验证失败：存在重复推送")
        else:
            print(f"    ✅ 无重复推送")

        print(f"\n【状态迁移统计】")
        for transition, count in sorted(report['state_transitions'].items()):
            print(f"  {transition}: {count} 次")

        print(f"\n【验收结果】")
        if report["validation_result"] == "PASS":
            print(f"  ✅ 验证通过")
        else:
            print(f"  ❌ 验证失败")
            print(f"\n【失败原因】")
            for failure in report["failures"]:
                print(f"    - {failure}")

        print("="*100 + "\n")

        # 保存报告到文件
        report_file = os.path.join(
            self.log_dir,
            f"validation_report_{report['date']}.txt"
        )
        with open(report_file, "w", encoding="utf-8") as f:
            f.write("="*100 + "\n")
            f.write("生产环境验证报告 - Production Validation Report\n")
            f.write("="*100 + "\n\n")
            f.write(json.dumps(report, ensure_ascii=False, indent=2))

        return report


# 全局日志实例
_logger = None

def get_logger() -> ProductionDebugLogger:
    """获取全局日志实例"""
    global _logger
    if _logger is None:
        _logger = ProductionDebugLogger()
    return _logger
