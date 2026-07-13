# Setup Bot P0 Bug 修复方案 v2.0

**日期**: 2026-07-01  
**版本**: v6.0 (State Machine + Opportunity Confirm)  
**状态**: 已实现，待测试

---

## 问题诊断

根据实际运行结果，发现以下根本性问题：

### 1. 去重机制完全失效
**症状**：工业富联在 10:28、10:31、10:34 连续推送 3 次完全相同的 Setup

**根本原因**：
- 冷却机制基于内存变量 `_setup_push_cooldown = {}`，如果有多个扫描进程或每次重新导入模块，会被重置
- trigger_key 提取逻辑可能不稳定，导致相同 Setup 生成不同的 key
- 没有持久化，无法跨进程/跨扫描周期去重

### 2. Opportunity Confirm 根本没有实现
**症状**：工业富联从 72.12 跌到 71.04，机器人还在说"企稳"

**根本原因**：
- 确认层检查的是"昨天是否企稳"，而不是"现在是否企稳"
- 价格已经跌破支撑位，但系统还在推送"回踩企稳"
- 没有验证当前价格是否在合理区间

### 3. 缺乏状态管理
**根本原因**：
- 每次扫描都重新生成 Setup，没有记录 Setup 的生命周期
- 无法区分"首次发现"、"已推送"、"持续满足"、"已失效"
- 时间冷却无法解决"同一机会重复推送"的问题

---

## 修复方案

### 核心思路：状态机 + 持久化 + 真正的确认层

### 1. 状态机管理（新增 `setup_state_machine.py`）

#### 状态定义
```
NEW       → 首次发现，未确认（不推送）
CONFIRMED → 第一次确认（允许推送一次）
ACTIVE    → 持续满足条件（不再推送）
INVALID   → 失效（删除状态）
```

#### 状态转移规则
- 只有 `NEW → CONFIRMED` 允许推送飞书消息
- `CONFIRMED` 推送成功后立即进入 `ACTIVE`
- `ACTIVE` 状态无论扫描多少次都不推送
- 跌破止损或条件失效，进入 `INVALID` 并清理

#### Setup 唯一签名
```python
signature = MD5(code + setup_type + support_price + trigger_pattern)
```

**关键**：不包含当前价格、时间戳、具体描述，只基于核心要素。

例如：
- 工业富联 低吸 支撑位72.00 回踩企稳 → 签名 A
- 工业富联 低吸 支撑位72.00 回踩企稳（价格变71.50）→ 签名 A（相同）
- 工业富联 低吸 支撑位68.00 回踩企稳 → 签名 B（不同）

#### 持久化
状态存储在 SQLite 数据库 `setup_states` 表，跨进程、跨扫描周期有效。

---

### 2. 真正的确认层（修改 `trade_setup.py`）

#### 低吸 Setup 确认条件
```python
# 确认1：当前价格必须在支撑位上方
if current_price < risk_line * 0.97:
    return None  # 已跌破 3%，不是企稳

# 确认2：当前价格在合理区间（支撑位 ±5%）
distance_pct = (current_price / risk_line - 1) * 100
if not (-3 <= distance_pct <= 5):
    return None  # 距离太远

# 确认3：昨日K线已确认企稳（长下影/缩量/收红/守住支撑位）
# 至少满足 3 个条件（而不是 2 个）
```

**关键改进**：
- 不是"昨天企稳就算"，而是"昨天企稳 + 今天还在合理区间"
- 价格跌破支撑位，立即不再生成 Setup
- 提高企稳标准：从 2 个信号提高到 3 个信号

---

### 3. 完整日志输出（修改 `setup_bot.py` 和 `setup_state_machine.py`）

每个 Setup 决策链输出：
```
[SetupStateMachine] ===== Setup 决策链 =====
  Symbol: 601138 (工业富联)
  Setup Type: 低吸
  Trigger Reason: 回踩支撑位企稳，长下影，缩量
  Trigger Pattern: 回踩支撑位企稳长下影缩量
  Signature: a1b2c3d4e5f6...
  Support Price: 72.00
  Current Price: 71.50
  Stop Loss: 68.40
  Is Confirmed: True
  Confirmation Reasons: ['昨日长下影确认', '成交量萎缩', '守住支撑位']
  
  State: ACTIVE
  First Seen: 10:28:30
  Last Seen: 10:31:45
  Last Push Time: 10:28:35 (3.2分钟前)
  Cooldown Hit: True
  
  Decision: SKIP (ACTIVE 状态，不推送)
  Skip Reason: ACTIVE状态
  Final Reason: ACTIVE状态
==================================================
```

