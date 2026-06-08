# Theme Alpha 工程进度与结构说明

这份文档用于和另一位软件工程师讨论 Theme Alpha 当前状态。内容基于当前工作区实际代码、最近提交、已验证命令和当前阻塞整理。

## 1. 项目定位

Theme Alpha 是一个围绕“主题投资 / AI 交易助手”的全栈工作流项目。

它的目标不是自动交易，而是把以下信息整合成一个可解释的辅助决策系统：

- 行情数据
- 主题强度
- 个股评分
- 买入 / 卖出 / 风险信号
- 分析师观点
- 人工观点
- 盘中提醒
- AI Assistant 消息流
- 回测验证
- 盘后复盘

当前整体完成度估算：

```text
工程骨架与主要功能：约 85%
真实每日运行稳定性：约 70%-75%
距离可日常试用：约 15% 工作量
```

目前已经完成的核心方向：

```text
1. 后端数据表与评分 / 信号链路
2. Advisor / Analyst / Human Insight 层
3. AI Assistant 消息层
4. Assistant API
5. 前端 Assistant Feed
6. 盘后复盘闭环
7. 回测验证
8. 前端 lint / build 修复
```

## 2. Git 当前状态

当前分支：

```text
master
```

最近提交：

```text
e346e6e Ignore local generated files
311c7a8 Add Theme Alpha post-market loop tools
ab19971 feat: show assistant run feedback
6d5ff8d feat: add assistant push cooldown
63c624f feat: add manual assistant run action
75973cb feat: add standalone assistant runner
d055289 feat: auto-route assistant sessions
204bf06 feat: dedupe assistant push delivery
```

当前还有未提交改动，主要是前端 lint 修复和 `.gitignore`：

```text
M .gitignore
M theme_alpha/frontend/src/components/custom-cursor.tsx
M theme_alpha/frontend/src/components/scene-3d/ai-node.tsx
M theme_alpha/frontend/src/components/scene-3d/camera-rig.tsx
M theme_alpha/frontend/src/components/scene-3d/galaxy.tsx
M theme_alpha/frontend/src/components/scene-3d/hero-3d.tsx
M theme_alpha/frontend/src/components/scene-3d/live-clock.tsx
M theme_alpha/frontend/src/components/scene-3d/stock-tooltip.tsx
M theme_alpha/frontend/src/components/scene-3d/universe.tsx
M theme_alpha/frontend/src/components/sections/signals-section.tsx
```

这些未提交改动的目的：

- 修复 React 19 / Next 16 lint 规则问题
- 避免 effect 内同步 setState
- 避免 render 期间调用 Math.random
- 避免 render 期间读取 ref
- 避免修改 hook memo 出来的 mutable object
- 清理部分 unused imports

## 3. 后端目录结构

主目录：

```text
theme_alpha/
```

核心目录：

```text
theme_alpha/database/
theme_alpha/data/
theme_alpha/engines/
theme_alpha/scoring/
theme_alpha/api/
theme_alpha/scripts/
theme_alpha/config/
theme_alpha/themes/
theme_alpha/docs/
```

### 3.1 数据库层

核心文件：

```text
theme_alpha/database/db.py
```

当前关键表：

```text
stock_daily              个股历史行情
theme_index              主题指数
stock_scores             个股综合评分
signals                  买卖 / 风险 / 主题信号
notifications            通知记录
market_status            市场状态
theme_strength           主题强度
positions                持仓 / 仓位相关
label_strength           标签强度
human_insights           人工观点
analyst_insights         分析师观点归档
news_signals             新闻信号
execution_signals        执行信号
alert_events             盘中提醒事件
assistant_messages       AI Assistant 消息
backtest_runs            回测运行记录
backtest_outcomes        回测明细结果
post_market_runs         盘后闭环运行记录
```

已经新增 / 完善的重要数据库函数：

