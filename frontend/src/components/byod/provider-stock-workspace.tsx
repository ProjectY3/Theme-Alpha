'use client';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useMemo,useRef,useTransition} from 'react';
import {InteractivePriceActivity} from '@/components/research-dashboard/interactive-price-activity';
import {WorkspaceShell,WorkspaceOpening,WorkspacePrimaryChart,WorkspaceAnalysis} from '@/components/research-workspace/workspace-shell';
import {SecondaryIntelligence,SecondaryRelative,ProviderStockSummary} from '@/components/research-workspace/secondary-analytics';
import {providerSubjectUrl,providerIdentity,type ProviderRoute,type ProviderUnavailable} from '@/lib/byod/provider-route';
import {providerPriceView,providerSelectedFacts} from '@/lib/byod/provider-presentation';
import {resolveLocalInspection} from '@/lib/byod/local-presentation';
import {useProviderPage} from '@/lib/byod/provider-request';
import {ProviderRelationship} from './local-relationship';
import {getProviderGraphHistory,isPlainGraphReturn} from '@/lib/byod/provider-graph-history';
import styles from '@/components/research-workspace/workspace.module.css';
import analytics from '@/components/research-workspace/secondary-analytics.module.css';
import {ThemeAlphaSelect} from '@/components/ui/theme-alpha-select';

export function ProviderStockWorkspace({route}:{route:ProviderRoute|ProviderUnavailable}){
  if(route.mode==='unavailable')return <WorkspaceShell locale={route.locale} navigation={<Link href={`/?lang=${route.locale}`}>{route.locale==='zh'?'返回首页':'Home'}</Link>}><h1>{route.locale==='zh'?'数据不可用':'Data unavailable'}</h1><details className={analytics.scoreExplanation}><summary>{route.locale==='zh'?'数据与方法':'Data & Method'}</summary><p>NOT_CONNECTED</p></details></WorkspaceShell>;
  return <ProviderStockContent route={route}/>;
}
function ProviderStockContent({route}:{route:ProviderRoute}){
  const router=useRouter(),zh=route.locale==='zh',current=useProviderPage(route);
  const [isNavigating,startNavigation]=useTransition();
  const navigationToken=useRef<string|null>(null);
  useEffect(()=>{getProviderGraphHistory()?.arrive(route);},[route]);
  useEffect(()=>{if(!isNavigating)getProviderGraphHistory()?.settled(navigationToken.current);},[isNavigating]);
  const dto=current?.data?.schema_version==='provider-workspace.v1'?current.data:null;
  const view=useMemo(()=>dto?providerPriceView(dto):null,[dto]);
  const inspection=resolveLocalInspection(dto?.history??[],dto?.as_of??route.date??'',route.inspect);
  // Chart fallback is visual only: an explicit inspection still owns its facts date.
  const factDate=route.inspect??dto?.requested_facts_date??route.date??'';
  const facts=dto&&factDate?providerSelectedFacts(dto,factDate):null;
  const navigate=(url:string)=>{
    navigationToken.current=getProviderGraphHistory()?.continueDetail(route,url)??null;
    startNavigation(()=>router.push(url,{scroll:false}));
  };
  const navigation=<nav className={styles.workspaceNavigation} aria-label={zh?'研究导航':'Research navigation'}>
    <Link className={styles.workspaceBack} href={providerSubjectUrl(route,null)} onClick={event=>{
      if(isPlainGraphReturn(event)&&getProviderGraphHistory()?.returnToOrigin(route))event.preventDefault();
    }}>{zh?'返回首页':'Home'}</Link>
    <div className={styles.workspaceNavigationActions}>
      {dto&&<ThemeAlphaSelect label={zh?'研究主体':'Subject'} value={route.code??''} onValueChange={code=>navigate(providerSubjectUrl(route,code))} options={dto.known_symbols.map(s=>({value:s.code,label:`${s.name} · ${s.code}`}))}/>}
      <div className={styles.workspaceLocaleControl}>{(['zh','en'] as const).map(locale=><Link key={locale} prefetch={false} className={styles.workspaceLocaleButton} aria-current={route.locale===locale?'true':undefined} href={providerSubjectUrl(route,route.code,{locale})} scroll={false}>{locale==='zh'?'中文':'EN'}</Link>)}</div>
    </div>
  </nav>;
  return <WorkspaceShell navigation={navigation} locale={route.locale}>
    <div className="experience-page mx-auto min-h-screen max-w-[1540px] pb-16 pt-20 sm:pt-24" data-provider-workspace data-provider-status={dto?'available':current?'unavailable':'loading'} data-provider-generation={dto?.generation_id??''}>
      {!dto?<><h1>{current?(zh?'数据暂时不可用':'Data temporarily unavailable'):(zh?'载入数据':'Loading data')}</h1>{current&&<details className={analytics.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary><p>NOT_CONNECTED</p></details>}</>:<>
        <WorkspaceOpening locale={route.locale}>
          <WorkspacePrimaryChart locale={route.locale}>
            <h1>{dto.subject.name} <small>{dto.subject.code}</small></h1>
            <p className={analytics.note}>{zh?'行情数据截至':'Market data as of'} {dto.subject_data_cutoff} · {zh?'指标快照日期':'Metric snapshot date'} {dto.as_of}</p>
            {!dto.snapshot.available&&<p className={analytics.note}>{zh?'无当日价格观测；历史保持实际日期。':'No selected-date price observation; history retains its actual dates.'}</p>}
            {dto.freshness.stale&&<p role="status" className={analytics.pending}>{zh?'旧快照':'Stale snapshot'}{dto.freshness.update_failed?(zh?' · 更新失败':' · update failed'):''}</p>}
            {inspection.invalidInspect&&<p role="status" className={analytics.pending}>{zh?'检查日期无对应记录；显示可用记录，不修改原链接。':'Inspection date has no record; displaying an available observation without changing the link.'}</p>}
            <ProviderStockSummary dto={dto} facts={facts} requestedDate={factDate} locale={route.locale}/>
            {view?.state==='available'&&inspection.date?<InteractivePriceActivity view={view} selectedDate={inspection.date} locale={route.locale} onPinDate={date=>navigate(providerSubjectUrl(route,route.code,{inspect:date}))} onReturnLatest={route.inspect!==null?()=>navigate(providerSubjectUrl(route,route.code,{inspect:null})):undefined}/>:<p className={analytics.empty}>{zh?'价格历史暂不可用。':'Price history is unavailable.'}</p>}
            <details className={analytics.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary><p className={analytics.note}>{dto.schema_version} · {dto.snapshot.quality} · {dto.rights.rights_status} · {dto.subject_data_cutoff} · {dto.as_of} · {view?.state==='available'?'available':'NOT_CONNECTED'}</p></details>
          </WorkspacePrimaryChart>
          <WorkspaceAnalysis locale={route.locale} inspectionMode={route.inspect!==null?'HISTORICAL_INSPECTION':'CURRENT_SNAPSHOT'} inspectionDate={factDate??''}>
            <SecondaryIntelligence mode="PROVIDER" dto={dto} facts={facts} requestedDate={factDate??''} locale={route.locale}/>
          </WorkspaceAnalysis>
        </WorkspaceOpening>
        <SecondaryRelative key={providerIdentity(route)} mode="PROVIDER" dto={dto} locale={route.locale}/>
        <ProviderRelationship key={`${dto.generation_id}:${dto.subject.code}:${dto.as_of}`} dto={dto} route={route}/>
      </>}
    </div>
  </WorkspaceShell>;
}
