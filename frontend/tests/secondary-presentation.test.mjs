import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import ts from 'typescript';
const path='src/lib/research-dashboard/secondary-presentation.ts';
const helper=existsSync(path)?await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText).toString('base64')):{};
test('score display deliberately truncates hundredths without changing raw factors',()=>{
 assert.equal(typeof helper.formatDemoScore,'function');
 for(const [input,output] of [[.715,'0.71'],.35*.9+.15*.4+.3*.7+.2*.65].map((v,i)=>i===0?v:[v,'0.71']))assert.equal(helper.formatDemoScore(input),output);
 assert.equal(helper.formatDemoScore(.29),'0.29');assert.equal(helper.formatDemoScore(1),'1.00');
});
test('responsive plot has pixel-sized coordinates and readable axis font at360/390/desktop',()=>{
 assert.equal(typeof helper.relativePlotGeometry,'function');
 for(const width of [280,310,680,900]){const g=helper.relativePlotGeometry(width);assert.equal(g.width,width);assert.ok(g.fontSize>=12);assert.ok(g.right<width);assert.ok(g.left>=32);assert.ok(g.right-g.left>200);}
});
test('stock-only coverage never claims shared observations',()=>{
 assert.equal(typeof helper.relativeCoverageLabel,'function');
 assert.equal(helper.relativeCoverageLabel(58,false,'zh'),'58 个股记录 · PARTIAL');
 assert.equal(helper.relativeCoverageLabel(56,true,'en'),'56 shared records · PARTIAL');
});
test('zero usable observations are pending, never partial coverage',()=>{
 assert.equal(helper.relativeCoverageLabel(0,false,'zh'),'个股记录 · 待接入');
 assert.equal(helper.relativeCoverageLabel(0,false,'en'),'Stock records · not connected');
 const source=readFileSync('src/components/research-workspace/secondary-analytics.tsx','utf8');
 assert.match(source,/data-data-state=\{points.length>0\?'PARTIAL':'待接入'\}/);
});
test('Secondary canvas owns its full grid cell and Dock has deliberate padding',()=>{
 const css=readFileSync('src/components/research-workspace/secondary-analytics.module.css','utf8');
 assert.match(css,/\.graphWrap \[data-relationship-graph\]\s*\{[^}]*width:100%[^}]*max-width:none/s);
 assert.match(css,/grid-template-columns:minmax\(0,7fr\) minmax\(0,3fr\)/);
 assert.match(css,/\.intelligence\{padding:24px 28px/);
});
test('normal screen has no audit UI and factor explanation is collapsed native details',()=>{
 const page=readFileSync('src/components/research-dashboard/stock-research-dashboard.tsx','utf8');
 assert.doesNotMatch(page,/<RawEvidenceMethodology|data-secondary-supporting-evidence|data-historical-context-audit/);
 const graph=readFileSync('src/components/research-workspace/secondary-relationship.tsx','utf8');
 assert.match(graph,/<details[^>]*data-score-explanation/);assert.match(graph,/关联分怎么算？/);assert.doesNotMatch(graph,/<details[^>]*\bopen/);
});
