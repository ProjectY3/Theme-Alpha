# Theme Alpha 变更日志 (CHANGELOG)

从项目启动至今的主要里程碑，以日期倒序排列。

---

## 2026-07-05 — Validation Weekend

**周末验证 + 知识沉淀**

- 完成 20 个交易日全量 Replay（2026-04-02 ~ 2026-07-01），10 阶段覆盖涨/跌/震荡/普涨/普跌
- 产出 SPRINT_REPORT.md：Detection 覆盖率 7%，Intelligence 压缩率 12%，D 级占比 43%
- 产出 BACKLOG.md：17 条条目，按 Detection / Intelligence / Expression / Push / Report / Infrastructure 六层分类，P0-P4 优先级归档
- 产出 DECISION_KB.md：15 条案例（6 A 级成功、4 D 级失败、3 重大漏报、2 重大误报）
- 产出 METRICS_DASHBOARD.md：六类 27 个指标的固定口径，统一所有 Sprint 评估
- 更新 INTELLIGENCE_KB.md：活跃规则 4 条（R1-R4），废弃规则 2 条（龙回头优先、"板块唯一标的"淘汰）
- 核心结论：Detection 规则本身无问题——突破 Setup 在所有行情都有 A 级产出。瓶颈是监控池覆盖面（56% 大涨票不在池中），其次是低吸在非暴跌日的低质量

## 2026-07-03 — 架构冻结 + 生产验证第一天

**架构锁定，只迭代不设计**

- 发布 WORKFLOCK_LOCK.md（FROZEN 状态）：四层系统不变量正式生效，禁止新增文件/模块/链路
- 解冻条件：连续两次以上真实数据证明新想法有必要，或一周后自动解冻
- 第一条真实交易日生产验证：扫描约 30 次，生成 8 个 Setup，实际推送 4 条
- 推送结果：埃斯顿突破 +6.0%、京东方 A 突破 +1.1%、百合花突破 +0.3%、昆仑万维 Trend +1.3%
- 发现：三花智控推送未到达（飞书侧问题）；昆仑万维 Trend Mode 14:42 推送后回落
- Trend Mode 改为 Shadow 模式：仅记录日志、不推送，待 Paper Trading 数据积累

## 2026-07-02 — 智能压缩上线 + 极端暴跌日验证

**Intelligence 层（intelligence.py）正式接入产线**

- intelligence.py 上线：候选 Setup → 智能过滤（板块唯一性、市场环境降权、综合评分排序）→ 入选推送
- 压缩率初版 12%（92 候选 → 81 入选），几乎无过滤，但架构链路正确
- 当日大盘 avg -5.1%（36 只跌超 5%），极端暴跌：
  - A 级：昆仑万维突破 +12.2%（涨停）、百合花突破 +7.8%
  - D 级：澜起科技突破 -14.8%（暴跌日突破误报，记录为 KB-20260702-007）
- INTELLIGENCE_KB R2 生效：低吸在 avg < -2% 时降权
- 产品审阅（PRODUCT_REVIEW.md）完成：确定 4 项立即实施 + 2 项随后实施
- 紧急模式未触发但机制就绪

## 2026-07-01 — Feature Freeze + Team Workflow 建立

**冲刺阶段启动，不再新增功能**

- 发布 Feature Freeze：WORKFLOW_LOCK.md 声明冲刺模式
- 创建 team_workflow/ 目录及四份核心文档：TEAM_WORKFLOW.md、QA_AGENT.md、PRODUCT_AGENT.md、DAILY_REPORT.md
- 部署三个 Cron Job：QA Agent（15:32）、Product Agent（15:37）、Daily Report（15:42）
- 暂停 Product Agent 和 Daily Report cron（冲刺阶段聚焦 QA 闭环）
- 最小闭环锁定：Trade Setup → Feishu Push → Production Log → QA Validation
- 验收标准从"数量导向"改为"质量导向"：移除 5-15 条固定限制，新增"垃圾推送率 ≤ 20%"
- 根 BACKLOG.md 创建：归档所有冻结功能（P0 上线阻塞 6 项、三个 Agent 体系、基础设施）
- 当日推送：北方华创突破 +5.7%（A 级）、埃斯顿突破 +10.0%（A 级涨停），均为暴跌日（avg -1.3%）逆势抓涨停

