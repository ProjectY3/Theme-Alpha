# Launch Sprint — 一周内达到可收费上线标准

---

## Day 1（今天）：修 P0

### Trust 修复
- [ ] market_status 自动更新（盘前数据不过期）
- [ ] 浮点精度（所有价格取整，禁止长尾）
- [ ] 锚点过期（突破位>20%视为过期）

### Actionable 修复
- [ ] Market Regime Filter（大盘≤-2%禁止低吸）
- [ ] First Breakout Filter（突破位过期>20%不推）
- [ ] 推送时间窗口（收盘前30分钟不推新信号）
- [ ] 开盘前10分钟不推低吸

---

## Day 2：实盘验证

不改代码。收盘回答5问。

---

## Day 3：最后一轮修正

只修Day2前3个Root Cause。零新功能。

---

## Day 4：Release Candidate

代码冻结。全天验证。
无P0 → RC1发布。

---

## 上线标准（五项）

1. Trust：不存在明显错误信息
2. Actionable：≥80%推送收到后仍能执行
3. Accuracy：D级推送≤15%
4. Intelligence：每条推送回答"为什么是它、为什么是现在"
5. User Value：如果只有这几条推送，我愿意继续订阅

满足全部 → 直接上线 Beta。


## Beta 运营（上线后两周）

- 所有新想法进 Backlog
- 不影响线上版本
