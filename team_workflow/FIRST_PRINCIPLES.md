# Theme Alpha — First Principles

最高原则优先于所有其他规则。所有需求评审、Bug修复、Sprint排序必须按此顺序。


## 第零原则：Decision Quality > Detection Quality

**永远站在用户决策链，而不是信号链。**

用户购买 Theme Alpha，不是为了知道哪只股票突破了，而是为了减少自己的决策成本。

Detection 可以被任何行情软件替代。Decision 才是 Theme Alpha 与同花顺、东方财富以及普通 AI 的本质区别。

任何功能设计必须回答四个问题：

1. 用户原来需要自己做什么决策？
2. Theme Alpha 替用户减少了哪一步判断？
3. 用户因为这个功能，减少了多少时间和认知成本？
4. 如果删除这个功能，用户是否会明显感觉产品价值下降？

回答不了 → 即使算法更复杂、检测率更高，也不开发。


## 产品价值链

```
Detection → Intelligence → Decision → Expression → Push → Review
（发现）     （判断）       （建议）     （表达）     （送达）   （复盘）
```

真正收费的是 Decision，不是 Detection。


## 永久五层优先级

```
Level 0: Trust        — 可信。数据过期、浮点长尾、锚点过期、模板化。
Level 1: Actionable   — 可执行。推送后还能操作吗？有方案吗？有放弃条件吗？
Level 2: Accuracy     — 准确。检测率、覆盖率、误报率。
Level 3: Intelligence — 智能。为什么是它、为什么是现在。
Level 4: Experience   — 体验。卡片、排版、网页。
```

低层级不通过，不进入高层级。


## 核心指标

| 指标 | 定义 | 地位 |
|------|------|------|
| Decision Value Rate | 收到推送后用户认为"值得花一分钟认真看"的比例 | 最高指标 |
| Actionable Rate | 推送后仍有合理交易窗口+明确方案的比例 | 核心KPI |
| Detection 覆盖率 | 涨≥5%中被检测到的比例 | 辅助 |
| A级/D级占比 | 推送中涨≥5%/收跌的比例 | 辅助 |


## 开发门槛（四问制）

任何新功能必须回答：

1. 是否提高了 Trust？
2. 是否提高了 Actionable？
3. 是否提高了 Accuracy？
4. 是否提高了 Intelligence？

四项都没有提升 → Backlog。


## 用户假设

所有用户只会买卖键。


## 核心原则

- 表达质量永远不能低于检测质量
- 去掉股票名还能套到另一只 = 模板，禁止
- 新增字段必须淘汰旧字段
- 一次 Sprint 只解决一个核心问题
- 任何修改必须来自真实数据
