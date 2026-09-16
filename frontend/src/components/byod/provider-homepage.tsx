'use client';
import {useCallback,useEffect,useMemo,useRef,useState,useTransition} from 'react';
import {ProviderFactorDock} from './provider-factor-dock';
import {useRouter} from 'next/navigation';
import {buildGraphStockDestinations} from '../homepage-jawad/relationship-graph-activation';
import {JawadHomepage} from '@/components/homepage-jawad/jawad-homepage';
import {ThemeContextStage} from '@/components/homepage-jawad/theme-context-stage';
import {useThemeContext} from '@/lib/theme-context/client';
import {OpportunityPulseView} from '@/components/homepage-jawad/opportunity-pulse';
import {ConfiguredResearchSearch} from '@/components/research-dashboard/configured-research-search';
import {useHomepageFocus} from '@/components/research-dashboard/research-system-client';
import {useProviderPage} from '@/lib/byod/provider-request';
import {providerHomeView} from '@/lib/byod/provider-home-presentation';
import {providerGraphPresentation} from '@/lib/byod/provider-presentation';
import type {ProviderRoute,ProviderUnavailable} from '@/lib/byod/provider-route';
import {getHomepageCopy,resolveHomepageContext} from '@/lib/research-dashboard/homepage';
import {getProviderGraphHistory} from '@/lib/byod/provider-graph-history';
import {useThemeRegistry} from '@/lib/byod/theme-view-client';
import {projectThemeView,selectTheme,themeGraphScope} from '@/lib/byod/theme-view';
import {providerThemeUrl} from '@/lib/byod/provider-route';
export function ProviderHomepage({route}:{route:ProviderRoute|ProviderUnavailable}){
  if(route.mode==='unavailable')return <h1>{route.locale==='zh'?'数据不可用':'Data unavailable'} · NOT_CONNECTED</h1>;
  return <ProviderHomeContent route={route}/>;
}
function ProviderHomeContent({route}:{route:ProviderRoute}){
  const contextTheme=route.theme??resolveHomepageContext({}).theme;
  const context=useThemeContext(contextTheme,route.date);
  const registry=useThemeRegistry(route.date);
  const router=useRouter();
  const [isNavigating,startNavigation]=useTransition();
  const navigationToken=useRef<string|null>(null);
  useEffect(()=>{if(!isNavigating)getProviderGraphHistory()?.settled(navigationToken.current);},[isNavigating]);
  const current=useProviderPage(route),dto=current?.data?.schema_version==='provider-homepage.v1'?current.data:null;
  const focusState=useMemo(()=>({kind:dto?'data' as const:current?'error' as const:'loading' as const,canRetry:false}),[dto,current]);
  const selection=selectTheme(registry?.data,contextTheme,dto?.generation_id??0,dto?.as_of??'');
  const entry=selection.entry;
  const projection=useMemo(()=>dto?projectThemeView(dto,entry):null,[dto,entry]);
  const view=useMemo(()=>dto?providerHomeView(dto,route):null,[dto,route]);
  const graph=useMemo(()=>dto&&projection?providerGraphPresentation({sources:dto.sources,graph:projection.graph}):undefined,[dto,projection]);
  const [edgeSelection,setEdgeSelection]=useState<{theme:string;id:string|null}|null>(null);
  const edgeId=edgeSelection?.theme===contextTheme&&graph?.edges.some(e=>e.id===edgeSelection.id)?edgeSelection.id:null;
  const setEdgeId=useCallback((id:string|null)=>setEdgeSelection({theme:contextTheme,id}),[contextTheme]);
  const destinations=useMemo(()=>{const all=dto?buildGraphStockDestinations(dto,route):new Map<string,string>(),visible=new Set(graph?.nodes.map(n=>n.id));return new Map([...all].filter(([id])=>visible.has(id)));},[dto,route,graph]);
  const restoreContext=useMemo(()=>getProviderGraphHistory()?.restore(route,destinations)??null,[route,destinations]);
  const stage1Destinations=useMemo(()=>new Map(view?.items.slice(0,5).map(item=>[item.code,item.href])??[]),[view]);
  const getStage1Return=useCallback(()=>getProviderGraphHistory()?.restoreStage1(route,stage1Destinations)??null,[route,stage1Destinations]);
  useHomepageFocus({theme:route.theme??'',date:route.date??undefined,locale:route.locale,state:focusState,retry:()=>{},getStage1Return});
  const openStage1=useCallback((href:string,code:string)=>{
    navigationToken.current=getProviderGraphHistory()?.begin(route,href,code,stage1Destinations,'stage1')??null;
    startNavigation(()=>router.push(href));
  },[route,stage1Destinations,router]);
  const navigation=useMemo(()=>dto?{destinations,pending:isNavigating,open:(href:string,nodeId:string)=>{
    navigationToken.current=getProviderGraphHistory()?.begin(route,href,nodeId,destinations)??null;
    startNavigation(()=>router.push(href));
  }}:undefined,[dto,destinations,route,router,isNavigating]);
  const zh=route.locale==='zh';
  const copy=getHomepageCopy(route.locale);
  const counts=themeGraphScope(dto?.graph??null,projection?.graph??null);
  const emptyGraphMessage=projection?.stocks.some(stock=>stock.available)?(zh?'当前关系视图暂无连接；仍可通过搜索浏览该主题股票。':'No connections in this theme view; its stocks remain browseable through search.'):(zh?'当前主题暂无可浏览股票或关系连接。':'No browseable stocks or connections in this theme view.');
  const membershipMessage=selection.kind==='loading'?(zh?'正在读取所选主题股票…':'Loading selected theme stocks…'):selection.kind==='invalid'?(zh?'所选主题未配置。':'Selected theme is not configured.'):(zh?'所选主题股票暂时不可用。':'Selected theme stocks are temporarily unavailable.');
  return <JawadHomepage locale={route.locale} brand={copy.product.name} systemLabel={copy.product.systemLabel} proposition={copy.product.proposition}
    requestKind={dto?'data':current?'error':'loading'} requestPanel={dto?null:<p id={current?'request-error-heading':undefined} tabIndex={-1}>{current?'NOT_CONNECTED':zh?'载入数据…':'Loading data…'}</p>}
    sectionLabels={copy.sections}
    provider={dto&&view?{
      search:<ConfiguredResearchSearch key={`${dto.generation_id}:${dto.as_of}:${route.locale}:${route.date}`} locale={route.locale} date={dto.as_of} providedCatalog={view.catalog}/>,
      pulse:<OpportunityPulseView locale={route.locale} state={{kind:'settled',items:view.items}} onNavigate={openStage1}/>,
      signal:<ThemeContextStage state={context} locale={route.locale} selection={{theme:contextTheme,name:entry?.name??contextTheme,entries:registry?.data?.entries??[],viewStatus:selection.kind,loading:registry===null,availableCount:selection.kind==='ready'?projection?.stocks.filter(s=>s.available).length??0:null,onChange:theme=>{if(registry?.data?.entries.some(e=>e.id===theme))startNavigation(()=>router.push(providerThemeUrl(route,theme),{scroll:false}));}}}/>,graph:graph!,navigation,restoreContext,onInteractionChange:setEdgeId,
      factorDock:disclaimer=>selection.kind!=='ready'?<p role={selection.kind==='loading'?'status':'alert'}>{contextTheme} · {membershipMessage}</p>:!projection?.graph?.edges.length?<p role="status">{entry?.name??contextTheme} · {emptyGraphMessage}</p>:<ProviderFactorDock dto={dto} route={route} edgeId={edgeId} capability={graph!.capability} disclaimer={<>{disclaimer}<span>{entry?.name??contextTheme} · {zh?`当前视图 ${counts.currentStocks} 个股票节点 / ${counts.currentEdges} 条连接；因子卡显示范围指上游原图 ${counts.upstreamDisplayedNeighbours}/${counts.upstreamConsidered} 个比较对象，非当前视图。`:`Current view: ${counts.currentStocks} stock nodes / ${counts.currentEdges} connections; factor-card display range refers to the upstream ${counts.upstreamDisplayedNeighbours}/${counts.upstreamConsidered} comparison objects, not this view.`}</span></>} compact/>,
    }:null}/>;
}
