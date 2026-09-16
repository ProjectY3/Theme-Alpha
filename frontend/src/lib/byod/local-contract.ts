import {validLocalDate,validLocalId} from './local-route';
import {analyticsSchema,validateLocalAnalytics} from './local-analytics-contract';
import {relativePlotSchema,validateLocalRelative} from './local-relative-contract';

type Check<T>=(value:unknown)=>T;
const bad=():never=>{throw new Error('INVALID_LOCAL_RESPONSE');};
const text:Check<string>=v=>typeof v==='string'&&v.length>0&&v.length<=200&&!/[\u0000-\u001f]/.test(v)?v:bad();
const id:Check<string>=v=>validLocalId(v)?v:bad();
const date:Check<string>=v=>validLocalDate(v)?v:bad();
const number:Check<number>=v=>typeof v==='number'&&Number.isFinite(v)?v:bad();
const nonnegative:Check<number>=v=>number(v)>=0?number(v):bad();
const positive:Check<number>=v=>number(v)>0?number(v):bad();
const fraction:Check<number>=v=>number(v)>=0&&number(v)<=1?number(v):bad();
const integer:Check<number>=v=>Number.isInteger(number(v))&&number(v)>=0?number(v):bad();
const bool:Check<boolean>=v=>typeof v==='boolean'?v:bad();
const one=<T extends string>(...values:T[]):Check<T>=>v=>typeof v==='string'&&values.includes(v as T)?v as T:bad();
const nullable=<T>(check:Check<T>):Check<T|null>=>v=>v===null?null:check(v);
const array=<T>(check:Check<T>,max:number):Check<T[]>=>v=>Array.isArray(v)&&v.length<=max?v.map(check):bad();
function object<S extends Record<string,Check<unknown>>>(schema:S):Check<{[K in keyof S]:ReturnType<S[K]>}> {
  return value=>{
    if(!value||typeof value!=='object'||Array.isArray(value))return bad();
    const record=value as Record<string,unknown>,keys=Object.keys(schema);
    if(Object.keys(record).length!==keys.length||keys.some(k=>!Object.hasOwn(record,k)))return bad();
    return Object.fromEntries(keys.map(k=>[k,schema[k](record[k])])) as {[K in keyof S]:ReturnType<S[K]>};
  };
}
const quality=one('REAL','PARTIAL','PROTOTYPE','NOT_CONNECTED');
const sourceKind=one('SYNTHETIC','LOCAL_BYOD');
const reasons=array(text,32);
const source=object({source_id:id,source_name:text,source_kind:sourceKind});
const membership=object({stock_code:id,theme_id:id,effective_from:date,effective_to:nullable(date),source_date:date,
  source_id:id,source_ref:id,membership_basis:one('CONFIGURED_RESEARCH_THEME','SOURCE_DOCUMENTED_RESEARCH_THEME'),specificity:one('LOW','UNASSESSED')});
const point=object({date,open:positive,high:positive,low:positive,close:positive,volume:nullable(nonnegative),amount:nullable(nonnegative),turnover_rate:nullable(nonnegative)});
const factor=object({name:one('A','B','C','D'),budget:integer,value:nullable(fraction),correlation:nullable(number),available:bool,
  quality,window_completeness:one('EMPTY','PARTIAL','COMPLETE'),sample_count:integer,required_count:integer,target_count:integer,
  start_date:nullable(date),end_date:nullable(date),reasons,method_version:text,unit:one('FRACTION'),pair_identities:array(array(date,2),60)});
const contribution=object({name:one('A','B','C','D'),budget:integer,raw:fraction,normalized:nullable(fraction)});
const detail=object({id:text,stock_a:id,stock_b:id,as_of:date,method_version:one('relationship-factors.v2-prior20'),quality,reasons,
  raw_weighted:fraction,coverage_percent:integer,coverage_fraction:fraction,normalized_score:nullable(fraction),
  contributions:array(contribution,4),factors:object({A:factor,B:factor,C:factor,D:factor}),
  memberships_a:array(membership,100000),memberships_b:array(membership,100000),sources:array(source,100000),calendar_provided:bool,calendar_verified:bool});
