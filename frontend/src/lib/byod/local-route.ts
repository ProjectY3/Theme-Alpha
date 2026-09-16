export type LocalLocale = 'zh' | 'en';
export type LocalRoute = Readonly<{mode:'local';code:string;dataset:string;date:string;theme:string;locale:LocalLocale;inspect:string|null;origin:string}>;
export type LocalRouteResult = LocalRoute | Readonly<{mode:'default'}> | Readonly<{mode:'unavailable';locale:LocalLocale}>;
export type LocalQuery = Record<string,string|string[]|undefined>;

export function validLocalDate(value:unknown):value is string {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
export function validLocalId(value:unknown):value is string {
  return typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(value)&&!value.includes('..');
}
export function localOrigin(value:unknown):string|null {
  if(typeof value!=='string'||!/^http:\/\/(127\.0\.0\.1|localhost):[1-9]\d{0,4}$/.test(value))return null;
  try {const url=new URL(value);return url.origin===value&&Number(url.port)>0&&Number(url.port)<=65535?value:null;}catch{return null;}
}
export function resolveLocalRoute(code:string, query:LocalQuery, flags:{enabled?:string;origin?:string}):LocalRouteResult {
  if(query.data===undefined)return {mode:'default'};
  const locale=query.lang==='en'?'en':'zh';
  const unavailable={mode:'unavailable',locale} as const;
  const origin=localOrigin(flags.origin);
  if(query.data!=='byod'||flags.enabled!=='1'||!origin||!validLocalId(code)||!validLocalId(query.dataset)||!validLocalId(query.theme)||!validLocalDate(query.date))return unavailable;
  if(query.lang!==undefined&&query.lang!=='zh'&&query.lang!=='en')return unavailable;
  if(Object.keys(query).some(k=>!['data','dataset','theme','date','lang','inspect'].includes(k)))return unavailable;
  return {mode:'local',code,dataset:query.dataset,date:query.date,theme:query.theme,locale,origin,
    inspect:query.inspect===undefined?null:typeof query.inspect==='string'?query.inspect:'INVALID_INSPECT'};
}
export function financialIdentity(route:LocalRoute):string {return JSON.stringify([route.origin,route.dataset,route.code,route.date,route.theme]);}
export function localSubjectUrl(route:LocalRoute,code:string, options:{locale?:LocalLocale;inspect?:string|null}={}):string {
  if(!validLocalId(code))throw new Error('INVALID_LOCAL_CONTEXT');
  const query=new URLSearchParams({data:'byod',dataset:route.dataset,date:route.date,theme:route.theme,lang:options.locale??route.locale});
  const inspect=options.inspect===undefined?route.inspect:options.inspect;
  if(inspect!==null)query.set('inspect',inspect);
  return `/stocks/${encodeURIComponent(code)}?${query.toString()}`;
}
