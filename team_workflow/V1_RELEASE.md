# Theme Alpha V1 Release Checklist

---

## V1 上线功能

| 模块 | 状态 | 说明 |
|------|------|------|
| 盘前报告（四段式） | ✅ 上线 | 08:30推送，含市场一句话+重点关注+风险+Alpha观察 |
| 盘中Setup推送卡片 | ✅ 上线 | 实时推送，含入选理由+距离分级文案+交易计划 |
| 盘后决策回顾 | ✅ 上线 | 15:30推送，含做了什么+为什么+市场亮点+下一步观察 |
| 邮件同步推送 | ✅ 上线 | 盘前+盘中+盘后同步至user+partner的163邮箱 |
| Actionable Filters | ✅ 上线 | 锚点过期/大盘低吸/时间窗口/Cooldown全部生效 |
| 飞书推送 | ✅ 上线 | 主推送渠道 |

---

## V1 暂不上线（内部工具）

| 模块 | 状态 | 说明 |
|------|------|------|
| 系统日报 | 内部日志 | 保存在 internal_daily_*.txt，不推送用户 |
| Setup复盘 | 内部日志 | 保存在 internal_setup_review_*.txt，不推送用户 |
| production_log | 内部日志 | 开发诊断用 |
| push_cards存档 | 内部日志 | 所有卡片原文，供分析用 |
| QA Agent | 暂停 | Feature Freeze时停用 |
| Product Agent | 暂停 | Feature Freeze时停用 |

---

## V1.1 候选（需验证）

- 真实指数数据接入（上证/创业板），替换当前NULL
- 盘前"后市延续性"方向与盘中推送联动
- 推送后跟踪提醒（昨天推的票今天怎么样了）
- 用户关注的票列表
- 止损/止盈提醒
- 网页Dashboard

---

## Backlog（暂不评估）

- Detection覆盖率提升
- Trend Mode全面启用
- Anchor Aging锚点生命周期
- 量比阈值动态化
- 低吸大盘方向判断
- 突破首次vs高位运行区分
- 周报
- 新Setup类型

---

## Code Freeze规则

V1上线后：
- ✅ 允许：修复线上Bug
- ❌ 禁止：新增任何功能、模块、原则、Report、Setup类型
- 📋 所有新想法进Backlog，等真实用户反馈后评审
