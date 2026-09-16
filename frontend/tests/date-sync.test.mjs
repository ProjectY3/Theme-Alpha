import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import ts from 'typescript';

// Exercise the actual component handlers. Controlled hook scheduling allows a burst
// before React commits; chart callbacks are the existing imperative-library seam.
const require=createRequire(import.meta.url);
const makePoints=(dates)=>dates.map(date=>({date,open:10,high:12,low:9,close:11,volume:5,amount:55,turnover:null,changePct:null,sourceRefs:[]}));
const dates=Array.from({length:120},(_,i)=>new Date(Date.UTC(2026,5,30+i)).toISOString().slice(0,10));
async function mount(points=makePoints(dates)){
 const slots=[],cache=new Map(),pending=[];let cursor=0,tree;
 const pins=[],callbacks={},lifecycle={create:0,remove:0,fit:0,crosshair:0};
 const react={
  useRef(value){const i=cursor++;return slots[i]??(slots[i]={current:value});},
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],next=>{slots[i]=typeof next==='function'?next(slots[i]):next;}];},
  useMemo(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((d,n)=>!Object.is(d,old.deps[n])))slots[i]={deps,value:fn()};return slots[i].value;},
  useCallback(fn,deps){return react.useMemo(()=>fn,deps);},
  useEffectEvent(fn){const i=cursor++;if(!slots[i]){const slot={fn};slot.event=(...args)=>slot.fn(...args);slots[i]=slot;}slots[i].fn=fn;return slots[i].event;},
  useEffect(fn,deps){const i=cursor++,old=slots[i];if(!old||deps.some((d,n)=>!Object.is(d,old.deps[n]))){pending.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:fn()};});}},
 };
 const series={setData(){},priceScale:()=>({applyOptions(){}})};
 const chart={addSeries:()=>series,timeScale:()=>({fitContent(){lifecycle.fit++;},setVisibleRange(){}}),subscribeCrosshairMove(fn){callbacks.crosshair=fn;},subscribeClick(fn){callbacks.click=fn;},unsubscribeCrosshairMove(){},unsubscribeClick(){},setCrosshairPosition(){lifecycle.crosshair++;},remove(){lifecycle.remove++;}};
 const chartLib={createChart:()=>{lifecycle.create++;return chart;},createSeriesMarkers:()=>({setMarkers(){},detach(){}}),ColorType:{Solid:0},CrosshairMode:{Normal:0}};
 const globals={window:globalThis.window,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame};
 globalThis.window={addEventListener(){},removeEventListener(){},setTimeout:()=>1,clearTimeout(){}};
 globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
 function load(path){
  if(cache.has(path))return cache.get(path).exports;
  const compiled={exports:{}};cache.set(path,compiled);
  const js=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  const local=id=>{
   if(id==='react')return react;
   if(id==='lightweight-charts')return chartLib;
   if(id==='@/hooks/use-reduced-motion')return{useReducedMotion:()=>true};
   if(id.startsWith('@/')||id.startsWith('.')){
    const target=id.startsWith('@/')?resolve('src',id.slice(2)):resolve(dirname(path),id);
    return load(target+(target.endsWith('.tsx')||target.endsWith('.ts')?'':'.ts'));
   }
   return require(id);
  };
  new Function('require','module','exports',js)(local,compiled,compiled.exports);return compiled.exports;
 }
 const Component=load(resolve('src/components/research-dashboard/interactive-price-activity.tsx')).InteractivePriceActivity;
 let props={view:{state:'available',points},selectedDate:points.at(-1).date,onPinDate:d=>pins.push(d),locale:'en'};
 function visit(node,fn){if(!node||typeof node!=='object')return;fn(node);const c=node.props?.children;for(const child of Array.isArray(c)?c:[c])visit(child,fn);}
 function render(next={}){props={...props,...next};cursor=0;tree=Component(props);visit(tree,n=>{if(n.props?.ref&&!n.props.ref.current)n.props.ref.current={dataset:{},style:{},closest:()=>null,setAttribute(){},removeAttribute(){}};});for(const effect of pending.splice(0))effect();return api;}
 const api={render,pins,callbacks,lifecycle,owner(){let result;visit(tree,n=>{if('data-price-chart-owner' in (n.props??{}))result=n.props;});return result;},key(key,extra={}){let prevented=false;api.owner().onKeyDown({key,altKey:false,ctrlKey:false,metaKey:false,shiftKey:false,preventDefault(){prevented=true;},...extra});return prevented;},close(){for(const slot of slots)slot?.cleanup?.();Object.assign(globalThis,globals);}};
 render();await new Promise(done=>setImmediate(done));return api;
}
async function run(fn,points){const h=await mount(points);try{await fn(h);}finally{h.close();}}

