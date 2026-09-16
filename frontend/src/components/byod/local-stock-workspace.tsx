"use client";

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useEffect,useEffectEvent,useMemo,useRef,useState} from 'react';
import {InteractivePriceActivity} from '@/components/research-dashboard/interactive-price-activity';
import {WorkspaceShell,WorkspaceOpening,WorkspacePrimaryChart,WorkspaceAnalysis} from '@/components/research-workspace/workspace-shell';
import {createLocalRequestOwner,fetchLocalWorkspace} from '@/lib/byod/local-client';
import {financialIdentity,localSubjectUrl,type LocalRoute,type LocalRouteResult} from '@/lib/byod/local-route';
import {localPriceView,resolveLocalInspection} from '@/lib/byod/local-presentation';
import type {LocalWorkspace} from '@/lib/byod/local-contract';
import {selectLocalAnalytics} from '@/lib/byod/local-analytics-presentation';
import {SecondaryIntelligence,SecondaryRelative,LocalStockSummary} from '@/components/research-workspace/secondary-analytics';
import {createWorkspaceEntranceCoordinator} from '@/lib/research-dashboard/workspace-presentation';
import {LocalRelationship} from './local-relationship';
import styles from '@/components/research-workspace/workspace.module.css';
import analytics from '@/components/research-workspace/secondary-analytics.module.css';
import {ThemeAlphaSelect} from '@/components/ui/theme-alpha-select';

export function LocalStockWorkspace({route}:{route:Exclude<LocalRouteResult,{mode:'default'}>}) {
  if(route.mode==='unavailable')return <WorkspaceShell locale={route.locale} navigation={<Link href={`/?lang=${route.locale}`}>{route.locale==='zh'?'返回首页':'Home'}</Link>}><h1>{route.locale==='zh'?'本地数据不可用':'Local data unavailable'}</h1><details className={analytics.scoreExplanation}><summary>{route.locale==='zh'?'数据与方法':'Data & Method'}</summary><p>NOT_CONNECTED</p></details></WorkspaceShell>;
  return <LocalWorkspaceContent route={route}/>;
}

function LocalUnavailablePrice({zh}:{zh:boolean}){
  const paragraph=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{
    const root=paragraph.current?.closest<HTMLElement>('[data-workspace-entrance]');
    if(root)createWorkspaceEntranceCoordinator(root).resolveChartError();
  },[]);
  return <p ref={paragraph} className={analytics.empty}>{zh?'价格历史待接入':'Price history is unavailable'}</p>;
}

function LocalWorkspaceContent({route}:{route:LocalRoute}) {
  const router=useRouter(),zh=route.locale==='zh',identity=financialIdentity(route);
  const [result,setResult]=useState<{key:string;data:LocalWorkspace|null;failed:boolean;unsupported?:boolean}|null>(null);
  const load=useEffectEvent((signal:AbortSignal)=>fetchLocalWorkspace(route,window.location.hostname,signal));
  useEffect(()=>{
    const owner=createLocalRequestOwner(load);
    owner.run().then(r=>{if(r.current)setResult({key:identity,data:r.value,failed:false});}).catch(error=>setResult({key:identity,data:null,failed:true,unsupported:error instanceof Error&&error.message==='UNSUPPORTED_LOCAL_RESPONSE'}));
    return ()=>owner.dispose();
  },[identity]);
  const current=result?.key===identity?result:null;
  const dto=current?.data?.theme.id===route.theme?current.data:null;
  const view=useMemo(()=>dto?localPriceView(dto):null,[dto]);
  const inspection=resolveLocalInspection(dto?.history??[],route.date,route.inspect);
  const selected=dto?selectLocalAnalytics(dto,route.inspect):null;
  const navigate=(url:string)=>router.push(url,{scroll:false});
  const navigation=<nav className={styles.workspaceNavigation} aria-label={zh?'本地研究导航':'Local research navigation'}>
    <Link className={styles.workspaceBack} href={`/?lang=${route.locale}`}>{zh?'返回首页':'Home'}</Link>
    <div className={styles.workspaceNavigationActions}>
      {dto&&<ThemeAlphaSelect label={zh?'研究主体':'Subject'} value={route.code} onValueChange={code=>navigate(localSubjectUrl(route,code))} options={dto.known_symbols.map(s=>({value:s.code,label:`${s.name} · ${s.code}`}))}/>}
      <div className={styles.workspaceLocaleControl}>{(['zh','en'] as const).map(locale=><Link key={locale} prefetch={false} className={styles.workspaceLocaleButton} aria-current={route.locale===locale?'true':undefined} href={localSubjectUrl(route,route.code,{locale})} scroll={false}>{locale==='zh'?'中文':'EN'}</Link>)}</div>
    </div>
  </nav>;
  return <WorkspaceShell navigation={navigation} locale={route.locale}>
    <div className="experience-page mx-auto min-h-screen max-w-[1540px] pb-16 pt-20 sm:pt-24" data-byod-workspace data-byod-status={dto?'available':current?'unavailable':'loading'} data-byod-revision={dto?.revision??''}>
      {!dto||!selected?<><h1>{current?(zh?'本地数据不可用':'Local data unavailable'):(zh?'载入本地数据':'Loading local data')}</h1>{current&&<details className={analytics.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary><p>{current.unsupported?(zh?'不支持此本地响应版本':'Unsupported local response version'):'NOT_CONNECTED'}</p></details>}</>:<>
        <WorkspaceOpening locale={route.locale}>
          <WorkspacePrimaryChart locale={route.locale}>
            <h1>{dto.subject.name} <small>{dto.subject.code}</small></h1>
            <p className={analytics.note}>{zh?'本地数据截至':'Local data as of'} {dto.as_of}</p>
            {!dto.snapshot.available&&<p className={analytics.note}>{zh?'无当日价格观测；历史记录保持实际日期。':'No selected-date observation; history retains actual dates.'}</p>}
            {inspection.invalidInspect&&<p role="status" className={analytics.pending}>{zh?'检查日期无对应记录；显示可用记录，不修改原链接。':'Inspection date has no record; displaying an available observation without changing the link.'}</p>}
            <LocalStockSummary dto={dto} facts={selected.facts} requestedDate={route.inspect??selected.facts.date} invalidInspect={selected.invalidInspect} locale={route.locale}/>
            {view?.state==='available'&&inspection.date?<InteractivePriceActivity view={view} selectedDate={inspection.date} locale={route.locale}
              onPinDate={date=>navigate(localSubjectUrl(route,route.code,{inspect:date}))}
              onReturnLatest={route.inspect!==null?()=>navigate(localSubjectUrl(route,route.code,{inspect:null})):undefined}/>:<LocalUnavailablePrice zh={zh}/>}
            <details className={analytics.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary><p className={analytics.note}>{dto.source.source_name} · {dto.source.source_kind} · {dto.snapshot.quality} · {dto.as_of} · {view?.state==='available'?'available':'NOT_CONNECTED'}</p></details>
          </WorkspacePrimaryChart>
          <WorkspaceAnalysis locale={route.locale} inspectionMode={selected.pinned?'HISTORICAL_INSPECTION':'CURRENT_SNAPSHOT'} inspectionDate={selected.facts.date}>
            <SecondaryIntelligence mode="LOCAL" facts={selected.facts} source={selected.source} theme={dto.theme} locale={route.locale}/>
          </WorkspaceAnalysis>
        </WorkspaceOpening>
        <SecondaryRelative mode="LOCAL" dto={dto} locale={route.locale}/>
        <LocalRelationship dto={dto} route={route}/>
      </>}
    </div>
  </WorkspaceShell>;
}