const weighted=object({source:text,target:text,type:one('STOCK_RELATIONSHIP'),coefficient:fraction,quality,detail_id:text});
const memberEdge=object({source:text,target:text,type:one('RESEARCH_MEMBERSHIP'),provenance:membership,quality,source_provenance:source});
const edge:Check<ReturnType<typeof weighted>|ReturnType<typeof memberEdge>>=v=>{
  if(v&&typeof v==='object'&&'type' in v)return v.type==='STOCK_RELATIONSHIP'?weighted(v):memberEdge(v);
  return bad();
};
const node=object({id:text,entity_id:id,type:one('STOCK','RESEARCH_THEME'),name:text,selected:bool});
const schema=object({schema_version:one('byod-workspace.v5'),dataset_id:id,revision:text,subject:object({code:id,name:text}),
  theme:object({id,name:text}),benchmark_id:nullable(id),requested_as_of:nullable(date),as_of:date,
  source:object({source_id:id,source_name:text,source_kind:sourceKind,quality,reasons}),
  units:object({price:one('CNY'),amount:one('CNY'),volume:one('SHARES'),turnover_rate:one('PERCENT')}),
  observation_range:object({start_date:nullable(date),end_date:nullable(date),displayed_count:integer}),
  history:array(point,120),snapshot:object({available:bool,observation_date:nullable(date),open:nullable(positive),high:nullable(positive),
    low:nullable(positive),close:nullable(positive),volume:nullable(nonnegative),amount:nullable(nonnegative),turnover_rate:nullable(nonnegative),quality,reasons}),
  last_observed_date:nullable(date),known_symbols:array(object({code:id,name:text,source_name:text}),128),
  graph:object({center_id:text,nodes:array(node,12),edges:array(edge,63),considered_count:integer,displayed_count:integer,truncated:bool,
    scope:one('LOCAL_CONFIGURED_COMPARISON_SET'),reasons}),factor_details:array(detail,44),
  analytics:analyticsSchema,relative_plot:relativePlotSchema,deferred_stages:array(one('D8_RELATIVE_BINDING'),0)});
