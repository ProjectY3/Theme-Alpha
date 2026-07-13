# Theme Alpha 四层架构 — 模块归类

**版本**: v1.0  
**日期**: 2026-07-03  
**原则**: Intelligence 不是新模块，是整个系统的核心目标。不改代码，不新增文件。

---

## 四层架构图

```
┌─────────────────────────────────────────────────────────────┐
│                     DAILY REPORT                            │
│  复盘：今天系统表现如何、为什么漏报、为什么误报             │
│  production_logger / post_market_report / product_validator │
│  missing_opportunity_tracker                                │
└─────────────────────────────────────────────────────────────┘
                              ↑
┌─────────────────────────────────────────────────────────────┐
│                     EXPRESSION                              │
│  表达：把信号转化为用户可以理解并行动的语言                 │
│  setup_formatter / sector_display / notification            │
└─────────────────────────────────────────────────────────────┘
                              ↑
┌─────────────────────────────────────────────────────────────┐
│                     INTELLIGENCE                            │
│  判断：为什么值得行动、相对优势、市场环境、风险收益         │
│  ★ _calculate_relative_edge（从 trade_setup 提取）          │
│  context_engine / decision_engine / emotion_indicator       │
│  signal.py（量价信号规则引擎）                              │
└─────────────────────────────────────────────────────────────┘
                              ↑
┌─────────────────────────────────────────────────────────────┐
│                     DETECTION                               │
│  发现：什么值得看                                           │
│  trade_setup（低吸/突破/龙回头检测）                        │
│  volume_price（_find_last_high_volume + 量价规则）          │
│  setup_state_machine（防重复推送）                          │
│  setup_bot（扫描编排）                                      │
└─────────────────────────────────────────────────────────────┘
                              ↑
┌─────────────────────────────────────────────────────────────┐
│                    INFRASTRUCTURE                           │
│  database/db / data/fetcher / config/* / channels/feishu    │
│  run_monitor / sync_today_sina / scripts/*                  │
└─────────────────────────────────────────────────────────────┘
```

---

## 逐层归类

### DETECTION — 发现什么值得看

| 模块 | 当前职责 | 保留/合并/删除 | 理由 |
|------|----------|---------------|------|
| `trade_setup.py` | 低吸/突破/龙回头检测 | ✅ 保留。收窄职责 | 当前承担了 Intelligence（_calculate_relative_edge）——需要提取出去 |
| `volume_price.py` | 高量柱查找 + 10大量价规则 | ✅ 保留 | 纯检测逻辑 |
| `setup_state_machine.py` | 防重复推送 | ✅ 保留 | Detection 的下游，属于"确认"逻辑 |
| `setup_bot.py` | 扫描编排（加载watchlist → 拉行情 → 调检测 → 调状态机） | ✅ 保留。收窄职责 | 当前直接跳到 Push。改为：调 Detection → 调 Intelligence → 调 Expression → 调 Push |
| `event_bus.py` | 事件驱动框架 | ❌ 删除（或标记废弃） | 已不使用，当前流程不走事件总线 |
| `consolidation_breakout.py` | 窄幅突破 | ⚠️ 保留但不活跃 | 当前未被 setup_bot 调用 |
| `intraday_monitor.py` | 旧版盘中监控 | ❌ 删除（已废弃） | 已被 setup_bot 替代 |
| `execution.py` | READY/CONFIRM/WAIT/AVOID | ⚠️ 合并到 detection | 与 setup_state_machine 职责重叠 |
| `context_engine.py` | 板块位置、市场环境 | → **移入 INTELLIGENCE** | 这是判断逻辑，不是发现逻辑 |

### INTELLIGENCE — 为什么值得行动

| 模块 | 当前职责 | 保留/合并/删除 | 理由 |
|------|----------|---------------|------|
| `trade_setup.py::_calculate_relative_edge` | 相对优势计算 | → **从 Detection 提取到 Intelligence** | 核心。目前作为私有函数埋在 detection 里，应该升级为独立能力 |
| `context_engine.py` | 板块阶段、市场记忆、市场环境 | ✅ 保留 | 回答"当前处于什么阶段" |
| `decision_engine.py` | 可信度评分、风险等级、建议仓位 | ✅ 保留 | 回答"信号有多可靠" |
| `emotion_indicator.py` | 市场情绪 | ✅ 保留 | 回答"市场环境是否有利" |
| `signal.py` | 量价买卖信号生成 | ✅ 保留 | 规则引擎——回答"技术面是否支持" |
| `market_state.py` | 市场状态 | → 合并到 context_engine | 职责重叠 |
| `market.py` | 大盘红绿灯 | → 合并到 context_engine | 职责重叠 |
| `analyst.py` | 分析师推送 | → **合并到 notification** | 不是独立智能，是推送渠道 |
| `advisor.py` | 顾问推送 | → **合并到 notification** | 同上 |
| `alert.py` | 告警推送 | → **合并到 notification** | 同上 |
| `assistant.py` | 助手消息 | → **合并到 notification** | 同上 |
| `analyst_insights.py` | 分析师洞察 | → **合并到 Daily Report** | 盘后分析，不是盘中智能 |
| `sector_event.py` | 板块事件 | ❌ 删除 | 未被使用 |
| `rotation.py` | 板块轮动 | ❌ 删除 | 未被使用 |
| `theme_strength.py` | 主题强度 | ⚠️ 保留但不活跃 | 未被盘中流程调用 |

