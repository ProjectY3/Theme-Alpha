import type {ProviderHomepage} from './provider-contract';
import {providerSubjectUrl,type ProviderRoute} from './provider-route';
import type {ConfiguredResearchCatalog} from '../research-dashboard/configured-research-search';
import {projectThemeIntelligence} from '../research-dashboard/unified-home-presentation';
/** Stage 1 is the published catalog, independent of the Theme view in later stages. */
export function providerHomeView(dto:ProviderHomepage,route:ProviderRoute){
  const zh=route.locale==='zh';
  const stocks=dto.stocks;
  const catalog:ConfiguredResearchCatalog={themes:[],subjects:stocks.map(s=>({kind:'subject',id:s.code,code:s.code,name:s.name,theme:'',themeName:zh?'已发布股票':'Published stock',href:providerSubjectUrl(route,s.code),searchText:`${s.code} ${s.name}`.toLowerCase()}))};
  const items=stocks.filter(s=>s.available&&s.observation_date===dto.as_of&&s.return_1.available&&s.return_1.value!==null).map(s=>({code:s.code,name:s.name,themeLabel:dto.as_of,changePct:s.return_1.value!*100,href:providerSubjectUrl(route,s.code)}));
  const context=`${dto.as_of} · ${[...new Set(dto.sources.map(s=>s.source_id))].join(', ')} · UNVERIFIED${dto.freshness.stale?' · STALE':''}${dto.freshness.update_failed?' · UPDATE_FAILED':''}`;
  const signal={history:[],locale:route.locale,themeLabel:zh?'已配置研究范围':'Configured research scope',stateLabel:(zh?'研究主题指数未接入；行业分类不可替代主题。':'Research-theme index not connected; industry classification is not a substitute.')+' '+context,
    copy:{chartLabel:zh?'研究主题指数未接入':'Research-theme index not connected',supportingChartLabel:zh?'研究主题':'Research theme'},
    intelligence:projectThemeIntelligence([], 'UNAVAILABLE', null, route.locale)};
  return {catalog,items,signal};
}
