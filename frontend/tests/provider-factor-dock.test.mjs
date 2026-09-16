import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const fixture=JSON.parse(readFileSync('tests/fixtures/provider-synthetic.json','utf8'));
// Invented rendering case, never REAL/provider evidence: retain synthetic sources.
// The saved fixture intentionally has insufficient stock-pair coverage and no pair edge.
const inventedDetail=fixture.stock.factor_details[0];
Object.assign(inventedDetail,{normalized_score:0.5,raw_weighted:0.325,coverage_percent:65,coverage_fraction:0.65,quality:'PARTIAL'});
fixture.stock.graph.edges.push({type:'STOCK_RELATIONSHIP',source:`stock:${inventedDetail.stock_a}`,target:`stock:${inventedDetail.stock_b}`,detail_id:inventedDetail.id,coefficient:0.5,quality:'PARTIAL'});
const id=e=>`${e.type}:${e.source}:${e.target}`;
function load(file,edgeId=null){
  assert.ok(existsSync(file),`missing shared production factor dock: ${file}`);
  const loaded={exports:{}};
  const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const dependencies=name=>{
    if(name.endsWith('.css'))return new Proxy({},{get:(_,key)=>String(key)});
    if(name==='react'&&file.endsWith('local-relationship.tsx'))return {...React,useState:()=>[edgeId,()=>{}]};
    if(name==='@/components/homepage-jawad/relationship-graph')return {RelationshipGraph:()=>React.createElement('div',{'data-graph-test-boundary':true})};
    if(name==='next/link')return function TestLink({children,prefetch,...props}){void prefetch;return React.createElement('a',props,children);};
    if(name.startsWith('.')||name.startsWith('@/')){const base=name.startsWith('@/')?resolve('src',name.slice(2)):resolve(dirname(file),name);return load(['.ts','.tsx',''].map(ext=>base+ext).find(existsSync),edgeId);}
    return require(name);
  };
  new Function('require','module','exports',code)(dependencies,loaded,loaded.exports);
  return loaded.exports;
}
const route=locale=>({mode:'provider',code:'000001',date:null,theme:null,locale,inspect:null});
const stockEdge=fixture.stock.graph.edges.find(e=>e.type==='STOCK_RELATIONSHIP');
const industry=fixture.stock.graph.edges.find(e=>e.type==='INDUSTRY_MEMBERSHIP');
function dock(dto,edgeId,locale='en'){
  const {ProviderFactorDock}=load('src/components/byod/provider-factor-dock.tsx');
  return renderToStaticMarkup(React.createElement(ProviderFactorDock,{dto,edgeId,route:route(locale),capability:'PROTOTYPE',compact:true}));
}
test('Secondary retains the selected edge and original raw audit fields under the approved human layer',()=>{
  for(const locale of ['zh','en'])for(const edgeId of [null,id(stockEdge),id(industry)]){
    const {ProviderRelationship}=load('src/components/byod/local-relationship.tsx',edgeId);
    const html=renderToStaticMarkup(React.createElement(ProviderRelationship,{dto:fixture.stock,route:route(locale)}));
    assert.match(html,/data-provider-graph/);assert.ok(html.includes(fixture.stock.as_of));
    if(edgeId===id(stockEdge)){assert.match(html,/data-factor-method/);assert.ok(html.includes(inventedDetail.raw_weighted.toFixed(4)));assert.ok(html.includes(inventedDetail.factors.B.method_version));}
    if(edgeId===id(industry)){assert.ok(html.includes(industry.source_id));assert.ok(html.includes(industry.source_updated_date));}
  }
});
test('compact shared dock reports actual selected pair, date, score and non-confidence coverage, with no open links',()=>{
  const d=fixture.stock.factor_details.find(x=>x.id===stockEdge.detail_id);
  for(const locale of ['zh','en']){
    const html=dock(fixture.stock,id(stockEdge),locale),summary=html.split('<details')[0];
    for(const nodeId of [stockEdge.source,stockEdge.target])assert.ok(summary.includes(fixture.stock.graph.nodes.find(n=>n.id===nodeId).name));
    assert.ok(summary.includes(d.normalized_score.toFixed(2)));assert.ok(html.includes(`${d.coverage_percent}%`));assert.ok(summary.includes(fixture.stock.as_of));
    assert.match(html,locale==='en'?/not confidence/:/非置信度/);
    assert.match(html,/data-provider-factor-details/);assert.doesNotMatch(html,/<a /);
    assert.equal(summary.includes(d.factors.B.method_version),false);
  }
});
test('compact facts precede their native control in the existing graph footer, never appended after graph',()=>{
  const html=dock(fixture.stock,id(stockEdge));
  const summary=html.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1]??'';
  assert.doesNotMatch(summary,/<h3>|PARTIAL|85%|65%/);assert.match(summary,/View factors and sources/);assert.match(html.split('<details')[0],/<h3>/);
  const lazy=readFileSync('src/components/homepage-jawad/lazy-relationship-graph.tsx','utf8');
  assert.match(lazy,/inspectionFooter=\{factorDock\}/);assert.doesNotMatch(lazy,/<\/>{factorDock}/);
  const graph=readFileSync('src/components/homepage-jawad/relationship-graph.tsx','utf8');
  assert.match(graph,/inspectionFooter\s*\?\s*inspectionFooter\(/);
  const css=readFileSync('src/components/research-workspace/secondary-analytics.module.css','utf8');
  const compact=css.match(/\.factorDock\.compactFactorDock\{([^}]+)\}/)?.[1]??'';
  assert.match(compact,/margin-top:0/);assert.doesNotMatch(compact,/(?:max-)?height:96px|overflow:auto|overscroll-behavior:contain/,'expanded sources belong to document reading');
  assert.match(compact,/--experience-ink:var\(--ta-ink\)/);
  assert.match(css,/\.compactFactorDock \.scoreExplanation summary\{[^}]*min-height:44px/);
});
test('edge replacement, missing detail and industry cannot retain a previous stock score',()=>{
  const missing=structuredClone(fixture.stock);missing.factor_details=[];
  assert.match(dock(missing,id(stockEdge)),/factor record is unavailable/);
  assert.match(dock(fixture.stock,'not-in-current-generation'),/Select an adjacent node/);
  const html=dock(fixture.stock,id(industry));assert.match(html,/not.*numerical relationship score/);
  assert.doesNotMatch(html,/data-provider-factor-details|factorTotal/);
});
test('Homepage forwards existing current-edge callback and compact slot without rebuilding graph on selection',()=>{
  const home=readFileSync('src/components/byod/provider-homepage.tsx','utf8');
  assert.match(home,/ProviderFactorDock/);assert.match(home,/onInteractionChange:\s*setEdgeId/);assert.match(home,/compact/);
  assert.match(home,/useMemo\(\(\)=>dto&&projection\?providerGraphPresentation\(\{sources:dto.sources,graph:projection.graph\}\):undefined,\[dto,projection\]\)/);
  assert.match(home,/projection=useMemo\(\(\)=>dto\?projectThemeView\(dto,entry\):null,\[dto,entry\]\)/);
  for(const file of ['jawad-homepage.tsx','lazy-relationship-graph.tsx']){
    const source=readFileSync(`src/components/homepage-jawad/${file}`,'utf8');assert.match(source,/onInteractionChange/);assert.match(source,/factorDock/);
  }
  const css=readFileSync('src/components/research-workspace/secondary-analytics.module.css','utf8');
  assert.match(css,/\.compactFactorDock/);
});

test('compact pair summary includes the shared qualified relationship interpretation',()=>{
  assert.match(dock(fixture.stock,id(stockEdge),'zh'),/中等关联/);
  assert.doesNotMatch(dock(fixture.stock,id(industry),'zh'),/中等关联/);
});
