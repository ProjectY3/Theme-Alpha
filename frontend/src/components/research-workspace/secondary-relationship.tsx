"use client";
import { useMemo, useState } from 'react';
import { RelationshipGraph } from '@/components/homepage-jawad/relationship-graph';
import { createSecondaryRelationshipDemo } from '@/lib/research-dashboard/secondary-relationship-demo';
import { formatDemoScore } from '@/lib/research-dashboard/secondary-presentation';
import type { WorkspaceLocale } from './workspace-locale';
import styles from './secondary-analytics.module.css';

export function SecondaryRelationship({code,name,theme,locale}:{code:string;name:string;theme:string;locale:WorkspaceLocale}){
 const demo=useMemo(()=>createSecondaryRelationshipDemo({code,name},theme),[code,name,theme]);
 const [edgeId,setEdgeId]=useState<string|null>(null);const zh=locale==='zh';
 const edge=demo.presentation.edges.find(e=>e.id===edgeId)??demo.presentation.edges[0]!;
 const factors=demo.factors[edge.id]!;
 const label=(id:string)=>demo.presentation.nodes.find(n=>n.id===id)?.label[locale]??id;
 const rows=[{name:zh?'同主题':'Theme',value:factors.theme,weight:.35},{name:zh?'产业链':'Supply chain',value:factors.chain,weight:.15},{name:zh?'价格联动':'Price co-movement',value:factors.price,weight:.3},{name:zh?'成交额联动':'Activity co-movement',value:factors.activity,weight:.2}];
 return <div className={styles.relationshipLayout} data-secondary-relationship>
  <div className={styles.graphWrap}><RelationshipGraph locale={locale} presentation={demo.presentation} embedding={{id:'secondary-relationship-graph',title:zh?'关联因子图谱':'Relationship factor graph',question:zh?'它和谁有关，为什么有关？':'What is connected, and why?'}} onInteractionChange={setEdgeId}/></div>
  <aside className={styles.factorDock} data-factor-dock data-data-state="PROTOTYPE" data-factor-edge={edge.id}>
   <p className={styles.eyebrow}>PROTOTYPE / DEMO</p><h3>{label(edge.source)}<br/><span aria-hidden="true">↔ </span>{label(edge.target)}</h3>
   <p className={styles.factorTotal}>{formatDemoScore(edge.value!.amount)}</p><p className={styles.note}>{zh?'当前关系与部分因子值用于交互演示，后续将替换为真实数据。':'Current relationships and factor examples are for interaction demonstration; real data will replace them.'}</p>
   <details className={styles.scoreExplanation} data-score-explanation>
    <summary>{zh?'关联分怎么算？':'How is the score calculated?'}</summary>
    <p className={styles.note}>{zh?'35% 同主题 / 行业 + 30% 价格联动 + 20% 成交活跃联动 + 15% 产业链关系':'35% theme / industry + 30% price co-movement + 20% activity co-movement + 15% supply chain'}</p>
    <dl>{rows.map(row=><div key={row.name}><dt>{row.name}<small> {Math.round(row.weight*100)}%</small></dt><dd>{row.value.toFixed(2)}</dd></div>)}</dl>
    <p className={styles.note}>{zh?'按四项权重加总（分母 1.00）。展示保留两位小数、截尾不四舍五入；不改变原始演示分值。':'Weighted sum across four factors (denominator 1.00). Display truncates to two decimal places, without rounding or changing the raw demo score.'}</p>
   </details>
   <p className={styles.pending}>{zh?'新闻 / 事件共振 · 待接入，不纳入分母，不视为 0 分。':'News / event resonance · not connected; excluded from denominator, not scored zero.'}</p>
  </aside>
 </div>;
}
