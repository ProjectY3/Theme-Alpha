import type { ContextState } from '../../lib/theme-context/contract';
import { presentContext } from '../../lib/theme-context/presentation';
import styles from './jawad-homepage.module.css';
import type {ThemeEntry} from '../../lib/byod/theme-view';
import {ThemeAlphaSelect} from '../ui/theme-alpha-select';

export function ThemeContextStage({ state, locale, selection }: { state: ContextState; locale: 'zh' | 'en'; selection?:{theme:string;name:string;entries:readonly ThemeEntry[];onChange:(theme:string)=>void;availableCount:number|null;viewStatus?:'loading'|'error'|'generation-mismatch'|'invalid'|'ready';loading?:boolean} }) {
  const zh = locale === 'zh';
  const metadataReady=!selection?.viewStatus||selection.viewStatus==='ready';
  const view = metadataReady && state.kind === 'data' && (!selection||state.data.theme===selection.theme) ? presentContext(state.data, locale) : null;
  const kind=selection?.viewStatus==='loading'?'loading':!metadataReady?'error':state.kind==='data'&&!view?'loading':state.kind;
  const name=selection?.name??(zh?'主题背景':'Theme Context');
  return <div id="market-signal-context" tabIndex={-1} className={`${styles.happeningComposition} ${styles.publishedContext}`} data-has-events={Boolean(view?.events.length)} aria-busy={kind === 'loading'}>
    <section id="theme-strength" tabIndex={-1} className={styles.themeStrengthRegion} aria-labelledby="theme-context-heading">
      <div className={styles.themeSelectorRow}><h2 id="theme-context-heading">{view?.heading ?? name}</h2>
      {selection?<ThemeAlphaSelect id="theme-view-selector" label={zh?'研究主题':'Research theme'} value={selection.theme} valueLabel={name} loading={selection.loading} onValueChange={selection.onChange}
        options={selection.entries.map(e=>({value:e.id,label:e.name}))}/>:null}</div>
      {kind === 'loading' ? <p>{name} · {zh ? '正在读取已发布背景…' : 'Loading published context…'}</p> : null}
      {kind === 'error' ? <><p role="alert">{name} · {!metadataReady?(selection?.viewStatus==='invalid'?(zh?'所选主题未配置。':'Selected theme is not configured.'):(zh?'主题资料暂时无法核对，暂不判断样本覆盖。':'Theme information cannot currently be checked; sample coverage is unknown.')):(zh ? '主题汇总暂时不可用，不代表没有可浏览的股票。' : 'The Theme summary is temporarily unavailable; this does not mean there are no browseable stocks.')}</p>
        {!metadataReady?<details data-context-method><summary>{zh?'数据与方法':'Data & Method'}</summary><p><small>{zh?'主题样本资料暂时不可用，数据范围尚无法核对。':'Theme sample information is temporarily unavailable; its scope cannot yet be verified.'}</small></p></details>:null}</> : null}
      {kind === 'missing' ? <p>{name} · {zh ? '所选研究日期暂无可用的主题汇总，不代表没有可浏览的股票。' : 'No Theme summary is available for the selected research date; this does not mean there are no browseable stocks.'}</p> : null}
      {view ? <>
        <p className={styles.themeConclusion} data-theme-conclusion aria-describedby="theme-context-dates">{view.interpretation.label}</p>
        <p data-context-meaning>{view.meaning}</p>
        <p id="theme-context-dates" className={styles.themeDates} data-context-dates>{zh?'行情截至':'Market as of'} {view.interpretation.marketDataAsOf??'—'} · {zh?'研究日期':'Research date'} {view.interpretation.researchAsOf}</p>
        {view.interpretation.freshnessQualified?<p data-context-update-warning><small>{zh?'数据更新暂时受限，以下仅描述该日已发布的可用样本。':'Data updates are temporarily limited; the following describes only the dated published sample.'}</small></p>:null}
        {!view.interpretation.freshnessQualified&&view.limitation?<p data-context-update-warning><small>{view.limitation}</small></p>:null}
        {view.facts.length ? <dl data-context-facts>{view.facts.map(fact=><div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value} <small>{fact.note}</small></dd></div>)}</dl> : null}
        <details data-context-explanation><summary>{zh ? '怎么看这个判断？' : 'How should I read this judgment?'}</summary>
          {view.explanation.map(sentence=><p key={sentence}>{sentence}</p>)}
        </details>
        <details data-context-method><summary>{zh?'数据与方法':'Data & Method'}</summary>
          <dl>{view.methodSummary.map(field=><div key={field.name}><dt>{field.name}</dt><dd>{field.value}</dd></div>)}</dl>
        </details>
        {view.empty ? <p>{view.empty}</p> : null}
      </> : null}
      {selection&&metadataReady&&!view&&kind!=='loading'?<p><small>{selection.availableCount} {zh?'只股票可浏览':'stocks browseable'}</small></p>:null}
    </section>
    {view?.events.length ? <aside className={styles.themeContextIntelligence} tabIndex={0} aria-label={zh ? '可核验背景事实' : 'Verifiable context facts'}>
      {view.events.map(event => <article key={event.id} data-context-event={event.id}>
        <h3><a href={event.url} target="_blank" rel="noopener noreferrer">{event.title}</a></h3>
        <p>{event.summary}</p>
        <p><small>{event.sourceName} · {zh ? '当时可知' : 'Known at'} {event.knownAt}{event.eventDate ? ` · ${zh ? '事件日期' : 'Event date'} ${event.eventDate}` : ''}</small></p>
        <details><summary>{zh ? '来源与支持事实' : 'Source and supporting facts'}</summary>
          <p>{zh ? '发布时间' : 'Published'} {event.publishedAt}</p>
          <p><small>rights: {event.rights}</small></p>
          <ul>{event.facts.map((item, index) => <li key={index}>{item.fact} <small>sourceRef: <a href={item.sourceRef} target="_blank" rel="noopener noreferrer">{item.sourceRef}</a></small></li>)}</ul>
          {event.rights === 'UNVERIFIED' ? <p><small>{zh ? '来源再分发权利尚未核验。' : 'Source redistribution rights are unverified.'}</small></p> : null}
        </details>
        {view.watch.some(item => item.id === event.id) ? <p><small>{zh ? '后续关注' : 'Watch next'} · {event.eventDate}</small></p> : null}
      </article>)}
    </aside> : null}
  </div>;
}
