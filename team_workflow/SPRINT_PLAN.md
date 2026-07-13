# Sprint Plan

**排序规则**：Trust → Actionable → Accuracy → Intelligence → Experience

不按发现顺序，不接受因新问题打乱。


## Sprint P0 — Trust + Actionable（本周）

### L0 Trust

1. Infrastructure — market_status 自动更新。盘前报告永远用最近交易日数据。
2. Expression — 统一价格展示规则。所有价格取整，禁止浮点长尾。

### L1 Actionable

3. Detection — Market Regime Filter。大盘≤-2%时低吸禁止推送。
4. Detection — First Breakout Filter。突破位距现价>20%不视为突破。
5. Expression — "等回踩"有效性判断。回踩距离>15%→"已远离第一买点，仅供观察"。


## Sprint P1 — Accuracy + Intelligence（P0 完成后）

### L2 Accuracy

6. Detection — Anchor Lifecycle 设计。先设计再修改，锚点什么时候更新、为什么更新。

### L3 Intelligence

7. 开盘前15分钟 Edge 降权。开盘初量比不稳定，延迟计算或降权。
8. 支撑位距离表达规则。附近≤3% / 缓冲3-7% / 远离>7%。


## Backlog（未通过四问制）

- Trend Mode 覆盖率提升
- 量比阈值动态化
- Anchor Aging 全面重构
- 低吸检测增加大盘方向判断
- 突破首次 vs 高位运行区分
- 飞书卡片排版优化
- Dashboard/网页


## 本轮目标

提高用户信任度（Trust）和可执行性（Actionable）。

指标目标：
- Actionable Rate 从当前估计 50% 提升到 80%+
- 浮点长尾 0 出现
- 盘前数据过期 0 出现
- 暴跌日低吸 0 出现
