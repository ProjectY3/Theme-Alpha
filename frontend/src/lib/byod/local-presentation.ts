import type {PriceMarketStructure} from '../research-evidence/price-presentation';
import type {RelationshipCapability,RelationshipGraphPresentation} from '../research-dashboard/relationship-graph';
import type {LocalWorkspace,LocalEdge,LocalFactorDetail} from './local-contract';
export function resolveLocalInspection(points:readonly {date:string}[],date:string,inspect:string|null){
  const pinned=inspect!==null&&points.some(p=>p.date===inspect);
  return {date:pinned?inspect!:points.some(p=>p.date===date)?date:points.at(-1)?.date??null,invalidInspect:inspect!==null&&!pinned,pinned};
}
export function localPriceView(dto:LocalWorkspace):PriceMarketStructure {
  const points=dto.history.map(p=>({...p,turnover:p.turnover_rate,changePct:null,sourceRefs:[dto.source.source_name]}));
  const common={rawAudit:[],activityNote:'CNY / SHARES / PERCENT',textAlternative:points.map(p=>`${p.date}: ${p.close}`).join('; ')};
  if(!points.length)return {state:'unavailable',points:[],message:'No observed price records',...common};
  const volumes=points.flatMap(p=>p.volume===null?[]:[p.volume]);
  return {state:'available',points,...common,priceDomain:{low:Math.min(...points.map(p=>p.low)),high:Math.max(...points.map(p=>p.high))},volumeMax:volumes.length?Math.max(...volumes):null};
}
export const localEdgeId=(edge:LocalEdge)=>`${edge.type}:${edge.source}:${edge.target}`;
const capability=(quality:string):RelationshipCapability=>quality==='REAL'?'AVAILABLE':quality as RelationshipCapability;
function combined(states:readonly RelationshipCapability[]):RelationshipCapability {
  return states.includes('PROTOTYPE')?'PROTOTYPE':states.includes('PARTIAL')?'PARTIAL':states.includes('AVAILABLE')?'AVAILABLE':'NOT_CONNECTED';
}
export function localGraphPresentation(dto:LocalWorkspace):RelationshipGraphPresentation {
  const edges=dto.graph.edges.map(e=>({id:localEdgeId(e),source:e.source,target:e.target,
    relationship:e.type==='STOCK_RELATIONSHIP'?'stock-relationship' as const:'research-membership' as const,
    ...(e.type==='STOCK_RELATIONSHIP'?{value:{amount:e.coefficient,metric:'relationship-score' as const,scale:'0–1',unit:'0–1',direction:'undirected' as const}}:{}),
    provenance:{status:capability(e.quality),label:{zh:e.type==='STOCK_RELATIONSHIP'?'本地关联分':'有来源的研究主题归属',en:e.type==='STOCK_RELATIONSHIP'?'Local relationship score':'Sourced research membership'}}}));
  const graphState=combined(edges.map(e=>e.provenance.status));
  const state=edges.length&&dto.source.source_kind==='SYNTHETIC'?'PROTOTYPE':graphState;
  const subject=dto.graph.nodes[0];
  const preserveIsolatedSubject=state==='NOT_CONNECTED'&&edges.length===0&&dto.graph.nodes.length===1&&subject.type==='STOCK'&&subject.id===dto.graph.center_id&&subject.entity_id===dto.subject.code;
  return {initialCenterId:dto.graph.center_id,edges,capability:state,prototype:state==='PROTOTYPE',preserveIsolatedSubject,
    nodes:dto.graph.nodes.map(n=>{const incident=edges.filter(e=>e.source===n.id||e.target===n.id);const quality=combined(incident.map(e=>e.provenance.status));return {id:n.id,label:{zh:n.name,en:n.name},type:n.type==='STOCK'?'stock':'theme',capability:quality,prototype:quality==='PROTOTYPE'};}),
    provenance:{status:state,label:{zh:'本地配置比较集；来源声明不等于授权或因果验证。',en:'Local configured comparison set; source declaration is not license or causal verification.'}}};
}

/** Text-only projection of supplied facts; no financial calculation. */
export function localFactorDisclosure(detail:LocalFactorDetail,locale:'zh'|'en') {
  const zh=locale==='zh',missing=zh?'待接入':'NOT_CONNECTED';
  const names={A:zh?'研究主题归属':'Research-theme membership',B:zh?'价格联动':'Price co-movement',C:zh?'成交额活跃联动':'Amount-activity co-movement',D:zh?'业务 / 产业链':'Business / supply chain'};
  const value=(n:number|null)=>n===null?missing:String(n);
  return detail.contributions.map(c=>{const f=detail.factors[c.name];return {
    id:c.name,name:`${c.name} · ${names[c.name]} · ${c.budget}%`,
    value:`${zh?'因子值':'Factor value'}: ${value(f.value)}`,
    raw:`${zh?'原始加权贡献':'Raw weighted contribution'}: ${value(c.raw)}`,
    normalized:`${zh?'归一贡献':'Normalized contribution'}: ${value(c.normalized)}`,
    correlation:c.name==='B'||c.name==='C'?`${zh?'原始 r':'Raw r'}: ${value(f.correlation)}`:null,
    method:`${zh?'方法':'Method'}: ${f.method_version}`,
    window:`${f.quality} · ${f.sample_count}/${f.target_count} · ${f.start_date??'—'} — ${f.end_date??'—'}`,
    reasons:f.reasons.join(', '),
  };});
}
