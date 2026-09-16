import {validLocalDate,validLocalId} from './local-route';
import {comparisonStatusSchema,dateFactsSchema,localDateValidator,type LocalAnalytics} from './local-analytics-contract';

type Check<T>=(v:unknown)=>T;
const bad=():never=>{throw Error('INVALID_LOCAL_RESPONSE');};
const one=<T extends string>(...values:T[]):Check<T>=>v=>typeof v==='string'&&values.includes(v as T)?v as T:bad();
const date:Check<string>=v=>validLocalDate(v)?v:bad();
const id:Check<string>=v=>validLocalId(v)?v:bad();
const display:Check<string>=v=>typeof v==='string'&&v.length>0&&[...v].length<=160&&!/[\u0000-\u001f/\\:@]/.test(v)?v:bad();
const finite:Check<number>=v=>typeof v==='number'&&Number.isFinite(v)?v:bad();
const nonnegative:Check<number>=v=>finite(v)>=0?finite(v):bad();
const bool:Check<boolean>=v=>typeof v==='boolean'?v:bad();
const nullable=<T>(check:Check<T>):Check<T|null>=>v=>v===null?null:check(v);
const array=<T>(check:Check<T>,max:number):Check<T[]>=>v=>Array.isArray(v)&&v.length<=max?v.map(check):bad();
function object<S extends Record<string,Check<unknown>>>(schema:S):Check<{[K in keyof S]:ReturnType<S[K]>}>{
 return v=>{if(!v||typeof v!=='object'||Array.isArray(v))return bad();const raw=v as Record<string,unknown>,keys=Object.keys(schema);
  if(Object.keys(raw).length!==keys.length||keys.some(k=>!Object.hasOwn(raw,k)))return bad();
  return Object.fromEntries(keys.map(k=>[k,schema[k](raw[k])])) as {[K in keyof S]:ReturnType<S[K]>};};
}
const point=object({date,stock_rebased:nonnegative,theme_rebased:nonnegative,benchmark_rebased:nullable(nonnegative),stock_theme_gap:finite,stock_benchmark_gap:nullable(finite)});
export const relativePlotSchema=object({schema_version:one('relative-plot.v1'),method_version:one('relative-strength.v1'),requested_date:date,
 theme_id:id,benchmark:nullable(object({id,name:display})),date_basis_version:one('ALL_THREE_COMMON_V1','PAIR_COMMON_V1','STOCK_ONLY_V1'),
 base_date:nullable(date),last_common_date:nullable(date),stale:bool,pair_status:comparisonStatusSchema,benchmark_status:comparisonStatusSchema,
 source_ref:one('source-0'),points:array(point,60),extra_date_facts:array(dateFactsSchema,60)});
export type LocalRelativePlot=ReturnType<typeof relativePlotSchema>;
export type LocalRelativePoint=LocalRelativePlot['points'][number];
type Envelope={as_of:string;theme:{id:string};benchmark_id:string|null;source:{source_id:string;source_name:string;source_kind:string};history:{date:string;amount:number|null}[];analytics:LocalAnalytics};
export function validateLocalRelative(plot:LocalRelativePlot,envelope:Envelope):void{
 const analytics=envelope.analytics;
 const requested=analytics.requested_facts.kind==='missing-date'?analytics.requested_facts.facts:analytics.price_date_facts.find(f=>f.date===envelope.as_of)!;
 const original=requested.relative;
 if(plot.requested_date!==envelope.as_of||plot.theme_id!==envelope.theme.id||
    (plot.benchmark===null)!==(envelope.benchmark_id===null)||plot.benchmark?.id!==(envelope.benchmark_id??undefined))bad();
 for(const key of ['date_basis_version','base_date','last_common_date','stale'] as const)if(plot[key]!==original[key])bad();
 for(const key of ['pair_status','benchmark_status'] as const)if(JSON.stringify(plot[key])!==JSON.stringify(original[key]))bad();
 if(plot.pair_status.available){
  if(plot.points.length!==plot.pair_status.observed_count||plot.points.length<2||plot.points[0].date!==plot.base_date||
     plot.points.at(-1)!.date!==plot.last_common_date)bad();
 }else if(plot.points.length)bad();
 plot.points.forEach((p,i)=>{
  if(p.date>envelope.as_of||(i>0&&p.date<=plot.points[i-1].date)||
     (p.benchmark_rebased!==null)!==plot.benchmark_status.available||(p.stock_benchmark_gap!==null)!==plot.benchmark_status.available)bad();
  if(i===0&&(p.stock_rebased!==100||p.theme_rebased!==100||(plot.benchmark_status.available&&p.benchmark_rebased!==100)))bad();
 });
 const existing=new Set(analytics.price_date_facts.map(f=>f.date));
 const extras=plot.points.filter(p=>!existing.has(p.date));
 if(extras.length!==plot.extra_date_facts.length)bad();
 const validate=localDateValidator(analytics.sources[0],envelope);
 plot.extra_date_facts.forEach((f,i)=>{
  if(f.date!==extras[i].date||existing.has(f.date))bad();
  validate(f,{kind:'comparison-observation'});
 });
}
