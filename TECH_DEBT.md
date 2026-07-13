# Technical Debt List — 技术债务清单

**状态**: Code Freeze（2026-07-01 起）  
**解冻条件**: 连续两个完整交易日验证通过 + 推送质量达标 + 第一批用户试运行

---

## 原则

在 Production Validation 期间：
- ✅ 允许：修复 P0/P1 Bug
- ❌ 禁止：架构调整、模块合并、文件删除、重命名、目录重组、大规模重构

所有技术债务记录在此，验证通过后统一进入 Refactor Sprint。

---

## TD-001: 验证系统模块过多

**当前状态**：
- `production_logger.py` - 生产日志
- `product_validator.py` - 产品质量评估
- `missing_opportunity_tracker.py` - 漏报统计
- `post_market_validation.py` - 收盘报告生成

共 4 个独立模块，功能重叠。

**问题**：
- 每个模块独立运行，需要多次调用
- 数据重复读取（setup_records 查询 3 次）
- 报告分散，用户需要查看多个文件

**建议**：
合并为单一 `validation.py`，一次扫描生成完整报告：
```python
# validation.py
class Validator:
    def run_validation(date):
        # 1. 读取 setup_records（一次）
        # 2. 工程验证（重复推送、状态机、Confirm）
        # 3. 产品验证（A/B/C/D 评级）
        # 4. 漏报统计（真实机会召回率）
        # 5. 生成统一报告
```

**预计收益**：
- 减少 3 个文件
- 减少 60% 重复代码
- 用户体验提升（一个报告包含所有信息）

**风险**：
- 中等：需要重新测试验证逻辑
- 需要 1-2 天开发 + 回归测试

**建议实施时间**：v5.3 重构阶段

---

## TD-002: 状态机独立模块

**当前状态**：
- `setup_state_machine.py` - 独立文件（350 行）
- `setup_bot.py` 调用其 5 个函数

**问题**：
- 状态机逻辑分散在两个文件
- 阅读代码需要频繁跳转
- 签名计算、状态查询分离，维护成本高

**建议**：
将状态机核心逻辑内联到 `setup_bot.py`：
- 保留数据库表操作为独立函数
- 签名计算、状态判断内联到 setup_bot
- 减少模块依赖

**预计收益**：
- 减少 1 个文件
- 代码更内聚，easier to read
- 减少 import 层级

**风险**：
- 高：状态机是核心逻辑，改动风险大
- 需要完整回归测试

**建议实施时间**：v5.4 或更晚（低优先级）

---

## TD-003: 测试脚本过多

**当前状态**：
- `test_signature_stability.py` - 签名测试（已验证通过）
- `validate_setup_bot.py` - 完整验证脚本（未使用）
- `post_market_validation.py` - 收盘报告

**问题**：
- 测试脚本验证通过后不再需要
- `validate_setup_bot.py` 从未真正使用
- 增加 scripts/ 目录复杂度

**建议**：
上线后移至 `archive/` 目录：
- `test_signature_stability.py` → `archive/dev_tests/`
- `validate_setup_bot.py` → `archive/dev_tests/`
- 保留 `post_market_validation.py`（生产使用）

**预计收益**：
- 减少 scripts/ 目录文件数
- 明确区分"开发测试"和"生产工具"

**风险**：
- 低：仅移动文件，不删除

**建议实施时间**：v5.2（上线后立即执行）

---

## TD-004: 配置文件分散

**当前状态**：
- `config/setup_emergency.json` - 紧急模式
- `config/setup_debug.json` - 调试模式
- `config/notification.json` - 通知配置
- `config/signals.json` - 信号配置

**问题**：
- 配置分散在 4 个文件
- 部分配置功能重叠（emergency 和 debug 都控制推送行为）
- 修改配置需要改多个文件

**建议**：
合并为 `config/setup_config.json`：
```json
{
  "mode": "production",  // production | debug | emergency
  "push": {
    "enabled": true,
    "max_per_stock_per_day": 1,
    "max_daily": 15
  },
  "logging": {
    "production_debug": true,
    "full_decision_chain": true
  }
}
```