```text
save_assistant_messages()
query_assistant_messages()
query_unpushed_assistant_messages()
mark_assistant_messages_pushed()
summarize_assistant_messages()

save_analyst_insights()
query_analyst_insights()

save_backtest_run()
query_backtest_runs()
query_backtest_outcomes()

save_post_market_run()
query_post_market_runs()
```

### 3.2 主 Pipeline

主入口：

```text
theme_alpha/main.py
```

当前 pipeline 分 14 步：

```text
1. Fetch market data
2. Build theme index
3. Calculate stock scores
4. Build label strength
5. Build execution signals
6. Evaluate market status
7. Generate buy/sell/risk signals
8. Build theme strength ranking
9. Generate analyst execution report
10. Generate advisor report
11. Build intraday alerts
12. Build assistant messages
13. Generate static reports
14. Run post-market close loop
```

这说明 Theme Alpha 已经不只是单点功能，而是接近“每日自动工作流”。

### 3.3 核心 Engine

主要 engine：

```text
theme_alpha/engines/advisor.py
theme_alpha/engines/analyst.py
theme_alpha/engines/analyst_insights.py
theme_alpha/engines/assistant.py
theme_alpha/engines/alert.py
theme_alpha/engines/backtest.py
theme_alpha/engines/daily_report.py
theme_alpha/engines/execution.py
theme_alpha/engines/label.py
theme_alpha/engines/market.py
theme_alpha/engines/news.py
theme_alpha/engines/post_market.py
theme_alpha/engines/signal.py
theme_alpha/engines/theme_strength.py
```

模块说明：

```text
advisor.py
生成主题 Advisor 报告，把市场、主题、个股、人工 insight 组合成可解释建议。

analyst.py
生成分析师执行报告，并可推送通知。

analyst_insights.py
支持导入人工 / 分析师观点，归档进 analyst_insights，并镜像到 Advisor 上下文。

assistant.py
核心 AI Assistant 消息层。它不调用 LLM，而是把 Advisor、Alert、Daily Report 等结果转成结构化、可持久化的交易助手消息。

alert.py
构建盘中 alert events，供 Assistant intraday session 使用。

backtest.py
根据 execution signals 做 forward horizon 回测，保存到 backtest_runs / backtest_outcomes。

daily_report.py
生成每日复盘数据和 markdown。

post_market.py
盘后闭环入口：生成日报、可选回测验证、可选推送、归档运行结果。
```

## 4. AI Assistant 消息层

Assistant 是 Phase I-B 的主线功能。

消息 contract：

```text
date
theme
session: pre_market / intraday / post_market
priority: critical / warning / info
title
body
action
reason
code
name
source
dedupe_key
payload
status
created_at
pushed_at
pushed_channel
```

Assistant 支持三个 session：

```text
pre_market
盘前计划：市场状态、主线、观察名单、纪律提醒。

intraday
盘中提醒：把 alert events 转成行动提醒。

post_market
盘后复盘：总结有效 / 失效信号、明日观察点。
```

Assistant 已经支持：

```text
1. 消息生成
2. 消息持久化
3. dedupe_key 去重
4. 查询过滤
5. unread / critical unread 汇总
6. 手动生成
7. 自动 session 路由
8. 飞书推送入口
9. 未推送消息查询
10. 推送后标记
11. 推送冷却，避免重复刷屏
```

相关文件：

```text
theme_alpha/engines/assistant.py
theme_alpha/api/routers/assistant.py
theme_alpha/scripts/run_assistant.py
theme_alpha/test_assistant.py
```

## 5. API 结构

API 目录：

```text
theme_alpha/api/
```

Assistant API 已有：

```text
GET /assistant/summary
GET /assistant/messages
POST /assistant/generate
POST /assistant/run
POST /assistant/messages/{message_id}/read
```

API 行为：

```text
/assistant/messages
按 theme/date/session/status/limit 查询 assistant messages。

/assistant/generate
生成并持久化指定 session 的消息。

/assistant/run
自动生成消息，并可选 push。

/assistant/summary
返回各 session 的 total/unread/critical_unread。
```

