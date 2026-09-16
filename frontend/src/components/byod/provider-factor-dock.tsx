"use client";
import Link from 'next/link';
import type {ReactNode} from 'react';
import type {ProviderHomepage,ProviderWorkspace} from '@/lib/byod/provider-contract';
import {providerSubjectUrl,type ProviderRoute} from '@/lib/byod/provider-route';
import type {RelationshipCapability} from '@/lib/research-dashboard/relationship-graph';
import {interpretRelationship} from '@/lib/byod/metric-interpretation';
import styles from '@/components/research-workspace/secondary-analytics.module.css';

function FactorAudit({dto,route,edgeId,capability,compact=false,disclaimer}:{
  dto:ProviderHomepage|ProviderWorkspace;route:ProviderRoute;edgeId:string|null;capability:RelationshipCapability;compact?:boolean;disclaimer?:ReactNode;
}){
  const edge=dto.graph?.edges.find(e=>`${e.type}:${e.source}:${e.target}`===edgeId);
  const detail=edge?.type==='STOCK_RELATIONSHIP'?dto.factor_details.find(d=>d.id===edge.detail_id):undefined;
  const zh=route.locale==='zh',label=(id:string)=>dto.graph?.nodes.find(n=>n.id===id)?.name??id;
  const pairMatches=!!detail&&!!edge&&edge.type==='STOCK_RELATIONSHIP'
    &&[edge.source,edge.target].includes(`stock:${detail.stock_a}`)&&[edge.source,edge.target].includes(`stock:${detail.stock_b}`)
    &&['REAL','PARTIAL'].includes(edge.quality)&&edge.coefficient===detail.normalized_score&&detail.as_of===dto.as_of;
  const interpretation=detail?interpretRelationship({value:detail.normalized_score,unit:'NORMALIZED_SCORE',qualified:pairMatches,quality:detail.quality,coveragePercent:detail.coverage_percent,pair:{a:detail.stock_a,b:detail.stock_b},asOf:detail.as_of},route.locale):null;
  const names={A:zh?'行业归属':'Industry membership',B:zh?'价格联动':'Price co-movement',C:zh?'成交额活跃联动':'Amount-activity co-movement',D:zh?'业务 / 产业链':'Business / supply chain'};
  const content=<>
      <p className={styles.eyebrow}>{edge?.quality??capability}</p><h3>{edge?`${label(edge.source)} ↔ ${label(edge.target)}`:zh?'查看关系':'Inspect a connection'}</h3>
      <p className={styles.note}>{dto.as_of} · {zh?'图谱日期独立于图表检查日期。':'Graph date is independent of chart inspection.'}</p>
      {!edge&&<p className={styles.note}>{dto.graph?.edges.length?(zh?'悬停或聚焦相邻节点以查看来源与因子。':'Hover or focus an adjacent node to inspect sources and factors.'):'NOT_CONNECTED'}</p>}
      {edge?.type==='INDUSTRY_MEMBERSHIP'&&<><p className={styles.note}>{zh?'宽泛行业分类，不是研究主题、供应链或数值关联分。':'Broad industry classification, not research-theme, supply-chain or numerical relationship score.'}</p><p className={styles.note}>{edge.source_id} · {edge.source_kind} · {edge.specificity}</p><p className={styles.note}>{zh?'请求日期':'Requested date'} {edge.requested_date} · {zh?'来源更新日期':'Source updated'} {edge.source_updated_date} · {zh?'获取时间':'Fetched'} {edge.fetched_at}</p></>}
      {detail&&<><p className={styles.factorTotal}>{detail.normalized_score?.toFixed(2)??'—'}</p><p className={styles.note}>{zh?'原始加权值':'Raw weighted'} {detail.raw_weighted.toFixed(4)} · {zh?'可用权重覆盖率（非置信度）':'Available-weight coverage (not confidence)'} {detail.coverage_percent}%</p>
        <p className={styles.note}>{detail.id} · {detail.method_version} · {detail.quality} · {detail.coverage_interpretation} · {detail.reasons.join(', ')}</p>
        {!compact&&interpretation&&<p className="text-sm leading-relaxed text-[var(--experience-ink)] [overflow-wrap:anywhere]" data-relationship-interpretation><strong className="mb-1 block font-medium" data-relationship-state>{interpretation.label}</strong>{interpretation.meaning}</p>}
        <details className={styles.scoreExplanation} data-provider-factor-details><summary>{zh?'关联分怎么算？':'How is the score calculated?'}</summary>
          {detail.contributions.map(c=>{const f=detail.factors[c.name];return <section key={c.name} className="min-w-0 [overflow-wrap:anywhere]"><h4>{c.name} · {names[c.name]} · {c.budget}%</h4><p className={styles.note}>{zh?'因子':'Factor'} {f.value??'NOT_CONNECTED'} · {zh?'原始加权贡献':'Raw weighted contribution'} {c.raw} · {zh?'归一贡献':'Normalized contribution'} {c.normalized??'—'} · r={f.correlation??'—'}</p><p className={styles.note}>{f.quality} · {f.sample_count}/{f.target_count} · {f.start_date??'—'} — {f.end_date??'—'} · {f.method_version} · {f.source_ids.join(', ')} · {f.reasons.join(', ')}</p></section>;})}
          <p className={styles.note}>{zh?'按可用权重归一；A+B 至少 65%；缺失 D 不计零分。':'Normalize by available weights; A+B minimum 65%; missing D is not scored zero.'}</p>
        </details>
        {dto.reference_sources.filter(s=>detail.source_ids.includes(s.id)).map(s=><p className={styles.note} key={s.id}>{s.kind} · {s.requested_date??'—'} · {s.source_updated_dates.join(', ')} · {s.fetched_at} · {s.id}</p>)}
        {dto.sources.filter(s=>detail.source_ids.includes(s.id)).map(s=><p className={styles.note} key={s.id}>{s.id} · {s.source_id} · {s.kind} · {s.source_kind} · {s.adjustment} · {s.actual_cutoffs.join(', ')} · {s.fetched_at.join(', ')} · {s.adjustment_vintages.join(', ')}</p>)}
      </>}
      {!compact&&edge&&[edge.source,edge.target].map(id=>dto.graph?.nodes.find(n=>n.id===id)).filter(n=>n?.type==='STOCK'&&n.entity_id!==route.code).map(n=>n&&<p key={n.id}><Link prefetch={false} href={providerSubjectUrl(route,n.entity_id)}>{zh?'打开研究主体':'Open research subject'} · {n.name}</Link></p>)}
      <p className={styles.pending}>{zh?'来源与质量不代表商业使用权核实或因果结论。':'Source and quality do not establish commercial rights or causation.'}</p>
      <p className={styles.note}>rights_status: {dto.rights.rights_status} · display_enabled: {String(dto.rights.display_enabled)} · restricted: {String(dto.rights.restricted)}</p>
      {dto.graph?.truncated&&<p className={styles.note}>{zh?'显示范围已截断':'Display is truncated'} · {dto.graph.displayed_count}/{dto.graph.considered_count}</p>}
  </>;
  return <div data-factor-audit>{content}{disclaimer&&<p className={styles.note}>{disclaimer}</p>}</div>;
}

