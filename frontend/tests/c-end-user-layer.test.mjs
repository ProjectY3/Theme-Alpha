import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import Module from 'node:module';
import {existsSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const require=createRequire(import.meta.url),React=require('react'),ts=require('typescript');
const {renderToStaticMarkup}=require('react-dom/server');
const original=Module._load,cache=new Map();
function load(file){
  if(cache.has(file))return cache.get(file).exports;
  const mod=new Module(file);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));cache.set(file,mod);
  mod._compile(ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,file);
  return mod.exports;
}
Module._load=function(request,parent,isMain){
  if(request.endsWith('.module.css'))return {__esModule:true,default:new Proxy({},{get:(_,name)=>String(name)})};
  if(request.startsWith('.')){const base=path.resolve(path.dirname(parent.filename),request);for(const ext of ['.ts','.tsx'])if(existsSync(base+ext))return load(base+ext);}
  return original.call(this,request,parent,isMain);
};
let presentContext,ThemeContextStage,interpretTheme;
try{
  ({presentContext}=load(path.join(root,'lib/theme-context/presentation.ts')));
  ({ThemeContextStage}=load(path.join(root,'components/homepage-jawad/theme-context-stage.tsx')));
  ({interpretTheme}=load(path.join(root,'lib/byod/metric-interpretation.ts')));
}finally{Module._load=original;}
// Synthetic presentation-only fixtures. No filesystem data authority, DB or network.
const dto=(patch={})=>({schemaVersion:'theme-context-view.v1',theme:'AI',name:'合成主题',researchAsOf:'2026-09-10',marketDataCutoff:'2026-09-09',marketDataAsOf:'2026-09-09',configuredCount:20,eligibleCount:20,availableCount:12,medianReturn20:-.08,outperformFraction:.25,benchmark:{code:'123456',name:'合成比较基准',return20:.01,windowStart:'2026-08-12'},stale:true,updateFailed:true,events:[],watch:[],...patch});
const html=(data=dto(),locale='zh',props={})=>renderToStaticMarkup(React.createElement(ThemeContextStage,{state:{kind:'data',key:'synthetic',data},locale,...props}));
const details=(markup,attr)=>markup.match(new RegExp(`<details[^>]*${attr}[^>]*>[\\s\\S]*?</details>`))?.[0]??'';
const visible=markup=>markup.replace(/<details[^>]*>[\s\S]*?<\/details>/g,match=>match.match(/<summary[^>]*>[\s\S]*?<\/summary>/)?.[0]??'');

test('copy cleanup keeps four human method blocks and positive input explanations in both languages',()=>{
 for(const locale of ['zh','en']){const out=html(dto(),locale),a=details(out,'data-context-explanation'),b=details(out,'data-context-method');
 assert.equal((a.match(/<p>/g)??[]).length,4);assert.match(a,locale==='zh'?/这些指标描述当前状态，不代表未来收益。/:/These indicators describe the current state, not future returns\./);
 assert.equal((b.match(/<dt>/g)??[]).length,4);assert.match(b,locale==='zh'?/数据范围[\s\S]*判断依据[\s\S]*当前判断[\s\S]*简化计算规则/:/Data scope[\s\S]*Judgment inputs[\s\S]*Current judgment[\s\S]*Calculation summary/);
 assert.match(b,/12\/20/);assert.match(b,/-8%/);assert.match(b,/25%/);assert.match(b,/1%/);assert.doesNotMatch(b,/schemaVersion|ruleVersion|medianReturn20|outperformFraction|stale|updateFailed|REAL|PARTIAL|series|provider/);
 }
});

test('default production render has a meaningful sentence before facts and two closed disclosure layers',()=>{
  const out=html(),main=visible(out);
  assert.match(main,/data-context-meaning[^>]*>[^<]*典型样本表现[^<]*少数[^<]*合成比较基准/);
  assert.match(out,/<details[^>]*data-context-explanation/);
  assert.match(out,/<summary[^>]*>怎么看这个判断？<\/summary>/);
  assert.match(out,/<details[^>]*data-context-method/);
  assert.match(out,/<summary>数据与方法<\/summary>/);
  assert.doesNotMatch(out,/<details[^>]*\bopen(?:=|\s|>)/);
  assert.ok(out.indexOf('data-context-meaning')<out.indexOf('收益中位数'));
  assert.doesNotMatch(main,/product-interpretation\.v1|theme-context-view\.v1|至少5|配置 20|truncated/);
});