test('boundary End/Home/arrows are handled without browser page scrolling',()=>run(h=>{
 assert.equal(h.key('End'),true);h.key('Home');h.render();assert.equal(h.key('Home'),true);assert.equal(h.key('ArrowLeft'),true);
 h.key('End');h.render();assert.equal(h.key('ArrowRight'),true);
}));
test('native failure causal sequence: keyboard date survives scroll-driven pointer leave',()=>run(h=>{
 h.key('End');h.render();for(let i=0;i<2;i++){h.key('ArrowLeft');h.render();}
 h.owner().onPointerLeave();h.owner().onMouseLeave();h.render();
 for(let i=0;i<57;i++){h.key('ArrowLeft');h.render();}h.key('Enter');assert.equal(h.pins.at(-1),'2026-08-29');
}));
test('rapid End + 59 Left + Enter consumes each input before a rerender',()=>run(h=>{
 h.key('End');for(let i=0;i<59;i++)h.key('ArrowLeft');h.key('Enter');assert.equal(h.pins.at(-1),'2026-08-29');
}));
test('Home + 60 Right and reverse Left/Right use the identical valid index',()=>run(h=>{
 h.key('Home');for(let i=0;i<60;i++)h.key('ArrowRight');h.key('ArrowLeft');h.key('ArrowRight');h.key(' ');assert.equal(h.pins.at(-1),'2026-08-29');
}));
test('pointer hover then keyboard then Enter before rerender shares current date',()=>run(h=>{
 h.owner().onPointerMoveCapture();h.callbacks.crosshair({time:'2026-08-28'});h.key('ArrowRight');h.key('Enter');assert.equal(h.pins.at(-1),'2026-08-29');
 // A real new pointer movement can take ownership back after keyboard inspection.
 h.owner().onPointerMoveCapture();h.callbacks.crosshair({time:'2026-09-01'});h.key('Enter');assert.equal(h.pins.at(-1),'2026-09-01');
}));
test('touch/click pin then keyboard before route rerender uses same owner',()=>run(h=>{
 h.callbacks.click({time:'2026-08-28'});h.key('ArrowRight');h.key('Enter');assert.deepEqual(h.pins,['2026-08-28','2026-08-29']);
}));
test('gapped date domain is shared by pointer/click/keyboard, unknown date never pins',()=>run(h=>{
 h.owner().onPointerMoveCapture();h.callbacks.crosshair({time:'2026-01-05'});h.key('ArrowRight');h.key('Enter');assert.equal(h.pins.at(-1),'2026-01-09');
 const count=h.pins.length;h.callbacks.click({time:'2026-01-06'});assert.equal(h.pins.length,count);
},makePoints(['2026-01-02','2026-01-05','2026-01-09'])));
test('selected pin/Return and new subject-revision point identity reset transient state',()=>run(h=>{
 h.key('Home');h.render({selectedDate:'2026-10-20'});h.key('ArrowLeft');h.key('Enter');assert.equal(h.pins.at(-1),'2026-10-19');
 h.render({selectedDate:'2026-10-27'});h.key('Enter');assert.equal(h.pins.at(-1),'2026-10-27');
 h.key('Home');h.render({view:{state:'available',points:makePoints(['2026-10-24','2026-10-27'])}});h.key('ArrowLeft');h.key('Enter');assert.equal(h.pins.at(-1),'2026-10-24');
}));
test('Escape/blur clear preview while modified shortcuts and Tab remain native',()=>run(h=>{
 h.key('Home');h.key('Escape');h.key('Enter');assert.equal(h.pins.at(-1),'2026-10-27');
 h.key('Home');h.owner().onBlur();h.key('Enter');assert.equal(h.pins.at(-1),'2026-10-27');
 for(const modifier of ['altKey','ctrlKey','metaKey','shiftKey'])assert.equal(h.key('ArrowLeft',{[modifier]:true}),false);
 assert.equal(h.key('Tab'),false);
}));
test('inspect-only rerender with stable points/callback preserves chart and visible range',()=>run(async h=>{
 const initial={...h.lifecycle};assert.equal(initial.create,1);
 h.render({selectedDate:'2026-10-20'});await new Promise(done=>setImmediate(done));
 assert.equal(h.lifecycle.create,initial.create);assert.equal(h.lifecycle.remove,initial.remove);assert.equal(h.lifecycle.fit,initial.fit);
 assert.ok(h.lifecycle.crosshair>initial.crosshair);
 h.owner().onPointerMoveCapture();h.callbacks.crosshair({time:'2026-08-28'});h.key('ArrowRight');h.key('Enter');assert.equal(h.pins.at(-1),'2026-08-29');
}));
