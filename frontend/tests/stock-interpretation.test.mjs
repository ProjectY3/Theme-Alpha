// Synthetic UI input only. No reader, database or network access.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
const require=createRequire(import.meta.url),cache=new Map();
function load(file){
  file=resolve(file);if(cache.has(file))return cache.get(file);
  const m={exports:{}};
  const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const dependency=name=>{
    if(name.endsWith('.css'))return new Proxy({},{get:(_,key)=>String(key)});
    if(name==='next/link')return function TestLink({children,prefetch,...props}){void prefetch;return React.createElement('a',props,children);};
    if(name.startsWith('.')||name.startsWith('@/')){const base=name.startsWith('@/')?resolve('src',name.slice(2)):resolve(dirname(file),name);return load(['.ts','.tsx',''].map(ext=>base+ext).find(existsSync));}
    return require(name);
  };
  new Function('require','module','exports',code)(dependency,m,m.exports);cache.set(file,m.exports);return m.exports;
}
const date='2026-09-09';
const template=JSON.parse(readFileSync('tests/fixtures/provider-synthetic.json','utf8')).stock;
function subject(){
  const dto=structuredClone(template),facts=structuredClone(Object.values(dto.facts_by_date).at(-1));
  dto.as_of=date;dto.freshness={stale:false,update_failed:false};
  dto.relative_plot.comparator={kind:'MARKET_BENCHMARK',id:'000300',name:'Synthetic benchmark'};
  facts.date=date;facts.observation_date=date;facts.relative.benchmark_id='000300';
  const set=(f,name,unit,value,count,end=date)=>Object.assign(f,{name,unit,value,available:true,quality:'REAL',window_completeness:'COMPLETE',observed_count:count,required_count:count,start_date:'2026-06-01',end_date:end});
  set(facts.position.position_60,'position_60','FRACTION_OF_RANGE',.9,60);
  set(facts.activity.ratio,'amount_activity_20','RATIO',.5,20,'2026-09-08');
  set(facts.relative.benchmark_change_20,'benchmark_change_20','FRACTION_CHANGE_DIFFERENCE',.06,21);
  set(facts.relative.current_benchmark_gap,'current_benchmark_gap','INDEX_POINTS',123.456,60);
  facts.relative.benchmark_status.quality='PARTIAL';facts.relative.benchmark_status.window_completeness='PARTIAL';
  dto.facts_by_date={[date]:facts};return {dto,facts};
}
const render=(dto,facts,locale='en',requestedDate=date)=>renderToStaticMarkup(React.createElement(load('src/components/research-workspace/secondary-analytics.tsx').SecondaryIntelligence,{mode:'PROVIDER',dto,facts,requestedDate,locale}));
const metric=(html,key)=>html.match(new RegExp(`<section[^>]*data-provider-metric="${key}"[\\s\\S]*?<\\/section>`))?.[0]??'';
for(const locale of ['zh','en']){
  test(`stock ${locale}: actual values + shared labels + meaning + natural How-to-read`,()=>{
    const {dto,facts}=subject(),html=render(dto,facts,locale);
    for(const [kind,expected] of [['position','90.00%'],['activity','0.50×'],['relative','6.00 pp']]){
      const row=metric(html,kind);assert.ok(row.includes(expected),`${kind} uses its actual unit`);
      assert.match(row,/data-metric-state/);assert.match(row,/data-metric-meaning/);assert.match(row,/<details[^>]*data-metric-how-to-read/);
    }
    assert.match(metric(html,'relative'),/Synthetic benchmark.*000300|000300.*Synthetic benchmark/);
    assert.match(metric(html,'relative'),locale==='zh'?/明显强于基准/:/Markedly above/);
    assert.match(html,/data-stock-summary/);assert.match(html,locale==='zh'?/相对表现较强，但成交参与度未同步/:/Relative performance is stronger, but amount participation has not matched it/);
    assert.match(html,/data-stock-observation/);
  });
  test(`stock ${locale}: exact history stays dated; missing selection cannot borrow supplied latest`,()=>{
    const {dto,facts}=subject(),historical='2026-09-08';facts.date=historical;facts.observation_date=historical;
    facts.position.position_60.end_date=historical;facts.relative.benchmark_change_20.end_date=historical;facts.activity.ratio.end_date='2026-09-07';
    const html=render(dto,facts,locale,historical);assert.match(html,/data-stock-summary/);assert.match(html,/2026-09-08/);
    assert.doesNotMatch(html,/Publication update is limited|发布更新受限/);
    const missing=render(dto,facts,locale,'2026-09-07');assert.doesNotMatch(missing,/data-metric-state|data-stock-summary/);assert.match(missing,/NOT_CONNECTED/);
    assert.doesNotMatch(render(dto,null,locale),/data-stock-summary/);
  });
  test(`stock ${locale}: own RS window, wrong unit, unavailable and mismatched benchmark`,()=>{
    for(const patch of [{observed_count:20},{unit:'INDEX_POINTS'},{quality:'PROTOTYPE'},{available:false}]){
      const {dto,facts}=subject();Object.assign(facts.relative.benchmark_change_20,patch);
      const row=metric(render(dto,facts,locale),'relative');assert.match(row,/data-metric-state="unavailable"/);assert.doesNotMatch(row.split('<details')[0],/明显强于基准|Markedly above/);
    }
    const {dto,facts}=subject();facts.relative.benchmark_id='000001';assert.match(metric(render(dto,facts,locale),'relative'),/data-metric-state="unavailable"/);
  });
  test(`stock ${locale}: stale publication qualifies actual combined summary`,()=>{
    const {dto,facts}=subject();dto.freshness={stale:true,update_failed:true};const html=render(dto,facts,locale);
    assert.match(html,/data-stock-summary/);assert.match(html,locale==='zh'?/发布更新受限/:/Publication update is limited/);
    assert.match(metric(html,'relative'),locale==='zh'?/明显强于基准/:/Markedly above/);
  });
}
test('stock selected pair displays shared relationship meaning and its own graph date, never a default pair',()=>{
  const {dto}=subject(),d=dto.factor_details[0];
  Object.assign(d,{normalized_score:.7,raw_weighted:.595,coverage_percent:85,coverage_fraction:.85,quality:'PARTIAL',as_of:date});
  const edge={type:'STOCK_RELATIONSHIP',source:`stock:${d.stock_a}`,target:`stock:${d.stock_b}`,detail_id:d.id,coefficient:.7,quality:'PARTIAL'};dto.graph.edges.push(edge);
  const edgeId=`${edge.type}:${edge.source}:${edge.target}`,Dock=load('src/components/byod/provider-factor-dock.tsx').ProviderFactorDock;
  const draw=(id,locale='en')=>renderToStaticMarkup(React.createElement(Dock,{dto,edgeId:id,route:{mode:'provider',code:d.stock_a,theme:'AI',date,inspect:'2026-09-08',locale},capability:'PARTIAL'}));
  for(const locale of ['zh','en']){const html=draw(edgeId,locale);assert.match(html,/data-relationship-interpretation/);assert.match(html,locale==='zh'?/中强关联/:/Medium-strong/);assert.match(html,/85%/);assert.match(html,/2026-09-09/);assert.doesNotMatch(draw(null,locale),/data-relationship-interpretation/);}
  for(const patch of [{quality:'PROTOTYPE'},{source:'stock:999999'},{coefficient:.4}]){
    const previous={...edge};Object.assign(edge,patch);
    const html=draw(`${edge.type}:${edge.source}:${edge.target}`);
    const meaning=html.match(/<p[^>]*data-relationship-interpretation[^>]*>([\s\S]*?)<\/p>/)?.[1]??'';
    assert.match(meaning,/Unavailable or insufficient/);Object.assign(edge,previous);
  }
});
test('both relationship surfaces use readable human primary text and retain dated coverage in audit',()=>{
  const {dto}=subject(),d=dto.factor_details[0];
  Object.assign(d,{normalized_score:.7,raw_weighted:.595,coverage_percent:85,quality:'PARTIAL',as_of:date});
  const edge={type:'STOCK_RELATIONSHIP',source:`stock:${d.stock_a}`,target:`stock:${d.stock_b}`,detail_id:d.id,coefficient:.7,quality:'PARTIAL'};dto.graph.edges.push(edge);
  const Dock=load('src/components/byod/provider-factor-dock.tsx').ProviderFactorDock;
  for(const locale of ['zh','en']){
    const props={dto,edgeId:`${edge.type}:${edge.source}:${edge.target}`,route:{mode:'provider',code:d.stock_a,theme:'AI',date,inspect:'2026-09-08',locale},capability:'PARTIAL'};
    const html=renderToStaticMarkup(React.createElement(Dock,props));
    const paragraph=html.match(/<p[^>]*data-relationship-interpretation[^>]*>[\s\S]*?<\/p>/)?.[0]??'';
    assert.match(paragraph,/class="[^"]*text-sm/,'primary interpretation must not use the 11px audit note');
    assert.doesNotMatch(paragraph,/class="note"/);
    assert.match(paragraph,locale==='zh'?/<strong[^>]*data-relationship-state[^>]*>中强关联<\/strong>/:/<strong[^>]*data-relationship-state[^>]*>Medium-strong<\/strong>/);
    for(const fact of [d.stock_a,d.stock_b,date,'85%'])assert.ok(html.includes(fact));
    const compact=renderToStaticMarkup(React.createElement(Dock,{...props,compact:true}));
    assert.match(compact.split('<details')[0],/data-relationship-state/,'C4 makes the shared label visible before expansion');
  }
});