test('primary facts use short labels and values; original statistical sentences stay in methodology only',()=>{
  const out=html(),main=visible(out);
  assert.match(main,/data-context-facts/);assert.match(main,/<dt>近20个交易日表现<\/dt>/);
  assert.match(main,/<dd>-8%/);assert.match(main,/成分股收益中位数/);
  assert.match(main,/<dt>跑赢合成比较基准的比例<\/dt>/);assert.match(main,/<dd>25%/);
  assert.doesNotMatch(main,/可用样本近20个交易日收益中位数|配置|统计口径/);
  assert.match(details(out,'data-context-method'),/20日收益中位数/);
});

test('weak/strong/neutral/mixed meanings are real-data-derived while original interpretation remains byte-equivalent',()=>{
  for(const [m,p] of [[-.08,.25],[.08,.75],[0,.5],[.08,.25],[-.08,.75]])for(const locale of ['zh','en']){
    const d=dto({medianReturn20:m,outperformFraction:p}),v=presentContext(d,locale);
    const expected=interpretTheme({medianReturn20:m,outperformFraction:p,availableCount:d.availableCount,eligibleCount:d.eligibleCount,marketDataAsOf:d.marketDataAsOf,researchAsOf:d.researchAsOf,windowStart:d.benchmark.windowStart,benchmark:{id:d.benchmark.code,name:d.benchmark.name},sameWindow:true,freshness:{stale:d.stale,updateFailed:d.updateFailed}},locale);
    assert.deepEqual(v.interpretation,expected);
    assert.equal(typeof v.meaning,'string');assert.notEqual(v.meaning,expected.label);
    assert.ok(v.meaning.includes(d.benchmark.name));
  }
});

for(const [m,p,absolute,relative] of [[.08,.25,'典型样本表现为正','少数'],[-.08,.75,'典型样本表现为负','多数']]){
  test(`mixed counterexample ${m}/${p} keeps absolute performance separate from same-window comparison`,()=>{
    const v=presentContext(dto({medianReturn20:m,outperformFraction:p}),'zh');
    assert.equal(v.interpretation.bucket,'mixed');assert.equal(typeof v.meaning,'string');
    assert.ok(v.meaning.includes(absolute));assert.ok(v.meaning.includes(relative));
    assert.match(v.meaning,/同期.*合成比较基准/);
    assert.doesNotMatch(v.meaning,/多数.*下跌|普涨|普跌|全市场|个股分化|买入|卖出/);
  });
}

test('human explanation teaches median and relative denominator without exposing threshold prose as the first explanation',()=>{
  const out=html(),explanation=details(out,'data-context-explanation');
  assert.match(explanation,/典型|中间/);assert.match(explanation,/可用样本/);assert.match(explanation,/相对大盘/);
  assert.match(explanation,/未来|预测/);assert.doesNotMatch(explanation,/至少5|≤40|≥60|product-interpretation/);
});

test('method copy retains real inputs and dates while raw metadata stays off the display',()=>{
  const d=dto(),out=details(html(d),'data-context-method');
  for(const field of ['12/20','合成比较基准','2026-09-09','2026-09-10','-8%','25%','1%'])assert.ok(out.includes(field),field);
  assert.doesNotMatch(out,/schemaVersion|stale|updateFailed|ruleVersion/);
  assert.match(presentContext(d,'zh').interpretation.howToRead,/至少5/);
});

test('dated stale state stays eligible with visible warning; official events remain empty',()=>{
  const out=html(),main=visible(out);
  assert.match(main,/数据更新暂时受限/);assert.match(main,/行情截至.*2026-09-09.*研究日期.*2026-09-10/);
  assert.match(main,/data-context-meaning/);assert.doesNotMatch(main,/今日|今天|实时/);
  assert.doesNotMatch(out,/data-context-event=/);assert.equal(presentContext(dto(),'zh').events.length,0);
});

test('invalid values/insufficient samples never become weak or fabricated finite facts',()=>{
  for(const patch of [{availableCount:4},{medianReturn20:null},{medianReturn20:NaN},{outperformFraction:Infinity},{benchmark:null},{eligibleCount:0}]){
    const v=presentContext(dto(patch),'zh');assert.equal(v.interpretation.eligible,false);
    assert.equal(typeof v.meaning,'string');assert.match(v.meaning,/不足|不完整|无法/);
    assert.doesNotMatch(v.meaning,/偏弱|多数|少数/);
    assert.doesNotMatch(v.priceFacts.join(' '),/NaN|Infinity|∞/);
  }
});

