import {RELATIONSHIP_GRAPH_COPY,type RelationshipCapability,type RelationshipGraphPresentation} from '../research-dashboard/relationship-graph';
import type {PriceMarketStructure} from '../research-evidence/price-presentation';
import type {ProviderPage,ProviderWorkspace,ProviderFact} from './provider-contract';
export function providerFactValue(f:ProviderFact,locale:'zh'|'en'='en'):string {
  if(!f.available||f.value===null)return '—';
  const v=f.value;
  if(f.unit==='FRACTION_CHANGE_DIFFERENCE')return `${(v*100).toFixed(2)} ${locale==='zh'?'百分点':'pp'}`;
  if(f.unit==='INDEX_POINTS')return `${v.toFixed(2)} ${locale==='zh'?'指数点':'index points'}`;
  if(f.unit==='FRACTION'||f.unit==='FRACTION_OF_RANGE')return `${(v*100).toFixed(2)}%`;
  if(f.unit==='RATIO')return `${v.toFixed(2)}×`;
  return `${v.toFixed(2)} ${f.unit}`;
}
export const providerIndustryLabel=(locale:'zh'|'en')=>RELATIONSHIP_GRAPH_COPY[locale].types.industry;
export const providerSelectedFacts=(dto:ProviderWorkspace,date:string)=>dto.facts_by_date[date]??null;
export const providerRelativeView=(dto:ProviderWorkspace)=>({...dto.relative_plot,identity:JSON.stringify([dto.generation_id,dto.subject.code,dto.requested_as_of,dto.as_of,dto.relative_plot.base_date,dto.relative_plot.comparator,dto.relative_plot.date_basis_version,dto.relative_plot.status.method_version,dto.sources,dto.reference_sources]),factsByDate:dto.facts_by_date});
const capability=(q:string):RelationshipCapability=>q==='REAL'?'AVAILABLE':q==='PARTIAL'?'PARTIAL':q==='PROTOTYPE'?'PROTOTYPE':'NOT_CONNECTED';
export function providerGraphPresentation(dto:Pick<ProviderPage,'graph'|'sources'>):RelationshipGraphPresentation {
  const graph=dto.graph;
  const edges=(graph?.edges??[]).map(e=>({id:`${e.type}:${e.source}:${e.target}`,source:e.source,target:e.target,
    relationship:e.type==='STOCK_RELATIONSHIP'?'stock-relationship' as const:'industry-membership' as const,
    ...(e.type==='STOCK_RELATIONSHIP'?{value:{amount:e.coefficient,metric:'relationship-score' as const,scale:'0–1',unit:'0–1',direction:'undirected' as const}}:{}),
    provenance:{status:capability(e.quality),label:e.type==='STOCK_RELATIONSHIP'?{zh:'已配置股票关联；覆盖率不是置信度',en:'Configured stock relationship; coverage is not confidence'}:{zh:`行业归属 · 请求 ${e.requested_date} · 更新 ${e.source_updated_date}`,en:`Industry membership · requested ${e.requested_date} · updated ${e.source_updated_date}`}}}));
  const synthetic=dto.sources.some(s=>s.source_kind==='SYNTHETIC');
  const state:RelationshipCapability=!edges.length?'NOT_CONNECTED':synthetic?'PROTOTYPE':edges.some(e=>e.provenance.status==='PARTIAL')?'PARTIAL':'AVAILABLE';
  return {initialCenterId:graph?.center_id??'',preserveIsolatedSubject:!!graph&&graph.nodes.length===1&&!edges.length,edges,
    nodes:(graph?.nodes??[]).map(n=>({id:n.id,label:{zh:n.name,en:n.name},
      ...(n.type==='INDUSTRY'?{visualLabel:/^[A-Z][0-9]{1,3}$/.test(n.entity_id)?{zh:n.entity_id,en:n.entity_id}:{zh:providerIndustryLabel('zh'),en:providerIndustryLabel('en')}}:{}),
      type:n.type==='STOCK'?'stock':'industry',prototype:synthetic,capability:state})),prototype:synthetic,capability:state,
    provenance:{status:state,label:{zh:'提供方配置比较集；行业分类不是研究主题、供应链或因果证据。',en:'Provider configured comparison set; industry classification is not research-theme, supply-chain or causal evidence.'}}};
}
export function providerPriceView(dto:ProviderWorkspace):PriceMarketStructure {
  const source=dto.sources.find(s=>s.code===dto.subject.code);
  const daily=dto.metrics.returns[0];
  const points=dto.history.map(p=>({...p,turnover:p.turnover_rate,changePct:p.date===dto.as_of&&daily?.available&&daily.value!==null?daily.value*100:null,sourceRefs:source?[source.id]:[]}));
  const common={rawAudit:[],activityNote:'CNY / SHARES / PERCENT',textAlternative:points.map(p=>`${p.date}: ${p.close}`).join('; ')};
  if(!points.length)return {state:'unavailable',points:[],message:'No observed price records',...common};
  const volumes=points.flatMap(p=>p.volume===null?[]:[p.volume]);
  return {state:'available',points,...common,priceDomain:{low:Math.min(...points.map(p=>p.low)),high:Math.max(...points.map(p=>p.high))},volumeMax:volumes.length?Math.max(...volumes):null};
}
