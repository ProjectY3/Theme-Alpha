# Theme Alpha — Team Workflow（冲刺阶段）

**版本**: v1.1 — Feature Freeze  
**生效日期**: 2026-07-01  
**状态**: 🔒 STABLE — 四层架构稳定

---

## 系统不变量

| # | 不变量 | 验证方式 |
|---|--------|----------|
| 1 | Detection 只发现，不判断 | 不包含 relative_edge / shadow_mode / 推送决策 |
| 2 | Intelligence 只解释，不重检 | 不调用 Detection 函数 |
| 3 | Expression 只表达，不算计 | 不包含 if/判断逻辑 |
| 4 | Push 只投递，不决策 | 不包含信号筛选 |
| 5 | **Intelligence 必须压缩** | 输出 N(候选) → M(入选)，M < N 才算有效。若 M ≈ N → 架构退化告警 |

---

## 当前阶段：试运营验证
**目标**: 十天内交付稳定可收费版本

---

## 当前阶段：上线冲刺

**不是功能更多，是稳定。**

### 最小闭环（唯一跑道）

```
Trade Setup (run_monitor.py once, 每3分钟)
  → 检测 3 种 Setup（低吸/突破/龙回头）
  → 优先级 ≥4 推送
  ↓
Feishu Push
  → 推送到「云阳雨」群（多多 Bot）
  ↓
Production Log (production_logger.py)
  → 记录完整决策链到 logs/production_debug_YYYY-MM-DD.json
  ↓
QA Validation (QA Agent cron, 15:32)
  → 读证据 → PASS / FAIL
```

---

## 当前运行中的 Cron

| 时间 | Job ID | 名称 | 状态 |
|------|--------|------|------|
| 8:30 | `de6082d47877` | 盘前预测 | ✅ running |
| */3 9-14 | `a2410febb2d5` | 盘中监控 | ✅ running |
| 15:00 | `c511d3d84fee` | 盘中收尾 | ✅ running |
| 15:30 | `310ddc8014a4` | 盘后复盘 | ✅ running |
| **15:32** | **`1c2927c2d6f6`** | **QA Agent** | ✅ running |
| 15:37 | `2612a4fcf55e` | Product Agent | ⏸️ paused |
| 15:42 | `ee5c6dd6d78f` | Daily Report | ⏸️ paused |

---

## 暂停模块

| 模块 | 状态 | 原因 |
|------|------|------|
| Product Agent | ⏸️ cron paused | Feature Freeze |
| Daily Report | ⏸️ cron paused | Feature Freeze |
| Research Agent | ⏸️ 未开始 | Feature Freeze |
| Governor | ⏸️ 未开始 | Feature Freeze |
| Metrics Center | ⏸️ 未开始 | Feature Freeze |
| Dashboard | ⏸️ 未开始 | Feature Freeze |
| 新闻系统 | ⏸️ 未开始 | Feature Freeze |
| RAG | ⏸️ 未开始 | Feature Freeze |
| 微服务拆分 | ⏸️ 未开始 | Feature Freeze |

全部归档在 `BACKLOG.md`。

---

## 冲刺验收标准

连续两个完整交易日同时满足：

| # | 验收项 | 标准 | 验证者 |
|---|--------|------|--------|
| 1 | 零重复推送 | duplicate_push_count = 0 | QA Agent |
| 2 | 零 Confirm Failed 推送 | confirm_failed_pushes = 0 | QA Agent |
| 3 | 零 ACTIVE 重复推送 | active_repeat_pushes = 0 | QA Agent |
| 4 | 推送到达率 | 100% push_success | QA Agent |
| 5 | 垃圾推送率 | ≤ 20%（C+D 级推送占比） | QA Agent + 人工 |
| 6 | 无伪 Setup | 没有"已跌破还说企稳" | 人工 |

> **推送数量不设固定限制**——当天只有 2 条高质量机会就推 2 条，有 12 条值得推就推 12 条。质量优先，数量是结果不是目标。

---

## 用户只需要看

QA Agent 输出: `E:\CC-test\theme_alpha\logs\qa_report_YYYY-MM-DD.json`

---

## 解冻条件

连续两个交易日 QA Agent 输出 PASS → 进入 Beta 验收 → 评审 BACKLOG → 解冻 Product Agent 和 Daily Report
