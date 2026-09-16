import {providerDate} from './provider-route';
import {homepageSchema,workspaceSchema,type ProviderPage} from './provider-schema';
export type {ProviderPage,ProviderWorkspace,ProviderHomepage,ProviderFact,ProviderDateFact} from './provider-schema';
const record=(x:unknown):x is Record<string,unknown>=>typeof x==='object'&&x!==null&&!Array.isArray(x);
function typed(value:unknown,shape:unknown,depth=0):boolean {
  if(depth>24)return false;
  if(record(shape)){
    if(shape.tag==='enum')return Array.isArray(shape.values)&&shape.values.includes(value);
    if(shape.tag==='nullable')return value===null||typed(value,shape.item,depth+1);
    if(shape.tag==='list')return Array.isArray(value)&&value.length<=2048&&value.every(v=>typed(v,shape.item,depth+1));
    if(shape.tag==='union')return Array.isArray(shape.items)&&shape.items.some(s=>typed(value,s,depth+1));
    if(shape.tag==='date-map')return record(value)&&Object.keys(value).length<=181&&Object.entries(value).every(([k,v])=>providerDate(k)&&record(v)&&v.date===k&&typed(v,shape.item,depth+1));
    return record(value)&&Object.keys(value).length===Object.keys(shape).length&&Object.entries(shape).every(([k,s])=>Object.hasOwn(value,k)&&typed(value[k],s,depth+1));
  }
  if(shape==='null')return value===null;
  if(shape==='bool')return typeof value==='boolean';
  if(shape==='number'||shape==='positive'||shape==='count')return typeof value==='number'&&Number.isFinite(value)&&(shape!=='positive'||value>0)&&(shape!=='count'||Number.isInteger(value)&&value>=0&&value<=100000);
  if(typeof value!=='string'||!value.length||value.length>256||/[\x00-\x1f]/.test(value))return false;
  if(shape==='date')return providerDate(value);
  if(shape==='timestamp')return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value));
  if(shape==='code')return /^\d{6}$/.test(value);
  if(shape==='token')return /^[A-Z0-9_]+$/.test(value);
  return shape==='text';
}
const within=(x:number|null,min:number,max:number)=>x===null||x>=min&&x<=max;
const ordered=(dates:string[],cutoff:string)=>dates.every((d,i)=>d<=cutoff&&(!i||d>dates[i-1]));
function windows(value:unknown,cutoff:string):boolean {
  if(Array.isArray(value))return value.every(v=>windows(v,cutoff));
  if(!record(value))return true;
  if(typeof value.start_date==='string'&&value.start_date>cutoff||typeof value.end_date==='string'&&value.end_date>cutoff||typeof value.start_date==='string'&&typeof value.end_date==='string'&&value.start_date>value.end_date)return false;
  return Object.values(value).every(v=>windows(v,cutoff));
}
function coherent(page:ProviderPage):boolean {
  if(page.sources.length<1||page.sources.length>128||page.reference_sources.length>129||page.requested_as_of!==null&&page.requested_as_of!==page.as_of)return false;
  const stockIds=new Set(page.sources.filter(s=>s.kind==='STOCK').map(s=>s.code));
  const known=page.schema_version==='provider-workspace.v1'?page.known_symbols:page.stocks;
  if(known.length!==stockIds.size||new Set(known.map(s=>s.code)).size!==known.length||known.some(s=>!stockIds.has(s.code)))return false;
  const ids=new Set([...page.sources,...page.reference_sources].map(s=>s.id));
  if(ids.size!==page.sources.length+page.reference_sources.length)return false;
  for(const s of page.sources)if(s.id!=='series:'+s.code||s.adjustment!==(s.kind==='MARKET_BENCHMARK'?'RAW':'FORWARD')||!s.fetched_at.length||s.fetched_at.length>64||!s.actual_cutoffs.length||s.actual_cutoffs.length>64||!s.adjustment_vintages.length||s.adjustment_vintages.length>64)return false;
  for(const s of page.reference_sources)if(s.id!=='reference:'+s.source_id||s.window_start>s.window_end||s.kind==='INDUSTRY'&&!s.requested_date||s.requested_date&&s.source_updated_dates.some(d=>d>s.requested_date!))return false;
  function refs(value:unknown):boolean {
    if(Array.isArray(value))return value.every(refs);
    if(!record(value))return true;
    if('source_ids' in value&&(!Array.isArray(value.source_ids)||value.source_ids.some(id=>!ids.has(id))))return false;
    if('available' in value&&'quality' in value){
      if(value.available===(value.quality==='NOT_CONNECTED'))return false;
      if('value' in value&&value.available!==(value.value!==null))return false;
      if(value.available&&Array.isArray(value.source_ids)&&!value.source_ids.length)return false;
    }
    return Object.values(value).every(refs);
  }
  if(!refs(page))return false;
  const graph=page.graph;
  if(graph){
    const nodes=new Set(graph.nodes.map(n=>n.id));
    if(nodes.size!==graph.nodes.length||!nodes.has(graph.center_id)||graph.nodes.length>12||graph.displayed_count>8||graph.considered_count>16)return false;
    if(graph.nodes.some(n=>n.type==='STOCK'&&(!stockIds.has(n.entity_id)||n.id!=='stock:'+n.entity_id)))return false;
    for(const edge of graph.edges){
      if(!nodes.has(edge.source)||!nodes.has(edge.target))return false;
      if(edge.type==='STOCK_RELATIONSHIP'&&(!within(edge.coefficient,0,1)||!page.factor_details.some(d=>d.id===edge.detail_id)))return false;
      if(edge.type==='INDUSTRY_MEMBERSHIP'&&(edge.requested_date!==page.as_of||edge.source_updated_date>page.as_of||!page.reference_sources.some(s=>s.source_id===edge.source_id&&s.kind==='INDUSTRY')))return false;
    }
  }
  for(const d of page.factor_details){
    if(d.as_of!==page.as_of||!windows(d,page.as_of))return false;
    if(!stockIds.has(d.stock_a)||!stockIds.has(d.stock_b)||d.stock_a===d.stock_b||!within(d.normalized_score,0,1)||!within(d.raw_weighted,0,1)||d.coverage_fraction!==d.coverage_percent/100||!within(d.coverage_percent,0,100))return false;
    for(const [i,k] of (['A','B','C','D'] as const).entries()){const f=d.factors[k];if(f.name!==k||f.budget!==[35,30,20,15][i]||!within(f.value,0,1)||!within(f.correlation,-1,1))return false;}
  }
  if(page.schema_version==='provider-homepage.v1')return page.stocks.length<=128&&page.stocks.every(s=>s.available===(s.close!==null)&&(!s.observation_date||s.observation_date===page.as_of));
  if(!known.some(s=>s.code===page.subject.code&&s.name===page.subject.name)||!graph||graph.center_id!=='stock:'+page.subject.code||page.history.length>120||page.requested_facts_date!==page.as_of||page.requested_facts.date!==page.as_of)return false;
  if(page.metrics.returns.length!==4||page.metrics.returns.some((f,i)=>f.name!=='return_'+[1,5,20,60][i]||f.unit!=='FRACTION'||f.required_count!==[2,6,21,61][i]))return false;
  if(!ordered(page.history.map(p=>p.date),page.as_of))return false;
  if(page.requested_facts.kind==='missing-date'){
    if(page.as_of<=page.actual_data_cutoff||page.snapshot.available||page.metrics.returns.some(f=>f.available))return false;
  }else if(!page.facts_by_date[page.as_of])return false;
  const snapshot=page.snapshot;
  if(snapshot.available!==(snapshot.close!==null)||snapshot.observation_date!==null&&snapshot.observation_date!==page.as_of)return false;
  for(const row of [...page.history,...(snapshot.available?[snapshot]:[])]){
    if(row.open===null||row.high===null||row.low===null||row.close===null||row.low<=0||row.low>Math.min(row.open,row.close)||row.high<Math.max(row.open,row.close)||[row.volume,row.amount,row.turnover_rate].some(v=>v!==null&&v<0))return false;
  }
  if(!snapshot.available&&[snapshot.open,snapshot.high,snapshot.low,snapshot.close,snapshot.volume,snapshot.amount,snapshot.turnover_rate].some(v=>v!==null))return false;
  const plot=page.relative_plot,dates=plot.points.map(p=>p.date);
  if(plot.requested_date!==page.as_of||plot.effective_date>page.as_of||plot.effective_date>page.actual_data_cutoff)return false;
  for(const [date,facts] of Object.entries(page.facts_by_date))if(date>page.as_of||facts.observation_date!==null&&facts.observation_date!==date||!windows(facts,date))return false;
  if(!windows(page.metrics,page.as_of)||!windows(page.factor_details,page.as_of))return false;
  if(!ordered(dates,page.as_of)||dates.length>60||dates.length&&(plot.base_date!==dates[0]||plot.last_common_date!==dates.at(-1))||dates.some(d=>!page.facts_by_date[d]))return false;
  if(plot.comparator&&!page.sources.some(s=>s.code===plot.comparator!.id&&s.kind==='MARKET_BENCHMARK'))return false;
  return true;
}
export function parseProviderPage(value:unknown):ProviderPage|null {
  try {
    if(!record(value)||new TextEncoder().encode(JSON.stringify(value)).length>2*1024*1024)return null;
    const shape=value.schema_version==='provider-workspace.v1'?workspaceSchema:value.schema_version==='provider-homepage.v1'?homepageSchema:null;
    if(!shape||!typed(value,shape))return null;
    // Cast follows a closed recursive schema check; never crosses the LOCAL_BYOD contract.
    const page=value as ProviderPage;
    return coherent(page)?page:null;
  }catch{return null;}
}
export function parseProviderHealth(value:unknown):unknown|null {
  return typed(value,{schema_version:{tag:'enum',values:['provider-health.v1']},state:{tag:'enum',values:['READ_ONLY']},display_enabled:{tag:'enum',values:[true]},rights_status:{tag:'enum',values:['UNVERIFIED']},acquisition_on_read:{tag:'enum',values:[false]}})?value:null;
}
export function providerPageMatches(page:ProviderPage,code:string|null,date:string|null):boolean {
  return page.requested_as_of===date&&(code===null?page.schema_version==='provider-homepage.v1':page.schema_version==='provider-workspace.v1'&&page.subject.code===code);
}