## 2026-06 中下旬 — Trend Mode 回测 + Shadow

**Trend Mode 从概念进入回测验证**

- 完成 TREND_BREAKOUT_DESIGN.md 设计文档：均线多头 + 连续 3 日站稳 + 距 20 日均线偏离 < 15%
- 回测 84 天全量数据：Trend Mode 检出 221/695 独立增量（Volume Mode 之外）、A 级率 28%、误报率 33%
- 结论：Trend Mode 可独立覆盖 31.8% 的增量机会，Detection 覆盖率可从 6.4% 提升至 30%+
- 决策：先 Shadow（仅记录不推送），Paper Trading 数据积累够后上线
- 6/15 半导体行情全线漏报（0/48 抓涨停）——确认瓶颈不在 Detection 规则而在监控池覆盖
- 6/9 大盘普涨日全线不中（0/44）——同样根因：监控池不覆盖设备/材料/新能源

## 2026-06 上旬 — 盘前 Playbook 重构设计

**从"昨日复盘"到"今日交易剧本"**

- 确定盘前 Playbook 新格式：固定回答四个问题（市场背景、三个方向、每个方向四问、不建议做什么）
- 定位转变：描述市场 → 建立交易假设、帮助决策
- 三段式闭环设计定稿：盘前 Playbook（08:30）→ 盘中 Validation（09:00-15:00）→ 盘后 Verification（15:30）
- 六层管线设计定稿：Data → Feature → Rule → Context → Narrative → Push
- FIRST_PRINCIPLES.md 确立：新功能评审四问 + 架构约束
- 方法论铁律 KISS 定稿：5 条规则约束所有开发决策

## 2026-05 — Trade Setup 引擎迭代 + 生产日志体系

**Trade Setup 引擎稳定运行，生产日志体系建成**

- 5/25：拓荆科技突破 +16.9%，全市场涨幅第一，A 级——Detection 在机器人行情中最佳案例
- 5/20：监控池从 64 只扩至 123 只（新增半导体设备/光伏/储能方向）
  - 发现新票数据预热问题：需至少 20 个交易日积累高量柱（KB-20260520-012）
- 5/12-14：顺灏股份连续三日推送（两次 D 级：-8.4%、-9.4%）
  - 发现状态机对涨停次日 + 连续高波动票管理不足
  - 记录 KB-20260512-014、KB-20260514-015
- 5/8：钧达股份连续两日涨停（+7.2%、+10.0%），A 级——AI 主升行情最佳案例
- 生产日志系统（production_logger.py）上线：记录完整决策链到 JSON 日志
- 产品验证系统（product_validator.py）上线：A/B/C/D 四级推送评级
- 状态机（setup_state_machine.py）防刷上线：NEW → CONFIRMED → ACTIVE / INVALID
- 签名稳定性验证通过：4/4 测试（价格不影响签名、支撑位变化区分、Setup 类型区分、10 次连续扫描一致）

## 2026-04 — 初始实盘验证

**Trade Setup 引擎首次上线，进入实盘调试**

- Trade Setup 引擎（setup_bot.py）上线：支持三种 Setup——低吸（回踩支撑企稳）、突破（放量突破关键位）、龙回头（缩量回踩后企稳）
- 状态机初版：防止同一 Setup 重复推送
- 4/8 暴力反弹日（avg +5.3%）：推送 4 个 Setup，2 个抓到（覆盖率 10.5%）
  - 首次发现监控池覆盖面不足（KB-20260408-013），确认为 Detection 天然盲区
- 盘前报告初版（pre_market_report.py）：昨日复盘格式
- 盘后验证初版（post_market_validation.py）：剧本兑现 vs 实盘对比

## 2026-03 — 项目启动

**初始 Pipeline 搭建**

- 数据层搭建：Sina 实时行情接口 + baostock 日线数据
- 公告/新闻接入：东方财富公告 + 个股新闻
- 资金数据接入：北向资金、主力净流入
- 监控池初版：以 AI / 光通信 / PCB 为核心，约 60 只标的
- 决策引擎初版（decision_engine.py）：基于证据的评分机制
- 事件总线（event_bus.py）：各模块解耦通信
- 飞书推送通道（feishu.py）：卡片格式推送到群
- 项目结构建立：engines/、scripts/、config/、data/、docs/、logs/