**预计收益**：
- 减少 2 个配置文件
- 配置集中管理
- 避免配置冲突

**风险**：
- 中等：需要更新所有读取配置的代码
- 需要回归测试

**建议实施时间**：v5.3 重构阶段

---

## TD-005: 文档过多且重复

**当前状态**：
- `SETUP_BOT_FIX_P0.md` - 首次修复记录
- `SETUP_BOT_FIX_V2.md` - 第二次修复记录
- `VALIDATION_REPORT.md` - 验证报告
- `PRODUCTION_VALIDATION_GUIDE.md` - 生产验证指南
- `PRODUCT_VALIDATION_GUIDE.md` - 产品验证指南

**问题**：
- 5 个文档，部分内容重复
- 新人不知道应该读哪个
- 历史修复记录对上线版本无用

**建议**：
保留 2 个核心文档，归档其他：
- 保留：`VALIDATION_GUIDE.md`（合并生产+产品验证）
- 保留：`README.md`（快速上手）
- 归档：`SETUP_BOT_FIX_*.md` → `archive/fix_history/`
- 归档：`VALIDATION_REPORT.md` → `logs/`（每日生成）

**预计收益**：
- 减少 3 个根目录文档
- 文档结构清晰

**风险**：
- 低：仅移动和合并文档

**建议实施时间**：v5.2（上线后立即执行）

---

## TD-006: Setup 检测器代码重复

**当前状态**：
`trade_setup.py` 中：
- `detect_dip_buy_setup()` - 185 行
- `detect_breakout_setup()` - 150 行
- `detect_dragon_return_setup()` - 120 行

每个函数都重复：
- 数据加载
- 确认层检查
- 优先级计算
- TradeSetup 构造

**问题**：
- 代码重复率 ~40%
- 修改确认层逻辑需要改 3 个地方
- 新增 Setup 类型需要复制大量代码

**建议**：
提取公共逻辑：
```python
def _load_stock_data(code):
    # 公共数据加载

def _confirm_opportunity(current_price, support_price, conditions):
    # 公共确认层

def detect_dip_buy_setup(...):
    data = _load_stock_data(code)
    if not _confirm_opportunity(...):
        return None
    # 只保留低吸特有逻辑
```

**预计收益**：
- 减少 ~200 行重复代码
- 修改确认层只需改一处
- 新增 Setup 类型更容易

**风险**：
- 高：核心 Setup 检测逻辑，改动风险大
- 需要完整回归测试

**建议实施时间**：v5.4 或更晚（低优先级）

---

## TD-007: 签名计算分散

**当前状态**：
- `setup_state_machine.py` 定义签名计算
- `setup_bot.py` 重新 import 用于日志
- `test_signature_stability.py` 复制签名计算逻辑

**问题**：
- 签名计算逻辑出现在 3 个地方
- 测试脚本复制代码（为了无依赖运行）
- 如果修改签名算法，需要改多处

**建议**：
将签名计算提取为独立工具函数：
```python
# utils/signature.py
def calculate_setup_signature(code, setup_type, support_price, trigger_pattern):
    ...
```

所有模块调用同一函数。

**预计收益**：
- 签名计算统一管理
- 测试脚本直接调用，不用复制

**风险**：
- 低：签名已验证稳定，提取为工具函数风险小

**建议实施时间**：v5.3 重构阶段

---

## TD-008: 数据库查询重复

**当前状态**：
多个模块都查询 `setup_records` 表：
- `setup_tracker.py` - 计算表现
- `product_validator.py` - 评估质量
- `production_logger.py` - 生成报告

**问题**：
- 相同数据查询 3 次
- 增加数据库负载
- 数据一致性风险

**建议**：
收盘后一次性读取，传递给各模块：
```python
# 收盘后
records = load_setup_records(date)
engineering_report = validate_engineering(records)
product_report = validate_product(records)
missing_report = check_missing_opportunities(records)
```

**预计收益**：
- 减少 66% 数据库查询
- 数据一致性保证
- 性能提升

**风险**：
- 低：只是调整数据传递方式

