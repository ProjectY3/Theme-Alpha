"use client";

import Link from 'next/link';
import {useMemo, useState} from 'react';
import {RelationshipGraph} from '@/components/homepage-jawad/relationship-graph';
import {localEdgeId, localGraphPresentation,localFactorDisclosure} from '@/lib/byod/local-presentation';
import {localSubjectUrl, type LocalRoute} from '@/lib/byod/local-route';
import type {LocalWorkspace} from '@/lib/byod/local-contract';
import {localPairInterpretation} from '@/lib/byod/local-interpretation';
import {interpretRelationship} from '@/lib/byod/metric-interpretation';
import styles from '@/components/research-workspace/secondary-analytics.module.css';
import type {ProviderWorkspace} from '@/lib/byod/provider-contract';
import {providerGraphPresentation} from '@/lib/byod/provider-presentation';
import type {ProviderRoute} from '@/lib/byod/provider-route';
import {ProviderFactorDock} from './provider-factor-dock';

export function LocalRelationshipPrimary({dto,edge,detail,locale}:{dto:LocalWorkspace;edge:LocalWorkspace['graph']['edges'][number]|undefined;detail:LocalWorkspace['factor_details'][number]|undefined;locale:'zh'|'en'}){
 const zh=locale==='zh',label=(id:string)=>dto.graph.nodes.find(n=>n.id===id)?.name??id;
 const qualified=!!edge&&edge.type==='STOCK_RELATIONSHIP'&&!!detail&&detail.as_of===dto.as_of&&edge.coefficient===detail.normalized_score&&['REAL','PARTIAL'].includes(edge.quality)&&[edge.source,edge.target].includes(`stock:${detail.stock_a}`)&&[edge.source,edge.target].includes(`stock:${detail.stock_b}`);
 const reading=detail?interpretRelationship({value:detail.normalized_score,unit:'NORMALIZED_SCORE',qualified,quality:detail.quality,coveragePercent:detail.coverage_percent,pair:{a:detail.stock_a,b:detail.stock_b},asOf:detail.as_of},locale):null;
 const usable=(k:'A'|'B'|'C')=>!!reading?.eligible&&!!detail&&detail.sources.length>0&&detail.sources.every(s=>s.source_kind==='LOCAL_BYOD')&&detail.factors[k].available&&['REAL','PARTIAL'].includes(detail.factors[k].quality)&&Number.isFinite(detail.factors[k].value)&&detail.factors[k].value!==null&&!!detail.factors[k].end_date&&detail.factors[k].end_date!<=dto.as_of;
 const reasons=(['A','B','C'] as const).filter(usable).map(k=>k==='A'?(detail!.factors.A.value===1?(zh?'共享已提供的研究主题归属':'Shares supplied research-theme membership'):(zh?'研究主题归属不完全重合':'Supplied research-theme memberships do not fully overlap')):detail!.factors[k].value===0?(zh?'该因子未提供正向贡献':'This factor adds no positive contribution'):k==='B'?(zh?'价格数据提供关联依据':'Price data provides association evidence'):(zh?'成交额数据提供关联依据':'Amount data provides association evidence'));
 const names={A:zh?'研究主题归属':'Research-theme membership',B:zh?'价格关联':'Price association',C:zh?'成交活跃度关联':'Amount-activity association'};
 return <><h3>{edge?`${label(edge.source)} ↔ ${label(edge.target)}`:zh?'查看关系':'Inspect a connection'}</h3><p className={styles.note}>{zh?'本地关系数据截至':'Local relationship data as of'} {dto.as_of}</p>{reading?<><p className={styles.factorTotal}>{reading.eligible?reading.display:'—'}</p><p data-relationship-interpretation className="text-sm leading-relaxed"><strong data-relationship-state>{reading.label}</strong> · {reading.eligible?(reasons.join('；')||(zh?'因子依据暂不完整。':'Factor evidence is incomplete.')):''}</p>{(['A','B','C'] as const).filter(k=>!usable(k)).map(k=><p key={k} className={styles.note}>{names[k]}{zh?'暂无可用依据。':' evidence is unavailable.'}</p>)}<p className={styles.note}>{zh?'业务 / 产业链暂无可用依据；缺失因子不按零分处理，关联不代表因果。':'Business / supply-chain evidence is unavailable; missing factors are not zero and association is not causation.'}</p></>:<p className={styles.note}>{edge?.type==='RESEARCH_MEMBERSHIP'?(zh?'研究主题归属，不是数值关联分。':'Research membership, not a numerical relationship score.'):(zh?'选择相邻节点；没有可用因子记录时不判断关系强弱。':'Select an adjacent node; no strength is inferred without usable factor records.')}</p>}</>;
}