## 6. 前端结构

前端目录：

```text
theme_alpha/frontend/
```

技术栈：

```text
Next.js 16.2.6
React 19.2.4
TypeScript
Tailwind CSS
Three.js
@react-three/fiber
@react-three/drei
GSAP
lucide-react
```

页面：

```text
theme_alpha/frontend/src/app/page.tsx
theme_alpha/frontend/src/app/report/page.tsx
theme_alpha/frontend/src/app/signals/page.tsx
theme_alpha/frontend/src/app/stocks/[code]/page.tsx
theme_alpha/frontend/src/app/themes/[name]/index/page.tsx
theme_alpha/frontend/src/app/themes/[name]/ranking/page.tsx
```

前端关键模块：

```text
src/lib/api.ts
通用 API 请求和类型。

src/lib/assistant-messages.ts
Assistant message 类型、label、fetch/generate/run/read helper。

src/lib/market-overview.ts
市场概览数据 normalization。

src/components/sections/assistant-section.tsx
首页 Assistant 消息流。

src/components/sections/report-section.tsx
日报区域。

src/components/sections/signals-section.tsx
信号区域。

src/components/sections/snap-scroll.tsx
首页分屏滚动结构。
```

首页结构大致是：

```text
3D Hero
Market / Report
Assistant
Signals
Theme-related sections
```

Assistant 前端已完成：

```text
1. AssistantMessage 类型
2. session filter
3. priority 展示
4. title/body/action/reason 展示
5. unread summary
6. 手动运行 assistant
7. 运行反馈
8. 标记已读
9. API 错误 fallback
```

## 7. 3D 前端现状

3D 相关组件：

```text
src/components/scene-3d/hero-3d.tsx
src/components/scene-3d/theme-galaxy.tsx
src/components/scene-3d/ai-node.tsx
src/components/scene-3d/camera-rig.tsx
src/components/scene-3d/galaxy.tsx
src/components/scene-3d/universe.tsx
src/components/scene-3d/live-clock.tsx
src/components/scene-3d/stock-tooltip.tsx
src/components/scene-3d/starfield-background.tsx
```

最近未提交修复做了这些：

```text
custom-cursor.tsx
把 pointer 检测改成 lazy initial state，避免 effect 内同步 setState。

live-clock.tsx
把首个 Date setState 改成异步 tick，规避 React lint。

signals-section.tsx
把 loading 状态从 effect 同步设置改成用户事件触发。

ai-node.tsx
把 Math.random 替换为 deterministic seeded random，并真正使用 hasIndicator / indicatorPos。

galaxy.tsx
把星空生成里的 Math.random 替换为 deterministic seeded random。

camera-rig.tsx
避免修改 hook memo 出来的 Vector3，改成 frame 内局部 desiredLook。

stock-tooltip.tsx
重写为干净版本，避免 render 读 ref 和 effect 同步 setState。

universe.tsx
重写为 ASCII 干净版本，保留星空 / 数据星点功能，同时修复 hook 内可变 PRNG lint。
```

## 8. 脚本入口

已有脚本：

```text
theme_alpha/scripts/add_analyst_insight.py
theme_alpha/scripts/run_assistant.py
theme_alpha/scripts/run_backtest.py
theme_alpha/scripts/run_post_market.py
```

用法：

```powershell
# 导入分析师观点
python -m theme_alpha.scripts.add_analyst_insight docs\analyst_insights.template.json --theme AI --date 2026-06-05

# 跑 assistant
python -m theme_alpha.scripts.run_assistant --theme AI --session auto

# 跑回测
python -m theme_alpha.scripts.run_backtest --theme AI --start-date 2026-06-01 --end-date 2026-06-05 --horizon-days 1

# 跑盘后闭环
python -m theme_alpha.scripts.run_post_market --theme AI
```

盘后 runbook：

```text
theme_alpha/docs/daily_close_loop_runbook.md
```

## 9. 已验证结果

后端验证通过：