### EXPRESSION — 怎么说

| 模块 | 当前职责 | 保留/合并/删除 | 理由 |
|------|----------|---------------|------|
| `setup_formatter.py` | 推送消息格式化 | ✅ 保留。升级 | 当前只是拼字段。升级为"回答三个问题"的表达引擎 |
| `sector_display.py` | 板块映射 | ✅ 保留 | 轻量工具 |
| `notification.py` | 通知发送 | ✅ 保留。收窄 | 只做渠道投递，不做内容生成 |

### DAILY REPORT — 做得怎么样

| 模块 | 当前职责 | 保留/合并/删除 | 理由 |
|------|----------|---------------|------|
| `post_market_report.py` | 盘后系统日报 | ✅ 保留 | 刚重写 |
| `pre_market_report.py` | 盘前报告 | ✅ 保留 | 已改为只列事实 |
| `production_logger.py` | 生产日志 | ✅ 保留 | 日报的数据基础 |
| `product_validator.py` | A/B/C/D 评级 | ✅ 保留 | 日报的数据基础 |
| `missing_opportunity_tracker.py` | 漏报统计 | ✅ 保留 | 日报的数据基础 |
| `daily_report.py` | 旧版日报 | → 合并到 post_market_report | 重复 |
| `post_market.py` | 旧版复盘 | → 合并到 post_market_report | 重复 |
| `prediction_report.py` | 预测报告 | ❌ 删除 | 已不生成预测 |
| `backtest.py` | 回测 | ⚠️ 保留 | 开发工具，非产品 |
| `label.py` | 标签 | → 合并到 sector_display | 职责重叠 |
| `insight.py` | 洞察 | → 合并到 Daily Report | 盘后分析 |

---

## 基础设施（不是产品能力）

| 模块 | 说明 |
|------|------|
| `database/db.py` | 数据库操作 |
| `data/fetcher.py` | 行情拉取 |
| `channels/feishu.py` | 飞书 API |
| `channels/base.py` | 推送渠道基类 |
| `config/*` | 配置文件 |
| `run_monitor.py` | 入口脚本 |
| `scripts/sync_today_sina.py` | 数据同步 |
| `scripts/fetch_today_sina.py` | 数据拉取 |
| `setup_tracker.py` | Setup 追踪表 |
| `setup_review.py` | Setup 复盘 |
| `news.py` | 新闻（未实现） |
| `__init__.py` | 空 |

---

## 最终归类结果

### 保留（核心产品 14 个）

```
Detection (5):
  trade_setup.py      — 收窄：只做检测，不判断
  volume_price.py     
  setup_state_machine.py
  setup_bot.py        — 收窄：调 Detection → Intelligence → Expression
  consolidation_breakout.py

Intelligence (5):
  context_engine.py   — 从 Detection 移入
  decision_engine.py  
  emotion_indicator.py
  signal.py           
  _calculate_relative_edge — 从 trade_setup.py 提取

Expression (2):
  setup_formatter.py  — 升级：从格式化到表达
  sector_display.py

Daily Report (3):
  post_market_report.py — 吸收 daily_report + post_market + prediction_report
  production_logger.py
  product_validator.py
  missing_opportunity_tracker.py
```

### 合并（6 → 4）

```
analyst.py + advisor.py + alert.py + assistant.py → notification.py（渠道归并）
market_state.py + market.py → context_engine.py
daily_report.py + post_market.py → post_market_report.py
label.py → sector_display.py
execution.py → setup_state_machine.py
```

### 删除（6）

```
event_bus.py           — 已废弃
intraday_monitor.py    — 已废弃
sector_event.py        — 未使用
rotation.py            — 未使用
prediction_report.py   — 已不生成预测
analyst_insights.py    — 合并到 Daily Report
```

### 基础设施（不参与产品分层）

```
database/db.py, data/fetcher.py, channels/*, config/*, 
run_monitor.py, scripts/*, setup_tracker.py, setup_review.py,
news.py, theme_strength.py, backtest.py, insight.py
```

---

## 核心结论

1. **Intelligence 层目前散落在 5 个文件中**（context_engine, decision_engine, emotion_indicator, signal.py, trade_setup._calculate_relative_edge），没有统一的入口和输出格式。

2. **Expression 层当前只是格式化**，不负责"表达"——它不回答用户的问题，只拼字段。

3. **Daily Report 层有 6+ 个文件做同一件事**（日报/复盘/预测/洞察），可以归并到 3 个。

4. **Intelligence 不需要新增文件或模块**——它只需要：① 把 _calculate_relative_edge 从 Detection 提取出来，② 在 setup_bot 的流程中 Detection 后面插入 Intelligence 调用，③ 让 Expression 消费 Intelligence 的输出而不是 Detection 的原始输出。

5. **这一步不增加任何复杂度**——只是重组已有代码的职责边界。
