import type { ProviderFact } from './provider-schema';

/** Descriptive UI heuristics only. No I/O, clock, prediction or financial calculation. */
export const INTERPRETATION_VERSION = 'product-interpretation.v1';
export type Locale = 'zh' | 'en';
export type MetricKind = 'position' | 'activity' | 'rs';
type Kind = MetricKind | 'relationship';
export type Freshness = Readonly<{ stale: boolean; updateFailed: boolean }>;
type Words = Readonly<{ zh: string; en: string }>;
type Band = Readonly<{ key: string; min: number; max: number; minInclusive: boolean; maxInclusive: boolean; label: Words }>;
const band = (key: string, min: number, max: number, zh: string, en: string, minInclusive = true, maxInclusive = false): Band => ({ key, min, max, minInclusive, maxInclusive, label: { zh, en } });
const rules: Readonly<Record<Kind, readonly Band[]>> = {
  position: [band('low',0,.2,'低位','Low'),band('lower',.2,.4,'偏低','Lower'),band('neutral',.4,.6,'中性','Neutral'),band('higher',.6,.8,'偏高','Higher'),band('high',.8,1,'高位','High',true,true)],
  activity: [band('low',0,.7,'低活跃','Low activity'),band('lower',.7,.9,'偏低','Lower activity'),band('normal',.9,1.1,'正常','Normal activity'),band('active',1.1,1.5,'活跃','Active'),band('highly-active',1.5,Infinity,'高度活跃','Highly active')],
  rs: [band('markedly-below',-Infinity,-.05,'明显弱于基准','Markedly below',false,true),band('below',-.05,-.02,'弱于基准','Below',false,false),band('near',-.02,.02,'接近基准','Near benchmark',true,true),band('above',.02,.05,'强于基准','Above',false,false),band('markedly-above',.05,Infinity,'明显强于基准','Markedly above')],
  relationship: [band('weak',0,.25,'弱关联','Weak'),band('weaker',.25,.45,'偏弱关联','Weaker'),band('medium',.45,.65,'中等关联','Medium'),band('medium-strong',.65,.8,'中强关联','Medium-strong'),band('strong',.8,1,'强关联','Strong',true,true)],
};
const names: Record<Kind, Words> = { position:{zh:'区间位置',en:'Range position'},activity:{zh:'成交活跃度',en:'Amount activity'},rs:{zh:'相对强弱',en:'Relative strength'},relationship:{zh:'对象关联',en:'Pair relationship'} };
const definitions: Record<Kind, Words> = {
  position:{zh:'收盘价在已观测60个交易日高低区间中的位置；高位或低位本身不代表趋势方向。',en:'Close location in the observed 60-session high-low range; location alone does not establish trend direction.'},
  activity:{zh:'当日成交额与此前20个交易观测日成交额中位数相比；排除当日，缺失金额不跳过、不向前回补，不代表资金流入。',en:'Selected amount relative to the median of exactly the preceding 20 active rows, excluding the selected row; do not skip or refill missing amounts. This is not fund inflow.'},
  rs:{zh:'20个交易日收益差使用21个日期端点，源小数乘100显示为百分点；不是共同基期指数点差。',en:'20-session return difference uses 21 dates; source fraction times 100 is percentage points, not the common-base index-point gap.'},
  relationship:{zh:'使用已合格的归一化关联分数；缺失因子不补零，有效权重覆盖不是置信度。',en:'Existing qualified normalized pair score; missing factors are excluded, not zero. Effective weight coverage is not confidence.'},
};
export function describeRules(kind: Kind, locale: Locale): string[] {
  const displayBound = (v: number) => !Number.isFinite(v)?(v<0?'−∞':'∞'):kind==='position'?`${v*100}%`:kind==='rs'?`${v*100} pp`:kind==='activity'?`${v}×`:String(v);
  const bound = (v:number,inclusive:boolean,lower:boolean) => `${lower?(inclusive?'≥':'>'):(inclusive?'≤':'<')} ${displayBound(v)}`;
  return rules[kind].map(b => `${Number.isFinite(b.min)?bound(b.min,b.minInclusive,true):''}${Number.isFinite(b.min)&&Number.isFinite(b.max)?(locale==='zh'?' 且 ':' and '):''}${Number.isFinite(b.max)?bound(b.max,b.maxInclusive,false):''}: ${b.label[locale]}`);
}
function classification(kind: Kind, value: number) {
  return rules[kind].find(b => (b.minInclusive?value>=b.min:value>b.min) && (b.maxInclusive?value<=b.max:value<b.max));
}
const numeric = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const day = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v;
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length>0;
const fresh = (v: Freshness): boolean => !!v && typeof v.stale==='boolean' && typeof v.updateFailed==='boolean';
type Reason = 'ELIGIBLE' | 'INVALID_VALUE' | 'WRONG_UNIT' | 'UNAVAILABLE' | 'INSUFFICIENT_WINDOW' | 'DATE_MISMATCH' | 'MISSING_METADATA' | 'UNQUALIFIED_PAIR' | 'INSUFFICIENT_COVERAGE' | 'STALE_PUBLICATION';
export type Interpretation = Readonly<{
  kind: Kind; value: number | null; unit: string; display: string; bucket: string | null;
  label: string; meaning: string; howToRead: string; eligible: boolean; reason: Reason;
  asOf: string | null; freshnessQualified: boolean; ruleVersion: string;
}>;
function result(kind: Kind, value: number | null, unit: string, asOf: string | null, reason: Reason, locale: Locale, qualified=false): Interpretation {
  const chosen = reason==='ELIGIBLE' && numeric(value) ? classification(kind,value) : undefined;
  const eligible = !!chosen;
  const label = chosen?.label[locale] ?? (locale==='zh'?'不可用或样本不足':'Unavailable or insufficient');
  const display = numeric(value) && reason!=='WRONG_UNIT' ? kind==='position'?`${(value*100).toFixed(2)}%`:kind==='rs'?`${(value*100).toFixed(2)} pp`:kind==='activity'?`${value.toFixed(2)}×`:value.toFixed(2) : '—';
  return {kind,value,unit,display,bucket:chosen?.key??null,label,meaning:label,howToRead:[definitions[kind][locale],...describeRules(kind,locale)].join(' '),eligible,reason,asOf,freshnessQualified:qualified,ruleVersion:INTERPRETATION_VERSION};
}
type Fact = Pick<ProviderFact,'name'|'value'|'unit'|'available'|'quality'|'window_completeness'|'observed_count'|'required_count'|'start_date'|'end_date'>;
export type MetricInput = Readonly<{kind:MetricKind;fact:Fact;selectedDate:string;observationDate:string|null;freshness:Freshness;benchmark?:Readonly<{id:string;name:string}>|null}>;
const source = {position:{unit:'FRACTION_OF_RANGE',name:'position_60',count:60},activity:{unit:'RATIO',name:'amount_activity_20',count:20},rs:{unit:'FRACTION_CHANGE_DIFFERENCE',name:'benchmark_change_20',count:21}} as const;
export function interpretMetric(input: MetricInput, locale: Locale): Interpretation & {compactMeaning:string} {
  const {kind,fact:f,selectedDate,observationDate,freshness,benchmark}=input, expected=source[kind];
  let reason:Reason='ELIGIBLE';
  if(!numeric(f.value)||!classification(kind,f.value))reason='INVALID_VALUE';
  else if(f.unit!==expected.unit||f.name!==expected.name)reason='WRONG_UNIT';
  else if(!f.available||f.quality==='PROTOTYPE'||f.quality==='NOT_CONNECTED')reason='UNAVAILABLE';
  else if(f.quality!=='REAL'||f.window_completeness!=='COMPLETE'||f.required_count!==expected.count||!Number.isInteger(f.observed_count)||f.observed_count<expected.count)reason='INSUFFICIENT_WINDOW';
  else if(!day(selectedDate)||observationDate!==selectedDate||!day(f.start_date)||!day(f.end_date)||f.start_date>f.end_date||(kind==='activity'?f.end_date>=selectedDate:f.end_date!==selectedDate))reason='DATE_MISMATCH';
  else if(!fresh(freshness)||(kind==='rs'&&(!benchmark||!text(benchmark.id)||!text(benchmark.name))))reason='MISSING_METADATA';
  const out=result(kind,numeric(f.value)?f.value:null,f.unit,day(selectedDate)?selectedDate:null,reason,locale,!!freshness&&(freshness.stale||freshness.updateFailed));
  const zh=locale==='zh';
  const state=!out.eligible?out.label:kind==='position'?(zh?`价格位于已观测60日区间的${out.display}处，${out.label}`:`Price is at ${out.display} of the observed 60-session range: ${out.label}`):kind==='activity'?(zh?`成交额为此前典型水平的${out.display}，${out.label}`:`Amount is ${out.display} the preceding typical level: ${out.label}`):(zh?`相对${benchmark?.name} (${benchmark?.id}) 的20日收益差为${out.display}，${out.label}`:`20-session return difference versus ${benchmark?.name} (${benchmark?.id}) is ${out.display}: ${out.label}`);
  const location=out.bucket==='low'?(zh?'接近近60日区间底部':'near the bottom of the 60-session range'):out.bucket==='lower'?(zh?'处于近60日区间偏低处':'in the lower part of the 60-session range'):out.bucket==='high'?(zh?'接近近60日区间顶部':'near the top of the 60-session range'):out.bucket==='higher'?(zh?'处于近60日区间偏高处':'in the upper part of the 60-session range'):(zh?'处于近60日区间中部':'in the middle of the 60-session range');
  const compactMeaning=!out.eligible?out.label:kind==='position'?(zh?`价格${location}；位置不代表趋势。`:`Price is ${location}; location is not trend.`):kind==='activity'?(zh?`成交额为此前20日典型水平的${out.display}；不是资金流。`:`Amount is ${out.display} its prior 20-session typical level; not fund flow.`):(zh?`近20日${f.value!<0?'跑输':f.value!>0?'跑赢':'持平于'}${benchmark?.name}${f.value===0?'':` ${Math.abs(f.value!*100).toFixed(2)} 个百分点`}。`:`Over 20 sessions, ${f.value!<0?'trails':f.value!>0?'outperforms':'matches'} ${benchmark?.name}${f.value===0?'':` by ${Math.abs(f.value!*100).toFixed(2)} pp`}.`);
  return {...out,compactMeaning,meaning:`${zh?'截至':'As of'} ${out.asOf??'—'} · ${state}.${out.freshnessQualified?(zh?' 发布更新受限。':' Publication update is limited.'):''}`};
}
export type PairInput=Readonly<{value:number|null;unit:'NORMALIZED_SCORE';qualified:boolean;quality:ProviderFact['quality'];coveragePercent:number;pair:Readonly<{a:string;b:string}>;asOf:string}>;
export function interpretRelationship(input: PairInput, locale: Locale): Interpretation & {coveragePercent:number} {
  const {value,unit,qualified,quality,coveragePercent,pair,asOf}=input;
  const reason:Reason=!numeric(value)||!classification('relationship',value)?'INVALID_VALUE':unit!=='NORMALIZED_SCORE'?'WRONG_UNIT':!qualified||!['REAL','PARTIAL'].includes(quality)||!numeric(coveragePercent)||coveragePercent<65||coveragePercent>100?'UNQUALIFIED_PAIR':!day(asOf)||!text(pair.a)||!text(pair.b)||pair.a===pair.b?'MISSING_METADATA':'ELIGIBLE';
  const out=result('relationship',numeric(value)?value:null,unit,day(asOf)?asOf:null,reason,locale);
  return {...out,coveragePercent,meaning:`${pair.a} ↔ ${pair.b} · ${out.asOf??'—'}: ${out.label}; ${locale==='zh'?'有效权重覆盖':'effective weight coverage'} ${coveragePercent}%. ${definitions.relationship[locale]}`};
}
const themeRules = {minimum:5,coverage:.3,returnBoundary:.02,lowFraction:.4,highFraction:.6} as const;
export type ThemeInput=Readonly<{medianReturn20:number|null;outperformFraction:number|null;availableCount:number;eligibleCount:number;marketDataAsOf:string|null;researchAsOf:string;windowStart:string|null;benchmark:Readonly<{id:string;name:string}>|null;sameWindow:boolean;freshness:Freshness}>;
export function interpretTheme(v: ThemeInput, locale: Locale) {
  const r=themeRules,zh=locale==='zh';let reason:Reason='ELIGIBLE';
  if(!numeric(v.medianReturn20)||v.medianReturn20< -1||!numeric(v.outperformFraction)||v.outperformFraction<0||v.outperformFraction>1)reason='INVALID_VALUE';
  else if(!Number.isInteger(v.availableCount)||!Number.isInteger(v.eligibleCount)||v.eligibleCount<=0||v.availableCount<r.minimum||v.availableCount>v.eligibleCount||v.availableCount/v.eligibleCount<r.coverage)reason='INSUFFICIENT_COVERAGE';
  else if(!v.sameWindow||!day(v.marketDataAsOf)||!day(v.researchAsOf)||!day(v.windowStart)||v.windowStart>=v.marketDataAsOf||v.marketDataAsOf>v.researchAsOf||!v.benchmark||!text(v.benchmark.id)||!text(v.benchmark.name)||!fresh(v.freshness))reason='MISSING_METADATA';
  const m=v.medianReturn20,p=v.outperformFraction;
  const bucket=reason!=='ELIGIBLE'||m===null||p===null?null:m< -r.returnBoundary&&p<=r.lowFraction?'weak':m>r.returnBoundary&&p>=r.highFraction?'strong':m>=-r.returnBoundary&&m<=r.returnBoundary&&p>=r.lowFraction&&p<=r.highFraction?'neutral':'mixed';
  const labels={weak:{zh:'可用样本偏弱',en:'Available sample leans weak'},strong:{zh:'可用样本偏强',en:'Available sample leans strong'},neutral:{zh:'可用样本大致中性',en:'Available sample broadly neutral'},mixed:{zh:'可用样本信号不一致',en:'Available sample signals mixed'}};
  const label=bucket?labels[bucket][locale]:zh?'背景不可用或样本不足':'Context unavailable or insufficient';
  const evidence=[numeric(m)?`${zh?'20日收益中位数':'20-session median return'} ${(m*100).toFixed(2)}%`:'—',numeric(p)?`${zh?'跑赢比例':'Outperforming fraction'} ${(p*100).toFixed(2)}% · ${v.benchmark?.name??'—'}`:'—'];
  const freshnessQualified=fresh(v.freshness)&&(v.freshness.stale||v.freshness.updateFailed);
  return {bucket,label,eligible:bucket!==null,reason,evidence,freshnessQualified,marketDataAsOf:v.marketDataAsOf,researchAsOf:v.researchAsOf,ruleVersion:INTERPRETATION_VERSION,
    meaning:`${zh?'截至':'As of'} ${v.marketDataAsOf??'—'} · ${label}: ${evidence.join('; ')}; ${v.availableCount}/${v.eligibleCount} ${zh?'可用样本，仅描述已观测范围':'available sample, observed scope only'}.${freshnessQualified?(zh?' 发布更新受限。':' Publication update is limited.'):''}`,
    howToRead:zh?`至少${r.minimum}个有效成员且覆盖≥${r.coverage*100}%。偏弱：中位数<-${r.returnBoundary*100}%且跑赢比例≤${r.lowFraction*100}%；偏强：中位数>${r.returnBoundary*100}%且跑赢比例≥${r.highFraction*100}%；中性：中位数±${r.returnBoundary*100}%内且比例${r.lowFraction*100}%–${r.highFraction*100}%，其余信号不一致。描述规则，不是置信度。`:`At least ${r.minimum} members and ${r.coverage*100}% coverage. Weak: median < -${r.returnBoundary*100}% and outperforming <= ${r.lowFraction*100}%; strong: median > ${r.returnBoundary*100}% and outperforming >= ${r.highFraction*100}%; neutral: median within ±${r.returnBoundary*100}% and fraction ${r.lowFraction*100}%–${r.highFraction*100}%; otherwise mixed. Descriptive rule, not confidence.`};
}
export function combineStock(items: readonly Interpretation[], selectedDate:string, freshness:Freshness, locale:Locale) {
  const kinds:MetricKind[]=['position','activity','rs'];
  const valid=kinds.map(kind=>items.find(i=>i.kind===kind&&i.asOf===selectedDate&&i.eligible&&i.ruleVersion===INTERPRETATION_VERSION));
  const limited=!fresh(freshness)||freshness.stale||freshness.updateFailed||valid.some(i=>i?.freshnessQualified);
  const clauses=kinds.map((kind,i)=>`${names[kind][locale]}: ${valid[i]?.label??(locale==='zh'?'不可用或样本不足':'unavailable or insufficient')}`);
  const complete=valid.every(Boolean),zh=locale==='zh';
  const [position,activity,rs]=valid;
  const lowParticipation=activity?.bucket==='low'||activity?.bucket==='lower';
  const above=rs?.bucket==='above'||rs?.bucket==='markedly-above';
  const below=rs?.bucket==='below'||rs?.bucket==='markedly-below';
  let summary=!complete?(zh?'同日指标不足，保留已知信息，不推断组合强弱。':'Same-date inputs are insufficient; retain known facts without inferring combined strength.')
    :above&&lowParticipation?(zh?'相对表现较强，但成交参与度未同步。':'Relative performance is stronger, but amount participation has not matched it.')
    :below&&lowParticipation&&(position?.bucket==='low'||position?.bucket==='lower')?(zh?'相对表现与参与度均偏弱，低位置本身不构成强势证据。':'Relative performance and participation are weaker; low position itself is not evidence of strength.')
    :above?(zh?'相对表现较强，成交参与度并不偏低；区间位置仍需分开理解。':'Relative performance is stronger and participation is not low; range position remains a separate dimension.')
    :below?(zh?'相对表现落后于基准；成交参与度并不等同于相对表现。':'Relative performance trails the benchmark; amount participation is not the same as relative performance.')
    :(zh?'相对表现接近基准；区间位置与成交参与度描述不同维度，不推断未来方向。':'Relative performance is near the benchmark; range position and participation describe different dimensions, not a future direction.');
  if(complete&&(position?.bucket==='high'||position?.bucket==='higher'))summary+=zh?' 高位位置本身不代表趋势或未来涨跌。':' High range position alone does not establish trend or future price direction.';
  const update=limited?(zh?' 发布更新受限。':' Publication update is limited.'):'';
  const prefix=`${zh?'截至':'As of'} ${selectedDate} · `;
  const observation=!complete?(zh?'先确认缺失的同日事实是否补齐，再比较各维度。':'First check whether missing same-date facts become available before comparing dimensions.')
    :above&&lowParticipation?(zh?'后续观察成交参与度是否与较强的相对表现趋于一致。':'Watch whether amount participation becomes more consistent with stronger relative performance.')
    :below&&lowParticipation?(zh?'后续分别观察相对表现与参与度是否仍偏弱。':'Watch separately whether relative performance and participation remain weak.')
    :above?(zh?'后续分别观察相对表现、成交参与度与区间位置的变化。':'Watch changes in relative performance, amount participation and range location as separate dimensions.')
    :below?(zh?'后续观察落后基准的状态是否变化，并与参与度分开比较。':'Watch whether the lag versus the benchmark changes, comparing participation separately.')
    :(zh?'后续观察相对表现是否仍接近基准，以及参与度是否偏离近期常态。':'Watch whether relative performance remains near the benchmark and participation departs from its recent norm.');
  return {text:prefix+clauses.join('; ')+update,summary:prefix+summary+update,compactSummary:summary+update,observation,complete,current:false,asOf:selectedDate,ruleVersion:INTERPRETATION_VERSION};
}
