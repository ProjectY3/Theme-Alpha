/** Browser-safe DTO. Publication and filesystem authority stay server-only. */
export const CONTEXT_LIMIT = 262144;
export type ContextQuery = {theme:string|null; asOf:string|null};
export type ContextEvent = {id:string;title:string;summary:string;url:string;sourceName:string;knownAt:string;publishedAt:string;eventDate:string|null;rights:'UNVERIFIED'|'VERIFIED';facts:{fact:string;sourceRef:string}[]};
export type ContextBenchmark = {code:string;name:string;return20:number;windowStart:string};
export type ContextDTO = {schemaVersion:'theme-context-view.v1';theme:string;name:string;researchAsOf:string;marketDataCutoff:string;marketDataAsOf:string|null;configuredCount?:number;benchmark?:ContextBenchmark|null;eligibleCount:number;availableCount:number;medianReturn20:number|null;outperformFraction:number|null;stale:boolean;updateFailed:boolean;events:ContextEvent[];watch:{id:string;eventDate:string}[]};
export type ContextState = {kind:'loading'|'missing'|'error';key:string}|{kind:'data';key:string;data:ContextDTO};
export type Row = Record<string,unknown>;
export function ensure(ok:unknown):asserts ok {if(!ok)throw Error('CONTEXT_UNAVAILABLE');}
export function object(v:unknown):Row {ensure(v!==null&&typeof v==='object'&&!Array.isArray(v));return v as Row;}
export function fields(v:unknown,required:string[],optional:string[]=[]):Row {const r=object(v);ensure(required.every(k=>Object.hasOwn(r,k))&&Object.keys(r).every(k=>required.includes(k)||optional.includes(k)));return r;}
export function text(v:unknown,max=300):string {ensure(typeof v==='string'&&v.trim().length>0&&[...v].length<=max&&!/[\u0000-\u001f\u007f\ud800-\udfff]/u.test(v));return v;}
export function list(v:unknown,max:number,min=0):unknown[]{ensure(Array.isArray(v)&&v.length>=min&&v.length<=max);return v;}
export function integer(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER):number {ensure(typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max);return v;}
export function day(v:unknown):string {ensure(typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='0001-01-01');const d=new Date(v+'T00:00:00Z');ensure(Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v);return v;}
export function theme(v:unknown):string {ensure(typeof v==='string'&&['AI','semiconductor','medical','robotics'].includes(v));return v;}
export function hash(v:unknown):string {ensure(typeof v==='string'&&/^[0-9a-f]{64}$/.test(v));return v;}
/** Server-normalized Shanghai timestamp, compared without losing microseconds. */
function eventTime(v:unknown):string {
  const value=text(v,40),m=/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{6}))?\+08:00$/.exec(value);
  ensure(m);day(m[1]);ensure(+m[2]<24&&+m[3]<60&&+m[4]<60);
  return `${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]??'000000'}`;
}
export function queryIdentity(q:ContextQuery):string {return JSON.stringify([q.theme,q.asOf]);}
export function checkedQuery(q:ContextQuery):ContextQuery {return {theme:theme(q.theme),asOf:q.asOf===null?null:day(q.asOf)};}
export function publicURL(v:unknown):URL {
  const s=text(v,2048);ensure(!/[\s\\#]/u.test(s));const u=new URL(s);
  ensure(u.protocol==='https:'&&!u.username&&!u.password&&!u.hash);
  // Hyperlinks only; no DNS/network operations. Reject local hosts and ambiguous IP aliases.
  ensure(/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(u.hostname)&&!/^\d[\d.]*$/.test(u.hostname)&&!/(?:\.|^)(localhost|local|internal)$/.test(u.hostname)&&!u.hostname.endsWith('.'));
  return u;
}
/** Duplicate keys/non-finite numbers cannot be hidden by JSON.parse. */
export function parseJSON(s:string):unknown {
  ensure(typeof s==='string'&&new TextEncoder().encode(s).length<=CONTEXT_LIMIT);
  let i=0,nodes=0;
  const ws=()=>{while(/[ \t\r\n]/.test(s[i]??'!'))i++;};
  function str():string {const start=i++;for(;i<s.length;i++){if(s[i]==='\\'){i++;continue;}if(s[i]==='"'){i++;const v=JSON.parse(s.slice(start,i));ensure(typeof v==='string'&&!/[\ud800-\udfff]/u.test(v));return v;}}throw Error('CONTEXT_UNAVAILABLE');}
  function value(depth:number):unknown {
    ensure(depth<=32&&++nodes<=20000);ws();const c=s[i];
    if(c==='"')return str();
    if(c==='{'||c==='['){i++;ws();const array=c==='[',end=array?']':'}',out:Row={},items:unknown[]=[],keys=new Set<string>();if(s[i]===end){i++;return array?items:out;}
      for(;;){if(array)items.push(value(depth+1));else {ensure(s[i]==='"');const key=str();ensure(!keys.has(key)&&!['__proto__','prototype','constructor'].includes(key));keys.add(key);ws();ensure(s[i++]===':');out[key]=value(depth+1);}ws();if(s[i]===end){i++;return array?items:out;}ensure(s[i++ ]===',');ws();}
    }
    for(const [word,v] of [['true',true],['false',false],['null',null]] as const)if(s.startsWith(word,i)){i+=word.length;return v;}
    const m=/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(s.slice(i));ensure(m);i+=m[0].length;const v=Number(m[0]);ensure(Number.isFinite(v));return v;
  }
  const out=value(0);ws();ensure(i===s.length);return out;
}
export function validateDTO(raw:unknown,q:ContextQuery):ContextDTO {
  checkedQuery(q);
  const v=fields(raw,['schemaVersion','theme','name','researchAsOf','marketDataCutoff','marketDataAsOf','eligibleCount','availableCount','medianReturn20','outperformFraction','stale','updateFailed','events','watch'],['configuredCount','benchmark']);
  ensure(v.schemaVersion==='theme-context-view.v1'&&theme(v.theme)===q.theme);text(v.name);
  const research=day(v.researchAsOf),cutoff=day(v.marketDataCutoff);ensure(cutoff<=research&&(q.asOf===null||research===q.asOf));
  const eligible=integer(v.eligibleCount,1,1000),available=integer(v.availableCount,0,eligible);
  if(v.configuredCount!==undefined)ensure(integer(v.configuredCount,1,1000)===eligible);
  if(v.benchmark!==undefined&&v.benchmark!==null){
    const b=fields(v.benchmark,['code','name','return20','windowStart']);
    ensure(available>0&&/^\d{6}$/.test(text(b.code,6)));text(b.name,120);
    ensure(typeof b.return20==='number'&&Number.isFinite(b.return20)&&b.return20> -1&&day(b.windowStart)<day(v.marketDataAsOf));
  }
  if(available){ensure(day(v.marketDataAsOf)<=cutoff);ensure(typeof v.medianReturn20==='number'&&Number.isFinite(v.medianReturn20)&&v.medianReturn20> -1);ensure(typeof v.outperformFraction==='number'&&Number.isFinite(v.outperformFraction)&&v.outperformFraction>=0&&v.outperformFraction<=1);}else ensure(v.marketDataAsOf===null&&v.medianReturn20===null&&v.outperformFraction===null);
  ensure(typeof v.stale==='boolean'&&typeof v.updateFailed==='boolean');
  const ids=new Set<string>();
  for(const x of list(v.events,3)){const e=fields(x,['id','title','summary','url','sourceName','knownAt','publishedAt','eventDate','rights','facts']);const id=hash(e.id);ensure(!ids.has(id));ids.add(id);text(e.title);text(e.summary,240);text(e.sourceName);publicURL(e.url);ensure(['UNVERIFIED','VERIFIED'].includes(text(e.rights)));
    const known=eventTime(e.knownAt),published=text(e.publishedAt,40);
    const publication=/^\d{4}-\d{2}-\d{2}$/.test(published)?day(published)+'T23:59:59.999999':eventTime(published);
    ensure(known>=publication&&known.slice(0,10)<=research);
    if(e.eventDate!==null)day(e.eventDate);for(const x of list(e.facts,12,1)){const f=fields(x,['fact','sourceRef']);text(f.fact,240);ensure(f.sourceRef===e.url);}ensure(object((e.facts as unknown[])[0]).fact===e.summary);}
  const watched=new Set<string>();for(const x of list(v.watch,3)){const w=fields(x,['id','eventDate']);const id=hash(w.id);ensure(ids.has(id)&&!watched.has(id)&&day(w.eventDate)>research);watched.add(id);ensure((v.events as ContextEvent[]).some(e=>e.id===id&&e.eventDate===w.eventDate));}
  ensure((v.events as ContextEvent[]).filter(e=>e.eventDate!==null&&e.eventDate>research).every(e=>watched.has(e.id)));
  return raw as ContextDTO;
}
