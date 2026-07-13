# Backlog Review — 所有未完成想法分类归档

**原则**: 不讨论实现，只分类。每个 Backlog 注明问题、价值、证据、优先级、是否符合 FIRST_PRINCIPLES。

**最后更新**: 2026-07-05（Validation Weekend）

---

## 分类标准

- **Detection**: 发现机会的能力（监控池、量价特征、Setup 规则）
- **Intelligence**: 为什么值得关注（Context、消息面、板块位置、排序压缩）
- **Expression**: 怎么表达（Setup 格式化、卡片推送文案、Narrative 翻译）
- **Push**: 推送策略（频率、节奏、去重、冷却期、Shadow/Trend Mode 上线）
- **Report**: 报告体系（盘前 Playbook、盘后验证、Metrics 报告）
- **Infrastructure**: 基础设施（数据管道、DB、Cron、通道、部署）

---

## Detection Backlog

### B-D-01: 监控池扩充（设备/材料/新能源方向）
问题: 当前 66 只票以 AI/光通信/PCB 为核心，完全不覆盖设备/材料/新能源方向。Replay 证明 56% 大涨票不在监控池中。
价值: Detection 覆盖率从 6.4% 提升至估计 15-20%。
证据: Replay 10 阶段全量数据 —— missed_in_pool 占总漏报的绝大部分。
优先级: P0（最高）。符合 FIRST_PRINCIPLES：帮助用户发现更多决策机会。
是否修改系统: 是（新增标的，不改规则）。

### B-D-02: 低吸 Setup 在非暴跌日关闭
问题: 低吸在多数行情中给出 D/C 级信号（三花/鸣志/海康），仅在暴跌次日有一定价值（如 4/8 三花 +6.0%）。
价值: 减少 D 级占比从 43% 降至估计 30%。
证据: Replay 全量——低吸几乎不出 A 级。已有 INTELLIGENCE_KB R2 针对暴跌日降权，但降权不够，需要直接关闭。
优先级: P1。符合 FIRST_PRINCIPLES：减少噪音 = 提升决策质量。
是否修改系统: 是（修改低吸触发条件）。

### B-D-03: Trend Mode 正式上线
问题: Volume Mode 覆盖率太低（6.4%），Trend Mode 回测证明可独立覆盖 31.8% 的增量机会。
价值: Detection 覆盖率从 6.4% 提升至 30%+。
证据: Trend Mode 回测：221/695 独立增量，收益 A 级 28%，误报率 33%。
优先级: P1。符合 FIRST_PRINCIPLES：直接提升决策机会覆盖面。
是否修改系统: 是。当前在 Shadow，Paper Trading 数据够后上线。

### B-D-04: 涨停次日冷却期
问题: 涨停票次日再推送几乎都是 D 级（顺灏 5/12 为例 -8.4%）。
价值: 减少 D 级误报。
证据: DECISION_KB KB-20260512-014, KB-20260514-015。
优先级: P2。符合 FIRST_PRINCIPLES：减少误导信号。
是否修改系统: 是（状态机新增冷却规则）。

### B-D-05: 同票 3 日高波动冷却期
问题: 顺灏/钧达/三花等票连续 3+ 天重复推送，多次 D 级。
价值: 减少重复推送噪音。
证据: DECISION_KB KB-20260514-015。
优先级: P2。
是否修改系统: 是（状态机新增冷却规则）。

---

## Intelligence Backlog

### B-I-01: 暴跌日全局降权
问题: 大盘 avg<-2% 时，所有 Setup 的突破信号不可靠（澜起 7/2 突破→-14.8%）。
价值: 暴跌日 D 级占比从高位下降。
证据: INTELLIGENCE_KB R2（已针对低吸）+ DECISION_KB KB-20260702-007（突破也需要）。
优先级: P1。符合 FIRST_PRINCIPLES：环境适配 = 提升决策质量。
是否修改系统: 是（Intelligence 新增 market_state 依赖降权）。

### B-I-02: Intelligence 压缩率从 8% 提升到 30%+
问题: 当前 Intelligence 几乎无过滤（92% 候选直通推送），D 级占比 43%。
价值: 减少噪音推送量。
证据: Replay 全量——Intelligence avg compression 仅 8%。
优先级: P2。符合 FIRST_PRINCIPLES：过滤 > 发现。
是否修改系统: 是。但需验证不误杀（当前误杀率 0%）。

### B-I-03: Context 层接入（消息面→解释面）
问题: 当前 Setup 推送只有技术面数据，没有"为什么"。“技术面发现异常 → 自动搜新闻/公告” 是 ROADMAP 中的 Context 层，未实现。
价值: 每条推送多一层解释，提升用户决策信心。
证据: ROADMAP.md 设计已确认。无反对证据。
优先级: P3（长期）。符合 FIRST_PRINCIPLES：从 Detection 走向 Intelligence。
是否修改系统: 是（新增 Context 引擎）。但 Feature Freeze 中，不进当前 Sprint。

