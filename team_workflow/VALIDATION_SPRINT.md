# Validation Sprint — 2026-07-07 起（两周）

🧊 Architecture Freeze + Principles Freeze + Feature Freeze

---

## 禁止

- 新增架构、层级、模块
- 新增原则、评分体系
- 新增 Setup、Mode、产品功能
- 讨论新想法（直接进 Backlog）

---

## 允许（仅四类）

### ① P0 Trust Bugs

数据过期、错误板块、浮点长尾、锚点失效、表达错误、推送时间错误。

### ② Actionable 提升

交易窗口、执行方案、止损方案、First Breakout Filter、Market Regime Filter、回踩距离判断。

### ③ 每日验证报告

每天收盘输出 Validation Report，回答：

1. 今天推了什么？
2. 哪些值得推？
3. 哪些不该推？
4. 漏了什么？
5. 根因是什么？（必须定位到 Detection/Intelligence/Expression/Infrastructure）

### ④ 周度复盘

每周统计：

- Detection Rate
- Precision（命中率）
- Actionable Rate
- D级推送占比
- 推送平均时间
- Root Cause Top5

---

## 解锁条件

连续两周达标 → 解除 Feature Freeze：

- Actionable Rate ≥ 80%
- D级推送 ≤ 10%
- Trust 类问题清零

---

## 目标

不是增加功能，而是证明现有架构能够稳定创造用户价值。
