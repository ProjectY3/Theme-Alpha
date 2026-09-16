"use client";
import { useEffect, useMemo, useRef, useState } from 'react';
import { relativeCoverageLabel } from '@/lib/research-dashboard/secondary-presentation';
import { dualInspectionBadges, localInspectionBadges, placeInspectionTooltip, inspectionGeometry, inspectionSummary, isInspectionTap, keyboardInspection, nearestInspection, resolveInspection, validInspectionPoints, type InspectionSelection } from '@/lib/research-dashboard/secondary-inspection';
import type { projectSecondaryAnalytics, RelativePoint } from '@/lib/research-dashboard/secondary-analytics';
import type { WorkspaceLocale } from './workspace-locale';
import {localFactValue,type LocalIntelligence} from '@/lib/byod/local-analytics-presentation';
import {localFactInterpretation} from '@/lib/byod/local-interpretation';
import {localRelativeView,selectLocalRelative,localRelativeScale,localIndexValue} from '@/lib/byod/local-relative-presentation';
import type {LocalWorkspace} from '@/lib/byod/local-contract';
import type {LocalDateFacts} from '@/lib/byod/local-analytics-contract';
import type {ProviderWorkspace,ProviderDateFact,ProviderFact} from '@/lib/byod/provider-contract';
import {providerRelativeView,providerFactValue} from '@/lib/byod/provider-presentation';
import {interpretMetric,combineStock,type MetricKind} from '@/lib/byod/metric-interpretation';
import styles from './secondary-analytics.module.css';
type Metrics=ReturnType<typeof projectSecondaryAnalytics>;
type Props={mode?:never;metrics:Metrics;locale:WorkspaceLocale;relative:readonly RelativePoint[]};
const pct=(value:number)=>`${value>=0?'+':''}${value.toFixed(2)}%`;

