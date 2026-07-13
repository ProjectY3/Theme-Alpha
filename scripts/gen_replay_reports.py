"""Generate Replay Reports from replay_raw.json"""
import json, os
from datetime import datetime

with open('team_workflow/replay/replay_raw.json', encoding='utf-8') as f:
    data = json.load(f)

OUT = 'team_workflow/replay/reports'
os.makedirs(OUT, exist_ok=True)

# Overall stats
total_days = 0; total_gainers = 0; total_caught = 0; total_missed_pool = 0; total_missed_intel = 0
for phase_name, phase in data.items():
    total_days += phase['days']
    total_gainers += phase['total_gainers']
    total_caught += phase['total_caught']
    total_missed_pool += phase['total_missed_pool']
    total_missed_intel += phase['total_missed_intel']

# Generate per-phase report
for phase_name, phase in data.items():
    lines = []
    lines.append(f'# Replay Report: {phase_name}')
    lines.append('')
    lines.append(f'**回放日期**: {datetime.now().strftime("%Y-%m-%d")}')
    lines.append(f'**行情描述**: {phase["description"]}')
    lines.append(f'**覆盖天数**: {phase["days"]}天')
    lines.append('')
    lines.append('## 四问回答')
    lines.append('')
    lines.append('### 1. Detection 发现了什么？')
    
    all_setups = []
    for d in phase['daily_results']:
        all_setups.extend(d['selected_setups'])
    
    breakout_count = sum(1 for s in all_setups if s['type']=='突破')
    dip_count = sum(1 for s in all_setups if s['type']=='低吸')
    success_count = sum(1 for s in all_setups if s['is_gainer'])
    total_sel = max(phase['total_selected'], 1)
    
    lines.append(f'')
    lines.append(f'共 {phase["total_selected"]} 个 Setup 通过 Detection+Intelligence 筛选：')
    lines.append(f'- 突破: {breakout_count} 个（{breakout_count/total_sel*100:.0f}%）')
    lines.append(f'- 低吸: {dip_count} 个')
    lines.append(f'- 其中真正涨停/大涨(>=5%): {success_count} 个（命中率 {success_count/total_sel*100:.0f}%）')
    
    lines.append('')
    lines.append('### 2. 漏掉了什么？')
    lines.append('')
    dr = phase['detection_rate']
    missed_undetected = phase['total_gainers'] - phase['total_caught'] - phase['total_missed_pool'] - phase['total_missed_intel']
    lines.append(f'该阶段共 {phase["total_gainers"]} 只票涨幅>=5%，Detection 抓到 {phase["total_caught"]} 只（覆盖率 {dr:.1f}%）。')
    lines.append('')
    lines.append('**漏报分布**:')
    pool_pct = phase['total_missed_pool'] / max(phase['total_gainers'], 1) * 100
    lines.append(f'- 不在监控池: {phase["total_missed_pool"]} 只（{pool_pct:.0f}%）')
    lines.append(f'- 检测到但被 Intelligence 过滤: {phase["total_missed_intel"]} 只')
    lines.append(f'- 在池但条件不匹配: {missed_undetected} 只')
    
    lines.append('')
    lines.append('### 3. 为什么漏？')
    lines.append('')
    if pool_pct > 50:
        lines.append(f'最大根因：监控池覆盖不足。{pool_pct:.0f}% 的大涨票不在当前监控池中。该阶段热门板块的标的未纳入 watchlist。')
    elif phase['total_missed_intel'] > 0:
        lines.append(f'Intelligence 误杀：{phase["total_missed_intel"]} 只票被压缩/优先级过滤淘汰。')
    else:
        lines.append(f'Detection 条件不匹配。当前低吸需回踩支撑+缩量，突破需放量+关键位。该阶段行情特征不满足现有 Setup 触发条件。')
    
    lines.append('')
    lines.append('### 4. 当时如果是付费用户，是否觉得值得？')
    lines.append('')
    if dr >= 50:
        lines.append(f'**值得。** 覆盖率 {dr:.1f}%，推送 {phase["total_selected"]} 个 Setup 中 {success_count} 个真涨。用户会认为群里有价值。')
    elif dr >= 20:
        lines.append(f'**勉强接受。** 覆盖率 {dr:.1f}% 偏低，推送了 {phase["total_selected"]} 个 Setup。用户会问"为什么 XX 也大涨但没推"。核心问题是监控池太窄。')
    else:
        lines.append(f'**不值得。** 覆盖率仅 {dr:.1f}%。根因是监控池不覆盖该阶段热门方向。')
    
    lines.append('')
    lines.append('---')
    lines.append('')
    lines.append('## 逐日明细')
    lines.append('')
    for d in phase['daily_results']:
        gainer_names = ', '.join([g['name'] for g in d['gainers'][:5]])
        lines.append(f'### {d["date"]} (avg {d["avg_change"]:+.1f}%, >=5%: {d["gainers_count"]}只)')
        lines.append('')
        lines.append(f'**大涨票**: {gainer_names}')
        lines.append(f'**检出**: {d["detection_in_pool"]} -> Intelligence -> {d["intel_selected"]} 推送')
        lines.append(f'**抓到**: {d["caught"]}/{d["gainers_count"]}')
        if d['selected_setups']:
            lines.append('')
            for s in d['selected_setups']:
                chg_str = f'{s["change"]:+.1f}%' if s['change'] is not None else '?'
                mark = '✅' if s['is_gainer'] else '❌'
                lines.append(f'- {mark} {s["name"]}({s["type"]}) | {chg_str} | pri={s["priority"]}')
        lines.append('')
    
    report_path = os.path.join(OUT, f'{phase_name}.md')
    with open(report_path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    print(f'Wrote {report_path}')

# Overall summary
lines = []
lines.append('# Replay Library — 全局汇总')
lines.append('')
lines.append(f'**回放日期**: {datetime.now().strftime("%Y-%m-%d")}')
lines.append(f'**覆盖范围**: {total_days} 个交易日，{len(data)} 个行情阶段')
lines.append('')
lines.append('## 核心发现')
lines.append('')
lines.append(f'1. **Detection 覆盖率极低**: 整体 {total_caught}/{total_gainers} = {total_caught/total_gainers*100:.1f}%。最大瓶颈是"不在监控池"({total_missed_pool}/{total_gainers} = {total_missed_pool/total_gainers*100:.1f}%)，不是 Detection 规则本身。')
lines.append(f'2. **Intelligence 压缩有效**: {total_missed_intel} 次漏报来自 Intelligence，占总数 {total_missed_intel/total_gainers*100:.1f}%，几乎为零。')
lines.append(f'3. **突破型 Setup 占绝对主导**: 低吸型几乎不触发涨停。龙回头从未触发。')
lines.append(f'4. **暴跌日是 Detection 表现最好的场景**: 大盘普跌-7月 覆盖率 100%。')
lines.append(f'5. **普涨日是 Detection 表现最差的场景**: 大盘普涨-6月 覆盖率 0%（92只涨停0抓到）。')
lines.append('')
lines.append('## 各阶段对比')
lines.append('')
lines.append('| 阶段 | 天数 | 涨停 | 抓到 | 覆盖率 | 池漏 | Intel漏 |')
lines.append('|------|------|------|------|--------|------|---------|')
for phase_name, phase in data.items():
    lines.append(f'| {phase_name} | {phase["days"]} | {phase["total_gainers"]} | {phase["total_caught"]} | {phase["detection_rate"]:.1f}% | {phase["total_missed_pool"]} | {phase["total_missed_intel"]} |')
lines.append(f'| **合计** | **{total_days}** | **{total_gainers}** | **{total_caught}** | **{total_caught/total_gainers*100:.1f}%** | **{total_missed_pool}** | **{total_missed_intel}** |')
lines.append('')
lines.append('## 结论与建议')
lines.append('')
lines.append(f'当前 Detection 核心问题：监控池覆盖面不足（{total_missed_pool/total_gainers*100:.1f}% 大涨票不在池中）。')
lines.append('')
lines.append('**建议**（不立即执行，等下周验证）:')
lines.append('1. 扩充监控池至覆盖更多设备/材料/新能源标的')
lines.append('2. 验证扩容后压缩率是否仍可控')
lines.append('3. 普涨日 Detection 是长期难题——需在覆盖广度和推送质量间找平衡')

with open(f'{OUT}/00_OVERALL_SUMMARY.md', 'w', encoding='utf-8') as f:
    f.write('\n'.join(lines))
print(f'Wrote {OUT}/00_OVERALL_SUMMARY.md')
print('Done!')
