export type ProviderLocale = 'zh' | 'en';
export type ProviderRoute = {mode:'provider';code:string|null;date:string|null;theme:string|null;locale:ProviderLocale;inspect:string|null};
export type ProviderUnavailable={mode:'unavailable';locale:ProviderLocale};
export type ProviderQuery = Record<string,string|string[]|undefined>;
export function providerDate(value:unknown):value is string {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const time=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value;
}
export function resolveProviderRoute(code:string|null,query:ProviderQuery,enabled:string|undefined):ProviderRoute|{mode:'default'}|ProviderUnavailable {
  if(enabled!=='1')return {mode:'default'};
  const unavailable:ProviderUnavailable={mode:'unavailable',locale:query.lang==='en'?'en':'zh'};
  if(code!==null&&!/^\d{6}$/.test(code))return unavailable;
  if(Object.entries(query).some(([k,v])=>!['date','theme','lang','inspect'].includes(k)||Array.isArray(v)))return unavailable;
  if(query.date!==undefined&&!providerDate(query.date)||query.lang!==undefined&&!['zh','en'].includes(String(query.lang)))return unavailable;
  const theme=typeof query.theme==='string'?query.theme:null;
  if(theme!==null&&(!theme.length||theme.length>128||/[\x00-\x1f]/.test(theme)))return unavailable;
  return {mode:'provider',code,date:typeof query.date==='string'?query.date:null,theme,locale:query.lang==='en'?'en':'zh',inspect:typeof query.inspect==='string'?query.inspect:null};
}
export function providerSubjectUrl(route:ProviderRoute,code:string|null,patch:Partial<Pick<ProviderRoute,'date'|'locale'|'inspect'>>={}):string {
  const next={...route,...patch};const query=new URLSearchParams();
  if(next.date)query.set('date',next.date);if(next.theme)query.set('theme',next.theme);
  query.set('lang',next.locale);if(next.inspect)query.set('inspect',next.inspect);
  return (code===null?'/':'/stocks/'+encodeURIComponent(code))+'?'+query;
}
export const providerIdentity=(route:ProviderRoute)=>JSON.stringify([route.code,route.date,route.theme]);
export const providerFinancialIdentity=(route:ProviderRoute)=>JSON.stringify([route.code,route.date]);
export const providerThemeUrl=(route:ProviderRoute,theme:string)=>providerSubjectUrl({...route,theme},null)+'#theme-strength';
