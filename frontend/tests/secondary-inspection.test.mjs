import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';import ts from 'typescript';
const path='src/lib/research-dashboard/secondary-inspection.ts';
const h=existsSync(path)?await import('data:text/javascript;base64,'+Buffer.from(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext}}).outputText).toString('base64')):{};
const points=[{date:'2026-01-01',stock:100,theme:100},{date:'2026-01-03',stock:110,theme:null},{date:'2026-01-20',stock:120,theme:105}];
test('dual badges separate near/equal/boundary values without changing true guide coordinates',()=>{
 assert.equal(typeof h.dualInspectionBadges,'function');
 for(const [stock,theme] of [[200,200],[200,202],[116,116],[324,324],[140,280],[280,140]]){
  const b=h.dualInspectionBadges(stock,theme,116,324);assert.equal(b.stock.trueY,stock);assert.equal(b.theme.trueY,theme);
  assert.ok(Math.abs(b.stock.badgeY-b.theme.badgeY)>=28);for(const item of [b.stock,b.theme])assert.ok(item.badgeY-12>=116&&item.badgeY+12<=324);
 }
 assert.equal(h.dualInspectionBadges(200,null,116,324).theme,null);
});
test('one adaptive tooltip flips sides and stays clear of both true points at first/middle/latest',()=>{
 assert.equal(typeof h.placeInspectionTooltip,'function');
 for(const width of [280,310,700])for(const x of [56,width/2,width-12]){
  const box=h.placeInspectionTooltip(width,370,x,[160,280],Math.min(220,width-72),98);
  assert.ok(box.left>=0&&box.top>=0&&box.left+box.width<=width&&box.top+box.height<=370);
  for(const y of [160,280])assert.ok(!(x>=box.left-6&&x<=box.left+box.width+6&&y>=box.top-6&&y<=box.top+box.height+6));
 }
 const first=h.placeInspectionTooltip(700,370,56,[180,220],220,98),last=h.placeInspectionTooltip(700,370,688,[180,220],220,98);
 assert.ok(first.left>56);assert.ok(last.left+last.width<688);assert.notEqual(first.left,last.left);
});
test('production renders two true horizontals and badges, one fullplot vertical and adaptive tooltip',()=>{
 const s=readFileSync('src/components/research-workspace/secondary-analytics.tsx','utf8').split('export function SecondaryRelative')[1];
 assert.match(s,/data-inspection-horizontal="stock"/);assert.match(s,/data-inspection-horizontal="theme"/);
 assert.match(s,/data-inspection-value-badge="stock"/);assert.match(s,/data-inspection-value-badge="theme"/);
 assert.match(s,/data-inspection-vertical[^>]*y1=\{geometry.plotTop\}/);
 assert.equal((s.match(/data-relative-tooltip/g)||[]).length,1);assert.match(s,/placeInspectionTooltip\(/);
});
test('adaptive tooltip never obscures displaced Y axis badges in narrow collision case',()=>{
 const badges=h.dualInspectionBadges(150,151,116,324),tooltip=h.placeInspectionTooltip(318,370,180,[150,151],220,98);
 for(const b of [badges.stock,badges.theme])assert.ok(tooltip.left>=56||tooltip.top+tooltip.height<=b.badgeY-12||tooltip.top>=b.badgeY+12);
});
test('latest trough/rebound and June peak remain unobscured using existing free band',()=>{
 // Production1440 chart measurements: latest stock83.64/theme90.02. Plot starts116.
 const width=980.828125,latestX=968.828125;
 const latest=h.placeInspectionTooltip(width,370,latestX,[263.25564484786184,229.432181747458],220,82,116);
 assert.ok(latest.top+latest.height<=104,'tooltip must clear the entire plotted trend, not only active endpoints');
 const peak=h.placeInspectionTooltip(width,370,423.3576600609756,[172.2460288604993,144.61886540535312],220,98,116);
 assert.ok(peak.top+peak.height<=104);
 assert.notEqual(latest.left,peak.left,'safe band retains selected-date horizontal placement');
 const realShape=[[56,176.54877574815393],[423.3576600609756,172.2460288604993],[456.7538109756098,136.1290322580645],[523.546112804878,143.23508393616098],[968.828125,263.25564484786184]];
 for(const box of [latest,peak])for(let i=1;i<realShape.length;i++)assert.ok(box.top+box.height<Math.min(realShape[i-1][1],realShape[i][1]));
});
test('latest valid record defaults immediately and subject/data identity resets stale selection',()=>{assert.equal(typeof h.resolveInspection,'function');assert.equal(h.resolveInspection(points,null,'a').date,'2026-01-20');assert.equal(h.resolveInspection(points,{key:'a',date:'2026-01-03'},'a').date,'2026-01-03');assert.equal(h.resolveInspection(points,{key:'a',date:'2026-01-03'},'b').date,'2026-01-20');});
test('nearest selection uses elapsed dates, not uniform record slots',()=>{assert.equal(h.nearestInspection(points,.2).date,'2026-01-03');assert.equal(h.nearestInspection(points,1).date,'2026-01-20');assert.equal(h.nearestInspection(points,-1).date,'2026-01-01');});
test('tap commits only short stationary gesture, vertical scroll cannot scramble date',()=>{assert.equal(h.isInspectionTap({x:20,y:20},{x:24,y:24}),true);assert.equal(h.isInspectionTap({x:20,y:20},{x:20,y:45}),false);assert.equal(h.isInspectionTap(null,{x:20,y:20}),false);});
test('keyboard clamps at boundaries and supports Home End',()=>{assert.equal(h.keyboardInspection(points,points[0],'ArrowLeft').date,points[0].date);assert.equal(h.keyboardInspection(points,points[2],'Home').date,points[0].date);assert.equal(h.keyboardInspection(points,points[0],'End').date,points[2].date);assert.equal(h.keyboardInspection(points,points[0],'ArrowRight').date,points[1].date);});
test('empty/single/invalid points never yield stale or nonfinite inspection',()=>{assert.equal(h.resolveInspection([],null,'x'),null);assert.equal(h.resolveInspection([points[1]],null,'x').theme,null);assert.equal(h.resolveInspection([{date:'bad',stock:NaN,theme:null}],null,'x'),null);});
test('invalid-only records yield no drawable points and pending production coverage',()=>{
 const invalid=[{date:'bad',stock:NaN,theme:null}];
 assert.equal(h.validInspectionPoints(invalid).length,0);
 const s=readFileSync('src/components/research-workspace/secondary-analytics.tsx','utf8').split('export function SecondaryRelative')[1];
 assert.match(s,/data-data-state=\{points.length>0\?'PARTIAL':'待接入'\}/);
 assert.doesNotMatch(s,/data-data-state=\{relative.length/);
});
test('dock exposes metrics only on their exact date and preserves missing theme',()=>{const metrics={date:'2026-01-20',position:.8,activityRatio:1.4};assert.deepEqual(h.inspectionSummary(points[1],metrics),{date:'2026-01-03',stock:110,theme:null,gap:null,position:null,activityRatio:null});assert.equal(h.inspectionSummary(points[2],metrics).gap,15);assert.equal(h.inspectionSummary(points[2],metrics).activityRatio,1.4);});
test('axis badges and reserved tooltip remain within narrow plot without covering stock point',()=>{for(const width of [280,310,700])for(const px of [0,width/2,width]){const g=h.inspectionGeometry(width,px);assert.ok(g.dateBadgeX>=0&&g.dateBadgeX+100<=width);assert.ok(g.tooltipWidth<=width);assert.ok(g.plotTop>=g.tooltipBottom+12);}});
test('production chart owns keyboard/touch selection and has no range slider or latest MetricBars dock',()=>{const s=readFileSync('src/components/research-workspace/secondary-analytics.tsx','utf8').split('export function SecondaryRelative')[1];assert.doesNotMatch(s,/type="range"|<MetricBars/);assert.match(s,/onPointerUp=/);assert.match(s,/onPointerCancel=/);assert.match(s,/onKeyDown=/);assert.match(s,/data-inspection-date/);});