---

## Expression Backlog

### B-E-01: 板块映射表统一
问题: 当前推送中板块标签不一致，需要统一映射为业务名称。
价值: 用户理解一致。
证据: PRODUCT_REVIEW.md 已确认。
优先级: P2。已完成？需确认状态。

### B-E-02: 相对优势字段一句话化
问题: 当前 relative_edge 字段太长/不简洁。
价值: 推送卡片更精炼。
证据: PRODUCT_REVIEW.md。
优先级: P3。

---

## Push Backlog

### B-P-01: Trend Mode 推送上线（同 B-D-03）
状态: Paper Trading 中，待验证后上线。
优先级: P1。

### B-P-02: 状态机跨日重复拦截优化
问题: 状态机一刀切 CONFIRMED→ACTIVE 不重复推送，但跨日出现且 priority≥5 时应允许再推。
价值: 回收 28 次有效机会（参考 INTELLIGENCE_KB 过滤层根因）。
证据: trace_filtered.py 分析。
优先级: P2。
是否修改系统: 是（状态机新增跨日重推条件）。

### B-P-03: 推送量自适应控制
问题: 当前固定 MAX_DAILY_PUSHES=15，但不同行情天推送量应不同（暴跌少推、普涨多推）。
价值: 推送节奏更合理。
证据: 无充分证据。纯产品直觉。
优先级: P4（Backlog）。不符合 FIRST_PRINCIPLES 评审标准（无证据支持）。

---

## Report Backlog

### B-R-01: 盘前 Playbook 重构（从复盘→剧本）
问题: 当前盘前报告仍是"昨日复盘"式，需改为 ROADMAP 中的"今日交易剧本"四问格式。
价值: 从描述市场→建立交易假设。
证据: ROADMAP.md 设计已确认。
优先级: P2。符合 FIRST_PRINCIPLES：帮助决策 > 描述市场。
是否修改系统: 是。但 Feature Freeze 中。

### B-R-02: 盘后系统复盘（非行情复盘）
问题: 盘后报告不应写"市场发生了什么"，应写"系统今天表现如何"。
价值: 用户看到的是产品自我验证，而非行情播报。
证据: PRODUCT_REVIEW.md 已确认（第二轮）。
优先级: P3。

### B-R-03: 周末 Validation Report 常态化
问题: 每次 Sprint 结束需要 Validation Report 汇总。
价值: 形成长期节奏。
证据: 本次 Validation Weekend 即为此模式。
优先级: P2。

---

## Infrastructure Backlog

### B-INF-01: 数据管道稳定性增强
问题: stock_daily 偶尔缺失当天数据（7/2-7/3 已修复 sync_today_sina.py）。
价值: 避免使用 stale 数据。
证据: INTELLIGENCE_KB R4。
优先级: P1（已完成 sync_today_sina.py，需持续监控）。

### B-INF-02: Cron 监控告警
问题: 曾有紧急模式锁死全天推送的情况（7/2）。需要 Cron 健康检查 + 异常告警。
价值: 避免推送中断而不自知。
证据: 7/2 实盘事故。
优先级: P1。符合 FIRST_PRINCIPLES：推送可靠性 = 用户信任。
是否修改系统: 是（新增健康检查 Cron）。

### B-INF-03: 新票数据预热（至少 20 天）
问题: 新加入监控池的票无历史量价数据，无法形成高量柱，Detection 完全失效。
价值: 新票加入后立即可用。
证据: KB-20260520-012。
优先级: P3（基础设施优化）。

---

## 快速总览

| 优先级 | 数量 | 条目 |
|--------|------|------|
| P0 | 1 | B-D-01 监控池扩充 |
| P1 | 5 | B-D-02 低吸关闭, B-D-03 Trend上线, B-I-01 暴跌降权, B-INF-01 数据管道, B-INF-02 Cron告警 |
| P2 | 6 | B-D-04/05 冷却期, B-I-02 压缩率, B-E-01 板块映射, B-P-02 跨日重推, B-R-01 Playbook重构, B-R-03 周末验证常态化 |
| P3 | 4 | B-I-03 Context, B-E-02 相对优势, B-R-02 系统复盘, B-INF-03 数据预热 |
| P4 | 1 | B-P-03 推送量自适应（无证据支持） |

**只有 P0/P1（有充分证据 + 符合 FIRST_PRINCIPLES）的条目可以在下周决策是否进入开发。P2 需补充证据。P3/P4 留在 Backlog。**