export type LocalWorkspace=ReturnType<typeof schema>;
export type LocalFactorDetail=LocalWorkspace['factor_details'][number];
export type LocalEdge=LocalWorkspace['graph']['edges'][number];
export type LocalResponseIdentity={dataset:string;code:string;date:string;theme:string};
function unique(values:string[]){if(new Set(values).size!==values.length)bad();}
function frozen<T>(value:T):T {
  if(value&&typeof value==='object'){Object.values(value).forEach(frozen);Object.freeze(value);}return value;
}
export function decodeLocalWorkspace(raw:unknown, expected:LocalResponseIdentity):LocalWorkspace {
  // Serialization size check is also enforced while streaming by the transport.
  try {if(new TextEncoder().encode(JSON.stringify(raw)).length>2*1024*1024)bad();}catch{bad();}
  if(raw&&typeof raw==='object'&&'schema_version' in raw&&['byod-workspace.v1','byod-workspace.v2','byod-workspace.v3','byod-workspace.v4'].includes(String(raw.schema_version)))throw new Error('UNSUPPORTED_LOCAL_RESPONSE');
  const dto=schema(raw),g=dto.graph;
  if(dto.dataset_id!==expected.dataset||dto.subject.code!==expected.code||dto.theme.id!==expected.theme||dto.as_of!==expected.date||
     (dto.requested_as_of!==null&&dto.requested_as_of!==expected.date)||!/^[a-f0-9]{64}$/.test(dto.revision))bad();
  if(dto.deferred_stages.length!==0)bad();
  validateLocalAnalytics(dto.analytics,dto);
  validateLocalRelative(dto.relative_plot,dto);
  unique(dto.known_symbols.map(s=>s.code));const symbols=new Map(dto.known_symbols.map(s=>[s.code,s]));
  if(symbols.get(dto.subject.code)?.name!==dto.subject.name)bad();
  for(const [i,p] of dto.history.entries()){
    if(p.date>dto.as_of||(i>0&&p.date<=dto.history[i-1].date)||p.low>Math.min(p.open,p.close)||p.high<Math.max(p.open,p.close))bad();
  }
  const first=dto.history[0]?.date??null,last=dto.history.at(-1)?.date??null;
  if(dto.observation_range.start_date!==first||dto.observation_range.end_date!==last||dto.observation_range.displayed_count!==dto.history.length||dto.last_observed_date!==last)bad();
  const snap=dto.snapshot,exact=dto.history.find(p=>p.date===dto.as_of);
  if(snap.available){
    if(!exact||snap.observation_date!==dto.as_of||snap.quality==='NOT_CONNECTED')bad();
    for(const key of ['open','high','low','close','volume','amount','turnover_rate'] as const)if(snap[key]!==exact![key])bad();
  }else if(exact||snap.observation_date!==null||snap.quality!=='NOT_CONNECTED'||['open','high','low','close','volume','amount','turnover_rate'].some(k=>snap[k as keyof typeof snap]!==null))bad();
  if(dto.source.quality!==snap.quality||(snap.available&&dto.source.source_kind==='SYNTHETIC'&&snap.quality!=='PROTOTYPE'))bad();
  unique(g.nodes.map(n=>n.id));const nodes=new Map(g.nodes.map(n=>[n.id,n]));
  if(g.center_id!==`stock:${dto.subject.code}`||!nodes.has(g.center_id)||g.nodes.filter(n=>n.selected).length!==1||!nodes.get(g.center_id)?.selected)bad();
  const stocks=g.nodes.filter(n=>n.type==='STOCK'),themes=g.nodes.filter(n=>n.type==='RESEARCH_THEME');
  if(stocks.length>9||themes.length>3||g.considered_count>16||g.displayed_count!==stocks.length-1||g.displayed_count>g.considered_count)bad();
  for(const n of g.nodes){if(n.id!==`${n.type==='STOCK'?'stock':'theme'}:${n.entity_id}`||(n.type==='STOCK'&&symbols.get(n.entity_id)?.name!==n.name))bad();}
  unique(dto.factor_details.map(d=>d.id));const details=new Map(dto.factor_details.map(d=>[d.id,d]));
  for(const d of dto.factor_details){
    if(!symbols.has(d.stock_a)||!symbols.has(d.stock_b)||d.stock_a>=d.stock_b||d.id!==`${d.stock_a}:${d.stock_b}`||d.as_of!==dto.as_of||d.calendar_verified)bad();
    if(d.coverage_percent>100||d.coverage_fraction!==d.coverage_percent/100||d.contributions.length!==4)bad();
    unique(d.sources.map(s=>s.source_id));
    const members=[...d.memberships_a,...d.memberships_b],sourceIds=new Set(members.map(m=>m.source_id));
    if(d.memberships_a.some(m=>m.stock_code!==d.stock_a)||d.memberships_b.some(m=>m.stock_code!==d.stock_b))bad();
    if(d.sources.length!==sourceIds.size||d.sources.some(s=>!sourceIds.has(s.source_id)))bad();
    const membershipSynthetic=d.sources.some(s=>s.source_kind==='SYNTHETIC');
    let coverage=0;const names=['A','B','C','D'] as const,budgets=[35,30,20,15];
    const methods=['theme-membership-jaccard.v1',d.calendar_provided?'supplied-calendar-adjacent-return-correlation.v1':'matched-observed-interval-return-correlation.v1','matched-prior20-amount-activity-correlation.v2','business-rule-unavailable.v1'];
    names.forEach((name,i)=>{const f=d.factors[name],c=d.contributions[i];
      if(f.name!==name||f.budget!==budgets[i]||c.name!==name||c.budget!==budgets[i]||f.available!==(f.value!==null)||f.sample_count!==f.pair_identities.length||f.sample_count>f.target_count)bad();
      if(f.correlation!==null&&Math.abs(f.correlation)>1)bad();
      if(f.available?(f.quality==='NOT_CONNECTED'):(f.quality!=='NOT_CONNECTED'))bad();
      if(f.method_version!==methods[i]||f.required_count!==[2,40,40,1][i]||f.target_count!==[2,60,60,1][i])bad();
      const completeness=f.sample_count===0?'EMPTY':f.sample_count===f.target_count?'COMPLETE':'PARTIAL';
      if(f.window_completeness!==completeness)bad();
      const synthetic=dto.source.source_kind==='SYNTHETIC'||(name==='A'&&membershipSynthetic);
      const partial=completeness!=='COMPLETE'||(name==='A'&&members.some(m=>m.specificity==='LOW'));
      const truth=!f.available?'NOT_CONNECTED':synthetic?'PROTOTYPE':partial?'PARTIAL':'REAL';
      if(f.quality!==truth)bad();
      if(f.available)coverage+=f.budget;
      if((f.start_date===null)!==(f.sample_count===0)||(f.end_date===null)!==(f.sample_count===0)||f.pair_identities.some(p=>p.length<1||p.some(t=>t>dto.as_of)))bad();
      if(f.start_date!==(f.pair_identities[0]?.[0]??null)||f.end_date!==(f.pair_identities.at(-1)?.at(-1)??null))bad();
      if(name==='B'||name==='C'){
        if(f.available!==(f.correlation!==null))bad();
        for(const [j,pair] of f.pair_identities.entries()){
          if(pair.length!==(name==='B'?2:1)||(name==='B'&&pair[0]>=pair[1]))bad();
          const previous=f.pair_identities[j-1];
          if(previous&&(pair[0]<=previous[0]||pair.at(-1)!<=previous.at(-1)!))bad();
        }
      }else if(f.correlation!==null||f.pair_identities.some(p=>p.length!==1)||(name==='A'&&f.available&&f.sample_count!==2)||(name==='D'&&f.sample_count!==0))bad();
      if(c.raw>c.budget/100||(!f.available&&(c.raw!==0||c.normalized!==null)))bad();
      if((name==='B'||name==='C')&&f.available&&(f.sample_count<40||f.end_date!==dto.as_of))bad();
    });
    if(coverage!==d.coverage_percent||d.factors.D.available||d.factors.D.value!==null)bad();
    const eligible=d.factors.A.available&&d.factors.B.available&&coverage>=65;
    if(eligible!==(d.normalized_score!==null)||(eligible?d.quality==='NOT_CONNECTED':d.quality!=='NOT_CONNECTED'))bad();
    const used=Object.values(d.factors).filter(f=>f.available);
    const totalTruth=!eligible?'NOT_CONNECTED':used.some(f=>f.quality==='PROTOTYPE')?'PROTOTYPE':used.some(f=>f.quality==='PARTIAL')?'PARTIAL':'REAL';
    if(d.quality!==totalTruth)bad();
    const close=(a:number,b:number)=>Math.abs(a-b)<=1e-12;
    if(!close(d.raw_weighted,d.contributions.reduce((sum,c)=>sum+c.raw,0)))bad();
    for(const c of d.contributions){
      const f=d.factors[c.name];
      if(!close(c.raw,f.available?f.value!*c.budget/100:0)||(!eligible&&c.normalized!==null))bad();
      if(eligible&&f.available&&(c.normalized===null||!close(c.normalized,c.raw/d.coverage_fraction)))bad();
    }
    if(eligible&&!close(d.normalized_score!,d.raw_weighted/d.coverage_fraction))bad();
    for(const m of [...d.memberships_a,...d.memberships_b])validateMembership(m,dto.as_of,symbols);
  }
  unique(g.edges.map(e=>`${e.type}:${e.source}:${e.target}`));
  if(g.edges.filter(e=>e.type==='STOCK_RELATIONSHIP').length>36||g.edges.filter(e=>e.type==='RESEARCH_MEMBERSHIP').length>27)bad();
  for(const e of g.edges){
    const a=nodes.get(e.source),b=nodes.get(e.target);if(!a||!b||a===b)bad();
    if(e.type==='STOCK_RELATIONSHIP'){
      const d=details.get(e.detail_id);if(a!.type!=='STOCK'||b!.type!=='STOCK'||!d||e.source!==`stock:${d.stock_a}`||e.target!==`stock:${d.stock_b}`||d.normalized_score===null||e.coefficient!==d.normalized_score||e.quality!==d.quality)bad();
    }else{
      if(a!.type!=='STOCK'||b!.type!=='RESEARCH_THEME'||e.provenance.stock_code!==a!.entity_id||e.provenance.theme_id!==b!.entity_id||e.source_provenance.source_id!==e.provenance.source_id)bad();
      validateMembership(e.provenance,dto.as_of,symbols);
      const expectedTruth=dto.source.source_kind==='SYNTHETIC'||e.source_provenance.source_kind==='SYNTHETIC'?'PROTOTYPE':e.provenance.specificity==='LOW'?'PARTIAL':'REAL';
      if(e.quality!==expectedTruth)bad();
    }
  }
  const reached=new Set([g.center_id]);for(let i=0;i<g.nodes.length;i++)for(const e of g.edges)if(reached.has(e.source)||reached.has(e.target)){reached.add(e.source);reached.add(e.target);}
  if(reached.size!==g.nodes.length)bad();
  return frozen(dto);
}
function validateMembership(m:ReturnType<typeof membership>,asOf:string,symbols:Map<string,unknown>){
  if(!symbols.has(m.stock_code)||m.source_date>asOf||m.effective_from>asOf||(m.effective_to!==null&&(m.effective_to<m.effective_from||asOf>m.effective_to))||m.specificity!==(m.membership_basis==='CONFIGURED_RESEARCH_THEME'?'LOW':'UNASSESSED'))bad();
}
