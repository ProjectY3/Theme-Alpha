# Theme Alpha

多层级AI驱动的A股量化分析框架。Detection → Intelligence → Expression → Push 四层管线。

## 是什么

一套A股市场的AI分析流水线，覆盖从数据采集到用户推送的完整链路。

**公开版**展示了完整的引擎架构和前端界面，但策略参数、观察池、推送渠道均为空占位符——你需要用自己的策略配置填充。

## 架构

```
Detection      Intelligence      Expression       Push
    │               │                │              │
 market.py      analyst.py      advisor.py      feishu.py
 signal.py      rotation.py     setup_bot.py     email.py
 fetcher.py     insight.py      formatter.py     notification.py
    │          news.py              │              │
    └───────────┬──────────────────┴──────────────┘
                │
            database (SQLite)
```

### 四层职责

| 层 | 职责 | 核心模块 |
|----|------|---------|
| **Detection** | 数据采集、信号检测、量价分析 | `market.py`, `fetcher.py`, `signal.py` |
| **Intelligence** | 市场分析、板块轮动、新闻处理 | `analyst.py`, `rotation.py`, `news.py` |
| **Expression** | 生成人类可读的建议和推送 | `advisor.py`, `setup_bot.py` |
| **Push** | 多渠道分发（飞书、邮件等） | `channels/`, `notification.py` |

## 项目结构

```
theme_alpha/
├── engines/          # 核心引擎（检测/智能/表达/推送）
│   └── channels/     # 推送渠道适配器
├── api/              # FastAPI REST接口
├── database/         # SQLite数据层
├── scoring/          # 多维评分框架
├── config/           # 配置文件（占位符，需自行填充）
├── data/             # 数据获取
├── scripts/          # 运行脚本
├── frontend/         # Next.js 3D可视化前端
├── tests/            # 测试
│   └── test_core.py  # 核心功能测试
└── main.py           # 入口
```

## 你需要自己准备的

框架不含以下内容（这些是你的策略核心资产）：

- 观察池（config/watchlist.json — 当前为空占位符）
- 策略参数（所有 config/*.json 和 config/*.yaml）
- 板块定义（config/sectors.yaml）
- 历史数据（data/*.db）
- 推送渠道凭证（.env 和 config/notification.json）
- 飞书/邮件 Webhook URL

## 快速开始

```bash
# 安装依赖
pip install -r requirements.txt

# 初始化数据库
python main.py init

# 获取今日数据
python scripts/fetch_today_data.py

# 运行分析
python run_monitor.py

# 启动API
python -m uvicorn api.app:app --reload

# 启动前端（另一个终端）
cd frontend && npm install && npm run dev
```

## 配置

所有策略参数在 `config/` 目录下，当前为空白占位符。

你需要填充的关键配置：
1. `config/watchlist.json` — 你的观察池
2. `config/decision.yaml` — 决策参数和阈值
3. `config/market.yaml` — 市场状态参数
4. `config/sectors.yaml` — 板块/主题定义
5. `.env` — API密钥和推送凭证

## 技术栈

- **后端**：Python 3.11+ · FastAPI · SQLite
- **前端**：Next.js · TypeScript · Three.js · Tailwind CSS
- **数据**：AkShare / baostock

## License

MIT