export function ProviderRelationship({dto,route}:{dto:ProviderWorkspace;route:ProviderRoute}){
  const presentation=useMemo(()=>providerGraphPresentation(dto),[dto]);
  const [edgeId,setEdgeId]=useState<string|null>(null);
  const zh=route.locale==='zh';
  return <div className={styles.relationshipLayout} data-provider-graph data-research-date={dto.as_of}>
    <div className={styles.graphWrap}><RelationshipGraph locale={route.locale} presentation={presentation} embedding={{id:'provider-relationship-graph',title:zh?'关联图谱':'Relationship graph',question:`${dto.as_of} · ${zh?'已有数据中的股票关系':'Stock relationships in the available data'}`}} onInteractionChange={setEdgeId}/></div>
    <ProviderFactorDock dto={dto} route={route} edgeId={edgeId} capability={presentation.capability}/>
  </div>;
}

export function LocalRelationship({dto, route}:{dto:LocalWorkspace;route:LocalRoute}) {
  const presentation=useMemo(()=>localGraphPresentation(dto),[dto]);
  const [edgeId,setEdgeId]=useState<string|null>(null);
  const edge=dto.graph.edges.find(e=>localEdgeId(e)===edgeId);
  const detail=edge?.type==='STOCK_RELATIONSHIP'?dto.factor_details.find(d=>d.id===edge.detail_id):undefined;
  const zh=route.locale==='zh';
  const label=(id:string)=>dto.graph.nodes.find(n=>n.id===id)?.name??id;
  const subjects=edge?[edge.source,edge.target].flatMap(id=>{
    const node=dto.graph.nodes.find(n=>n.id===id);
    return node?.type==='STOCK'&&node.entity_id!==route.code?[node]:[];
  }):[];
  return <div className={styles.relationshipLayout} data-byod-graph data-research-date={dto.as_of}>
    <div className={styles.graphWrap}><RelationshipGraph locale={route.locale} presentation={presentation}
      embedding={{id:'local-relationship-graph',title:zh?'本地关联图谱':'Local relationship graph',question:`${dto.as_of} · ${zh?'本地配置比较集':'Local configured comparison set'}`}}
      onInteractionChange={setEdgeId}/></div>
    <aside className={styles.factorDock} data-factor-dock data-factor-edge={edgeId??''} data-data-state={edge?.quality??presentation.capability}>
      <LocalRelationshipPrimary dto={dto} edge={edge} detail={detail} locale={route.locale}/>
      <details className={`${styles.scoreExplanation} ${styles.factorDisclosure}`}><summary>{zh?'查看因子与来源':'View factors and sources'} <span className={styles.closedArrow}>↓</span><span className={styles.openArrow}>↑</span></summary>
      <section><h4>{zh?'研究主题归属':'Research-theme membership'}</h4><p className={styles.note}>{zh?'比较两只股票已提供的研究主题归属。':'Compares the two stocks’ supplied research-theme memberships.'}</p></section>
      <section><h4>{zh?'价格关联':'Price association'}</h4><p className={styles.note}>{zh?'近期价格变化的关联程度。':'Association between recent price changes.'}</p></section>
      <section><h4>{zh?'成交活跃度关联':'Amount-activity association'}</h4><p className={styles.note}>{zh?'成交活跃度变化的关联程度。':'Association between changes in trading activity.'}</p></section>
      <section><h4>{zh?'业务 / 产业链':'Business / supply-chain'}</h4><p className={styles.note}>{zh?'暂无可靠数据。':'No reliable data available.'}</p></section>
      <p className={styles.note}>{zh?'数据覆盖':'Data coverage'} {detail?.coverage_percent??'—'}%</p>
      <p className={styles.note}>{zh?'关联强度描述当前联动，不代表因果关系。':'Relationship strength describes current co-movement, not causation.'}</p>
      <details className={styles.scoreExplanation}><summary>{zh?'数据与方法':'Data & Method'}</summary>
      <p className={styles.eyebrow}>{edge?.quality??presentation.capability}</p>
      <h3>{edge?`${label(edge.source)} ↔ ${label(edge.target)}`:zh?'查看关系':'Inspect a connection'}</h3>
      <p className={styles.note}>{dto.as_of} · {zh?'图谱日期独立于图表检查日期。':'Graph date is independent of chart inspection.'}</p>
      {!edge&&<p className={styles.note}>{dto.graph.edges.length?(zh?'悬停或聚焦相邻节点以查看实际来源与因子。':'Hover or focus an adjacent node to inspect its source and factors.'):(zh?'当前比较集无可展示连接 · 待接入':'No displayable connections in this comparison set · NOT_CONNECTED')}</p>}
      {edge?.type==='RESEARCH_MEMBERSHIP'&&<>
        <p className={styles.note}>{zh?'研究主题归属，不是数值关联分。':'Research membership, not a numerical relationship score.'}</p>
        <p className={styles.note}>{edge.source_provenance.source_name} · {edge.source_provenance.source_kind}</p>
        <p className={styles.note}>{edge.provenance.membership_basis} · {edge.provenance.source_date}</p>
        <p className={styles.note} data-byod-membership-detail>{zh?'有效区间':'Effective interval'}: {edge.provenance.effective_from} — {edge.provenance.effective_to??(zh?'未声明结束日期':'No declared end date')} · {zh?'特异性':'Specificity'}: {edge.provenance.specificity}</p>
      </>}
      {detail&&<>
        <p className={styles.factorTotal}>{detail.normalized_score?.toFixed(2)??'—'}</p>
        <p className={styles.note}>{zh?'原始加权值':'Raw weighted'} {detail.raw_weighted.toFixed(4)} · {zh?'覆盖率':'Coverage'} {detail.coverage_percent}%</p>
        <div data-byod-interpretation="pair" data-method="structured-facts.v1" data-mode="RULE_BASED">
          <p className={styles.eyebrow}>{zh?'规则解读':'Rule-based interpretation'} · structured-facts.v1</p>
          {localPairInterpretation(detail,{stockA:label(`stock:${detail.stock_a}`),stockB:label(`stock:${detail.stock_b}`)},route.locale).map(s=><p className={styles.note} key={s.id} data-statement-id={s.id} data-statement-date={s.date}>{s.text}{' '}
            {s.inputs.map(input=><span className="sr-only" key={input.reference} data-statement-input={input.reference} data-data-state={input.quality} aria-label={`${input.reference}: ${input.quality}`}> · {input.quality}</span>)}
          </p>)}
        </div>
        <details className={styles.scoreExplanation} data-byod-factor-details>
          <summary>{zh?'关联分怎么算？':'How is the score calculated?'}</summary>
          {localFactorDisclosure(detail,route.locale).map(row=><section key={row.id} data-byod-factor={row.id} className="min-w-0 [overflow-wrap:anywhere]">
            <h4>{row.name}</h4><p className={styles.note}>{row.value}<br/>{row.raw}<br/>{row.normalized}{row.correlation&&<><br/>{row.correlation}</>}</p>
            <p className={styles.note}>{row.window}<br/>{row.method}<br/>{row.reasons}</p>
          </section>)}
          <p className={styles.note}>{zh?'按可用权重归一；缺失 D 的 15% 不纳入分母，不视为零分。':'Normalized by available weights; missing D (15%) is excluded, not scored zero.'}</p>
        </details>
      </>}
      {subjects.map(n=><p key={n.id}><Link prefetch={false} href={localSubjectUrl(route,n.entity_id)}>{zh?'打开研究主体':'Open research subject'} · {n.name}</Link></p>)}
      <p className={styles.pending}>{zh?'来源声明不等于授权验证或因果结论。':'Source declaration is not license verification or a causal conclusion.'}</p>
      {dto.graph.truncated&&<p className={styles.note}>{zh?'显示范围已截断':'Display is truncated'} · {dto.graph.displayed_count}/{dto.graph.considered_count}</p>}
      </details></details>
    </aside>
  </div>;
}
