# 数据入口问题诊断 - P0 Bug

**日期**: 2026-07-01  
**问题**: stock_daily 表最新数据停留在 2026-06-29，今天行情没有入库  
**影响**: Setup Bot 无法分析今日行情，导致零推送  
**优先级**: P0（阻塞所有功能）

---

## 问题确认

### 症状
- Hermes 确认：`stock_daily` 最新数据 = 2026-06-29
- 今天是 2026-07-01，数据缺失 2 天

### 根本原因
1. **数据源**：`data/fetcher.py` 使用 baostock 获取历史日线
2. **实时行情**：`fetch_realtime_quotes()` 使用 Sina API，但**不写入数据库**
3. **Setup 检测**：依赖 `query_stock_daily()` 读取历史 K 线，如果没有今日数据，无法生成 Setup

### 代码逻辑
```python
# data/fetcher.py

# 方法1：历史日线（写入数据库）
def fetch_theme_stocks(theme_name: str, days: int = 120):
    # 使用 baostock 获取历史数据
    # 写入 stock_daily 表
    upsert_daily_data(df)

# 方法2：实时行情（不写入数据库）
def fetch_realtime_quotes(codes: list[str]) -> dict:
    # 使用 Sina API 获取实时行情
    # 返回字典，但不写入数据库
    return results
```

**问题**：Setup Bot 的 `detect_dip_buy_setup()` 等函数调用 `query_stock_daily()`，需要完整的历史 K 线数据，包括今日。但实时行情不入库，导致今日数据缺失。

---

## 修复步骤

### Step 1: 运行数据更新脚本
```bash
cd theme_alpha
python scripts/fix_update_daily_data.py
```

**预期输出**:
```
[Step 1] 检查数据库当前状态...
  最新日期: 2026-06-29
  股票数量: 91
  今天日期: 2026-07-01
  ⚠️  数据过期，需要更新

[Step 2] 更新主题数据...
  从 2026-06-29 更新到 2026-07-01
  数据源: baostock
  ...

[Step 3] 检查更新结果...
  更新后最新日期: 2026-07-01
  更新后股票数量: 91
  ✅ 数据更新成功
```

### Step 2: 验证数据已更新
```bash
# 手动检查数据库
sqlite3 data/theme_alpha.db "SELECT MAX(date), COUNT(*) FROM stock_daily WHERE date='2026-07-01'"
```

**预期输出**: `2026-07-01|91`

### Step 3: 重新运行诊断脚本
```bash
python scripts/diagnose_setup_pipeline.py
```

**预期**: Layer 3 应该能生成 Setup 候选（不再是 0）

---

## 可能的问题

### 问题1: baostock 数据延迟
**症状**: 更新后最新日期仍不是今日  
**原因**: baostock 可能有 1-2 天延迟  
**解决**: 
- 如果是交易日但数据未更新，等待 baostock 同步
- 或者临时修改代码，用实时行情补充今日数据

### 问题2: 今天是休市日
**症状**: baostock 返回 0 条数据  
**原因**: 周末或节假日没有交易数据  
**解决**: 正常情况，无需修复

### 问题3: 依赖未安装
**症状**: `ModuleNotFoundError: No module named 'baostock'`  
**解决**:
```bash
pip install -r requirements.txt
```

---

## 长期解决方案（记录到 TECH_DEBT.md）

### 问题
当前数据流依赖手动运行 `fetch_theme_stocks()`，没有自动化更新机制。

### 建议
1. **每日定时任务**：收盘后自动运行数据更新
   ```bash
   # crontab
   30 15 * * 1-5 cd /path/to/theme_alpha && python scripts/fix_update_daily_data.py
   ```

2. **实时行情入库**：Setup Bot 扫描时，如果发现今日数据缺失，自动从实时行情补充
   ```python
   def ensure_today_data(code):
       latest = get_latest_date(code)
       if latest < today:
           realtime = fetch_realtime_quotes([code])
           # 将实时行情转换为日线格式，写入 stock_daily
   ```

3. **数据源切换**：baostock 如果延迟严重，考虑切换到 akshare 或其他数据源

---

## 验证清单

- [ ] 运行 `fix_update_daily_data.py`
- [ ] 确认 stock_daily 最新日期 = 2026-07-01
- [ ] 确认今日有 90+ 只股票数据
- [ ] 重新运行 `diagnose_setup_pipeline.py`
- [ ] 确认 Layer 3 生成 Setup 候选 > 0
- [ ] 如果仍然零推送，继续诊断 Layer 4-7

---

## 当前状态

**阶段**: 数据入口问题修复  
**下一步**: 
1. 运行数据更新脚本
2. 验证数据已入库
3. 重新运行完整诊断
4. 如果数据正常但仍零推送，继续定位其他层问题

**原则**: 按顺序修复，先确保数据入口正常，再诊断其他层。
