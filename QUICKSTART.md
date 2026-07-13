# Theme Alpha v4.0 快速启动指南

## 🚀 快速启动

### 1. 盘前展望（09:25）
```bash
python run_monitor.py pre
```

### 2. 盘中监控（09:30-15:00）
```bash
python run_monitor.py intraday
```

### 3. 盘后复盘（15:05）
```bash
python run_monitor.py post
```

### 4. 每日重置（开盘前）
```bash
python run_monitor.py reset
```

---

## 📋 完整工作流

### 每日流程

```bash
# 1. 开盘前（09:00）
python run_monitor.py reset        # 重置Market Memory和Event Bus

# 2. 盘前展望（09:25）
python run_monitor.py pre          # 推送盘前展望

# 3. 盘中监控（09:30-15:00，自动循环）
python run_monitor.py intraday     # 每3分钟扫描一次，自动推送决策

# 4. 盘后复盘（15:05）
python run_monitor.py post         # 推送盘后复盘
```

---

## 🧪 测试单个模块

### 测试Context Engine
```python
from theme_alpha.engines.context_engine import build_market_context

context = build_market_context(
    sector_name="光通信",
    stocks=[{"code": "300308", "name": "中际旭创"}],
    sector_up_ratio=0.8,
    related_sectors_status={"AI": 0.7},
    raw_data={}
)

print(f"板块位置: {context.sector_position}")
print(f"阶段描述: {context.stage_description}")
print(f"市场强度: {context.market_strength}")
```

### 测试Decision Engine
```python
from theme_alpha.engines.decision_engine import generate_decision

decision = generate_decision(
    context=context,
    signals=[{"type": "BREAK_HIGH_VOL_TOP", "reason": "突破高量实顶", "weight": 0.8}],
    sector_stats={"up_ratio": 0.8}
)

print(f"可信度: {'★' * decision.credibility}{'☆' * (5 - decision.credibility)}")
print(f"风险等级: {decision.risk_level}")
print(f"建议仓位: {decision.position_ratio:.0%}")
```

### 测试Event Bus
```python
from theme_alpha.engines.event_bus import get_event_bus, PriceBreakoutEvent
from datetime import datetime

bus = get_event_bus()

# 发布事件
event = PriceBreakoutEvent(
    timestamp=datetime.now(),
    source="Test",
    stock_code="300308",
    stock_name="中际旭创",
    breakout_type="高量实顶",
    breakout_price=123.45,
    current_price=125.00,
    priority="medium"
)

bus.publish(event)

# 查看最近事件
for e in bus.get_recent_events(5):
    print(f"{e.timestamp} - {e.event_type.value}")
```

---

## 📊 配置文件

### 修改板块配置（config/sectors.yaml）
```yaml
AI:
  resonance_threshold: 0.70    # 70%以上算共振
  max_position_ratio: 0.5      # 最大仓位50%
  max_breakout_count: 5        # 20天内突破超过5次降低可信度
```

### 修改决策配置（config/decision.yaml）
```yaml
evidence_weights:
  DRAGON_RETURN: 0.9           # 龙回头权重
  BREAK_HIGH_VOL_TOP: 0.8      # 突破高量实顶权重
  CONSOLIDATION_BREAKOUT: 0.75 # 红绿交织窄幅突破权重
```

### 修改市场配置（config/market.yaml）
```yaml
emotion_level:
  high_emotion_limit_up: 50    # 涨停≥50只 → 高亢
  active_emotion_limit_up: 30  # 涨停≥30只 → 活跃
```

---

## 📁 核心文件说明

| 文件 | 说明 |
|------|------|
| `engines/context_engine.py` | 市场上下文引擎（板块位置、历史记忆、市场环境）|
| `engines/decision_engine.py` | 决策引擎（Evidence-Based，输出可信度/风险/仓位）|
| `engines/event_bus.py` | 事件总线（事件驱动架构）|
| `engines/intraday_monitor.py` | 盘中监控主控（接入新架构）|
| `engines/volume_price.py` | 量价引擎（540行，39条铁律）|
| `engines/consolidation_breakout.py` | 红绿交织窄幅突破策略 |
| `engines/emotion_indicator.py` | 市场情绪指标 |
| `engines/pre_market_report.py` | 盘前展望生成 |
| `engines/post_market_report.py` | 盘后复盘生成 |
| `run_monitor.py` | 主启动脚本 |

---

## 🎯 核心特性

### 1. Context让Signal有意义
同样是"涨5%"，但Context告诉你：
- 低位首次启动 → 可信度高
- 主升第3天 → 可信度中
- 高位第6次反弹 → 可信度低

### 2. Evidence-Based决策
不是简单加减分，而是综合权衡：
```
支持证据: [突破(0.8), 龙回头(0.9), 共振(0.85)]
反对证据: [梯量(0.7), 高位(0.5)]
→ AI综合判断 → ★★★★☆，风险中，建议30%仓位
```

### 3. 明确的操作指导
推送内容包括：
- 可信度（1-5星）
- 风险等级（低/中/高）
- 建议仓位（0-100%）
- 失效条件（什么时候退出）
- 观察变量（重点看什么）

---

## 🔧 故障排查

### 问题1：import错误
```bash
# 确保在项目根目录
cd e:/CC-test/theme_alpha

# 安装依赖
pip install -r requirements.txt
```

### 问题2：数据库连接失败
```python
# 检查数据库配置
from theme_alpha.database.db import init_db
init_db()
```

### 问题3：配置文件找不到
```bash
# 确保配置文件存在
ls config/
# 应该看到：sectors.yaml, decision.yaml, market.yaml, watchlist.json
```

---

## 📚 更多文档

- **完整架构说明**: 查看 `ARCHITECTURE.md`
- **配置文件示例**: 查看 `config/` 目录
- **量价策略文档**: 查看 `engines/volume_price.py` 注释

---

## 🎉 开始使用

```bash
# 1. 重置
python run_monitor.py reset

# 2. 启动盘中监控
python run_monitor.py intraday
```

现在Theme Alpha会自动：
- 每3分钟扫描一次
- 分析市场上下文
- 生成决策建议
- 推送到飞书群

**用户收到的不是"XX涨了"，而是"该怎么办"！**
