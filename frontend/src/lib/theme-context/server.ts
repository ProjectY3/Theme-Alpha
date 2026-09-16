import 'server-only';
import {createHash} from 'node:crypto';
import {lstat,open,realpath} from 'node:fs/promises';
import path from 'node:path';
import {CONTEXT_LIMIT,checkedQuery,day,ensure,fields,hash,integer,list,object,parseJSON,publicURL,text,theme,validateDTO} from './contract';
import type {ContextDTO,ContextEvent,ContextQuery,Row} from './contract';

const sha=(bytes:Uint8Array|string)=>createHash('sha256').update(bytes).digest('hex');
// Used only for metadata without ambiguous Python floats, and structural equality.
function canonical(v:unknown):string {
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  if(v!==null&&typeof v==='object'){const r=object(v);return '{'+Object.keys(r).sort().map(k=>JSON.stringify(k)+':'+canonical(r[k])).join(',')+'}';}
  ensure(v===null||typeof v==='boolean'||typeof v==='string'||(typeof v==='number'&&Number.isFinite(v)));return JSON.stringify(v);
}
const same=(a:unknown,b:unknown)=>ensure(canonical(a)===canonical(b));
const rows=(v:unknown,max:number,min=0)=>list(v,max,min).map(object);
const shiftDay=(d:string,n:number)=>new Date(Date.parse(day(d)+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
/** Preserve microseconds for knownAt ordering; JS Date alone loses the last three digits. */
function stamp(v:unknown):{micros:bigint;iso:string;date:string} {
  const s=text(v,40),m=/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|([+-])(\d{2}):(\d{2}))$/.exec(s);
  ensure(m);day(m[1]);ensure(+m[2]<24&&+m[3]<60&&+m[4]<60&&(!m[8]||(+m[8]<24&&+m[9]<60)));
  const fraction=(m[5]??'').padEnd(6,'0');
  const offset=m[6]==='Z'?0:(m[7]==='-'?-1:1)*(+m[8]*60 + +m[9]);
  const ms=Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`)-offset*60000;
  ensure(Number.isFinite(ms));const local=new Date(ms+8*3600000).toISOString().slice(0,19);day(local.slice(0,10));
  return {micros:BigInt(ms)*BigInt(1000)+BigInt(fraction),iso:local+(+fraction?'.'+fraction:'')+'+08:00',date:local.slice(0,10)};
}
function policy(raw:unknown):Row {
  const registry=object(raw);ensure(Object.keys(registry).length<=32);
  for(const [id,v] of Object.entries(registry)){
    text(id,80);const s=fields(v,['name','type','origins','rightsStatus'],['rightsEvidence']);text(s.name);ensure(['official','company','media','industry'].includes(text(s.type,40))&&['UNVERIFIED','VERIFIED'].includes(text(s.rightsStatus)));
    const origins=list(s.origins,16,1);for(const origin of origins)ensure(publicURL(origin).origin===origin);
    if(s.rightsStatus==='VERIFIED')ensure(origins.includes(publicURL(s.rightsEvidence).origin));
    if(s.rightsEvidence!==undefined)publicURL(s.rightsEvidence);
  }
  return registry;
}
function membership(raw:unknown,research?:string):Row {
  const m=fields(raw,['theme','name','digest','revisionDate','membershipHistoryVerified','members']);theme(m.theme);text(m.name);hash(m.digest);day(m.revisionDate);ensure(m.membershipHistoryVerified===false&&(!research||(m.revisionDate as string)<=research));
  const codes=new Set<string>();for(const s of rows(m.members,1000,1)){fields(s,['code','name','market']);ensure(/^\d{6}$/.test(text(s.code,6))&&!codes.has(s.code as string)&&['sh','sz'].includes(text(s.market)));codes.add(s.code as string);text(s.name,120);}return m;
}
type EventRow=Row&{recordId:string;eventKey:string;sourceId:string;knownAt:string;eventDate:string|null;sourceType:string;entities:Row[];themeLinks:Row[];statements:{fact:string;sourceRef:string}[];supersedes?:string};
function event(raw:unknown,registry:Row):EventRow {
  const r=fields(raw,['eventKey','sourceId','url','originalTitle','publishedAt','precision','knownAt','retrievedAt','eventDate','entities','themeLinks','statements','sourceContentHash','schemaVersion','recordId','sourceName','sourceType','rightsStatus'],['supersedes']);
  const s=object(registry[text(r.sourceId,80)]);text(r.eventKey,160);text(r.originalTitle);ensure(list(s.origins,16,1).includes(publicURL(r.url).origin));
  ensure(r.schemaVersion==='theme-context-event.v1');for(const [key,policyKey] of [['sourceName','name'],['sourceType','type'],['rightsStatus','rightsStatus']])ensure(r[key]===s[policyKey]);
  ensure(r.precision==='date'||r.precision==='timestamp');
  const published=r.precision==='date'?stamp(day(r.publishedAt)+'T23:59:59.999999+08:00'):stamp(r.publishedAt);
  const known=stamp(r.knownAt),retrieved=stamp(r.retrievedAt);ensure(known.micros>=published.micros&&retrieved.micros>=known.micros&&known.iso===r.knownAt&&retrieved.iso===r.retrievedAt);
  if(r.precision==='timestamp')ensure(published.iso===r.publishedAt);if(r.eventDate!==null)day(r.eventDate);
  const entities=rows(r.entities,16,1),seen=new Set<string>();
  for(const e of entities){fields(e,['code','name','type']);text(e.code,80);text(e.name,120);ensure(['stock','theme','industry'].includes(text(e.type)));if(e.type==='stock')ensure(/^\d{6}$/.test(e.code as string));const key=canonical([e.type,e.code]);ensure(!seen.has(key));seen.add(key);}
  for(const l of rows(r.themeLinks,8,1)){fields(l,['theme','mappingReason','relevance']);text(l.theme,80);text(l.mappingReason,240);ensure(l.relevance==='HIGH'||l.relevance==='MEDIUM');}
  for(const f of rows(r.statements,12,1)){fields(f,['fact','sourceRef']);text(f.fact,240);ensure(f.sourceRef===r.url);}
  for(const k of ['entities','themeLinks','statements'])same(r[k],[...r[k] as unknown[]].sort((a,b)=>canonical(a)<canonical(b)?-1:canonical(a)>canonical(b)?1:0));
  hash(r.sourceContentHash);hash(r.recordId);if(r.supersedes!==undefined)hash(r.supersedes);
  const semantic=Object.fromEntries(Object.entries(r).filter(([k])=>k!=='recordId'&&k!=='retrievedAt'));ensure(sha(canonical(semantic))===r.recordId);
  return r as EventRow;
}
function eventProjection(raw:unknown,registry:Row,research:string,themeId:string,window:number,method:string){
  const all=rows(raw,10000).map(r=>event(r,registry)),byId=new Map<string,EventRow>();
  for(const r of all){const prior=byId.get(r.recordId);if(prior)same(Object.fromEntries(Object.entries(prior).filter(([k])=>k!=='retrievedAt')),Object.fromEntries(Object.entries(r).filter(([k])=>k!=='retrievedAt')));else byId.set(r.recordId,r);}
  const eligible=[...byId.values()].filter(r=>stamp(r.knownAt).date<=research),ids=new Map(eligible.map(r=>[r.recordId,r]));
  const keys=new Map<string,string>(),roots=new Set<string>(),replaced=new Set<string>();
  const identity=(r:EventRow)=>canonical([r.eventKey,r.entities.map(e=>[e.type,e.code]),r.eventDate]);
  for(const r of eligible){const sig=identity(r),prior=keys.get(r.eventKey);ensure(prior===undefined||prior===sig);keys.set(r.eventKey,sig);
    if(r.supersedes){const parent=ids.get(r.supersedes);ensure(parent&&parent.sourceId===r.sourceId&&identity(parent)===sig&&stamp(parent.knownAt).micros<stamp(r.knownAt).micros&&!replaced.has(r.supersedes));replaced.add(r.supersedes);}
    else {const root=canonical([r.sourceId,sig]);ensure(!roots.has(root));roots.add(root);}
  }
  const groups=new Map<string,EventRow[]>(),lower=shiftDay(research,1-window);
  for(const r of eligible)if(!replaced.has(r.recordId)&&stamp(r.knownAt).date>=lower&&r.themeLinks.some(l=>l.theme===themeId)){const group=groups.get(r.eventKey)??[];group.push(r);groups.set(r.eventKey,group);}
  const priority=(r:EventRow)=>r.sourceType==='official'?0:1;
  const lexical=(a:string,b:string)=>a<b?-1:a>b?1:0;
  const selected=[...groups.values()].map(refs=>refs.sort((a,b)=>priority(a)-priority(b)||lexical(a.recordId,b.recordId))).sort((a,b)=>{
    const p=a[0],q=b[0],high=(r:EventRow)=>r.themeLinks.some(l=>l.theme===themeId&&l.relevance==='HIGH')?0:1;
    const t=stamp(p.knownAt).micros-stamp(q.knownAt).micros;
    return priority(p)-priority(q)||high(p)-high(q)||(t>0?-1:t<0?1:0)||lexical(p.recordId,q.recordId);
  }).slice(0,3);
  const used=new Set(selected.flat().map(r=>r.recordId)),pending=[...used];
  while(pending.length){const parent=byId.get(pending.pop()!)?.supersedes;if(parent&&!used.has(parent)){ensure(byId.has(parent));used.add(parent);pending.push(parent);}}
  same(all,[...used].sort().map(id=>byId.get(id)));
  const catalysts=selected.map(refs=>{const p=refs[0];return {eventKey:p.eventKey,primaryRecordId:p.recordId,supportingRecordIds:refs.slice(1).map(r=>r.recordId),summary:p.statements[0].fact,statements:p.statements,knownAt:p.knownAt,eventDate:p.eventDate,asOf:research,calculationVersion:method,source:refs.map(r=>r.recordId)};});
  const watch=selected.filter(refs=>refs[0].eventDate!==null&&refs[0].eventDate!>research).map(refs=>({eventKey:refs[0].eventKey,eventDate:refs[0].eventDate,state:'ANNOUNCED',asOf:research,source:[refs[0].recordId],calculationVersion:method}));
  const events:ContextEvent[]=selected.map(([r])=>({id:r.recordId,title:r.originalTitle as string,summary:r.statements[0].fact,url:r.url as string,sourceName:r.sourceName as string,knownAt:r.knownAt,publishedAt:r.publishedAt as string,eventDate:r.eventDate,rights:r.rightsStatus as ContextEvent['rights'],facts:r.statements}));
  return {catalysts,watch,events,displayWatch:watch.map(w=>({id:w.source[0],eventDate:w.eventDate!}))};
}
const timeKeys=['researchAsOf','requestedMarketDataCutoff','marketDataAsOf'];
export function validatePublishedBytes(bytes:Buffer,digest:string,memberRaw:unknown,registryRaw:unknown):ContextDTO {
  ensure(Buffer.isBuffer(bytes)&&bytes.length<=CONTEXT_LIMIT&&sha(bytes)===hash(digest));
  const raw=parseJSON(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)),v=object(raw);
  ensure(v.schemaVersion==='theme-context.v1'||v.schemaVersion==='theme-context.v2');const v2=v.schemaVersion==='theme-context.v2',method=v.schemaVersion;
  fields(v,['schemaVersion','theme','requestedAsOf','snapshotAsOf','priceObservedDate','publishedAt','sourceFreshness','status','membership','priceParticipation','marketBehavior','catalysts','risks','watchNext','coverage','sourceRefs','methodVersion','sourcePolicyDigest',...(v2?timeKeys:[])]);
  const research=day(v.snapshotAsOf),member=membership(memberRaw,research),registry=policy(registryRaw);
  same(v.membership,member);same(v.theme,{id:member.theme,name:member.name});ensure(v.sourcePolicyDigest===sha(canonical(registry))&&v.requestedAsOf===research&&v.methodVersion===method&&v.marketBehavior===null);
  const published=stamp(v.publishedAt);ensure(published.date>=research&&published.iso===v.publishedAt);
  const p=fields(v.priceParticipation,['eligibleCount','availableCount','medianReturn20','outperformFraction','exclusions','priceObservedDate','windowStart','adjustmentBasis','asOf','calculationVersion','source',...(v2?timeKeys:[])]);
  const version=v2?'theme-cross-section.v2':'theme-cross-section.v1';ensure(p.calculationVersion===version&&p.asOf===research&&v.priceObservedDate===p.priceObservedDate);
  const cutoff=v2?day(p.requestedMarketDataCutoff):research;ensure(cutoff<=research);
  if(v2){for(const k of timeKeys)ensure(v[k]===p[k]);ensure(p.researchAsOf===research&&p.marketDataAsOf===p.priceObservedDate);}
  const source=fields(p.source,['publicationRevision','publicationDigest']);integer(source.publicationRevision,1);hash(source.publicationDigest);
  const eligible=integer(p.eligibleCount,1,1000),available=integer(p.availableCount,0,eligible);ensure(eligible===list(member.members,1000).length);
  for(const name of ['medianReturn20','outperformFraction']){
    const keys=['asOf','source','calculationVersion',...(v2?timeKeys:[])],metric=fields(p[name],['value','validCount',...keys]);ensure(integer(metric.validCount)===available);for(const k of keys)same(metric[k],p[k]);
    if(!available)ensure(metric.value===null);else {const n=metric.value;ensure(typeof n==='number'&&Number.isFinite(n)&&(name==='outperformFraction'?n>=0&&n<=1:n> -1));}
  }
  const reasons=['NOT_PRESENT','CALENDAR_INCOMPLETE','ADJUSTMENT_INCOMPATIBLE','VINTAGE_NOT_KNOWN','DUPLICATE_DATE','WINDOW_INCOMPLETE','SUSPENDED','QUALITY_INVALID','PRICE_INVALID'];
  const excluded=rows(p.exclusions,1000),codes=new Set<string>(),memberCodes=new Set(rows(member.members,1000).map(r=>r.code));ensure(excluded.length===eligible-available);
  for(const e of excluded){fields(e,['code','reason']);const code=text(e.code,6);ensure(memberCodes.has(code)&&!codes.has(code)&&[...reasons,...reasons.map(r=>'BENCHMARK_'+r)].includes(text(e.reason)));codes.add(code);}
  if(available)ensure(day(p.windowStart)<day(p.priceObservedDate)&&day(p.priceObservedDate)<=cutoff&&['RAW','FORWARD'].includes(text(p.adjustmentBasis)));else for(const k of ['windowStart','priceObservedDate','adjustmentBasis'])ensure(p[k]===null);
  const coverage=fields(v.coverage,['eligibleCount','availableCount','eventWindowDays','eventWindowStart','eventCount','fundFlow','themeIndex','news','membership']),window=integer(coverage.eventWindowDays);ensure([30,60,90].includes(window));
  const events=eventProjection(v.sourceRefs,registry,research,member.theme as string,window,method);
  same(v.catalysts,events.catalysts);same(v.watchNext,events.watch);
  same(v.risks,available&&available<eligible?[{kind:'COVERAGE_LIMIT',availableCount:available,eligibleCount:eligible,asOf:research,source:p.source,calculationVersion:version}]:[]);
  same(coverage,{eligibleCount:eligible,availableCount:available,eventWindowDays:window,eventWindowStart:shiftDay(research,1-window),eventCount:events.events.length,fundFlow:'MISSING',themeIndex:'MISSING',news:events.events.length?'PARTIAL':'MISSING',membership:'PARTIAL'});
  const health=fields(v.sourceFreshness,['state','asOf','stale','updateFailed']);ensure(typeof health.stale==='boolean'&&typeof health.updateFailed==='boolean'&&health.asOf===research&&health.state===(health.stale||health.updateFailed?'STALE':'AS_OF'));ensure(v.status===(available||events.events.length?'PARTIAL':'MISSING'));
  return validateDTO({schemaVersion:'theme-context-view.v1',theme:member.theme,name:member.name,researchAsOf:research,marketDataCutoff:cutoff,marketDataAsOf:p.priceObservedDate,configuredCount:list(member.members,1000).length,benchmark:null,eligibleCount:eligible,availableCount:available,medianReturn20:object(p.medianReturn20).value,outperformFraction:object(p.outperformFraction).value,stale:health.stale,updateFailed:health.updateFailed,events:events.events,watch:events.displayWatch},{theme:member.theme as string,asOf:research});
}

/** No discovery or default data path. All locations belong to the external server config. */
async function custody(filename:string):Promise<void> {
  ensure(path.isAbsolute(filename)&&!filename.startsWith('\\\\')&&!filename.startsWith('//'));
  let current=filename;
  for(;;){const stat=await lstat(current);ensure(!stat.isSymbolicLink());const parent=path.dirname(current);if(parent===current)break;current=parent;}
  ensure(path.normalize(await realpath(filename)).toLowerCase()===path.normalize(filename).toLowerCase());
}
async function boundedRead(filename:string):Promise<Buffer> {
  await custody(filename);const stream=await open(filename,'r');
  try {const before=await stream.stat();ensure(before.isFile()&&before.size<=CONTEXT_LIMIT&&before.nlink===1);const buffer=Buffer.alloc(CONTEXT_LIMIT+1);let offset=0;
    while(offset<buffer.length){const r=await stream.read(buffer,offset,buffer.length-offset,null);if(!r.bytesRead)break;offset+=r.bytesRead;}
    ensure(offset<=CONTEXT_LIMIT&&offset===before.size);const after=await stream.stat(),current=await lstat(filename);ensure(before.ino===after.ino&&before.size===after.size&&before.mtimeMs===after.mtimeMs&&before.ctimeMs===after.ctimeMs&&current.ino===after.ino&&current.dev===after.dev);await custody(filename);return buffer.subarray(0,offset);
  }finally{await stream.close();}
}
const parsed=(bytes:Buffer)=>parseJSON(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes));
async function index(root:string,id:string):Promise<{snapshots:Record<string,string>;latest:string|null}> {
  await custody(root);ensure((await lstat(root)).isDirectory());const filename=path.join(root,`index-${id}.json`);let raw:Buffer;
  try{raw=await boundedRead(filename);}catch(e){if(objectErrorCode(e)==='ENOENT')return {snapshots:{},latest:null};throw e;}
  const v=fields(parsed(raw),['schemaVersion','theme','snapshots','latest']);ensure(v.schemaVersion==='theme-context-index.v1'&&v.theme===id);const values=object(v.snapshots);ensure(Object.keys(values).length<=4096);for(const [d,h] of Object.entries(values)){day(d);hash(h);}ensure(v.latest===(Object.keys(values).sort().at(-1)??null));return {snapshots:values as Record<string,string>,latest:v.latest as string|null};
}
function objectErrorCode(e:unknown):unknown {return e&&typeof e==='object'&&'code' in e?e.code:null;}
/** Optional private derived metadata. Any absent/invalid binding withholds identity,
 * never the validated price snapshot and never borrows a newer history record. */
async function benchmarkCompanion(filename:string,bytes:Buffer,digest:string,dto:ContextDTO):Promise<ContextDTO['benchmark']>{
  try{
    const original=await boundedRead(filename),c=fields(parsed(original),['schemaVersion','snapshotDigest','theme','membershipDigest','membershipRevision','publicationDigest','publicationRevision','researchAsOf','marketDataCutoff','marketDataAsOf','windowStart','calculationVersion','benchmark']);
    ensure(c.schemaVersion==='theme-context-benchmark.v1'&&dto.availableCount>0);
    const snapshot=object(parsed(bytes)),p=object(snapshot.priceParticipation),m=object(snapshot.membership),s=object(p.source);
    const expected={snapshotDigest:digest,theme:dto.theme,membershipDigest:m.digest,membershipRevision:m.revisionDate,publicationDigest:s.publicationDigest,publicationRevision:s.publicationRevision,researchAsOf:dto.researchAsOf,marketDataCutoff:dto.marketDataCutoff,marketDataAsOf:dto.marketDataAsOf,windowStart:p.windowStart,calculationVersion:p.calculationVersion};
    for(const [key,value] of Object.entries(expected))same(c[key],value);
    const b=fields(c.benchmark,['code','name','return20','adjustment','vintage']);
    // Benchmark levels have their own basis; they are not member prices.
    ensure(['RAW','FORWARD'].includes(text(b.adjustment)));
    if(b.adjustment==='FORWARD')ensure(stamp(b.vintage).micros<=stamp(dto.researchAsOf+'T23:59:59.999999+08:00').micros);
    else ensure(b.vintage===null);
    const enriched=validateDTO({...dto,benchmark:{code:b.code,name:b.name,return20:b.return20,windowStart:c.windowStart}},{theme:dto.theme,asOf:dto.researchAsOf});
    ensure(original.equals(await boundedRead(filename)));return enriched.benchmark;
  }catch{return null;}
}
export async function readContext(q:ContextQuery,configPath=process.env.THEME_ALPHA_CONTEXT_CONFIG??''):Promise<ContextDTO|null> {
  checkedQuery(q);ensure(configPath.length>0&&path.isAbsolute(configPath));const configBytes=await boundedRead(configPath);
  const c=fields(parsed(configBytes),['schemaVersion','currentRoot','historicalRoot','policyPath','memberships'],['benchmarkCompanion']);ensure(c.schemaVersion==='theme-context-reader.v1');
  const resolve=(v:unknown)=>{const name=text(v,4096);ensure(!name.includes('\0'));return path.resolve(path.dirname(configPath),name);};
  const roots=[resolve(c.currentRoot),resolve(c.historicalRoot)];ensure(roots[0]!==roots[1]);const policyPath=resolve(c.policyPath),policyBytes=await boundedRead(policyPath),registry=policy(parsed(policyBytes));
  const members=object(c.memberships);ensure(Object.keys(members).length>0&&Object.keys(members).length<=4);for(const [key,val] of Object.entries(members)){theme(key);const m=fields(val,['path','revision']);text(m.path,4096);day(m.revision);}
  const descriptor=object(members[q.theme!]),memberPath=resolve(descriptor.path),memberBytes=await boundedRead(memberPath),raw=fields(parsed(memberBytes),['theme_name','display_name','description','index_method','stocks']);ensure(raw.theme_name===q.theme);
  const member=membership({theme:q.theme,name:raw.display_name,digest:sha(memberBytes),revisionDate:descriptor.revision,membershipHistoryVerified:false,members:raw.stocks});
  const indexes=await Promise.all(roots.map(r=>index(r,q.theme!)));
  for(const [d,h] of Object.entries(indexes[0].snapshots))ensure(!Object.hasOwn(indexes[1].snapshots,d)||indexes[1].snapshots[d]===h);
  const chosen=q.asOf??indexes[0].latest;
  if(chosen===null)return null;
  const selected=Object.hasOwn(indexes[0].snapshots,chosen)?0:q.asOf!==null&&Object.hasOwn(indexes[1].snapshots,chosen)?1:-1;
  if(selected===-1)return null;
  const digest=indexes[selected].snapshots[chosen],bytes=await boundedRead(path.join(roots[selected],`snapshot-${digest}.json`));
  const dto=validatePublishedBytes(bytes,digest,member,registry);ensure(dto.theme===q.theme&&dto.researchAsOf===chosen);
  if(c.benchmarkCompanion!==undefined)dto.benchmark=await benchmarkCompanion(resolve(c.benchmarkCompanion),bytes,digest,dto);
  // A changed policy/config/membership during this request invalidates the in-flight read as well.
  const again=await Promise.all([configPath,policyPath,memberPath].map(boundedRead));[configBytes,policyBytes,memberBytes].forEach((b,i)=>ensure(b.equals(again[i])));
  return dto;
}
export async function handleContextRequest(request:Request,configPath=process.env.THEME_ALPHA_CONTEXT_CONFIG??''):Promise<Response> {
  const headers={'Cache-Control':'no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'};
  const result=(status:number,value:unknown)=>new Response(request.method==='HEAD'?null:JSON.stringify(value),{status,headers:{...headers,...(status===405?{Allow:'GET, HEAD'}:{})}});
  if(!['GET','HEAD'].includes(request.method))return result(405,{error:'CONTEXT_UNAVAILABLE'});
  const url=new URL(request.url),origin=request.headers.get('origin');
  // Defence in depth for the localhost-only release; deployment must also bind loopback.
  if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||(origin!==null&&origin!==url.origin)||request.headers.get('sec-fetch-site')==='cross-site')return result(403,{error:'CONTEXT_UNAVAILABLE'});
  let q:ContextQuery;
  try {const params=new URL(request.url).searchParams;ensure([...params.keys()].every(k=>['theme','as_of'].includes(k))&&params.getAll('theme').length===1&&params.getAll('as_of').length<=1);q=checkedQuery({theme:params.get('theme'),asOf:params.get('as_of')});}catch{return result(400,{error:'CONTEXT_UNAVAILABLE'});}
  try {const dto=await readContext(q,configPath);return dto?result(200,dto):result(404,{error:'CONTEXT_UNAVAILABLE'});}catch{return result(503,{error:'CONTEXT_UNAVAILABLE'});}
}
