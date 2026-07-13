# Production Validation Guide — 生产环境验证指南

**版本**: v1.0  
**日期**: 2026-07-01  
**阶段**: Production Validation（停止开发，只做验证）

---

## 验证目标

连续两个完整交易日满足以下条件，Setup Bot 才算真正修复完成：

### 必须满足（P0）
1. **零重复推送**：`duplicate_push_count = 0`
2. **Confirm Failed 不推送**：未通过确认层的 Setup 不得推送
3. **ACTIVE 不重复推送**：ACTIVE 状态的 Setup 不得再次推送

### 应当满足（P1）
4. 真正的重要机会没有明显漏报
5. 全天总推送控制在 5~15 条
6. 所有推送都具有明确交易价值

---

## 验证流程

### 今天下午（2026-07-01）
1. ✅ 签名稳定性测试通过
2. ⧗ 启用 Emergency Mode（每只股票每天最多 1 次）
3. ⧗ 启用生产日志（记录完整决策链）
4. ⧗ 运行真实扫描（每 5 分钟一次）
5. ⧗ 观察日志，不修改任何代码

### 第一个完整交易日（2026-07-02）
1. 开盘前检查配置：
   - [ ] Emergency Mode 启用
   - [ ] 生产日志启用
   - [ ] 监控池配置正确
   - [ ] 数据库表已初始化

2. 盘中运行：
   - 每 5 分钟扫描一次
   - 记录完整决策链到 `logs/production_debug_YYYY-MM-DD.log`
   - 不修改任何策略代码

3. 收盘后（15:30）：
   - 运行 `python scripts/post_market_validation.py`
   - 生成验证报告
   - 检查 P0 条件是否满足

4. 分析结果：
   - 如果 `duplicate_push_count > 0`：**验证失败**，分析日志找根因
   - 如果 Confirm Failed 仍然推送：**验证失败**，检查确认层
   - 如果 ACTIVE 再次推送：**验证失败**，检查状态机

### 第二个完整交易日（2026-07-03）
重复第一天流程。

### 验收标准
**连续两个完整交易日都满足所有 P0 条件**，才认为：
- 状态机真正修复完成
- 确认层真正生效
- 紧急模式可以关闭

---

## 日志说明

### 生产日志位置
```
logs/
  production_debug_2026-07-01.log  # 文本日志
  production_debug_2026-07-01.json # JSON 格式（用于分析）
  validation_report_2026-07-01.txt # 验证报告
```

### 日志内容
每次扫描记录：
- 扫描 ID、时间
- 监控池股票数量

每个 Setup 记录：
- 股票代码、名称、Setup 类型
- **Signature**（唯一标识）
- 当前价格、支撑位
- Trigger Reason、Trigger Pattern
- **当前状态**（NEW/CONFIRMED/ACTIVE/INVALID）
- **是否通过 Confirm**
- Confirmation Reasons
- **决策**（PUSH/SKIP）
- **原因**（为什么推送或跳过）
- 推送结果（成功/失败）

### 验证报告内容
收盘后自动生成：
```
【基础统计】
  扫描次数: 48
  生成 Setup 数量: 156
  实际推送数量: 8

【状态机统计】
  ACTIVE 跳过次数: 120
  Confirm Failed 次数: 28

【关键指标】
  重复推送次数: 0  ← 必须为 0

【状态迁移统计】
  NEW -> SKIP: 28 次
  NEW -> PUSH: 8 次
  ACTIVE -> SKIP: 120 次

【Setup 生命周期】
  工业富联 低吸
    1. 10:05:23 | 状态: NEW | 决策: PUSH (首次确认) | ✅ 推送成功
    2. 10:10:45 | 状态: ACTIVE | 决策: SKIP (ACTIVE状态) |
    3. 10:15:12 | 状态: ACTIVE | 决策: SKIP (ACTIVE状态) |
    ...

【验收结果】
  ✅ 验证通过
  或
  ❌ 验证失败
    - 重复推送: 工业富联 低吸 (首次: 10:05:23, 重复: 10:35:12)
```

---

## 关键决策点追踪

