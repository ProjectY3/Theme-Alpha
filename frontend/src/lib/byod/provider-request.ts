'use client';
import {useEffect,useEffectEvent,useState} from 'react';
import {fetchProviderPage} from './provider-client';
import {providerFinancialIdentity,type ProviderRoute} from './provider-route';
import type {ProviderPage} from './provider-contract';
/** One owner per mounted request. Locale/inspection never cause a financial reload. */
export function useProviderPage(route:ProviderRoute){
  const identity=providerFinancialIdentity(route);
  const [result,setResult]=useState<{key:string;data:ProviderPage|null}|null>(null);
  const load=useEffectEvent((signal:AbortSignal)=>fetchProviderPage(route,signal));
  useEffect(()=>{
    const controller=new AbortController();let active=true;
    load(controller.signal).then(data=>{if(active)setResult({key:identity,data});}).catch(()=>{if(active)setResult({key:identity,data:null});});
    return()=>{active=false;controller.abort();};
  },[identity]);
  return result?.key===identity?result:null;
}
