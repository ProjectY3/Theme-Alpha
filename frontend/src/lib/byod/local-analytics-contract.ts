import {validLocalDate,validLocalId} from './local-route';

type Check<T>=(value:unknown)=>T;
const bad=():never=>{throw Error('INVALID_LOCAL_RESPONSE');};
const one=<T extends string>(...values:T[]):Check<T>=>v=>typeof v==='string'&&values.includes(v as T)?v as T:bad();
const date:Check<string>=v=>validLocalDate(v)?v:bad();
const id:Check<string>=v=>validLocalId(v)?v:bad();
const display:Check<string>=v=>typeof v==='string'&&v.length>0&&[...v].length<=160&&!/[\u0000-\u001f/\\:@]/.test(v)?v:bad();
const number:Check<number>=v=>typeof v==='number'&&Number.isFinite(v)?v:bad();
const nonnegative:Check<number>=v=>number(v)>=0?number(v):bad();
const integer:Check<number>=v=>Number.isInteger(nonnegative(v))?number(v):bad();
const bool:Check<boolean>=v=>typeof v==='boolean'?v:bad();
const nullable=<T>(check:Check<T>):Check<T|null>=>v=>v===null?null:check(v);
const array=<T>(check:Check<T>,max:number):Check<T[]>=>v=>Array.isArray(v)&&v.length<=max?v.map(check):bad();
function object<S extends Record<string,Check<unknown>>>(schema:S):Check<{[K in keyof S]:ReturnType<S[K]>}>{
 return value=>{if(!value||typeof value!=='object'||Array.isArray(value))return bad();
  const raw=value as Record<string,unknown>,keys=Object.keys(schema);
  if(Object.keys(raw).length!==keys.length||keys.some(k=>!Object.hasOwn(raw,k)))return bad();
  return Object.fromEntries(keys.map(k=>[k,schema[k](raw[k])])) as {[K in keyof S]:ReturnType<S[K]>};};
}
const timestamp:Check<string>=v=>{
 if(typeof v!=='string'||v.length>64||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{6})?\+00:00$/.test(v)||!validLocalDate(v.slice(0,10)))return bad();
 return v;
};
const reason=one('SYNTHETIC_EXAMPLE','LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION','RESEARCH_INDEX_NOT_INVESTABLE_RETURN',
 'PARTIAL_WINDOW','STALE_COMMON_DATE','NUMERIC_RANGE','UNKNOWN_STOCK','NO_OBSERVATIONS','EXACT_DATE_MISSING',
 'INSUFFICIENT_OBSERVATIONS','FLAT_RANGE','MISSING_AMOUNT','ZERO_MEDIAN','UNKNOWN_THEME','NO_STOCK_OBSERVATIONS',
 'NO_THEME_OBSERVATIONS','INSUFFICIENT_PAIR_INTERSECTION','BENCHMARK_NOT_SELECTED','UNKNOWN_BENCHMARK',
 'NO_BENCHMARK_OBSERVATIONS','INSUFFICIENT_BENCHMARK_INTERSECTION','EXACT_COMMON_DATE_MISSING');
const common={available:bool,quality:one('REAL','PARTIAL','PROTOTYPE','NOT_CONNECTED'),
 window_completeness:one('COMPLETE','PARTIAL','EMPTY'),observed_count:integer,required_count:integer,
 start_date:nullable(date),end_date:nullable(date),reasons:array(reason,16),source_ref:one('source-0')};
const fact=object({...common,name:id,value:nullable(number),unit:one('CNY','FRACTION_OF_RANGE','FRACTION','RATIO','INDEX_POINTS','FRACTION_CHANGE_DIFFERENCE'),
 method_version:one('stock-metrics.v1','position-activity.v2-prior20','relative-strength.v1')});
const status=object({...common,stale:bool,method_version:one('relative-strength.v1')});
const source=object({id:one('source-0'),source_id:id,source_name:display,source_kind:one('SYNTHETIC','LOCAL_BYOD'),
 dataset_as_of:date,source_updated_at:nullable(timestamp),adjustment:one('RAW','FORWARD','BACKWARD'),adjustment_vintage:timestamp});
const dateFacts=object({date,observation_date:nullable(date),position:object({high_60:fact,low_60:fact,position_60:fact,distance_high_60:fact,distance_low_60:fact}),
 activity:object({baseline:fact,ratio:fact,selected_amount:nullable(nonnegative),numeric_count:integer,category:nullable(one('LOW','NORMAL','ACTIVE'))}),
 relative:object({theme_id:id,benchmark_id:nullable(id),date_basis_version:one('ALL_THREE_COMMON_V1','PAIR_COMMON_V1','STOCK_ONLY_V1'),
 base_date:nullable(date),last_common_date:nullable(date),stale:bool,pair_status:status,benchmark_status:status,
 current_theme_gap:fact,current_benchmark_gap:fact,theme_change_20:fact,benchmark_change_20:fact})});
