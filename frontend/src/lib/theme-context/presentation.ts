import type { ContextDTO } from './contract';
import {interpretTheme} from '../byod/metric-interpretation';

/** Deterministic labels only. Original source titles and facts are never translated or inferred. */
export function presentContext(data: ContextDTO, language: 'zh' | 'en') {
  const zh = language === 'zh';
  const percentage = new Intl.NumberFormat(zh ? 'zh-CN' : 'en-US', { style: 'percent', maximumFractionDigits: 2 });
  const finite = (value: number | null): value is number => value !== null && Number.isFinite(value);
  const interpretation = interpretTheme({medianReturn20:data.medianReturn20,outperformFraction:data.outperformFraction,availableCount:data.availableCount,eligibleCount:data.eligibleCount,marketDataAsOf:data.marketDataAsOf,researchAsOf:data.researchAsOf,windowStart:data.benchmark?.windowStart??null,benchmark:data.benchmark?{id:data.benchmark.code,name:data.benchmark.name}:null,sameWindow:!!data.benchmark,freshness:{stale:data.stale,updateFailed:data.updateFailed}},language);
  // The existing classifier owns eligibility/buckets. These sentences only explain its inputs.
  const median = data.medianReturn20, fraction = data.outperformFraction;
  const typical = median === 0 ? (zh?'典型样本表现持平':'The typical sample return was flat')
    : median !== null && median < 0 ? (zh?'典型样本表现为负':'The typical sample return was negative')
    : (zh?'典型样本表现为正':'The typical sample return was positive');
  const share = fraction === .5 ? (zh?'一半':'half') : fraction !== null && fraction < .5 ? (zh?'少数':'a minority') : (zh?'多数':'a majority');
  const meaning = !interpretation.eligible
    ? (zh?'可用样本不足或比较信息不完整，暂时无法判断这组样本的强弱。':'Available samples or comparison information are insufficient to judge this sample.')
    : zh ? `${typical}；可用样本中${share}跑赢同期${data.benchmark!.name}。${interpretation.bucket==='mixed'?'两项信号不一致，需分开看。':''}`
      : `${typical}; ${share} of available samples outperformed the same-window ${data.benchmark!.name}.${interpretation.bucket==='mixed'?' The two signals differ and should be read separately.':''}`;
  const explanation = zh ? [
    '20日收益中位数表示主题内可用样本的典型表现。',
    `跑赢${data.benchmark?.name??'已发布基准（名称未核验）'}的比例表示相对大盘的强弱。`,
    '两者共同判断偏强、偏弱或中性；信号不一致时分别观察。',
    '这些指标描述当前状态，不代表未来收益。',
  ] : [
    'The 20-session median return describes typical performance among the theme’s available samples.',
    `The share outperforming ${data.benchmark?.name??'the published benchmark (identity unavailable)'} describes strength relative to the broader market.`,
    'Together they indicate stronger, weaker or neutral conditions; mixed signals are read separately.',
    'These indicators describe the current state, not future returns.',
  ];
  const raw = (value: unknown) => value === undefined ? (zh?'未提供':'not provided') : value === null ? 'null' : typeof value==='number'&&!Number.isFinite(value) ? (zh?'无效值':'invalid value') : String(value);
  const methodFields = [
    ['schemaVersion',data.schemaVersion],['theme',data.theme],['configuredCount',data.configuredCount],['eligibleCount',data.eligibleCount],['availableCount',data.availableCount],
    ['medianReturn20',median],['outperformFraction',fraction],['researchAsOf',data.researchAsOf],['marketDataAsOf',data.marketDataAsOf],['marketDataCutoff',data.marketDataCutoff],
    ['benchmark.code',data.benchmark?.code],['benchmark.name',data.benchmark?.name],['benchmark.windowStart',data.benchmark?.windowStart],['benchmark.return20',data.benchmark?.return20],
    ['stale',data.stale],['updateFailed',data.updateFailed],['ruleVersion',interpretation.ruleVersion],['bucket',interpretation.bucket],['reason',interpretation.reason],['events.count',data.events.length],
  ].map(([name,value])=>({name:String(name),value:raw(value)}));
  const methodSummary = [
    {name:zh?'数据范围':'Data scope',value:zh?`${data.availableCount}/${data.eligibleCount}只股票具备完整行情数据；行情截至 ${data.marketDataAsOf??'不可用'}，研究日期 ${data.researchAsOf}，数据截止 ${data.marketDataCutoff}。`:`${data.availableCount}/${data.eligibleCount} stocks have complete price history; market data as of ${data.marketDataAsOf??'unavailable'}, research date ${data.researchAsOf}, data cutoff ${data.marketDataCutoff}.`},
    {name:zh?'判断依据':'Judgment inputs',value:zh?`20日收益中位数 ${finite(median)?percentage.format(median):'不可用'}；跑赢比例 ${finite(fraction)?percentage.format(fraction):'不可用'}。${data.benchmark?`同期${data.benchmark.name}收益 ${finite(data.benchmark.return20)?percentage.format(data.benchmark.return20):'不可用'}。`:'比较基准暂不可用。'}`:`20-session median return ${finite(median)?percentage.format(median):'unavailable'}; outperforming share ${finite(fraction)?percentage.format(fraction):'unavailable'}. ${data.benchmark?`Same-window ${data.benchmark.name} return ${finite(data.benchmark.return20)?percentage.format(data.benchmark.return20):'unavailable'}.`:'Comparison benchmark unavailable.'}`},
    {name:zh?'当前判断':'Current judgment',value:`${interpretation.label} · ${meaning}`},
    {name:zh?'简化计算规则':'Calculation summary',value:zh?'取可用样本20日收益的中位数；以跑赢同期基准的样本数除以可用样本数，得到跑赢比例；按两项指标的组合判断强弱。':'Take the median 20-session return of available samples; divide the number outperforming the same-window benchmark by the available sample count; combine both indicators to assess strength.'},
  ];
  const priceFacts: string[] = [];
  const facts: {label:string;value:string;note:string}[] = [];
  if (data.availableCount && finite(data.medianReturn20) && data.medianReturn20 >= -1 && finite(data.outperformFraction) && data.outperformFraction >= 0 && data.outperformFraction <= 1) {
    facts.push({label:zh?'近20个交易日表现':'20-session performance',value:percentage.format(data.medianReturn20),note:zh?'成分股收益中位数':'Median constituent return'});
    if (interpretation.eligible && data.benchmark) facts.push({label:zh?`跑赢${data.benchmark.name}的比例`:`Share outperforming ${data.benchmark.name}`,value:percentage.format(data.outperformFraction),note:zh?`${data.availableCount}只可用股票，同一窗口比较`:`${data.availableCount} available stocks, same-window comparison`});
    priceFacts.push(zh ? `可用样本近20个交易日收益中位数 ${percentage.format(data.medianReturn20)}` : `Median 20-session return of available members: ${percentage.format(data.medianReturn20)}`);
    const benchmark=data.benchmark?`${data.benchmark.name} (${data.benchmark.code})`:(zh?'已发布基准（名称未核验）':'published benchmark (identity unavailable)');
    priceFacts.push(zh ? `可用 ${data.availableCount} 个样本中，${percentage.format(data.outperformFraction)} 跑赢同期${benchmark}` : `${percentage.format(data.outperformFraction)} of ${data.availableCount} available members outperformed the same-window ${benchmark}`);
  }
  return {
    interpretation, meaning, explanation, methodFields, methodSummary, facts,
    heading: zh ? `${data.name} · 主题概览` : `${data.name} · Theme snapshot`,
    priceFacts,
    coverage: (zh ? `样本覆盖 ${data.availableCount}/${data.eligibleCount}（${data.eligibleCount>0?percentage.format(data.availableCount/data.eligibleCount):'不可用'}）` : `Sample coverage ${data.availableCount}/${data.eligibleCount} (${data.eligibleCount>0?percentage.format(data.availableCount/data.eligibleCount):'unavailable'})`)
      +(data.configuredCount!==undefined?(zh?` · 配置 ${data.configuredCount}，符合范围 ${data.eligibleCount}，实际可用 ${data.availableCount}`:` · Configured ${data.configuredCount}, eligible ${data.eligibleCount}, available ${data.availableCount}`):''),
    sampleNote: zh?'统计范围为当前配置成员；完整价格窗口决定可用样本。收益中位数不是官方主题指数。':'The scope uses configured members; complete price windows determine availability. The sample median is not an official theme index.',
    benchmarkNote:data.benchmark?(zh?`市场比较基准：${data.benchmark.name} (${data.benchmark.code})，同期 ${percentage.format(data.benchmark.return20)}；窗口 ${data.benchmark.windowStart} 至 ${data.marketDataAsOf}。`:`Market benchmark: ${data.benchmark.name} (${data.benchmark.code}), ${percentage.format(data.benchmark.return20)} over ${data.benchmark.windowStart} to ${data.marketDataAsOf}.`):'',
    dates: zh ? `研究日期 ${data.researchAsOf} · 市场数据 ${data.marketDataAsOf ?? '不可用'} · 市场截止 ${data.marketDataCutoff}` : `Research date ${data.researchAsOf} · Market data ${data.marketDataAsOf ?? 'unavailable'} · Market cutoff ${data.marketDataCutoff}`,
    limitation: data.stale || data.updateFailed
      ? (zh ? '来源更新受限；以上仅反映已发布样本覆盖，不代表完整市场。' : 'Source updates are limited; published coverage does not represent the whole market.')
      : data.availableCount < data.eligibleCount
        ? (zh ? '样本覆盖不完整。' : 'Sample coverage is incomplete.') : '',
    empty: !priceFacts.length && !data.events.length ? (zh ? '当前发布快照暂无可用背景事实。' : 'No context facts are available in this published snapshot.') : '',
    events: data.events, watch: data.watch,
  };
}