/** Human layer; original audit payload stays available below a native disclosure. */
export function ProviderFactorDock(props:Parameters<typeof FactorAudit>[0]){
 const {dto,route,edgeId,capability,compact=false}=props;
 const edge=dto.graph?.edges.find(e=>`${e.type}:${e.source}:${e.target}`===edgeId);
 const detail=edge?.type==='STOCK_RELATIONSHIP'?dto.factor_details.find(d=>d.id===edge.detail_id):undefined;
 const zh=route.locale==='zh',label=(id:string)=>dto.graph?.nodes.find(n=>n.id===id)?.name??id;
 const pairMatches=!!detail&&!!edge&&edge.type==='STOCK_RELATIONSHIP'
  &&[edge.source,edge.target].includes(`stock:${detail.stock_a}`)&&[edge.source,edge.target].includes(`stock:${detail.stock_b}`)
  &&['REAL','PARTIAL'].includes(edge.quality)&&edge.coefficient===detail.normalized_score&&detail.as_of===dto.as_of;
 const reading=detail?interpretRelationship({value:detail.normalized_score,unit:'NORMALIZED_SCORE',qualified:pairMatches,quality:detail.quality,coveragePercent:detail.coverage_percent,pair:{a:detail.stock_a,b:detail.stock_b},asOf:detail.as_of},route.locale):null;
 const names={A:zh?'行业分类':'industry classification',B:zh?'价格关联':'price association',C:zh?'成交活跃度关联':'amount-activity association',D:zh?'业务 / 产业链':'business / supply-chain'};
 const available=(key:keyof typeof names)=>{
  const f=detail?.factors[key];
  if(!reading?.eligible||!detail||!f||!f.available||!['REAL','PARTIAL'].includes(f.quality)||f.value===null||!Number.isFinite(f.value)||f.value<0||f.value>1||!f.source_ids.length||!f.start_date||!f.end_date||f.start_date>f.end_date||f.end_date>dto.as_of||f.reasons.includes('SYNTHETIC_EXAMPLE'))return false;
  if(key==='A')return f.source_ids.every(id=>dto.reference_sources.some(s=>s.id===id&&s.kind==='INDUSTRY'&&s.origin!=='SYNTHETIC'&&s.requested_date===dto.as_of));
  if(key==='B'||key==='C')return [detail.stock_a,detail.stock_b].every(code=>f.source_ids.some(id=>dto.sources.some(s=>s.id===id&&s.code===code&&s.kind==='STOCK'&&s.source_kind==='PROVIDER_API')));
  return false; // Provider has no connected business / supply-chain evidence owner.
 };
 const reasons=(['A','B','C'] as const).filter(available).map(k=>k==='A'?(detail!.factors.A.value===1?(zh?'行业分类相同':'the industry classification is shared'):detail!.factors.A.value===0?(zh?'行业分类不同':'the industry classifications differ'):(zh?'行业分类存在部分重合':'industry classifications overlap partially')):detail!.factors[k].value===0?(zh?`${names[k]}未提供正向贡献`:`${names[k]} adds no positive contribution`):(zh?`${names[k]}提供了关联依据`:`${names[k]} contributes evidence`));
 const reason=reading?.eligible?(reasons.length?(zh?`${reasons.join('；')}。关联不说明因果或未来方向。`:`${reasons.join('; ')}. Association does not establish causation or future direction.`):(zh?'因子依据暂不完整，暂不解释关联来源。':'Factor evidence is incomplete; no relationship cause is inferred.')):reading?.label;
 return <aside className={`${styles.factorDock} ${compact?styles.compactFactorDock:''}`} data-factor-dock data-factor-compact={compact||undefined} data-factor-edge={edge?edgeId:''} data-data-state={edge?.quality??capability}>
  <h3>{edge?`${label(edge.source)} ↔ ${label(edge.target)}`:zh?'查看关系':'Inspect a connection'}</h3>
  <p className={styles.note}>{zh?'关系数据截至':'Relationship data as of'} {dto.as_of}</p>
  {!edge&&<p className={styles.note}>{zh?'选择相邻节点，查看这组关系的依据。':'Select an adjacent node to inspect this pair’s evidence.'}</p>}
  {edge?.type==='STOCK_RELATIONSHIP'&&!detail&&<p className={styles.note}>{zh?'关系因子记录暂不可用，无法判断这组关系的强弱与来源。':'The relationship factor record is unavailable; strength and supporting evidence cannot be assessed.'}</p>}
  {edge?.type==='INDUSTRY_MEMBERSHIP'&&<p className={styles.note}>{zh?'宽泛行业分类，不是研究主题、供应链或数值关联分。':'Broad industry classification, not research-theme, supply-chain or numerical relationship score.'}</p>}
  {detail&&reading&&<>
   <p className={styles.factorTotal}>{reading.eligible?reading.display:'—'}</p>
   <p className="text-sm leading-relaxed text-[var(--experience-ink)] [overflow-wrap:anywhere]" data-relationship-interpretation><strong className="mb-1 block font-medium" data-relationship-state>{reading.label}</strong>{reason}</p>
   {!available('D')&&<p className={styles.note}>{zh?'业务 / 产业链暂无可用依据；缺失因子不按零分处理。':'Business / supply-chain evidence is unavailable; missing factors are not scored zero.'}</p>}
   {(['A','B','C'] as const).filter(k=>!available(k)).map(k=><p key={k} className={styles.note}>{names[k]}{zh?'暂无可用依据。':' evidence is unavailable.'}</p>)}
  </>}
  {edge&&<details className={`${styles.scoreExplanation} ${styles.factorDisclosure}`} data-provider-human-factors>
   <summary>{zh?'查看因子与来源':'View factors and sources'} <span className={styles.closedArrow}>↓</span><span className={styles.openArrow}>↑</span></summary>
   {detail&&<>{(['A','B','C','D'] as const).map(k=><section key={k}><h4>{names[k]}</h4><p className={styles.note}>{available(k)?k==='A'?(zh?'比较两只股票已提供的行业分类。':'Compares the two stocks’ supplied industry classifications.'):k==='B'?(zh?'近期价格变化的关联程度。':'Association between recent price changes.'):(zh?'成交活跃度变化的关联程度。':'Association between changes in trading activity.'):(zh?'暂无可靠数据。':'No reliable data available.')}</p></section>)}<p className={styles.note}>{zh?'数据覆盖':'Data coverage'} {detail.coverage_percent}%</p><p className={styles.note}>{zh?'关联强度描述当前联动，不代表因果关系。':'Relationship strength describes current co-movement, not causation.'}</p></>}
   <details className={styles.scoreExplanation} data-factor-method><summary>{zh?'数据与方法':'Data & Method'}</summary><FactorAudit {...props}/></details>
  </details>}
 </aside>;
}