**建议实施时间**：v5.3 重构阶段（配合 TD-001）

---

## TD-009: 日志输出混乱

**当前状态**：
日志输出到多处：
- 控制台 print
- `logs/production_debug_YYYY-MM-DD.log`
- `logs/production_debug_YYYY-MM-DD.json`
- `logs/validation_report_YYYY-MM-DD.txt`
- `logs/product_validation_YYYY-MM-DD.json`
- `logs/missing_opportunity_YYYY-MM-DD.json`

**问题**：
- 一次扫描生成 6 个日志文件
- 查找信息需要打开多个文件
- 日志格式不统一（txt/json 混合）

**建议**：
统一为结构化日志：
```
logs/
  2026-07-02/
    scan.log          # 扫描日志
    decisions.jsonl   # 决策链（每行一个JSON）
    validation.json   # 验证报告
    summary.txt       # 人类可读摘要
```

**预计收益**：
- 日志结构清晰
- 易于查询和分析
- 减少文件数

**风险**：
- 中等：涉及所有日志输出代码

**建议实施时间**：v5.3 重构阶段

---

## TD-010: 未使用的导入和函数

**当前状态**：
多个文件包含未使用的 import 和函数（通过 lint 工具可发现）。

**问题**：
- 增加代码体积
- 误导阅读者

**建议**：
运行 `pylint` 或 `ruff`，清理未使用代码。

**预计收益**：
- 减少 ~5% 代码量
- 代码更清晰

**风险**：
- 低：自动化工具，风险可控

**建议实施时间**：v5.2（上线后立即执行）

---

## 复杂度统计

| 类别 | 当前文件数 | 重构后目标 | 减少 |
|------|-----------|-----------|------|
| 核心模块 | 12 | 9 | -3 |
| 配置文件 | 4 | 2 | -2 |
| 测试脚本 | 3 | 1 | -2 |
| 文档 | 5 | 2 | -3 |
| **总计** | **24** | **14** | **-10 (42%)** |

---

## 重构路线图

### v5.2 — 上线后清理（低风险）
- 归档测试脚本（TD-003）
- 合并文档（TD-005）
- 清理未使用代码（TD-010）

**时间**：1 天  
**风险**：低

### v5.3 — 验证系统重构（中风险）
- 合并验证模块（TD-001）
- 统一配置文件（TD-004）
- 优化数据查询（TD-008）
- 签名计算提取（TD-007）
- 统一日志输出（TD-009）

**时间**：3-5 天  
**风险**：中  
**需要**：完整回归测试

### v5.4 — 核心逻辑重构（高风险）
- Setup 检测器去重（TD-006）
- 状态机内联（TD-002，可选）

**时间**：5-7 天  
**风险**：高  
**需要**：完整回归测试 + 历史数据验证

---

## 执行条件

**当前阶段**: Production Validation（Code Freeze）

**解冻条件**（全部满足）：
1. ✓ 连续两个完整交易日零重复推送
2. ✓ 没有严重误报
3. ✓ 推送质量达到上线标准
4. ✓ 第一批用户开始试运行

**在此之前**：
- ❌ 不删除任何经过验证的代码
- ❌ 不合并任何核心模块
- ❌ 不调整目录结构
- ✅ 只修复 P0/P1 Bug

---

## 优先级

**P0（必须做）**：
- TD-001（验证系统合并）- 显著提升用户体验
- TD-003（归档测试脚本）- 保持项目清洁

**P1（应该做）**：
- TD-004（配置文件统一）- 减少配置冲突
- TD-005（文档合并）- 降低学习成本
- TD-008（数据查询优化）- 性能提升

**P2（可以做）**：
- TD-007（签名计算提取）- 代码更清晰
- TD-009（日志统一）- 易于分析
- TD-010（清理未使用代码）- 减少噪音

**P3（延后）**：
- TD-002（状态机内联）- 收益不明显
- TD-006（检测器去重）- 风险高，非紧急

---

**当前状态**: 记录完成，等待验证通过后执行

**下次更新**: 验证通过后，进入 Refactor Sprint