```powershell
python -m theme_alpha.test_assistant
python -m theme_alpha.test_backtest
python -m theme_alpha.test_post_market_digest
python -m theme_alpha.test_post_market_loop
```

前端验证通过：

```powershell
npm.cmd run lint
node node_modules\typescript\bin\tsc --noEmit
npm.cmd run test:assistant-messages
npm.cmd run test:market-overview
npm.cmd run build
```

生产 build 成功，Next.js 输出页面包括：

```text
/
/report
/signals
/stocks/[code]
/themes/[name]/index
/themes/[name]/ranking
```

`git diff --check` 通过，只有 Windows CRLF 提示，没有 whitespace error。

## 10. 当前真实数据阻塞

AkShare 已经成功安装到本地 `.venv`：

```text
Successfully installed akshare-1.18.64 ...
```

但是运行：

```powershell
.venv\Scripts\python.exe -m theme_alpha.data.fetcher
```

失败原因不是依赖，而是代理问题。

关键错误：

```text
ProxyError('Unable to connect to proxy', RemoteDisconnected('Remote end closed connection without response'))
```

影响：

```text
fetch_market_cap_map 失败
91 只股票历史行情全部失败
完成: 0/91
stock_daily 仍然没有真实行情数据
```

这意味着当前 pipeline 的业务层可以跑，但因为行情库为空，盘后报告会是：

```text
市场状态 UNKNOWN
买 / 卖 / 风险信号 0
Backtest total 0
```

下一步应该优先解决代理环境。

建议检查：

```powershell
Get-ChildItem Env: | Where-Object { $_.Name -match 'HTTP|HTTPS|PROXY|NO_PROXY|ALL_PROXY' }
```

可能需要在运行抓数前清理代理变量：

```powershell
$env:HTTP_PROXY=""
$env:HTTPS_PROXY=""
$env:ALL_PROXY=""
$env:http_proxy=""
$env:https_proxy=""
$env:all_proxy=""
$env:NO_PROXY="*"
$env:no_proxy="*"

.venv\Scripts\python.exe -m theme_alpha.data.fetcher
```

也可以在 `theme_alpha/data/fetcher.py` 顶部统一清理代理，类似之前 `财经ip/scripts/fetch_history_from_db.py` 里做过的方式。

## 11. 配置现状

通知配置：

```text
theme_alpha/config/notification.json
```

当前飞书是 disabled：

```json
"feishu": {
  "enabled": false,
  "webhook_env": "FEISHU_WEBHOOK_URL"
}
```

所以现在跑 post-market 默认不会真正发飞书，除非配置启用且环境变量存在。

`.gitignore` 当前已忽略：

```text
.pytest_cache/
__pycache__/
*.py[cod]
.venv/
财经ip/
```

`财经ip/` 已被当成本地生成 / 旁支项目噪声忽略，不参与 Theme Alpha 主线。

## 12. 主要风险点

目前最重要的风险点：

```text
1. AkShare 行情请求被代理干扰，真实数据无法入库。
2. 当前 stock_daily 为空，导致完整 pipeline 只能跑空数据。
3. 部分旧文件有编码损坏 / 乱码现象，尤其中文注释和前端展示文案。
4. 前端 3D 组件已通过 lint/build，但还没做浏览器截图级 QA。
5. Assistant / post-market 已有测试，但需要连续真实交易日数据跑 3-5 天验证稳定性。
6. 飞书推送路径有逻辑，但当前配置 disabled，真实 webhook 场景还需实测。
```

## 13. 建议下一步

推荐按这个顺序推进：

```text
1. 修复 AkShare 代理问题，让 fetcher 成功抓到至少 91 只 AI 主题股票历史数据。
2. 确认 stock_daily 行数 > 0，并检查 latest_stock_date。
3. 跑完整 pipeline：
   .venv\Scripts\python.exe -m theme_alpha.main --theme AI
4. 跑盘后闭环：
   .venv\Scripts\python.exe -m theme_alpha.scripts.run_post_market --theme AI --no-push
5. 检查 assistant_messages / execution_signals / post_market_runs / backtest_runs 是否产生真实记录。
6. 开启前端 dev server，人工检查首页 Assistant、Signals、Report、3D Hero。
7. 如果真实数据闭环通过，再提交当前 lint 修复。
```