test('missing/invalid/mismatch states stay honest and never replace them with another Theme summary',()=>{
  for(const kind of ['missing','error']){
    const out=html(dto(),'zh',{state:{kind,key:'synthetic'},selection:{theme:'medical',name:'医疗',entries:[],availableCount:7,viewStatus:'ready',onChange(){}}});
    assert.match(out,/暂无可用.*主题汇总|主题汇总暂时不可用/);assert.match(out,/不代表.*股票/);
    assert.doesNotMatch(out,/data-context-meaning|偏弱/);
  }
  const invalid=html(dto(),'zh',{selection:{theme:'invalid',name:'未配置',entries:[],availableCount:null,viewStatus:'invalid',onChange(){}}});
  assert.match(invalid,/所选主题未配置/);assert.doesNotMatch(invalid,/data-context-meaning/);
  const mismatch=html(dto(),'zh',{selection:{theme:'medical',name:'医疗',entries:[],availableCount:7,viewStatus:'ready',onChange(){}}});
  assert.match(mismatch,/aria-busy="true"/);assert.doesNotMatch(mismatch,/data-context-meaning/);
});

test('English uses actual benchmark identity, two native disclosures and conservative interpretation',()=>{
  const out=html(dto(),'en'),main=visible(out);
  assert.match(main,/typical sample.*negative/);assert.match(main,/minority.*same-window.*合成比较基准/);
  assert.match(out,/How should I read this judgment\?/);assert.match(out,/Data &amp; Method/);
  assert.doesNotMatch(main,/CSI 300|000300|most stocks fell|strong dispersion/);
});

test('event dates, original titles, rights and source references remain independently recoverable',()=>{
  const event={id:'a'.repeat(64),title:'合成原始标题',summary:'合成有限摘要',url:'https://example.com/official',sourceName:'合成来源',knownAt:'2026-09-08T12:00:00+08:00',publishedAt:'2026-09-07',eventDate:'2026-09-20',rights:'VERIFIED',facts:[{fact:'合成有限摘要',sourceRef:'https://example.com/official'}]};
  const out=html(dto({events:[event],watch:[{id:event.id,eventDate:event.eventDate}]}));
  for(const value of [event.title,event.summary,event.url,event.knownAt,event.publishedAt,event.eventDate,event.rights])assert.ok(out.includes(value),value);
  assert.equal((out.match(/data-context-event=/g)??[]).length,1);
  assert.match(out,/<li>合成有限摘要[\s\S]*?sourceRef[\s\S]*?href="https:\/\/example.com\/official"[\s\S]*?<\/li>/);
});

test('each freshness flag and three separate date owners retain their own meaning',()=>{
  for(const [stale,updateFailed] of [[true,false],[false,true],[false,false]])for(const locale of ['zh','en']){
    const d=dto({stale,updateFailed,marketDataAsOf:'2026-09-07',marketDataCutoff:'2026-09-09',researchAsOf:'2026-09-10',availableCount:20}),out=html(d,locale),main=visible(out);
    assert.equal(out.includes('data-context-update-warning'),stale||updateFailed);
    assert.match(main,/2026-09-07.*2026-09-10/);assert.doesNotMatch(main,/2026-09-09/);
    const method=details(out,'data-context-method');
    for(const value of ['2026-09-07','2026-09-09','2026-09-10','1%','20/20'])assert.ok(method.includes(value),value);
    assert.doesNotMatch(method,/stale|updateFailed|marketDataAsOf/);
  }
});

test('missing benchmark keeps absolute facts but never asserts supported relative facts in the default render',()=>{
  const out=html(dto({benchmark:null})),main=visible(out),method=details(out,'data-context-method');
  assert.match(main,/近20个交易日表现/);assert.match(main,/-8%/);
  assert.doesNotMatch(main,/跑赢|同一窗口比较/);
  assert.match(method,/比较基准暂不可用/);
  assert.match(method,/暂时无法判断/);
  assert.doesNotMatch(method,/MISSING_METADATA|benchmark.name/);
});
