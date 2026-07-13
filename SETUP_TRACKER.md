# Setup Performance Tracker — Setup表现追踪系统

## 🎯 目标

**数据驱动的规则优化**

不再凭感觉调整阈值，而是基于真实统计数据优化Setup检测规则。

---

## 📊 追踪内容

### 1. 推送时自动记录
每个推送的Setup自动生成唯一ID并记录：
- Setup基本信息（标的、类型、优先级）
- 价格信息（推送价、执行价、止损价）
- 触发原因（为什么是现在）
- 市场环境（指数强度、情绪水平）

### 2. 收盘后自动计算
每天收盘后自动计算：
- **MFE**（Maximum Favorable Excursion）：最高涨幅
- **MAE**（Maximum Adverse Excursion）：最大回撤
- **收盘收益**：相对推送价的收益率
- **是否止损**：是否触发预设止损价
- **是否达标**：是否涨幅>5%
- **失败原因**：如果失败，分析原因

### 3. 每日统计汇总
按Setup类型统计：
- 成功率（胜率）
- 平均收益
- 盈亏比
- 平均MFE/MAE
- 止损率

---

## 🗄️ 数据库结构

### setup_records（Setup记录表）
```sql
setup_id TEXT PRIMARY KEY,
push_time TEXT,
push_date TEXT,

-- Setup信息
code, name, sector, setup_type, priority,

-- 价格信息
push_price, entry_price_low, entry_price_high, stop_loss_price,

-- 市场环境
market_strength, emotion_level,

-- 结果（收盘后填入）
close_price, max_price, min_price,
mfe, mae, close_return,

-- 状态
is_stop_loss, is_target_hit, result_status,
failure_reason
```

### setup_daily_stats（每日统计表）
```sql
date, setup_type,

-- 基础统计
total_count, win_count, loss_count,

-- 收益统计
avg_return, max_return, min_return,

-- 成功率
win_rate,

-- 盈亏比
avg_win, avg_loss, profit_loss_ratio,

-- MFE/MAE
avg_mfe, avg_mae,

-- 止损率
stop_loss_rate
```

---

## 🔄 自动化流程

### 盘中（推送Setup时）
```python
# setup_bot.py
setup_id = record_setup_push(setup, market_env)
# 自动记录到setup_records表
```

### 收盘后（15:05）
```bash
python run_monitor.py post
```

自动执行：
1. **计算Setup结果**
   - 读取当天K线数据
   - 计算MFE、MAE、收盘收益
   - 判断是否止损、是否达标
   - 分析失败原因

2. **生成每日统计**
   - 按Setup类型汇总
   - 计算胜率、盈亏比

3. **推送复盘报告**
   - 飞书推送当日Setup表现
   - 最佳/最差案例
   - 失败原因分布
   - 优化建议

---

## 📈 复盘报告示例

```
━━━━━━━━━━━━━━
📊 Setup复盘报告 (2026-06-20)

📈 Setup表现：

【低吸】
  推送：3个
  胜率：66.7% (2胜1负)
  平均收益：2.35%
  盈亏比：3.2
  平均MFE：4.5%
  平均MAE：-1.2%
  止损率：0.0%

【突破】
  推送：2个
  胜率：50.0% (1胜1负)
  平均收益：1.20%
  盈亏比：1.8
  平均MFE：6.8%
  平均MAE：-2.5%
  止损率：50.0%

🏆 最佳Setup：
  • 中际旭创 低吸 +5.6%
    回踩高量实底120.00企稳，长下影，缩量

⚠️ 最差Setup：
  • 新易盛 突破 -3.2%
    失败原因：触发止损

📉 失败原因分布：
  • 触发止损：1次
  • 未达预期：1次

💡 优化建议：
  • 突破Setup止损率过高(50%)，建议调整止损位
  • 低吸Setup胜率良好(66.7%)，可保持当前策略
━━━━━━━━━━━━━━
```

---

## 📊 数据驱动优化

### 基于数据的决策

**不再凭感觉**：
- ❌ "感觉低吸Setup不够准，把阈值提高"
- ✅ "数据显示低吸胜率66.7%，盈亏比3.2，保持策略"

**发现真实问题**：
- ✅ "突破Setup止损率50%，平均MAE-2.5%，说明止损位设置不合理"
- ✅ "龙回头Setup推送0个，优先级阈值可能过高"

### 迭代优化流程

```
1. 运行7天，收集数据
   ↓
2. 分析Setup复盘报告
   - 哪类Setup胜率高？
   - 哪类Setup盈亏比好？
   - 哪类Setup止损率高？
   ↓
3. 调整规则
   - 提高优秀Setup的优先级
   - 优化止损位置
   - 调整入场条件
   ↓
4. 再运行7天，对比数据
   ↓
5. 持续迭代
```

---

## 📁 核心文件

| 文件 | 说明 |
|------|------|
| `engines/setup_tracker.py` | Setup追踪核心（记录/计算/统计）|
| `engines/setup_review.py` | 复盘报告生成 |
| `scripts/process_setup_results.py` | 盘后处理脚本 |
| `run_monitor.py` | 已集成盘后处理 |

---

## 🚀 使用方式

### 自动运行（推荐）
```bash
# 盘后自动计算并推送复盘报告
python run_monitor.py post
```

### 手动查询
```python
from theme_alpha.engines.setup_review import generate_setup_review_report

# 查看指定日期
report = generate_setup_review_report("2026-06-20")
print(report)

# 查看周报
from theme_alpha.engines.setup_review import generate_period_review_report
report = generate_period_review_report(days=7)
print(report)
```

### 初始化数据库
```python
from theme_alpha.engines.setup_tracker import init_setup_tracker_tables
init_setup_tracker_tables()
```

---

## 📊 关键指标说明

### MFE（Maximum Favorable Excursion）
- 最高涨幅 = (最高价 / 推送价 - 1) × 100%
- 反映Setup的"天花板"
- 如果MFE很高但收盘收益低 → 未能及时止盈

### MAE（Maximum Adverse Excursion）
- 最大回撤 = (最低价 / 推送价 - 1) × 100%
- 反映Setup的"风险"
- 如果MAE很大 → 入场时机不佳或止损位不合理

### 盈亏比（Profit/Loss Ratio）
- 盈亏比 = |平均盈利| / |平均亏损|
- 盈亏比>2 说明"赚得多亏得少"
- 即使胜率50%，盈亏比3也能盈利

### 止损率
- 触发止损次数 / 总推送次数
- 止损率>30% → 止损位可能设置不合理
- 止损率<10% → 止损位可能太宽松

---

## ✨ 核心价值

1. **客观评估** - 不再凭感觉，用数据说话
2. **发现问题** - 失败原因分布暴露系统性问题
3. **迭代优化** - 基于真实表现调整规则
4. **长期改进** - 持续追踪，持续优化

**Theme Alpha从"拍脑袋调参"升级为"数据驱动优化"！**

---

## 📚 更多文档

- **Setup Bot**: `SETUP_BOT.md`
- **完整架构**: `ARCHITECTURE.md`
- **快速启动**: `QUICKSTART.md`