## 14. 一句话总结

```text
Theme Alpha 的功能骨架已经基本成型：后端数据表、评分、信号、Advisor、Assistant、回测、盘后闭环和前端 Assistant Feed 都已完成并通过测试。现在主要不是代码结构问题，而是运行环境的行情接口代理问题，导致 AkShare 无法抓取 EastMoney 数据，stock_daily 为空。解决代理后，需要跑一次真实数据全链路，再做最后的产品化稳定性收口。
```

## 15. 新增规划：本地数据仓与分钟级行情层

这部分来自工程讨论后的补充建议，建议作为 Theme Alpha 下一阶段的核心架构方向。

### 15.1 架构原则

后续系统不应该让客户侧实时拉取 K 线、实时计算指标、实时拼接信号。

更合理的方式是：

```text
数据源接口
    ↓
本地行情库 / 本地事件库
    ↓
本地特征计算
    ↓
信号 / 报告 / Assistant 消息
    ↓
前端展示 / 飞书推送 / API 输出
```

也就是说，客户侧应该主要读取服务端已经计算好的结果，而不是直接依赖外部行情源。

客户侧应该优先消费：

```text
1. 今日主题强度排名
2. 个股评分
3. 买入 / 卖出 / 风险信号
4. 盘中提醒
5. 技术面摘要
6. 盘后复盘
7. Assistant 消息
8. 必要时展示缓存后的 K 线切片
```

客户侧不应该直接承担：

```text
1. 实时请求原始 K 线
2. 实时请求原始盘口
3. 实时抓取新闻流
4. 实时计算技术指标
5. 实时运行评分和信号逻辑
```

这样做的优点：

```text
1. 更快：前端和客户接口直接读本地结果。
2. 更稳：外部行情源短暂失败不会立刻影响客户展示。
3. 更省接口额度：行情源由服务端统一拉取、缓存、复用。
4. 更利于回测：所有数据落库后可以复盘和验证。
5. 更可解释：每条信号能追溯到数据、特征、规则和时间点。
6. 更适合商业化：客户看到结果，不暴露底层数据源和策略细节。
```

### 15.2 行情源策略

当前 AkShare 调用失败集中在 EastMoney 源：

```text
push2his.eastmoney.com
82.push2.eastmoney.com
ProxyError
```

这不一定代表 AkShare 整体不可用，更可能是：

```text
1. 本机代理环境问题
2. EastMoney 源被代理或网络拦截
3. 当前 fetcher 过度绑定单一行情源
4. 缺少 provider fallback
```

下一阶段不应该把系统绑死在 AkShare + EastMoney 单链路上，而应该引入行情源适配层。

建议新增抽象：

```text
MarketDataProvider
- fetch_daily_bars()
- fetch_intraday_bars()
- fetch_realtime_quotes()
- fetch_market_cap()
- fetch_index_bars()
- fetch_sector_snapshot()
```

可选 Provider：

```text
EastMoneyProvider
TencentProvider
SinaProvider
TushareProvider
BaoStockProvider
LocalCacheProvider
```

Provider 优先级建议：

```text
1. LocalCacheProvider
   优先读本地缓存，避免重复请求外部源。

2. PrimaryProvider
   默认行情源，例如 EastMoney 或 Tushare。

3. FallbackProvider
   主源失败时自动切换，例如 Tencent / Sina。

4. ManualImportProvider
   外部接口全部不可用时，允许 CSV / JSON 人工导入。
```

### 15.3 数据层拆分

后续应该把数据层拆成三层。

第一层：Market Data Store。

```text
保存原始或接近原始的行情、指数、板块、新闻、事件数据。
```

建议表：

