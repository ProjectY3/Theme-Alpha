import {ensure,fields,integer,list,object,text,theme,day} from '../theme-context/contract';
import type {ProviderHomepage} from './provider-contract';
export type ThemeEntry=Readonly<{id:string;name:string;configuredCount:number;codes:readonly string[];scope:'CURRENT_CONFIGURATION'}>;
export type ThemeRegistryView=Readonly<{version:'theme-registry-view.v1';generation:number;asOf:string;entries:readonly ThemeEntry[]}>;
export function selectTheme(registry:ThemeRegistryView|null|undefined,id:string,generation:number,asOf:string):{kind:'loading'|'error'|'generation-mismatch'|'invalid'|'ready';entry:ThemeEntry|null}{
  if(registry===undefined)return{kind:'loading',entry:null};
  if(registry===null)return{kind:'error',entry:null};
  if(registry.generation!==generation||registry.asOf!==asOf)return{kind:'generation-mismatch',entry:null};
  const entry=registry.entries.find(e=>e.id===id)??null;return{kind:entry?'ready':'invalid',entry};
}
export function themeGraphScope(original:ProviderHomepage['graph'],view:ProviderHomepage['graph']){
  return{currentStocks:view?.nodes.filter(n=>n.type==='STOCK').length??0,currentEdges:view?.edges.length??0,upstreamDisplayedNeighbours:original?.displayed_count??0,upstreamConsidered:original?.considered_count??0};
}
const code=(v:unknown)=>{ensure(typeof v==='string'&&/^\d{6}$/.test(v));return v;};
/** Only server-side callers supply complete configuration; output is browseable intersection only. */
export function registryView(rows:readonly {id:string;value:unknown}[],browseable:readonly string[]):ThemeEntry[]{
  ensure(rows.length===4);const allowed=new Set(browseable.map(code)),ids=new Set<string>();
  return rows.map(({id,value})=>{theme(id);ensure(!ids.has(id));ids.add(id);const r=object(value);ensure(r.theme_name===id);const name=text(r.display_name,120),members=list(r.stocks,1000).map(v=>code(object(v).code));ensure(new Set(members).size===members.length);
    return{id,name,configuredCount:members.length,codes:members.filter(c=>allowed.has(c)),scope:'CURRENT_CONFIGURATION'};});
}
export function parseThemeRegistry(value:unknown):ThemeRegistryView{
  const r=fields(value,['version','generation','asOf','entries']);ensure(r.version==='theme-registry-view.v1');const seen=new Set<string>();
  const entries=list(r.entries,4,4).map(v=>{const e=fields(v,['id','name','configuredCount','codes','scope']),id=theme(e.id);ensure(!seen.has(id));seen.add(id);ensure(e.scope==='CURRENT_CONFIGURATION');const codes=list(e.codes,1000).map(code),count=integer(e.configuredCount,0,1000);ensure(new Set(codes).size===codes.length&&codes.length<=count);return{id,name:text(e.name,120),configuredCount:count,codes,scope:'CURRENT_CONFIGURATION' as const};});
  return{version:'theme-registry-view.v1',generation:integer(r.generation,1),asOf:day(r.asOf),entries};
}
export type ThemeProjection=Pick<ProviderHomepage,'stocks'|'graph'|'factor_details'>;
/** A separate view, never a replacement financial DTO. No recentering or new edges. */
export function projectThemeView(dto:ThemeProjection,entry:ThemeEntry|null):ThemeProjection{
  const codes=new Set(entry?.codes??[]),stocks=dto.stocks.filter(s=>codes.has(s.code)),original=dto.graph;
  const stockNodes=original?.nodes.filter(n=>n.type==='STOCK'&&codes.has(n.entity_id))??[];
  if(!original||!stockNodes.some(n=>n.id===original.center_id))return{stocks,graph:null,factor_details:[]};
  const ids=new Set(stockNodes.map(n=>n.id)),industryIds=new Set(original.nodes.filter(n=>n.type==='INDUSTRY').map(n=>n.id));
  const edges=original.edges.filter(e=>e.type==='STOCK_RELATIONSHIP'?ids.has(e.source)&&ids.has(e.target):ids.has(e.source)&&industryIds.has(e.target));
  const usedIndustry=new Set(edges.filter(e=>e.type==='INDUSTRY_MEMBERSHIP').map(e=>e.target));
  const nodes=original.nodes.filter(n=>ids.has(n.id)||usedIndustry.has(n.id));
  const detailIds=new Set(edges.flatMap(e=>e.type==='STOCK_RELATIONSHIP'?[e.detail_id]:[]));
  return{stocks,graph:{...original,nodes,edges},factor_details:dto.factor_details.filter(d=>detailIds.has(d.id))};
}
