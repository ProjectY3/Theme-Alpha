'use client';
import {useEffect,useState} from 'react';
import {parseThemeRegistry,type ThemeRegistryView} from './theme-view';
/** Metadata is financial-date scoped, not Theme/locale scoped. No full membership reaches the client. */
export function useThemeRegistry(date:string|null){
  const [result,setResult]=useState<{date:string|null;data:ThemeRegistryView|null}|null>(null);
  useEffect(()=>{const controller=new AbortController();let active=true;
    async function load(){try{const response=await fetch('/api/theme-view'+(date?'?as_of='+encodeURIComponent(date):''),{signal:controller.signal,cache:'no-store',credentials:'same-origin',redirect:'error'});if(!response.ok)throw Error('THEME_VIEW_UNAVAILABLE');const body=await response.text();if(new TextEncoder().encode(body).length>128000)throw Error('THEME_VIEW_UNAVAILABLE');const data=parseThemeRegistry(JSON.parse(body));if(active)setResult({date,data});}catch{if(active)setResult({date,data:null});}}
    void load();return()=>{active=false;controller.abort();};
  },[date]);
  return result?.date===date?result:null;
}