```text
stock_daily_bars
stock_minute_bars
index_daily_bars
index_minute_bars
market_snapshots
sector_snapshots
news_events
```

第二层：Feature Store。

```text
保存计算后的技术指标、主题指标、风格指标、强弱排名。
```

建议表：

```text
technical_features
theme_features
stock_relative_strength
volume_features
risk_features
```

第三层：Signal Store。

```text
保存最终结果，供前端、通知、Assistant、回测直接消费。
```

已有或建议表：

```text
execution_signals
alert_events
assistant_messages
daily_reports
backtest_runs
backtest_outcomes
post_market_runs
```

### 15.4 分钟级 K 线规划

当前 Theme Alpha 第一版主要是日线级 MVP，适合：

```text
1. 盘前计划
2. 盘后复盘
3. 主题评分
4. 低频信号
5. 日线级回测
```

但如果后续要给客户展示技术面，必须补分钟级 K 线。

建议新增表：

```text
stock_minute_bars
```

字段建议：

```text
id
code
name
datetime
trade_date
interval             1m / 5m / 15m / 30m / 60m
open
high
low
close
volume
amount
source
created_at
updated_at
```

建议唯一约束：

```text
UNIQUE(code, datetime, interval, source)
```

建议索引：

```text
(code, datetime)
(trade_date, interval)
(source, datetime)
```

分钟级 K 线用途：

```text
1. 前端技术面图表
2. 盘中提醒
3. 分时趋势判断
4. 放量 / 缩量识别
5. 日内突破 / 跌破识别
6. 更细粒度买卖点解释
```

### 15.5 本地计算与结果推送

后续客户侧体验应该是：

```text
客户打开页面或收到推送
    ↓
直接看到已经计算好的结果
    ↓
需要细节时再查看本地缓存的 K 线和解释
```

不建议：

```text
客户打开页面
    ↓
前端实时请求外部行情源
    ↓
前端实时计算技术指标
    ↓
前端实时生成信号
```

服务端应该定时完成：

```text
1. 拉取行情
2. 清洗并写入本地库
3. 计算技术指标
4. 计算主题强度
5. 生成信号
6. 生成 Assistant 消息
7. 写入结果表
8. 推送必要结果
```

### 15.6 下一阶段实施优先级

建议把这部分拆成 Phase J。

```text
Phase J-1: MarketDataProvider 抽象
- 不再让 fetcher 直接绑定 AkShare/EastMoney。
- 抽象 daily / intraday / realtime quote 接口。
- 加 provider fallback 和 source 标记。

Phase J-2: 本地行情库扩展
- 保留当前 stock_daily 兼容层。
- 新增 stock_minute_bars。
- 新增 index_minute_bars。
- 新增 market_snapshots / sector_snapshots。

Phase J-3: 本地特征库
- 计算 MA、MACD、RSI、涨跌幅、量能、相对强弱。
- 将指标写入 technical_features。
- 前端和信号层读取 feature，不重复计算。

Phase J-4: 客户结果 API
- 提供已经算好的主题、信号、技术摘要、Assistant 消息。
- 客户默认读结果，不直接拉原始行情。

Phase J-5: 前端技术面展示
- 增加分钟级 K 线图。
- 增加技术指标 overlay。
- 增加信号点位标记。

Phase J-6: 定时任务与容错
- 定时拉取行情。
- 外部源失败时 fallback。
- 本地缓存过期时降级展示最近一次结果。
```

### 15.7 对当前系统结论的修正

加入这条建议后，对当前系统的定位应修正为：

```text
当前 Theme Alpha 是日线级 MVP，核心链路、Assistant、API、回测、盘后闭环已经搭好。
但它还不是完整生产级行情系统。
下一阶段重点应该从“功能骨架”转向“本地数据仓 + 多源行情 + 分钟级技术面 + 结果缓存输出”。
```

也就是说，后续技术方向不是让客户实时依赖外部行情源，而是让服务端把数据和计算结果本地化，再把结果快速、稳定地交付给客户。
