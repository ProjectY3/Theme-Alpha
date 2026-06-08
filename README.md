# Theme Alpha - 主题轮动选股系统

## 运行前提

所有命令必须从仓库根目录 `E:\CC-test` 执行（Python 通过相对导入定位模块）。

Python 路径：`C:\Users\alienware\AppData\Local\Programs\Python\Python312\python.exe`

## 环境配置

```bash
"C:\Users\alienware\AppData\Local\Programs\Python\Python312\python.exe" -m pip install -r theme_alpha/requirements.txt
```

## 运行完整 Pipeline

```bash
"C:\Users\alienware\AppData\Local\Programs\Python\Python312\python.exe" theme_alpha/main.py
```

可选参数：

- `--theme AI` 指定主题（默认 AI）
- `--days 120` 获取天数（默认 120）

## 单独运行模块

```bash
# 仅获取数据
python -m theme_alpha.data.fetcher

# 仅计算指数
python -m theme_alpha.scoring.theme_index

# 仅计算相关性排名
python -m theme_alpha.scoring.correlation

# 仅生成报告
python -m theme_alpha.reports.generator
```

## 运行测试

```bash
"C:\Users\alienware\AppData\Local\Programs\Python\Python312\python.exe" theme_alpha/tests/test_core.py
```

## 新增主题

在 `themes/` 下创建目录，添加 `stocks.json` 和 `concepts.json`，无需修改代码。

## 启动 API 服务

```bash
"C:\Users\alienware\AppData\Local\Programs\Python\Python312\python.exe" -m uvicorn theme_alpha.api.app:app --host 0.0.0.0 --port 8000 --reload
```

API 文档：http://localhost:8000/docs

端点列表：

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /health | 健康检查 |
| GET | /themes | 可用主题列表 |
| GET | /themes/{name}/stocks | 成分股列表 |
| GET | /themes/{name}/ranking | 综合评分排名 |
| GET | /themes/{name}/index?days=60 | 主题指数走势 |
| POST | /themes/{name}/refresh | 触发数据更新（后台） |
| GET | /themes/{name}/refresh/status | 查询更新状态 |