**关键信息**：
- Signature：Setup 唯一标识
- Trigger Pattern：去除数字后的触发模式
- State：当前状态
- Last Push Time：上次推送时间
- Cooldown Hit：是否命中冷却
- Decision：最终决策

---

### 4. 紧急模式（新增 `config/setup_emergency.json`）

在状态机测试通过之前，启用紧急限制：

```json
{
  "emergency_mode": true,
  "max_pushes_per_stock_per_day": 1,
  "reason": "P0 Bug修复期间启用，防止同一标的重复推送"
}
```

**效果**：
- 无论什么 Setup，每只股票每天最多推送 1 次
- 即使状态机失效，也不会连续推送 7-8 次
- 测试通过后，改为 `"emergency_mode": false` 即可恢复正常

---

## 文件修改清单

### 新增文件
1. `engines/setup_state_machine.py` - 状态机核心逻辑（约 350 行）
2. `config/setup_emergency.json` - 紧急模式配置

### 修改文件
1. `engines/setup_bot.py`
   - 移除内存冷却变量
   - 集成状态机
   - 增加完整日志
   - 支持紧急模式

2. `engines/trade_setup.py`
   - 修改 `detect_dip_buy_setup()` 确认层逻辑
   - 当前价格必须在支撑位上方
   - 提高企稳标准（2 个信号 → 3 个信号）

### 数据库变化
新增表：`setup_states`
```sql
CREATE TABLE setup_states (
    setup_signature TEXT PRIMARY KEY,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    setup_type TEXT NOT NULL,
    state TEXT NOT NULL,
    support_price REAL NOT NULL,
    trigger_pattern TEXT NOT NULL,
    first_seen TEXT NOT NULL,
    last_seen TEXT NOT NULL,
    confirmed_at TEXT,
    pushed_at TEXT,
    invalid_at TEXT,
    stop_loss_price REAL
)
```

---

## 测试计划

### 1. 状态机测试
- [ ] 首次发现 Setup：应该推送（NEW → CONFIRMED → ACTIVE）
- [ ] 3 分钟后再次扫描相同 Setup：不应推送（ACTIVE 状态）
- [ ] 价格跌破止损：状态变为 INVALID，清理
- [ ] 清理后价格重新回到支撑位：应该推送（重新进入 NEW）

### 2. 签名测试
- [ ] 相同标的相同 Setup，价格略有变化：签名相同
- [ ] 相同标的不同 Setup 类型：签名不同
- [ ] 相同标的相同类型，支撑位不同：签名不同

### 3. 确认层测试
- [ ] 价格跌破支撑位 3%：不生成 Setup
- [ ] 价格在支撑位上方但距离 >5%：不生成 Setup
- [ ] 昨天企稳，今天跌破：不生成 Setup

### 4. 紧急模式测试
- [ ] 启用紧急模式，同一股票第二次触发：不推送
- [ ] 关闭紧急模式，状态机正常工作

### 5. 日志测试
- [ ] 每个 Setup 都输出完整决策链
- [ ] Signature、State、Last Push Time 都正确
- [ ] Skip Reason 准确

---

## 回滚方案

如果状态机出现问题，回滚步骤：

1. 停止所有盘中扫描
2. 修改 `config/setup_emergency.json`：
   ```json
   {"emergency_mode": true, "max_pushes_per_stock_per_day": 0}
   ```
3. 清空 `setup_states` 表：
   ```sql
   DELETE FROM setup_states;
   ```
4. 修复问题后重新启用

---

## 预期效果

### 修复前
- ❌ 工业富联 10:28、10:31、10:34 连续推送 3 次
- ❌ 价格从 72.12 跌到 71.04 还说"企稳"
- ❌ 无法追踪为什么重复推送
- ❌ 重启进程后冷却失效

### 修复后
- ✅ 每个 Setup 只推送一次（NEW → CONFIRMED）
- ✅ 价格跌破支撑位不再生成 Setup
- ✅ 完整日志追踪每个决策
- ✅ 状态持久化，跨进程有效
- ✅ 紧急模式兜底，防止事故

---

## 下一步

1. **立即**：启用紧急模式，max_pushes_per_stock_per_day = 1
2. **测试**：运行一个交易日，观察日志
3. **验证**：确认无重复推送、确认层生效
4. **优化**：根据日志调整确认标准
5. **恢复**：测试通过后关闭紧急模式

---

## 重要提醒

**在测试通过之前，务必保持紧急模式启用。**

同一标的连续推送多条完全相同的消息，对付费群来说是严重事故，比漏掉机会的影响更大。

**现在不要继续优化策略，不要调整文案，先把基础设施跑通。**

Alpha 能不能选到好机会是下一步的事，机器人连基本的消息生命周期管理都没有完成，才是当前的 P0 问题。
