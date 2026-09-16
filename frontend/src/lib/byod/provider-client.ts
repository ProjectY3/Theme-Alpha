export function createProviderRequestOwner<T>(load:()=>Promise<T>) {
  let revision=0;let disposed=false;
  return {async run(){const key=++revision;const value=await load();return {current:!disposed&&key===revision,value};},dispose(){disposed=true;revision++;}};
}
export async function fetchProviderPage(route:ProviderRoute,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<ProviderPage|null>{
  const path=route.code===null?'homepage':'stocks/'+route.code;
  const query=route.date?'?as_of='+encodeURIComponent(route.date):'';
  const response=await fetcher('/api/data-v1/'+path+query,{signal,cache:'no-store',credentials:'same-origin',redirect:'error',headers:{Accept:'application/json'}});
  if(!response.ok)return null;
  const text=await response.text();if(new TextEncoder().encode(text).length>2*1024*1024)return null;
  const dto=parseProviderPage(JSON.parse(text));return dto&&providerPageMatches(dto,route.code,route.date)?dto:null;
}
import {parseProviderPage,providerPageMatches,type ProviderPage} from './provider-contract';
import type {ProviderRoute} from './provider-route';