const ref=object({kind:one('price-date-ref'),date}),missing=object({kind:one('missing-date'),facts:dateFacts});
const requested:Check<ReturnType<typeof ref>|ReturnType<typeof missing>>=v=>v&&typeof v==='object'&&'kind' in v&&v.kind==='price-date-ref'?ref(v):missing(v);
export const analyticsSchema=object({schema_version:one('selected-date-facts.v3'),requested_date:date,requested_facts:requested,
 price_date_facts:array(dateFacts,120),sources:array(source,1),interpretation_state:one('FACTS_ONLY')});
export type LocalAnalytics=ReturnType<typeof analyticsSchema>;
export type LocalDateFacts=ReturnType<typeof dateFacts>;
export type LocalFact=ReturnType<typeof fact>;
export type LocalAnalyticsSource=ReturnType<typeof source>;
type Envelope={as_of:string;theme:{id:string};benchmark_id:string|null;source:{source_id:string;source_name:string;source_kind:string};history:{date:string;amount:number|null}[]};

export {dateFacts as dateFactsSchema,status as comparisonStatusSchema};
export type LocalDateValidationContext={kind:'price-history';amount:number|null}|{kind:'missing-observation'}|{kind:'comparison-observation'};
export function localDateValidator(src:LocalAnalyticsSource,envelope:Envelope){
 const caveat=src.source_kind==='SYNTHETIC'?'SYNTHETIC_EXAMPLE':'LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION';
 function window(f:LocalFact|ReturnType<typeof status>,d:string,stale=false){
  if(f.observed_count>f.required_count||(f.start_date===null)!==(f.observed_count===0)||(f.end_date===null)!==(f.observed_count===0)||
     (f.start_date!==null&&(f.start_date>f.end_date!||f.end_date!>d))||!f.reasons.includes(caveat))bad();
  if((f.observed_count===0)!==(f.window_completeness==='EMPTY')||(f.window_completeness==='COMPLETE'&&f.observed_count!==f.required_count))bad();
  const truth=!f.available?'NOT_CONNECTED':src.source_kind==='SYNTHETIC'?'PROTOTYPE':f.window_completeness==='COMPLETE'&&!stale?'REAL':'PARTIAL';
  if(f.quality!==truth)bad();
 }
 function metric(f:LocalFact,d:string,name:string,unit:LocalFact['unit'],count:number,method:LocalFact['method_version'],range:(v:number)=>boolean,stale=false){
  window(f,d,stale);
  if(f.name!==name||f.unit!==unit||f.required_count!==count||f.method_version!==method||f.available!==(f.value!==null)||(f.value!==null&&!range(f.value)))bad();
 }
 function bundle(b:LocalDateFacts,context:LocalDateValidationContext){
  const observed=context.kind!=='missing-observation';
  const amount=context.kind==='price-history'?context.amount:context.kind==='missing-observation'?null:b.activity.selected_amount;
  if(b.observation_date!==(observed?b.date:null)||b.date>envelope.as_of)bad();
  const p=b.position,ac=b.activity,r=b.relative;
  metric(p.high_60,b.date,'high_60','CNY',60,'stock-metrics.v1',v=>v>0);
  metric(p.low_60,b.date,'low_60','CNY',60,'stock-metrics.v1',v=>v>0);
  metric(p.position_60,b.date,'position_60','FRACTION_OF_RANGE',60,'position-activity.v2-prior20',v=>v>=0&&v<=1);
  metric(p.distance_high_60,b.date,'distance_high_60','FRACTION',60,'position-activity.v2-prior20',v=>v>=-1&&v<=0);
  metric(p.distance_low_60,b.date,'distance_low_60','FRACTION',60,'position-activity.v2-prior20',v=>v>=0);
  metric(ac.baseline,b.date,'amount_median_20','CNY',20,'position-activity.v2-prior20',v=>v>=0);
  metric(ac.ratio,b.date,'amount_activity_20','RATIO',20,'position-activity.v2-prior20',v=>v>=0);
  for(const f of [...Object.values(p),ac.baseline,ac.ratio]){
   const completeness=f.observed_count===0?'EMPTY':observed&&f.observed_count===f.required_count?'COMPLETE':'PARTIAL';
   if(f.window_completeness!==completeness||(f.available&&(!observed||f.observed_count!==f.required_count)))bad();
  }
  if([p.position_60,p.distance_high_60,p.distance_low_60].some(f=>f.available)&&(!p.high_60.available||!p.low_60.available))bad();
  if(p.position_60.available&&p.high_60.value===p.low_60.value)bad();
  if((ac.baseline.available||ac.ratio.available)&&ac.numeric_count!==20)bad();
  if(ac.ratio.available&&(!ac.baseline.available||ac.baseline.value!<=0||ac.selected_amount===null))bad();
  if(p.high_60.value!==null&&p.low_60.value!==null&&p.high_60.value<p.low_60.value)bad();
  if(ac.selected_amount!==amount||ac.numeric_count>ac.baseline.observed_count||ac.numeric_count>20||
     ac.category!==(ac.ratio.value===null?null:ac.ratio.value<.7?'LOW':ac.ratio.value>1.3?'ACTIVE':'NORMAL'))bad();
  if(!observed&&(Object.values(p).some(f=>f.available)||ac.ratio.available||ac.baseline.available))bad();
  if(r.theme_id!==envelope.theme.id||r.benchmark_id!==envelope.benchmark_id||r.last_common_date!==r.pair_status.end_date||
     r.stale!==(r.last_common_date!==null&&r.last_common_date!==b.date)||r.base_date!==(r.pair_status.available?r.pair_status.start_date:null))bad();
  for(const s of [r.pair_status,r.benchmark_status]){window(s,b.date,s.stale);if(s.required_count!==60||s.stale!==(s.end_date!==null&&s.end_date!==b.date))bad();}
  if(r.pair_status.stale!==r.stale)bad();
  const allThree=r.date_basis_version==='ALL_THREE_COMMON_V1';
  const sameWindow=(left:LocalFact|ReturnType<typeof status>,right:LocalFact|ReturnType<typeof status>)=>
   left.observed_count===right.observed_count&&left.start_date===right.start_date&&left.end_date===right.end_date;
  const expectedBasis=r.benchmark_id!==null&&r.benchmark_status.observed_count>=2?'ALL_THREE_COMMON_V1':
   r.pair_status.observed_count>=2?'PAIR_COMMON_V1':'STOCK_ONLY_V1';
  if(r.date_basis_version!==expectedBasis||(r.pair_status.available&&r.pair_status.observed_count<2)||
     (r.benchmark_status.available&&(!r.pair_status.available||!allThree||r.benchmark_status.observed_count<2))||
     (allThree&&!sameWindow(r.pair_status,r.benchmark_status)))bad();
  for(const f of [r.pair_status,r.benchmark_status,r.current_theme_gap,r.current_benchmark_gap,r.theme_change_20,r.benchmark_change_20]){
   if(f.window_completeness!==(f.observed_count===0?'EMPTY':f.observed_count===f.required_count?'COMPLETE':'PARTIAL'))bad();
  }
  for(const [key,name,unit,count] of [['current_theme_gap','stock_theme_gap','INDEX_POINTS',60],['current_benchmark_gap','stock_benchmark_gap','INDEX_POINTS',60],
    ['theme_change_20','theme_change_20','FRACTION_CHANGE_DIFFERENCE',21],['benchmark_change_20','benchmark_change_20','FRACTION_CHANGE_DIFFERENCE',21]] as const){
   metric(r[key],b.date,name,unit,count,'relative-strength.v1',()=>true,r.stale);
   if(!r[key].reasons.includes('RESEARCH_INDEX_NOT_INVESTABLE_RETURN'))bad();
   const comparison=key==='current_theme_gap'||key==='theme_change_20'?r.pair_status:r.benchmark_status;
   if(r[key].available&&(!comparison.available||comparison.stale||r[key].end_date!==b.date||
      (count===21&&r[key].observed_count!==21)))bad();
   if(count===60&&!sameWindow(r[key],comparison))bad();
   if(count===21&&(r[key].observed_count!==Math.min(21,comparison.observed_count)||r[key].end_date!==comparison.end_date||
      (comparison.observed_count<=21&&r[key].start_date!==comparison.start_date)))bad();
  }
  if(r.stale&&(r.current_theme_gap.available||r.current_benchmark_gap.available||r.theme_change_20.available||r.benchmark_change_20.available))bad();
  if(r.benchmark_id===null&&(r.benchmark_status.available||r.current_benchmark_gap.available||r.benchmark_change_20.available||r.date_basis_version==='ALL_THREE_COMMON_V1'))bad();
 }
 return bundle;
}

export function validateLocalAnalytics(a:LocalAnalytics,envelope:Envelope):void {
 if(a.sources.length!==1||a.requested_date!==envelope.as_of||a.price_date_facts.length!==envelope.history.length)bad();
 const src=a.sources[0];
 if(src.source_id!==envelope.source.source_id||src.source_name!==envelope.source.source_name||src.source_kind!==envelope.source.source_kind||src.dataset_as_of<envelope.as_of)bad();
 const bundle=localDateValidator(src,envelope);
 a.price_date_facts.forEach((b,i)=>{if(b.date!==envelope.history[i].date)bad();bundle(b,{kind:'price-history',amount:envelope.history[i].amount});});
 const exact=a.price_date_facts.find(b=>b.date===a.requested_date);
 if(a.requested_facts.kind==='price-date-ref'){if(!exact||a.requested_facts.date!==a.requested_date)bad();}
 else{if(exact||a.requested_facts.facts.date!==a.requested_date)bad();bundle(a.requested_facts.facts,{kind:'missing-observation'});}
}
