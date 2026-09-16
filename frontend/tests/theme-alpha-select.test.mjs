import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
const require=createRequire(import.meta.url),React=require('react'),{Select}=require('@base-ui/react/select');
const file=resolve('src/components/ui/theme-alpha-select.tsx');
function harness(extra={}){
 assert.ok(existsSync(file),'expected production ThemeAlphaSelect wrapper');
 let cursor=0;const slots=[],effects=[],listeners=new Map(),changes=[],events=[],observers=[];
 const trigger={focus(){doc.activeElement=this;},blur(){doc.activeElement=null;},closest(){return this;}},doc={activeElement:trigger};
 class IntersectionObserver{constructor(callback){this.callback=callback;this.disconnected=false;observers.push(this);}observe(target){this.target=target;}disconnect(){this.disconnected=true;}}
 const win={addEventListener:(n,f)=>listeners.set(n,f),removeEventListener:n=>listeners.delete(n),dispatchEvent:e=>events.push(e)};
 const hooks={...React,useId:()=> 'test-select',useRef:v=>{const i=cursor++;return slots[i]??(slots[i]={current:v});},useState:v=>{const i=cursor++;if(!(i in slots))slots[i]=typeof v==='function'?v():v;return[slots[i],n=>{slots[i]=typeof n==='function'?n(slots[i]):n;}];},useEffect:fn=>effects.push(fn)};
 const m={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,document:doc,window:win,IntersectionObserver,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},require:id=>id==='react'?hooks:id.endsWith('.css')?{default:{}}:require(id)});
 let props={id:'theme-view-selector',label:'研究主题',value:'AI',options:[{value:'AI',label:'人工智能'},{value:'chip',label:'半导体'},{value:'robot',label:'机器人',disabled:true}],onValueChange:v=>changes.push(v),...extra};
 function render(update={}){props={...props,...update};cursor=0;const tree=m.exports.ThemeAlphaSelect(props),found=[];function visit(e){if(!e||typeof e!=='object')return;if(e.type)found.push(e);React.Children.forEach(e.props?.children,visit);}visit(tree);for(const e of found)if(e.type===Select.Trigger&&e.props.ref)e.props.ref.current=trigger;return {get:type=>{const e=found.find(x=>x.type===type);assert.ok(e,'actual primitive should be wired');return e.props;},all:type=>found.filter(x=>x.type===type).map(e=>e.props)};}
 return{render,changes,events,doc,trigger,effects,listeners,observers};
}
test('actual wrapper delegates select state to installed non-modal Base UI',()=>{const h=harness(),r=h.render();assert.equal(r.get(Select.Root).modal,false);assert.equal(r.get(Select.Root).value,'AI');assert.equal(r.get(Select.Trigger)['aria-label'],'研究主题');assert.equal(r.get(Select.Trigger)['data-ta-select-owner'],'theme-view-selector');assert.equal(r.all(Select.Item).length,3);});
test('actual open/select handlers retain controlled value and emit only valid enabled selection',()=>{const h=harness();h.render().get(Select.Root).onOpenChange(true,{reason:'trigger-press'});assert.equal(h.render().get(Select.Root).open,true);h.render().get(Select.Root).onValueChange('chip',{});assert.deepEqual(h.changes,['chip']);assert.equal(h.render({value:'chip'}).get(Select.Root).value,'chip');assert.equal(h.render().get(Select.Root).open,false);h.render().get(Select.Root).onValueChange('robot',{});h.render().get(Select.Root).onValueChange('absent',{});h.render().get(Select.Root).onValueChange(null,{});assert.deepEqual(h.changes,['chip']);assert.equal(h.events[0].type,'theme-alpha:select-commit');});
test('loading and disabled prevent commits, unknown current value does not default to first item',()=>{for(const extra of [{disabled:true},{loading:true}]){const h=harness(extra),r=h.render();assert.equal(r.get(Select.Root).disabled,true);r.get(Select.Root).onValueChange('chip',{});assert.deepEqual(h.changes,[]);}const h=harness({value:'absent',valueLabel:'未配置主题'}),r=h.render();assert.equal(r.get(Select.Root).value,'absent');assert.equal(r.get(Select.Value).children,'未配置主题');});
test('Escape may restore trigger, outside and Tab exit never return focus',()=>{const h=harness();h.render().get(Select.Root).onOpenChange(false,{reason:'escape-key'});assert.notEqual(h.render().get(Select.Popup).finalFocus(),false);for(const reason of ['outside-press','focus-out']){h.render().get(Select.Root).onOpenChange(false,{reason});assert.equal(h.render().get(Select.Popup).finalFocus(),false);}h.render().get(Select.Popup).onKeyDownCapture({key:'Tab',stopPropagation(){}});assert.equal(h.render().get(Select.Popup).finalFocus(),false);});
test('delayed final focus never steals focus from an unrelated clicked control',()=>{const h=harness();h.render().get(Select.Root).onOpenChange(false,{reason:'escape-key'});h.doc.activeElement={closest:()=>null};assert.equal(h.render().get(Select.Popup).finalFocus(),false);});
test('open menu closes on stage navigation without installing replacement arrow-key engine',()=>{const h=harness();h.render().get(Select.Root).onOpenChange(true,{reason:'trigger-press'});h.render();const cleanups=h.effects.map(f=>f());h.listeners.get('theme-alpha:homepage-link-focus')?.();assert.equal(h.render().get(Select.Root).open,false);for(const cleanup of cleanups)cleanup?.();assert.equal(h.listeners.size,0);assert.equal(h.render().get(Select.Popup).onKeyDownCapture({key:'ArrowDown'}),undefined);});

