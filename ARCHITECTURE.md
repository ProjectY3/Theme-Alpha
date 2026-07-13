# Theme Alpha v4.0 - 实时决策引擎

## 核心理念转变

**从"分析系统" → "决策操作系统"**

- ❌ 旧版：告诉用户"涨了5%"
- ✅ 新版：告诉用户"该怎么办"（可信度/风险/仓位/失效条件）

---

## 系统架构

```
Data Layer (数据层)
  ↓
Event Bus (事件总线)
  ↓
Context Engine (上下文引擎) ⭐
  ↓
Decision Engine (决策引擎) ⭐
  ↓
Narrative Layer (叙事层)
  ↓
Delivery Layer (推送层)
```

---

## 核心模块

### 1. Context Engine (上下文引擎)

**文件**: `engines/context_engine.py`

**职责**: 让Signal有意义

同样是"涨5%"，但Context告诉你：
- 板块位置：低位首次启动 vs 高位第6次反弹
- 市场环境：强势+活跃+净流入 vs 弱势+低迷
- 历史对比：过去20天第几次启动、成功率多少

**核心功能**:
- ✅ 板块位置追踪（低位/主升/高位/退潮）
- ✅ Market Memory（过去20天历史记忆）
- ✅ 市场环境判断（强势/弱势、情绪、资金）
- ✅ 驱动因素识别（消息/共振/联动/技术突破）

**数据结构**:
```python
@dataclass
class MarketContext:
    sector_position: "低位/主升/高位/退潮"
    stage_description: "主升第3天" / "低位首次启动"
    drive_type: "消息驱动/指数共振/产业链联动/技术突破"
    market_strength: "强势/偏强/震荡/偏弱/弱势"
    emotion_level: "高亢/活跃/平稳/低迷/恐慌"
    capital_flow: "净流入/小幅流入/平衡/小幅流出/净流出"
    history_compare: HistoryCompare
```

---

### 2. Decision Engine (决策引擎)

**文件**: `engines/decision_engine.py`

**职责**: Evidence-Based决策

**不再是**:
```python
score = 50
if 突破: score += 20
if 龙回头: score += 30
→ score = 100，推送
```

**而是**:
```python
支持证据: [突破(0.8), 龙回头(0.9), 共振(0.85)]
反对证据: [梯量(0.7), 高位(0.5)]
→ AI综合权衡 → 可信度★★★★☆，风险中，建议30%仓位
```

**决策输出**:
```python
@dataclass
class Decision:
    credibility: int              # 可信度1-5星
    risk_level: "低/中/高"
    should_participate: bool      # 是否参与
    position_ratio: float         # 建议仓位0-100%
    expected_duration: str        # "1-2天"
    invalidation_conditions: []   # 失效条件
    watch_variables: []           # 观察变量
    support_evidence: []          # 支持证据
    against_evidence: []          # 反对证据
    reasoning: str                # AI决策理由
```

---

### 3. Event Bus (事件总线)

**文件**: `engines/event_bus.py`

**职责**: 事件驱动架构

**扩展性**:
```python
# 当前已有
PriceMonitor → PriceBreakoutEvent → Event Bus
VolumeMonitor → VolumeExpansionEvent → Event Bus
SectorMonitor → SectorResonanceEvent → Event Bus

# 未来扩展（无需改现有代码）
NewsMonitor → NewsEvent → Event Bus
LongHuBangMonitor → LongHuBangEvent → Event Bus
CapitalFlowMonitor → CapitalFlowEvent → Event Bus
→ 自动进入决策流程
```

---

### 4. 量价信号引擎

**文件**: 
- `engines/volume_price.py` - 540行量价引擎
- `engines/consolidation_breakout.py` - 红绿交织窄幅突破

**量价规则**:
- ✅ 高量柱识别与三线体系（实顶/实底）
- ✅ 龙回头形态检测
- ✅ 梯量风险检测
- ✅ 39条量价铁律（部分代码化）
- ✅ 红绿交织窄幅突破型（Hermes新增）

**证据权重**:
- 龙回头: 0.9
- 突破高量实顶: 0.8
- 红绿交织窄幅突破: 0.75
- 梯量风险: 0.7（反对证据）

---

### 5. 市场情绪指标

**文件**: `engines/emotion_indicator.py`

**指标**:
- 涨停/跌停家数
- 连板高度（几连板）
- 炸板率
- 两市成交额

**输出**:
```python
@dataclass
class EmotionIndicators:
    emotion_level: "高亢/活跃/平稳/低迷/恐慌"
    emotion_score: 0-100
    limit_up_count: int
    max_consecutive_boards: int
    explode_rate: float
    total_volume: float
```

---

### 6. 配置化系统

**文件**:
- `config/sectors.yaml` - 板块配置（不同板块不同阈值）
- `config/decision.yaml` - 决策引擎配置（证据权重、可信度阈值）
- `config/market.yaml` - 市场环境配置（指数、情绪、资金）

**示例**:
```yaml
# sectors.yaml
AI:
  resonance_threshold: 0.70    # AI板块70%算共振
  max_position_ratio: 0.5      # 最大仓位50%

PCB:
  resonance_threshold: 0.65    # PCB板块65%算共振
  max_position_ratio: 0.3      # 最大仓位30%（风险高）
```

**优势**: 支持回测优化，不改代码

---

## 推送格式对比

### 旧版（分析系统）
```
🔴 光通信板块共振

8/10上涨
龙头：新易盛 +6.8%
```