### 问题1：如何确认没有重复推送？
**日志追踪**：
1. 搜索日志中所有 `Pushed: True` 的记录
2. 检查这些记录的 `Signature` 是否有重复
3. 如果有重复，找到两次推送的 `timestamp` 和 `scan_id`
4. 追踪为什么第二次没有被 ACTIVE 状态拦截

### 问题2：如何确认 Confirm 生效？
**日志追踪**：
1. 找到 `Confirm Failed` 的记录（`is_confirmed: False`）
2. 检查这些记录的 `decision` 是否都是 `SKIP`
3. 如果有 `Pushed: True`，说明 Confirm 没有生效

### 问题3：如何确认 ACTIVE 不重复推送？
**日志追踪**：
1. 找到所有 `State: ACTIVE` 的记录
2. 检查这些记录的 `decision` 是否都是 `SKIP`
3. 如果有 `Pushed: True`，说明状态机失效

---

## 故障排查

### 如果发现重复推送
1. 停止所有扫描
2. 查看日志，找到重复推送的两条记录
3. 比较两次的 `Signature`：
   - 如果 Signature 相同：状态机失效，检查状态查询逻辑
   - 如果 Signature 不同：签名计算有问题，检查签名生成逻辑
4. 修复后，清空 `setup_states` 表，重新开始验证

### 如果 Confirm Failed 仍然推送
1. 查看日志，找到推送记录
2. 检查 `is_confirmed` 字段：
   - 如果是 `True`：确认层判断有误，检查 `detect_dip_buy_setup` 逻辑
   - 如果是 `False`：推送逻辑有误，检查 `should_push_setup` 逻辑

### 如果 ACTIVE 再次推送
1. 查看日志，找到第二次推送记录
2. 检查 `State` 字段：
   - 如果是 `ACTIVE`：状态机判断失效，检查 `should_push_setup` 逻辑
   - 如果是 `NEW` 或 `CONFIRMED`：状态没有正确保存，检查 `update_setup_state` 逻辑

---

## 配置文件

### Emergency Mode（紧急模式）
`config/setup_emergency.json`
```json
{
  "emergency_mode": true,
  "max_pushes_per_stock_per_day": 1,
  "reason": "P0 Bug修复期间启用，防止同一标的重复推送"
}
```

**验证通过后改为**：
```json
{
  "emergency_mode": false
}
```

### Debug Mode（调试模式）
`config/setup_debug.json`
```json
{
  "debug_mode": true,
  "disable_push": false,
  "reason": "生产验证阶段，记录完整决策链"
}
```

---

## 验证检查清单

### 每日开盘前
- [ ] Emergency Mode 启用
- [ ] 生产日志配置正确
- [ ] 数据库表已初始化
- [ ] 监控池配置正确
- [ ] 上一交易日日志已备份

### 盘中
- [ ] 每 5 分钟扫描一次
- [ ] 日志正常写入
- [ ] 不修改任何代码
- [ ] 观察控制台输出

### 收盘后
- [ ] 运行验证报告脚本
- [ ] 检查重复推送次数（必须为 0）
- [ ] 检查 Confirm Failed 推送（必须为 0）
- [ ] 检查 ACTIVE 重复推送（必须为 0）
- [ ] 记录验证结果

---

## 验收时间表

| 日期 | 阶段 | 状态 | 结果 |
|------|------|------|------|
| 2026-07-01 下午 | 签名测试 | ✅ | 4/4 通过 |
| 2026-07-01 下午 | 部分扫描 | ⧗ | 待运行 |
| 2026-07-02 | 第一个完整交易日 | ⧗ | 待验证 |
| 2026-07-03 | 第二个完整交易日 | ⧗ | 待验证 |
| 2026-07-04 | Beta 验收 | ⧗ | 待评估 |

**只有连续两个完整交易日都通过，才能进入 Beta 验收阶段。**

---

## 重要原则

1. **停止开发**：验证期间不修改策略代码
2. **只做验证**：只记录日志、分析问题
3. **真实运行**：用真实行情、真实扫描
4. **完整记录**：每个决策点都有日志
5. **零容忍**：重复推送次数必须为 0

**验证通过前，Setup Bot 不得用于生产环境。**