test('natural scroll out closes the real wrapper and releases only its own option focus',()=>{
 const h=harness();h.render().get(Select.Root).onOpenChange(true,{reason:'trigger-press'});h.render();
 const cleanups=h.effects.map(f=>f());assert.equal(h.observers.length,1,'open selector must observe trigger visibility');
 const observer=h.observers[0];assert.equal(observer.target,h.trigger);
 const option={closest:()=>h.trigger,blur(){h.doc.activeElement=null;}};h.doc.activeElement=option;
 observer.callback([{target:h.trigger,isIntersecting:true}]);assert.equal(h.render().get(Select.Root).open,true);
 observer.callback([{target:h.trigger,isIntersecting:false}]);assert.equal(h.render().get(Select.Root).open,false);
 assert.equal(h.doc.activeElement,null);assert.equal(h.render().get(Select.Popup).finalFocus(),false);
 for(const cleanup of cleanups)cleanup?.();assert.equal(observer.disconnected,true);
});

test('offscreen close does not blur or focus an unrelated next-stage control',()=>{
 const h=harness();h.render().get(Select.Root).onOpenChange(true,{reason:'trigger-press'});h.render();h.effects.forEach(f=>f());
 assert.equal(h.observers.length,1,'visibility lifecycle must be subscribed');
 const other={closest:()=>null,blur(){assert.fail('must not blur unrelated focus');}};h.doc.activeElement=other;
 h.observers[0].callback([{target:h.trigger,isIntersecting:false}]);
 assert.equal(h.render().get(Select.Root).open,false);assert.equal(h.doc.activeElement,other);
});

test('loading or disabling an open selector never reopens it when availability returns',()=>{
 for(const flag of['loading','disabled']){
  const h=harness();h.render().get(Select.Root).onOpenChange(true,{reason:'trigger-press'});
  assert.equal(h.render().get(Select.Root).open,true);
  h.render({[flag]:true});assert.equal(h.render().get(Select.Root).open,false);
  h.render({[flag]:false});assert.equal(h.render().get(Select.Root).open,false,'completion must not reopen a dismissed menu');
 }
});

test('Tab exit synchronously dismisses the portal and anchors native traversal at the trigger',()=>{
 for(const shiftKey of[false,true]){
  const h=harness();h.render().get(Select.Root).onOpenChange(true,{reason:'trigger-press'});h.render();
  h.doc.activeElement={closest:()=>h.trigger};let stopped=false;
  h.render().get(Select.Popup).onKeyDownCapture({key:'Tab',shiftKey,stopPropagation(){stopped=true;},preventDefault(){assert.fail('browser must own next/previous ordinary focus traversal');}});
  assert.equal(h.render().get(Select.Root).open,false,'portal must close within Tab handling');
  assert.equal(h.doc.activeElement,h.trigger,'native default Tab starts at trigger, not a portal focus guard');
  assert.equal(stopped,true);assert.equal(h.render().get(Select.Popup).finalFocus(),false);
 }
});
