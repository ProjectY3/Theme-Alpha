# Theme Alpha — 架构文档

## 设计原则

### KISS（Keep It Simple, Stupid）

每个模块只做一件事。新功能首选改一行代码而非加一个文件。净减优于净增。

### 五层优先级

Trust → Actionable → Accuracy → Intelligence → Experience

优先级递减：先保证不误导，再保证可执行，然后才是准确性和深度。

### 第零原则

Decision Quality > Detection Quality。检测到100个信号但用户不知道怎么处理，不如检测到1个但自解释的信号。

## 四层管线

### Detection 层

数据入口。统一从 `data/fetcher.py` 获取行情数据，写入 `database/db.py`。

- `market.py` — 市场状态判断
- `signal.py` — 技术信号检测
- `fetcher.py` — 数据获取（AkShare / baostock）

### Intelligence 层

分析处理。将原始数据转化为可理解的信号。

- `analyst.py` — 多维度分析
- `rotation.py` — 板块轮动检测
- `news.py` — 新闻影响分析
- `insight.py` — 洞察生成

### Expression 层

表达输出。将分析结果转化为人类可读的自然语言。

- `advisor.py` — 建议生成
- `setup_bot.py` — Setup信号管理和推送
- `setup_formatter.py` — 推送卡片格式化

### Push 层

多渠道推送。通过 `channels/` 适配器发送到各平台。

- `channels/feishu.py` — 飞书
- `channels/email.py` — 邮件
- `notification.py` — 统一推送入口

## 配置系统

所有配置通过 `config/__init__.py` 加载，优先读取环境变量，其次为配置文件。

配置文件结构：
```json
{
  "param_name": "value",    // 策略参数
  "thresholds": {},          // 阈值
  "filters": {}             // 过滤器
}
```

## 数据库

SQLite，表结构见 `database/db.py`。核心表：

- `stock_daily` — 每日个股数据
- `index_daily` — 每日指数数据
- `push_cards` — 推送记录
- `setup_records` — Setup信号记录

## 扩展

### 接入新数据源

在 `data/fetcher.py` 中添加新的获取函数，保持统一接口。

### 新增分析引擎

在 `engines/` 下创建新模块，在 `main.py` 中注册。

### 接入新推送渠道

在 `engines/channels/` 下创建适配器，继承 `base.py`。
