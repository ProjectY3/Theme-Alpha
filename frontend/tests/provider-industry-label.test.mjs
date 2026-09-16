// SYNTHETIC only. Executes production presenters, renderer handlers and force owner.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';
import React from 'react';
const require=createRequire(import.meta.url);
const fixture=require('./fixtures/provider-synthetic.json');
const FULL='SYNTHETIC 极长完整行业分类名称，不代表真实分类或数据';

function loader(react=React){
  const cache=new Map();
  function load(file){
    file=path.resolve(file);
    if(cache.has(file))return cache.get(file).exports;
    const loadedModule={exports:{}};cache.set(file,loadedModule);
    const code=ts.transpileModule(readFileSync(file,'utf8'),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
    const localRequire=id=>{
      if(id==='react')return react;
      if(id.endsWith('.css'))return new Proxy({},{get:(_,key)=>String(key)});
      if(id==='@/hooks/use-reduced-motion')return {useReducedMotion:()=>true};
      if(id.startsWith('@/')||id.startsWith('.')){
        const base=id.startsWith('@/')?path.resolve('src',id.slice(2)):path.resolve(path.dirname(file),id);
        return load(['.ts','.tsx',''].map(ext=>base+ext).find(existsSync));
      }
      return require(id);
    };
    new Function('require','module','exports',code)(localRequire,loadedModule,loadedModule.exports);
    return loadedModule.exports;
  }
  return load;
}
const load=loader();
const {providerGraphPresentation}=load('src/lib/byod/provider-presentation.ts');
const {parseProviderPage}=load('src/lib/byod/provider-contract.ts');
const {createRelationshipForce}=load('src/lib/research-dashboard/relationship-force.ts');
function dto(code='C39'){
  const value=structuredClone(fixture.stock),industry=value.graph.nodes.find(n=>n.type==='INDUSTRY');
  industry.name=FULL;industry.entity_id=code;
  assert.ok(parseProviderPage(value),'SYNTHETIC fixture must pass actual provider decoder');
  return value;
}
function treeNodes(node){
  if(Array.isArray(node))return node.flatMap(treeNodes);
  if(!node||typeof node!=='object')return [];
  return [node,...treeNodes(node.props?.children)];
}
function text(node){
  if(Array.isArray(node))return node.map(text).join('');
  if(node===null||node===undefined||typeof node==='boolean')return '';
  return typeof node==='object'?text(node.props?.children):String(node);
}
function mounted(presentation,locale){
  const engine=createRelationshipForce(presentation,{width:306,height:280});engine.settle();
  const frame=()=>({nodes:engine.nodes.map(n=>({...n})),visibleIds:new Set(engine.visibleNodes.map(n=>n.id)),visibleEdgeIds:new Set(engine.visibleEdges.map(e=>e.id)),edges:engine.allEdges,centerId:engine.centerId,history:engine.history.slice(),...engine.dimensions,alpha:engine.simulation.alpha()});
  const states=[],refs=[],callbacks=[];let stateIndex=0,refIndex=0,callbackIndex=0;
  // Synthetic tree/handler harness only, not a real React/browser lifecycle.
  const hooks={...React,useEffect(){},useLayoutEffect(){},useState(initial){const i=stateIndex++;if(!(i in states))states[i]=i===0?frame():initial;return [states[i],value=>{states[i]=typeof value==='function'?value(states[i]):value;}];},useRef(initial){const i=refIndex++;return refs[i]??(refs[i]={current:i===1?engine:initial});},useCallback(callback,deps){
    const i=callbackIndex++,prior=callbacks[i];
    if(prior&&deps&&prior.deps&&deps.length===prior.deps.length&&deps.every((value,index)=>Object.is(value,prior.deps[index])))return prior.callback;
    callbacks[i]={callback,deps:deps?.slice()};return callback;
  }};
  const {RelationshipGraph}=loader(hooks)('src/components/homepage-jawad/relationship-graph.tsx');
  return {engine,render(){stateIndex=0;refIndex=0;callbackIndex=0;return RelationshipGraph({locale,presentation});},dispose(){engine.dispose();}};
}

test('provider-only compact code preserves exact full labels, IDs, edges, factors and DTO',()=>{
  const data=dto(),before=structuredClone(data),view=providerGraphPresentation(data);
  const industry=view.nodes.find(n=>n.type==='industry');
  assert.deepEqual(industry.visualLabel,{zh:'C39',en:'C39'});
  assert.deepEqual(industry.label,{zh:FULL,en:FULL});
  assert.equal(industry.id,data.graph.nodes.find(n=>n.type==='INDUSTRY').id);
  for(const stock of view.nodes.filter(n=>n.type==='stock'))assert.equal(stock.visualLabel,undefined);
  assert.deepEqual(data,before);
  const other=dto('C40');
  assert.deepEqual(providerGraphPresentation(other).edges,view.edges);
  assert.deepEqual(other.factor_details,data.factor_details);
});

test('missing or unsafe non-code industry identity uses neutral bilingual type, never guesses from name',()=>{
  for(const code of ['',FULL,'C39 extra','123456789','../C39','C39<script>']){
    const value=code===''?dto('not-a-code'):dto(code);
    const view=providerGraphPresentation(value).nodes.find(n=>n.type==='industry');
    assert.deepEqual(view.visualLabel,{zh:'行业',en:'Industry'});
    assert.deepEqual(view.label,{zh:FULL,en:FULL});
  }
});

test('production renderer retains full aria name and reveals full name on focus/tap/center with existing Back',()=>{
  const priorDocument=globalThis.document,priorButton=globalThis.HTMLButtonElement;
  globalThis.document={activeElement:null};globalThis.HTMLButtonElement=class {};
  try {
    for(const locale of ['zh','en']){
      const view=providerGraphPresentation(dto()),industry=view.nodes.find(n=>n.type==='industry'),h=mounted(view,locale);
      try {
        let tree=h.render();
        const button=()=>treeNodes(tree).find(n=>n.type==='button'&&n.props['data-node-id']===industry.id);
        const full=()=>treeNodes(tree).find(n=>n.props?.['data-relationship-full-label']!==undefined);
        assert.equal(text(treeNodes(button()).find(n=>n.type==='strong')),'C39');
        assert.ok(button().props['aria-label'].startsWith(FULL+' · '));
        assert.equal(full(),undefined);
        button().props.onFocus();tree=h.render();assert.equal(text(full()),FULL);
        button().props.onClick();tree=h.render();assert.equal(h.engine.centerId,industry.id);assert.equal(text(full()),FULL);
        button().props.onBlur();tree=h.render();assert.equal(text(full()),FULL,'touch selection survives absence of keyboard focus');
        const back=treeNodes(tree).find(n=>n.type==='button'&&!n.props['data-node-id']);
        back.props.onClick();tree=h.render();assert.equal(h.engine.centerId,view.initialCenterId);assert.equal(full(),undefined);
      } finally {h.dispose();}
    }
  } finally {globalThis.document=priorDocument;globalThis.HTMLButtonElement=priorButton;}
});

test('optional visual label does not change any force coordinates, geometry, visibility or center history',()=>{
  const view=providerGraphPresentation(dto()),plain={...view,nodes:view.nodes.map(({visualLabel,...node})=>{void visualLabel;return node;})};
  const a=createRelationshipForce(view,{width:306,height:280}),b=createRelationshipForce(plain,{width:306,height:280});
  const state=e=>({nodes:e.nodes.map(({id,x,y,vx,vy,width,height,level})=>({id,x,y,vx,vy,width,height,level})),visible:e.visibleNodes.map(n=>n.id),edges:e.visibleEdges,center:e.centerId,history:e.history});
  try {for(const action of [null,view.nodes.find(n=>n.type==='industry').id,'back']){if(action==='back'){a.back();b.back();}else if(action){a.recenter(action);b.recenter(action);}a.settle();b.settle();assert.deepEqual(state(a),state(b));}}finally{a.dispose();b.dispose();}
});

test('generic/default noncompact renderer retains its complete visible label and no new full-name detail',()=>{
  const {RELATIONSHIP_DEMO}=load('src/lib/research-dashboard/relationship-demo.ts');
  assert.ok(RELATIONSHIP_DEMO.nodes.every(n=>n.visualLabel===undefined));
  const h=mounted(RELATIONSHIP_DEMO,'en');
  try {const tree=h.render();for(const button of treeNodes(tree).filter(n=>n.type==='button'&&n.props['data-node-id'])){
    const model=RELATIONSHIP_DEMO.nodes.find(n=>n.id===button.props['data-node-id']);assert.equal(text(treeNodes(button).find(n=>n.type==='strong')),model.label.en);
  }assert.ok(!treeNodes(tree).some(n=>n.props?.['data-relationship-full-label']!==undefined));}finally{h.dispose();}
});