### 新版（决策系统）
```
🟡 光通信板块 - 决策建议

📍 当前位置：主升第3天

🧠 市场环境：
  • 指数：偏强
  • 情绪：活跃
  • 资金：净流入

✅ 支持证据：
  ✓ 突破高量实顶
  ✓ 龙回头形态
  ✓ 板块共振

⚠️ 风险因素：
  ✗ 梯量上涨风险
  ✗ 过去20天已第3次启动

💡 综合判断：
  可信度：★★★★☆
  风险等级：中
  
  建议参与
  建议仓位：30%
  
  预计持续：1-2天

❌ 失效条件：
  • 跌破今日VWAP
  • 板块上涨家数<60%
  • 成交量明显衰减

👀 重点观察：
  • 龙头是否能站稳突破位
  • 板块是否出现分歧
```

---

## 文件结构

```
theme_alpha/
├── config/
│   ├── watchlist.json          # 统一监控池
│   ├── sectors.yaml            # 板块配置
│   ├── decision.yaml           # 决策引擎配置
│   └── market.yaml             # 市场环境配置
│
├── engines/
│   ├── context_engine.py       # Context Engine ⭐
│   ├── decision_engine.py      # Decision Engine ⭐
│   ├── event_bus.py            # Event Bus ⭐
│   ├── intraday_monitor.py     # 主控（重构）
│   ├── volume_price.py         # 量价引擎（540行）
│   ├── consolidation_breakout.py  # 红绿交织窄幅突破
│   ├── emotion_indicator.py    # 市场情绪指标
│   ├── market_state.py         # 市场状态分析
│   └── sector_event.py         # 板块事件检测（旧版）
│
└── database/
    └── db.py                    # 数据库
```

---

## 使用方式

### 盘中扫描
```python
from theme_alpha.engines.intraday_monitor import run_intraday_scan

# 执行一次扫描（推送决策）
result = run_intraday_scan(push=True)

# 返回：
# {
#   "scanned": 64,
#   "decisions": [Decision, Decision, ...],
#   "pushed": True
# }
```

### 每日重置
```python
from theme_alpha.engines.intraday_monitor import reset_daily

# 开盘前重置Market Memory和Event Bus
reset_daily()
```

### 测试单个模块
```python
# 测试Context Engine
from theme_alpha.engines.context_engine import build_market_context

context = build_market_context(
    sector_name="光通信",
    stocks=[...],
    sector_up_ratio=0.8,
    related_sectors_status={"AI": 0.7},
    raw_data={}
)

# 测试Decision Engine
from theme_alpha.engines.decision_engine import generate_decision

decision = generate_decision(
    context=context,
    signals=[{"type": "BREAK_HIGH_VOL_TOP", "reason": "突破"}],
    sector_stats={"up_ratio": 0.8}
)
```

---

## 核心优势

### 1. Context让Signal有意义
同样是"涨5%"，但：
- 低位首次启动 → 可信度高，建议50%仓位
- 主升第3天 → 可信度中，建议30%仓位
- 高位第6次反弹 → 可信度低，建议观望

### 2. Evidence-Based决策更合理
不是简单加减分，而是综合权衡所有证据：
- 支持证据：突破+龙回头+共振
- 反对证据：梯量+高位+反复突破
- AI综合判断 → 可信度★★★★☆，风险中

### 3. 明确的操作指导
不只告诉"发生了什么"，更告诉：
- 是否参与
- 建议仓位
- 预计持续时间
- 失效条件（什么时候退出）
- 观察变量（重点看什么）

### 4. 事件驱动易扩展
未来加任何数据源（龙虎榜/新闻/资金流），只需：
- 增加Event Producer
- 发布Event到Event Bus
- 自动进入决策流程
- 无需改现有代码

### 5. 配置化支持回测
所有阈值都在YAML中，可以：
- 用历史数据回测
- 找到最优参数
- 直接修改配置
- 无需改代码

---

## 已完成（P0 + P1部分）

- ✅ Context Engine（含Market Memory）
- ✅ Decision Engine（Evidence-Based）
- ✅ Event Bus（事件驱动）
- ✅ 重构Intraday Monitor接入新架构
- ✅ 配置化（YAML）
- ✅ 接入红绿交织窄幅突破策略
- ✅ 市场情绪指标模块

---

## 待完成（P1剩余 + P2）

### P1剩余：
- ⏳ 分钟级分时分析
- ⏳ 主力资金/北向资金接入

### P2：
- ⏳ 新闻/公告接入（作为解释层）
- ⏳ AI生成盘前/盘后报告
- ⏳ 回测系统

---

## 核心设计原则

1. **Context Layer是核心** - 没有Context，Signal就没有意义
2. **Evidence-Based决策** - 不是简单累加分数，而是综合权衡
3. **消息面是解释器，不是触发器** - 技术面发现异常，消息面解释原因
4. **事件驱动架构** - 所有模块输出Event，易扩展
5. **配置化** - 所有阈值可调，支持回测优化

---

## 最终目标

**不做"会推送信号的机器人"**

**而做"能融合技术面、消息面、资金面、情绪面和历史上下文，输出统一交易决策的实时市场决策系统"**

用户付费购买的不是"哪只股票涨了"，而是**"现在我到底该怎么办"**。

---

## 版本历史

- v1.0 - 基础监控（涨了喊涨）
- v2.0 - 板块视角（板块共振）
- v3.0 - 4层推送架构（市场状态+板块事件）
- **v4.0 - 决策操作系统（Context + Evidence + Decision）** ⭐ 当前版本