function MetricBars({metrics,locale,relative}:Props){
 const zh=locale==='zh',last=relative.at(-1),excess=last?.theme!==null&&last?.theme!==undefined?last.stock-last.theme:null;
 return <div className={styles.metrics}>
  <section data-position-metric data-data-state={metrics.position===null?'待接入':'REAL'}>
   <div className={styles.metricHeading}><h3>{zh?'60 日区间位置':'60-observation position'}</h3><strong>{metrics.position===null?'—':`${(metrics.position*100).toFixed(0)}%`}</strong></div>
   <div className={styles.bar} aria-hidden="true">{metrics.position!==null&&<i style={{width:`${metrics.position*100}%`}}/>}</div>
   <p>{metrics.position===null?(zh?`待接入完整 60 条记录 · 当前 ${metrics.observations} 条`:`Needs 60 records · ${metrics.observations} available`):(zh?'距 60 日高点 ':'From 60-observation high ')+pct(metrics.distanceFromHigh!*100)}</p>
  </section>
  <section data-activity-metric data-data-state={metrics.activityRatio===null?'待接入':'REAL'}>
   <div className={styles.metricHeading}><h3>{zh?'成交额活跃':'Turnover-value activity'}</h3><strong>{metrics.activityRatio===null?'—':`${metrics.activityRatio.toFixed(2)}×`}</strong></div>
   <div className={styles.bar} aria-hidden="true">{metrics.activityRatio!==null&&<i style={{width:`${Math.min(1,metrics.activityRatio/2)*100}%`}}/>}<b style={{left:'50%'}}/></div>
   <p>{metrics.activityRatio===null?(zh?'待接入完整成交额记录':'Complete turnover-value records needed'):(zh?'20 交易日算术均值（含当日）· 中线 1×':'20-observation arithmetic mean (including current) · midpoint 1×')}</p>
  </section>
  <section data-relative-metric data-data-state={excess===null?'待接入':'PARTIAL'}>
   <div className={styles.metricHeading}><h3>{zh?'相对研究主题指数':'Versus research theme index'}</h3><strong>{excess===null?'—':`${excess>=0?'+':''}${excess.toFixed(2)} ${zh?'百分点':'pp'}`}</strong></div>
   <div className={styles.bar} aria-hidden="true"><b style={{left:'50%'}}/>{excess!==null&&<i className={styles.relativeFill} style={{left:`${excess<0?50-Math.min(50,Math.abs(excess)*2.5):50}%`,width:`${Math.min(50,Math.abs(excess)*2.5)}%`}}/>}</div>
   {excess!==null&&<p>{zh?'左落后 / 右领先 · 中线 0 · 刻度 ±20 百分点':'Lagging left / leading right · zero midpoint · scale ±20 pp'}</p>}
   <p>{excess===null?(zh?'主题相对表现待接入':'Theme comparison not connected'):(zh?`${relative.length} 个共同日期 · 非可投资收益`:`${relative.length} shared dates · not investable return`)}</p>
  </section>
 </div>;
}
function LocalMetricBars({facts,source,locale}:LocalIntelligence&{locale:WorkspaceLocale}){
 const zh=locale==='zh',p=facts.position,a=facts.activity,r=facts.relative;
 const rows=[{key:'position',label:zh?'60 条观测区间位置':'60-observation position',fact:p.position_60,
  note:zh?`距区间高点 ${localFactValue(p.distance_high_60)}`:`From range high ${localFactValue(p.distance_high_60)}`},
 {key:'activity',label:zh?'成交额活跃':'Turnover-value activity',fact:a.ratio,
  note:zh?'前 20 条观测成交额中位数（不含所选日）':'Prior 20-observation median (excluding selected date)'},
 {key:'relative',label:zh?'相对研究主题指数':'Versus research theme index',fact:r.current_theme_gap,
  note:zh?'滚动基期 · 指数点差 · 非收益':'Rolling basis · index points · not return'}];
 return <div className={styles.metrics} data-byod-facts-date={facts.date}>
  {rows.map(row=><section key={row.key} data-byod-metric={row.key} data-data-state={row.fact.quality}>
   <div className={styles.metricHeading}><h3>{row.label}</h3><strong>{localFactValue(row.fact)}{row.key==='relative'&&row.fact.available?(zh?' 指数点':' index points'):''}</strong></div>
   {row.key==='position'&&<div className={styles.bar} aria-hidden="true">{p.position_60.value!==null&&<i style={{width:`${p.position_60.value*100}%`}}/>}</div>}
   {row.key==='activity'&&<div className={styles.bar} aria-hidden="true">{a.ratio.value!==null&&<i style={{width:`${Math.min(1,a.ratio.value/2)*100}%`}}/>}<b style={{left:'50%'}}/></div>}
   <p>{row.note}</p>
  </section>)}
  <details><summary>{zh?'数据与方法':'Data & Method'}</summary>
   <p className={styles.note}>{facts.date} · {source.source_name} · {source.source_kind} · {source.adjustment} · {source.adjustment_vintage}</p>
   <p className={styles.note}>{zh?'REAL 仅表示本地声明来源且窗口完整，不代表独立核实商业使用权。':'REAL denotes a complete locally declared-source window, not independently verified commercial rights.'}</p>
   <dl className={styles.inspectionSummary}>{[...Object.values(p),a.baseline,a.ratio,r.current_theme_gap,r.current_benchmark_gap,r.theme_change_20,r.benchmark_change_20].map(f=><div key={f.name}><dt>{f.name}</dt><dd>{localFactValue(f)} · {f.unit} · {f.quality} · {f.window_completeness} · {f.observed_count}/{f.required_count} · {f.start_date??'—'} — {f.end_date??'—'} · {f.method_version} · {f.reasons.join(', ')}</dd></div>)}</dl>
   <p className={styles.note}>{zh?'有效成交额记录':'Numeric amounts'} {a.numeric_count}/20 · {a.category??'NOT_CONNECTED'} · {r.date_basis_version} · {r.base_date??'—'} — {r.last_common_date??'—'} · stale={String(r.stale)}</p>
   {[r.pair_status,r.benchmark_status].map((s,i)=><p className={styles.note} key={i}>{i===0?'pair':'benchmark'} · {s.quality} · {s.window_completeness} · {s.observed_count}/{s.required_count} · {s.start_date??'—'} — {s.end_date??'—'} · {s.reasons.join(', ')}</p>)}
  </details>
 </div>;
}
type ProviderIntelligence={mode:'PROVIDER';dto:ProviderWorkspace;facts:ProviderDateFact|null;requestedDate:string;locale:WorkspaceLocale};
export function ProviderStockSummary({dto,facts,requestedDate,locale}:Omit<ProviderIntelligence,'mode'>){
 const comparator=dto.relative_plot.comparator,benchmark=comparator?.id===facts?.relative.benchmark_id?comparator:null;
 return <>{requestedDate!==dto.as_of&&<p className={styles.note}>{locale==='zh'?'所选指标日期':'Selected metric date'} {requestedDate}</p>}<StockSummary facts={facts} requestedDate={requestedDate} locale={locale} freshness={{stale:dto.freshness.stale,updateFailed:dto.freshness.update_failed}} benchmark={benchmark}/></>;
}
export function LocalStockSummary({dto,facts,requestedDate,invalidInspect,locale}:{dto:LocalWorkspace;facts:LocalDateFacts;requestedDate:string;invalidInspect:boolean;locale:WorkspaceLocale}){
 const benchmark=dto.relative_plot.benchmark?.id===facts.relative.benchmark_id?dto.relative_plot.benchmark:null;
 return <><p className={styles.note}>{dto.source.source_kind==='SYNTHETIC'?(locale==='zh'?'本地示例数据，不代表真实市场。':'Local example data, not actual market evidence.'):(locale==='zh'?'本地提供的数据。':'Locally supplied data.')}</p>{requestedDate!==dto.as_of&&<p className={styles.note}>{locale==='zh'?'所选指标日期':'Selected metric date'} {requestedDate}</p>}{facts.relative.stale&&<p className={styles.note}>{locale==='zh'?'相对比较停留在历史共同日期，不代表发布更新失败。':'Relative comparison ends at a historical common date; this does not indicate a publication update failure.'}</p>}<StockSummary facts={invalidInspect?null:facts} requestedDate={requestedDate} locale={locale} freshness={{stale:false,updateFailed:false}} benchmark={benchmark}/></>;
}
function StockSummary({facts,requestedDate,locale,freshness,benchmark}:{facts:ProviderDateFact|LocalDateFacts|null;requestedDate:string;locale:WorkspaceLocale;freshness:{stale:boolean;updateFailed:boolean};benchmark:{id:string;name:string}|null}){
 const zh=locale==='zh';
 if(!facts||facts.date!==requestedDate)return <p className={styles.stockSummary} data-stock-summary>{requestedDate} · {zh?'所选日指标不可用；不使用其他日期推断当前状态。':'Selected-date metrics unavailable; no other date is used to infer a state.'}</p>;
 const rows=([{key:'position',kind:'position',label:zh?'价格位置':'Position',fact:facts.position.position_60},{key:'activity',kind:'activity',label:zh?'成交活跃度':'Activity',fact:facts.activity.ratio},{key:'relative',kind:'rs',label:zh?'相对强弱':'Relative strength',fact:facts.relative.benchmark_change_20}] as const).map(row=>({...row,reading:interpretMetric({kind:row.kind,fact:row.fact,selectedDate:requestedDate,observationDate:facts.observation_date,freshness,benchmark},locale)}));
 const combined=combineStock(rows.map(row=>row.reading),requestedDate,freshness,locale);
 return <div className={styles.stockSummary} data-stock-first-summary>
  {rows.map(row=><p key={row.key} data-summary-metric={row.key}><strong>{row.label} {row.reading.display} · {row.reading.label}</strong><span>{row.reading.compactMeaning}</span></p>)}
  <p data-stock-summary data-summary-date={requestedDate}><strong>{zh?'所选日状态':'Selected-date state'}</strong> {combined.compactSummary}</p>
 </div>;
}
const providerValue=(f:ProviderFact,locale:WorkspaceLocale='en')=>providerFactValue(f,locale);
function ProviderMetricBars({dto,facts,requestedDate,locale}:ProviderIntelligence){
 const zh=locale==='zh';
 if(!facts||facts.date!==requestedDate)return <><p className={styles.pending}>{requestedDate} · {zh?'无所选日事实；不借用相邻日期':'No selected-date facts; adjacent dates are not substituted'}</p><details className={styles.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary><p>NOT_CONNECTED</p></details></>;
 const p=facts.position,a=facts.activity,r=facts.relative;
 const freshness={stale:dto.freshness.stale,updateFailed:dto.freshness.update_failed};
 const comparator=dto.relative_plot.comparator;
 const benchmark=comparator?.id===r.benchmark_id?comparator:null;
 const rows: {key:string;kind:MetricKind;label:string;fact:ProviderFact}[]=[
  {key:'position',kind:'position',label:zh?'60 日区间位置':'60-session range position',fact:p.position_60},
  {key:'activity',kind:'activity',label:zh?'成交活跃度':'Amount activity',fact:a.ratio},
  {key:'relative',kind:'rs',label:zh?'20 日相对强弱':'20-session relative strength',fact:r.benchmark_change_20}];
 const interpreted=rows.map(row=>({...row,reading:interpretMetric({kind:row.kind,fact:row.fact,selectedDate:requestedDate,observationDate:facts.observation_date,freshness,benchmark},locale)}));
 const combined=combineStock(interpreted.map(row=>row.reading),requestedDate,freshness,locale);
 return <div className={`${styles.metrics} ${styles.stockInterpretation}`} data-provider-facts-date={facts.date}>
  <div data-stock-readout data-rule-version={combined.ruleVersion}>
   <h3>{zh?'研究状态':'Research readout'}</h3>
   <p data-stock-summary>{combined.summary}</p>
   <p data-stock-observation>{combined.observation}</p>
  </div>
  {interpreted.map(row=><section key={row.key} data-provider-metric={row.key} data-data-state={row.fact.quality}>
   <div className={styles.metricHeading}><h3>{row.label}</h3><strong>{row.reading.display}</strong></div>
   <p data-metric-state={row.reading.bucket??'unavailable'}><strong>{row.reading.label}</strong></p>
   {row.key==='position'&&row.reading.eligible&&<div className={styles.bar} aria-hidden="true"><i style={{width:`${p.position_60.value!*100}%`}}/></div>}
   {row.key==='activity'&&row.reading.eligible&&<div className={styles.bar} aria-hidden="true"><i style={{width:`${Math.min(1,a.ratio.value!/2)*100}%`}}/><b style={{left:'50%'}}/></div>}
   <p data-metric-meaning>{row.reading.meaning}</p>
   <details className={styles.scoreExplanation} data-metric-how-to-read><summary>{zh?'数据与方法':'Data & Method'}</summary>
    <p>{row.reading.howToRead}</p>
    <p className={styles.note}>{row.fact.quality} · {row.fact.window_completeness} · {row.fact.observed_count}/{row.fact.required_count} · {row.fact.start_date??'—'} — {row.fact.end_date??'—'} · {row.fact.method_version} · {row.fact.reasons.join(', ')}</p>
   </details>
  </section>)}
  <details className={styles.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary>
   <p className={styles.note}>{zh?'质量、来源、授权与新鲜度分别披露；UNVERIFIED 不等于已授权。':'Quality, source, rights and freshness are distinct; UNVERIFIED is not rights clearance.'}</p>
   {dto.sources.map(s=><p className={styles.note} key={s.id}>{s.code} · {s.source_id} · {s.source_kind} · {s.adjustment} · {s.actual_cutoffs.join(', ')} · {s.fetched_at.join(', ')} · {s.adjustment_vintages.join(', ')}</p>)}
   <dl className={styles.inspectionSummary}>{[...Object.values(p),a.baseline,a.ratio,r.current_theme_gap,r.current_benchmark_gap,r.theme_change_20,r.benchmark_change_20].map(f=><div key={f.name}><dt>{f.name}</dt><dd>{providerValue(f)} · {f.unit} · {f.quality} · {f.window_completeness} · {f.observed_count}/{f.required_count} · {f.start_date??'—'} — {f.end_date??'—'} · {f.method_version} · {f.source_ids.join(', ')} · {f.reasons.join(', ')}</dd></div>)}</dl>
   <p className={styles.note}>{r.date_basis_version} · {r.base_date??'—'} — {r.last_common_date??'—'} · stale={String(r.stale)} · {zh?'研究主题':'Research theme'} NOT_CONNECTED</p>
  </details>
 </div>;
}
export function SecondaryIntelligence(props:Props|(LocalIntelligence&{locale:WorkspaceLocale})|ProviderIntelligence){
 if(props.mode==='PROVIDER'){const zh=props.locale==='zh';return <div className={styles.intelligence} data-secondary-intelligence data-provider-intelligence>
  <h2>{zh?'所选日期指标':'Selected-date facts'}</h2>
  <ProviderMetricBars {...props}/>
  <div className={styles.pending}><p>{zh?'资金关注 · 未接入':'Capital attention · unavailable'}</p><p>{zh?'新闻 / 事件 · 未接入':'News / events · unavailable'}</p><p>{zh?'研究主题 · 未接入':'Research theme · unavailable'}</p></div>
 </div>;}
 if(props.mode==='LOCAL'){const zh=props.locale==='zh';return <div className={styles.intelligence} data-secondary-intelligence data-byod-intelligence>
  <p className={styles.eyebrow}>{zh?'本地数据分析':'Local analytics'}</p><h2>{zh?'所选日期指标':'Selected-date facts'}</h2>
  <LocalMetricBars {...props}/>
  <details className={styles.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary><div data-byod-interpretation="facts" data-method="structured-facts.v1" data-mode="RULE_BASED">
   <p className={styles.eyebrow}>{zh?'规则解读':'Rule-based interpretation'} · structured-facts.v1</p>
   {localFactInterpretation(props.facts,props.source,props.theme,props.locale).map(s=><p className={styles.note} key={s.id} data-statement-id={s.id} data-statement-date={s.date}>{s.text}{' '}
    {s.inputs.map(input=><span className="sr-only" key={input.reference} data-statement-input={input.reference} data-data-state={input.quality} aria-label={`${input.reference}: ${input.quality}`}> · {input.quality}</span>)}
   </p>)}
  </div>
  </details><div className={styles.pending}><p>{zh?'资金关注 · 未接入':'Capital attention · unavailable'}</p><p>{zh?'新闻 / 事件 · 未接入':'News / events · unavailable'}</p></div>
 </div>;}
 const zh=props.locale==='zh';return <div className={styles.intelligence} data-secondary-intelligence>
 <p className={styles.eyebrow}>{zh?'机会分析':'Intelligence'}</p><h2>{zh?'位置判断待接入':'Position judgment not connected'}</h2>
 <MetricBars {...props}/>
 <div className={styles.pending}><p>{zh?'资金关注 · 待接入资金流数据':'Capital attention · fund-flow data not connected'}</p><p>{zh?'新闻 / 事件催化 · 待接入':'News / event catalysts · not connected'}</p></div>
 </div>;}

export function SecondaryRelative(input:(Props&{stockName:string;themeName:string})|{mode:'LOCAL';dto:LocalWorkspace;locale:WorkspaceLocale}|{mode:'PROVIDER';dto:ProviderWorkspace;locale:WorkspaceLocale}){
 const localDto=input.mode==='LOCAL'?input.dto:null;
 const providerDto=input.mode==='PROVIDER'?input.dto:null;
 const provider=useMemo(()=>providerDto?providerRelativeView(providerDto):null,[providerDto]);
 const local=useMemo(()=>localDto?localRelativeView(localDto):null,[localDto]);
 const bound=!!local||!!provider;
 const {locale}=input,stockName=providerDto?providerDto.subject.name:local?local.stockName:!input.mode?input.stockName:'',themeName=local?local.themeName:!input.mode?input.themeName:'';
 const zh=locale==='zh',pending=zh?'待接入':'Not connected';
 const points:readonly (RelativePoint&{benchmark?:number|null})[]=provider?provider.points.map(p=>({date:p.date,stock:p.stock_index,theme:null,benchmark:p.comparator_index})):local?local.points.map(p=>({date:p.date,stock:p.stock_rebased,theme:p.theme_rebased,benchmark:p.benchmark_rebased})):validInspectionPoints(!input.mode?input.relative:[]);
 const identity=provider?.identity??local?.identity??JSON.stringify([stockName,themeName,points]);
 const [selection,setSelection]=useState<InspectionSelection>(null);
 const localSelected=local?selectLocalRelative(local,selection):null;
 const selected=local?(points.find(p=>p.date===localSelected?.point.date)??null):resolveInspection(points,selection,identity);
 const providerFacts=provider&&selected?provider.factsByDate[selected.date]??null:null;
 const summary=provider?(selected?{date:selected.date,stock:selected.stock,theme:null,gap:null,position:providerFacts?.position.position_60.value??null,activityRatio:providerFacts?.activity.ratio.value??null}:null):local?(localSelected?{date:localSelected.point.date,stock:localSelected.point.stock_rebased,theme:localSelected.point.theme_rebased,
  gap:localSelected.point.stock_theme_gap,position:localSelected.facts.position.position_60.value,activityRatio:localSelected.facts.activity.ratio.value}:null):!input.mode?inspectionSummary(selected,input.metrics):null;
 const format=(value:number,compact=false)=>bound?localIndexValue(value,compact):value.toFixed(2);
 const select=(point:RelativePoint|null)=>{if(point)setSelection({key:identity,date:point.date});};
 const plotRef=useRef<SVGSVGElement>(null),gesture=useRef<{id:number;x:number;y:number}|null>(null);
 const [plotWidth,setPlotWidth]=useState(300);
 const tooltipRef=useRef<HTMLDivElement>(null),[tooltipSize,setTooltipSize]=useState({width:220,height:98});
 useEffect(()=>{const element=tooltipRef.current;if(!element)return;const update=()=>{const box=element.getBoundingClientRect();setTooltipSize(previous=>previous.width===box.width&&previous.height===box.height?previous:{width:box.width,height:box.height});};update();const observer=new ResizeObserver(update);observer.observe(element);return()=>observer.disconnect();},[points.length]);
 useEffect(()=>{const element=plotRef.current;if(!element)return;const update=()=>setPlotWidth(element.getBoundingClientRect().width);update();const observer=new ResizeObserver(update);observer.observe(element);return()=>observer.disconnect();},[points.length]);
 const geometry={...inspectionGeometry(plotWidth,0),...(bound?{plotTop:Math.max(116,tooltipSize.height+16)}:{})};
 const values=points.flatMap(p=>[p.stock,...(p.theme===null?[]:[p.theme]),...(p.benchmark===null||p.benchmark===undefined?[]:[p.benchmark])]);
 const min=Math.min(100,...values),max=Math.max(100,...values),pad=Math.max(2,(max-min)*.12),low=min-pad,high=max+pad;
 const firstTime=Date.parse(points[0]?.date??'2000-01-01'),lastTime=Date.parse(points.at(-1)?.date??'2000-01-02');
 const x=(date:string)=>points.length===1?(geometry.left+geometry.right)/2:geometry.left+(Date.parse(date)-firstTime)/Math.max(1,lastTime-firstTime)*(geometry.right-geometry.left);
 const localScale=bound?localRelativeScale(values,geometry.plotTop,geometry.plotBottom):null;
 const y=(value:number)=>localScale?localScale.y(value):geometry.plotBottom-(value-low)/(high-low)*(geometry.plotBottom-geometry.plotTop);
 const line=(key:'stock'|'theme'|'benchmark')=>points.filter(p=>p[key]!==null&&p[key]!==undefined).map(p=>`${x(p.date)},${y(p[key]!)}`).join(' ');
 const hasTheme=points.some(p=>p.theme!==null),sx=selected?x(selected.date):geometry.left,sy=selected?y(selected.stock):geometry.plotBottom;
 const badge=inspectionGeometry(plotWidth,sx);
 const ty=selected?.theme===null||selected?.theme===undefined?null:y(selected.theme);
 const benchmarkValue=provider?provider.points.find(p=>p.date===selected?.date)?.comparator_index??null:localSelected?.point.benchmark_rebased??null,by=benchmarkValue===null?null:y(benchmarkValue);
 const benchmarkGap=provider&&selected?provider.points.find(p=>p.date===selected.date)?.index_point_gap??null:localSelected?.point.stock_benchmark_gap??null;
 const localBadges=bound?localInspectionBadges([sy,...(ty===null?[]:[ty]),...(by===null?[]:[by])],geometry.plotTop,geometry.plotBottom):null;
 const badges=localBadges?{stock:localBadges[0],theme:ty===null?null:localBadges[1]}:dualInspectionBadges(sy,ty,geometry.plotTop,geometry.plotBottom);
 const benchmarkBadge=by===null?null:localBadges?.at(-1);
 const tooltip=placeInspectionTooltip(plotWidth,geometry.height,sx,[sy,...(ty===null?[]:[ty]),...(by===null?[]:[by])],Math.min(tooltipSize.width,plotWidth-72),tooltipSize.height,geometry.plotTop);
 const pointerSelect=(clientX:number)=>{const box=plotRef.current?.getBoundingClientRect();if(box)select(nearestInspection(points,(clientX-box.left-geometry.left)/(geometry.right-geometry.left)));};
 const instructions=zh?'左右方向键逐日检视，Home / End 到首末记录；手机轻点锁定日期。':'Use Left/Right for records, Home/End for endpoints; tap to lock a date.';
 const localPlotTruth:{'data-data-state'?:string}=provider?{'data-data-state':provider.status.quality}:local?{'data-data-state':local.plot.pair_status.quality}:{};
 return <div className={styles.relativeLayout} data-relative-inspection data-byod-relative={local?'true':undefined} data-inspection-date={selected?.date??''}>
  <section className={styles.plot} data-data-state={points.length>0?'PARTIAL':'待接入'} {...localPlotTruth}>
   <p className={styles.eyebrow}>{zh?'02 / 相对表现':'02 / Relative performance'}</p><h2>{provider?`${stockName} / ${provider.comparator?.name??pending}`:zh?'个股与研究主题指数':'Stock & research theme index'}</h2>
   <p className={styles.subline}>{points[0]?.date??'—'} — {points.at(-1)?.date??'—'} · {provider||local?((provider?.stale||local?.plot.stale)?(zh?'比较数据停留在历史共同日期。':'Comparison data ends at a historical common date.'):(zh?'比较已有共同日期。':'Comparing available common dates.')):relativeCoverageLabel(points.length,hasTheme,locale)}</p>
   {(provider||local)&&<details className={styles.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary><p className={styles.note}>{provider?`${provider.status.quality} · ${provider.status.window_completeness} · ${provider.status.observed_count}/60`:local?`${local.plot.pair_status.quality} · ${local.plot.pair_status.window_completeness} · ${local.plot.pair_status.observed_count}/60`:''}</p></details>}
   <div className={styles.legend}><span>{stockName}</span><span data-theme-line={hasTheme}>{hasTheme?`${themeName} · ${zh?'研究主题指数':'research index'}`:(zh?'主题相对表现待接入':'Theme series not connected')}</span><span className={benchmarkValue===null?styles.missing:styles.benchmarkLegend}>{provider?provider.comparator?.name??pending:local?.plot.benchmark_status.available?local.plot.benchmark?.name:(zh?'市场基准 · 待接入':'Market benchmark · not connected')}</span></div>
   {selected?<div className={styles.inspectionSurface}>
    <svg ref={plotRef} className={styles.inspectionChart} data-relative-chart viewBox={`0 0 ${geometry.width} ${geometry.height}`} role="group" tabIndex={0}
     aria-label={`${zh?'相对表现检视':'Relative performance inspection'} · ${selected.date}. ${instructions}`}
     onKeyDown={event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){event.preventDefault();select(keyboardInspection(points,selected,event.key));}}}
     onPointerDown={event=>{if(event.pointerType!=='mouse')gesture.current={id:event.pointerId,x:event.clientX,y:event.clientY};}}
     onPointerMove={event=>{if(event.pointerType==='mouse')pointerSelect(event.clientX);else if(gesture.current&&!isInspectionTap(gesture.current,{x:event.clientX,y:event.clientY}))gesture.current=null;}}
     onPointerUp={event=>{if(event.pointerType!=='mouse'){const start=gesture.current;gesture.current=null;if(start?.id===event.pointerId&&isInspectionTap(start,{x:event.clientX,y:event.clientY}))pointerSelect(event.clientX);}}}
     onPointerCancel={()=>{gesture.current=null;}}>
     {(localScale?localScale.ticks.map(t=>t.value):[low,(low+high)/2,high]).map(value=><g key={value}><line x1={geometry.left} x2={geometry.right} y1={y(value)} y2={y(value)} className={styles.grid}/>{Math.abs(y(value)-badges.stock.badgeY)>22&&(badges.theme===null||Math.abs(y(value)-badges.theme.badgeY)>22)&&(!benchmarkBadge||Math.abs(y(value)-benchmarkBadge.badgeY)>22)&&<text x="4" y={y(value)+4}>{local?format(value,true):value.toFixed(0)}</text>}</g>)}
     <line x1={geometry.left} x2={geometry.right} y1={y(100)} y2={y(100)} className={styles.baseline}/>
     <polyline points={line('stock')} className={styles.stockLine}/>{hasTheme&&<polyline points={line('theme')} className={styles.themeLine}/>}
     {benchmarkValue!==null&&<polyline points={line('benchmark')} className={styles.benchmarkLine}/>}
     <g data-selected-crosshair>
      <line data-inspection-vertical x1={sx} x2={sx} y1={geometry.plotTop} y2={geometry.plotBottom} className={styles.crosshair}/>
      <line data-inspection-horizontal="stock" x1={geometry.left} x2={sx} y1={sy} y2={sy} className={styles.stockGuide}/>
      {ty!==null&&<line data-inspection-horizontal="theme" x1={geometry.left} x2={sx} y1={ty} y2={ty} className={styles.themeGuide}/>}
      {by!==null&&<line data-inspection-horizontal="benchmark" x1={geometry.left} x2={sx} y1={by} y2={by} className={styles.benchmarkGuide}/>}
      <circle data-inspection-stock cx={sx} cy={sy} r="4" className={styles.stockDot}/>
      {selected.theme!==null&&<circle data-inspection-theme cx={sx} cy={y(selected.theme)} r="6" className={styles.themeActivePoint}/>}
      {by!==null&&<circle data-inspection-benchmark cx={sx} cy={by} r="5" className={styles.benchmarkPoint}/>}
     </g>
     <path d={`M 52 ${badges.stock.badgeY} L ${geometry.left} ${sy}`} className={styles.stockGuide}/>
     <g className={styles.axisBadge} data-inspection-value-badge="stock"><rect x="0" y={badges.stock.badgeY-12} width="52" height="24" rx="4"/><text x="26" y={badges.stock.badgeY+4} textAnchor="middle">{format(selected.stock,true)}</text></g>
     {badges.theme&&selected.theme!==null&&<><path d={`M 52 ${badges.theme.badgeY} L ${geometry.left} ${badges.theme.trueY}`} className={styles.themeGuide}/><g className={`${styles.axisBadge} ${styles.themeBadge}`} data-inspection-value-badge="theme"><rect x="0" y={badges.theme.badgeY-12} width="52" height="24" rx="4"/><text x="26" y={badges.theme.badgeY+4} textAnchor="middle">{format(selected.theme,true)}</text></g></>}
     {benchmarkBadge&&benchmarkValue!==null&&<><path d={`M 52 ${benchmarkBadge.badgeY} L ${geometry.left} ${benchmarkBadge.trueY}`} className={styles.benchmarkGuide}/><g className={`${styles.axisBadge} ${styles.benchmarkBadge}`} data-inspection-value-badge="benchmark"><rect x="0" y={benchmarkBadge.badgeY-12} width="52" height="24" rx="4"/><text x="26" y={benchmarkBadge.badgeY+4} textAnchor="middle">{format(benchmarkValue,true)}</text></g></>}
     <g className={styles.axisBadge} data-inspection-date-badge><rect x={badge.dateBadgeX} y="336" width="100" height="25" rx="4"/><text x={badge.dateBadgeX+50} y="353" textAnchor="middle">{selected.date}</text></g>
    </svg>
    <div ref={tooltipRef} data-relative-tooltip data-date={selected.date} className={styles.inspectionTooltip} style={{left:tooltip.left,top:tooltip.top,width:Math.min(220,plotWidth-72)}} aria-live="polite">
     <time>{selected.date}</time><span>{local?(zh?'个股':'Stock'):stockName} · {format(selected.stock)}</span>
     <span>{zh?'研究主题指数':'Research index'} · {selected.theme===null?pending:format(selected.theme)}</span>
     {benchmarkValue!==null&&<span>{provider?provider.comparator?.name:zh?'基准':'Benchmark'} · {format(benchmarkValue)}</span>}
     {summary?.gap!==null&&summary?.gap!==undefined&&<span>{zh?'指数点差':'Index-point gap'} · {summary.gap>=0?'+':''}{format(summary.gap)}</span>}
     {benchmarkGap!==null&&<span>{zh?'基准点差':'Benchmark gap'} · {format(benchmarkGap)}</span>}
    </div>
   </div>:<p className={styles.empty}>{zh?'可比较历史记录待接入':'Comparable history not connected'}</p>}
   {selected&&<p className={styles.inspectionInstructions}>{instructions}</p>}
   <p className={styles.note}>{provider?(zh?'真实个股与市场基准的共同有效日期，固定基期 100；不补日期，指数点差不是收益。':'Actual stock and market benchmark common valid dates, fixed base 100; no filled dates; index-point gaps are not returns.'):local?(zh?'共同基期100，归一化所提供研究主题序列；不补日期，指数点差并非收益。':'Common base100, normalized supplied research-theme levels; no filled dates, index-point gaps are not returns.'):(zh?'起点 100，仅连接已记录日期，不补缺失数据。研究主题指数由有覆盖的成分涨跌均值复利构成，并非可投资收益；市场价格历史待接入。':'Start 100; recorded dates only, no filled gaps. The research theme index compounds covered constituents’ mean changes, not investable returns. Market price history is not connected.')}</p>
   {(provider||local)&&<details className={styles.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary>{provider&&<p className={styles.note}>{provider.requested_date} · {provider.date_basis_version} · {provider.status.reasons.join(', ')} · {provider.source_ids.join(', ')}</p>}{local&&<p className={styles.note}>{local.source.source_name} · {local.source.source_kind} · {local.plot.date_basis_version} · {local.plot.pair_status.reasons.join(', ')}</p>}</details>}
  </section>
  <aside className={styles.dataDock} data-inspection-dock data-date={summary?.date??''}>
   <p className={styles.eyebrow}>{zh?'所选日期':'Selected date'}</p><h3>{summary?.date??pending}</h3>
   <dl className={styles.inspectionSummary}>
    <div><dt>{stockName} · {zh?'个股指数':'stock index'}</dt><dd>{summary?format(summary.stock):pending}</dd></div>
    <div><dt>{zh?'研究主题指数':'Research theme index'}</dt><dd>{summary?.theme===null||summary?.theme===undefined?pending:format(summary.theme)}</dd></div>
    <div><dt>{zh?'个股 − 主题（指数点）':'Stock − theme (index points)'}</dt><dd>{summary?.gap===null||summary?.gap===undefined?pending:format(summary.gap)}</dd></div>
    {benchmarkValue!==null&&<><div><dt>{provider?provider.comparator?.name:zh?'市场基准指数':'Market benchmark index'}</dt><dd>{format(benchmarkValue)}</dd></div><div><dt>{zh?'个股 − 基准（指数点）':'Stock − benchmark (index points)'}</dt><dd>{benchmarkGap===null?pending:format(benchmarkGap)}</dd></div></>}
    <div data-inspection-position><dt>{zh?'所选日 60 日区间位置':'Selected-date 60D position'}</dt><dd>{summary?.position===null||summary?.position===undefined?pending:`${(summary.position*100).toFixed(0)}%`}</dd></div>
    <div data-inspection-activity><dt>{zh?'所选日成交额活跃':'Selected-date turnover activity'}</dt><dd>{summary?.activityRatio===null||summary?.activityRatio===undefined?pending:`${summary.activityRatio.toFixed(2)}×`}</dd></div>
   </dl>
   {(provider||local)&&<details className={styles.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary>
   {local&&<p className={styles.note}>{zh?'前20条观测中位数（不含所选日）':'Prior 20-observation median (excluding selected date)'} · {localSelected?.facts.position.position_60.quality??'NOT_CONNECTED'} / {localSelected?.facts.activity.ratio.quality??'NOT_CONNECTED'}<br/>{[...(localSelected?.facts.position.position_60.reasons??[]),...(localSelected?.facts.activity.ratio.reasons??[])].filter((r,i,a)=>a.indexOf(r)===i).join(', ')}</p>}
   {provider&&<p className={styles.note}>{zh?'前20条观测中位数（不含所选日）':'Prior 20-observation median (excluding selected date)'} · {providerFacts?.position.position_60.quality??'NOT_CONNECTED'} / {providerFacts?.activity.ratio.quality??'NOT_CONNECTED'}<br/>{providerFacts?.relative.benchmark_change_20.method_version} · {providerFacts?.relative.benchmark_change_20.quality} · {zh?'滚动20期收益差':'Rolling 20-period return difference'}: {providerFacts?providerValue(providerFacts.relative.benchmark_change_20):pending}</p>}
   </details>}
   <p className={styles.note}>{zh?'仅作同日起点 100 指数的算术比较；非信号或置信度。未提供所选日区间与成交额统计时保持待接入。':'Same-date arithmetic comparison of rebased indices only, not a signal or confidence. Selected-date range/activity remain unavailable when not provided.'}</p>
  </aside>
 </div>;
}
