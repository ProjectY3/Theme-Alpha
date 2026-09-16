import {providerSubjectUrl,resolveProviderRoute,type ProviderRoute} from './provider-route';

export const PROVIDER_GRAPH_HISTORY_KEY='__themeAlphaGraphOriginV1';
export type GraphRestoreContext=Readonly<{key:string;centerId:string;focusId:string}>;
export type Stage1RestoreContext=Readonly<{key:string;scrollY:number;href:string}>;
type Marker=Readonly<{
  version:1;token:string;originToken:string;role:'source'|'detail';source:string;target:string;
  centerId:string;focusId:string;depth:number;entryKey:string;origin:'stage1'|'stage3';
  readingScroll?:number;
}>;
type NativeEntry={key:string;index:number;url?:string|null};
type Browser=Pick<Window,'location'|'history'|'crypto'|'addEventListener'|'removeEventListener'>&{
  scrollY?:number;
  navigation?:{currentEntry:NativeEntry|null;entries:()=>readonly NativeEntry[]};
};
type Pending={token:string;marker:Marker;target:string;depth:number;previous:unknown;isSource:boolean};

/** Document-local intent and issued-entry registry; never persisted as a global last node. */
export function createProviderGraphHistory(browser:Browser){
  const issued=new Map<string,Marker>();
  let pending:Pending|null=null,activeToken:string|null=null;
  const key=PROVIDER_GRAPH_HISTORY_KEY;
  function canonical(value:string):string|null{
    try{
      if(typeof value!=='string'||value.length>2048)return null;
      const url=new URL(value,browser.location.href),base=new URL(browser.location.href);
      if(url.origin!==base.origin||url.username||url.password)return null;
      const code=url.pathname==='/'?null:/^\/stocks\/(\d{6})$/.exec(url.pathname)?.[1];
      if(code===undefined||!['','#research-network','#research-subjects','#signals'].includes(url.hash)||code!==null&&url.hash)return null;
      const query:Record<string,string>={};
      for(const [name,value] of url.searchParams){if(name in query)return null;query[name]=value;}
      const route=resolveProviderRoute(code,query,'1');
      if(route.mode!=='provider')return null;
      return providerSubjectUrl(route,code)+url.hash;
    }catch{return null;}
  }
  const routeUrl=(route:ProviderRoute)=>canonical(providerSubjectUrl(route,route.code));
  const current=()=>canonical(browser.location.href);
  const entry=()=>browser.navigation?.currentEntry;
  const state=()=>browser.history.state&&typeof browser.history.state==='object'?browser.history.state:{};
  function read():Marker|null{
    try{
      const value=state()[key];
      if(!value||typeof value!=='object'||typeof value.token!=='string')return null;
      const known=issued.get(value.token);
      if(!known||entry()?.key!==known.entryKey||JSON.stringify(value)!==JSON.stringify(known))return null;
      return current()===(known.role==='source'?known.source:known.target)?known:null;
    }catch{return null;}
  }
  function write(marker:Marker,url?:string){
    browser.history.replaceState({...state(),[key]:marker},'',url);
    issued.set(marker.token,marker);
    // Bounded document lifetime, including repeated inspection entries.
    while(issued.size>64)issued.delete(issued.keys().next().value!);
  }
  function cancel(token?:string|null){
    if(!pending||token&&pending.token!==token)return;
    const old=pending;pending=null;
    try{
      if(old.isSource&&state()[key]?.token===old.marker.token&&current()===old.marker.source){
        const next={...state()};
        if(old.previous===undefined)delete next[key];else next[key]=old.previous;
        browser.history.replaceState(next,'');
      }
    }catch{/* No navigation authority is retained after a failed history write. */}
  }
  browser.addEventListener('pointerdown',()=>cancel(),true);
  browser.addEventListener('keydown',()=>cancel(),true);
  browser.addEventListener('pagehide',()=>{cancel();activeToken=null;});
  browser.addEventListener('popstate',()=>{
    cancel();activeToken=read()?.token??null;
  });
  function detail(route:ProviderRoute):Marker|null{
    const marker=read();
    return marker?.role==='detail'&&marker.token===activeToken&&marker.target===routeUrl(route)
      &&issued.has(marker.originToken)?marker:null;
  }
  function chainOwned(marker:Marker):boolean{
    const now=entry(),entries=browser.navigation?.entries(),source=issued.get(marker.originToken);
    if(!now||!entries||!source)return false;
    const chain=entries.filter(item=>item.index>=now.index-marker.depth&&item.index<=now.index);
    if(chain.length!==marker.depth+1||chain[0]?.key!==source.entryKey)return false;
    return chain.every((item,depth)=>[...issued.values()].some(known=>known.originToken===marker.originToken
      &&known.depth===depth&&known.entryKey===item.key&&canonical(item.url??'')===(known.role==='source'?known.source:known.target)));
  }
  return {
    begin(route:ProviderRoute,target:string,nodeId:string,destinations:ReadonlyMap<string,string>,origin:'stage1'|'stage3'='stage3'):string|null{
      cancel();activeToken=null;
      if(origin!=='stage1'&&origin!=='stage3')return null;
      const source=current(),home=routeUrl({...route,code:null,inspect:null}),to=canonical(target),native=entry();
      if(!native?.key||!browser.navigation?.entries||native.index<0||route.code!==null||!source||source.split('#')[0]!==home||!to||canonical(destinations.get(nodeId)??'')!==to
        ||!destinations.has(nodeId)||!nodeId||nodeId.length>128||/[\x00-\x1f]/.test(nodeId))return null;
      const expected=new URL(to,browser.location.href),targetRoute=resolveProviderRoute(expected.pathname.split('/')[2]??null,Object.fromEntries(expected.searchParams),'1');
      if(targetRoute.mode!=='provider'||targetRoute.code===null||targetRoute.inspect!==null
        ||providerSubjectUrl(targetRoute,null)!==providerSubjectUrl({...route,inspect:null},null))return null;
      try{
        const token=browser.crypto.randomUUID(),previous=state()[key];
        // The actual Stage 1 Link owns this intent, not an old Stage 3 hash.
        // Replace in-place: native Back/Forward retains the same validated entry.
        const returnSource=origin==='stage1'?home+'#research-network':source;
        const marker:Marker={version:1,token,originToken:token,role:'source',source:returnSource,target:to,centerId:nodeId,focusId:nodeId,depth:0,entryKey:native.key,origin};
        const sourceMarker=origin==='stage1'?{...marker,readingScroll:Number.isFinite(browser.scrollY)&&browser.scrollY!>=0?browser.scrollY!:0}:marker;
        write(sourceMarker,origin==='stage1'?returnSource:undefined);pending={token,marker:sourceMarker,target:to,depth:1,previous,isSource:true};return token;
      }catch{return null;}
    },
    /** Only existing same-subject inspection pushes extend the owned predecessor chain. */
    continueDetail(route:ProviderRoute,target:string):string|null{
      cancel();const marker=detail(route),to=canonical(target);
      if(!marker||!chainOwned(marker)||!to||to===current()||marker.depth>=32)return null;
      const url=new URL(to,browser.location.href),next=resolveProviderRoute(url.pathname.split('/')[2]??null,Object.fromEntries(url.searchParams),'1');
      if(next.mode!=='provider'||providerSubjectUrl({...next,inspect:null},next.code)!==providerSubjectUrl({...route,inspect:null},route.code))return null;
      const token=browser.crypto.randomUUID();
      pending={token,marker,target:to,depth:marker.depth+1,previous:undefined,isSource:false};return token;
    },
    arrive(route:ProviderRoute):Marker|null{
      if(pending){
        const intent=pending;
        const native=entry(),previous=browser.navigation?.entries().find(item=>item.index===(native?.index??-1)-1);
        if(!native?.key||previous?.key!==intent.marker.entryKey
          ||canonical(previous.url??'')!==(intent.marker.role==='source'?intent.marker.source:intent.marker.target)
          ||current()!==intent.target||routeUrl(route)!==intent.target){cancel();activeToken=null;return null;}
        pending=null;
        try{
          const marker:Marker={...intent.marker,token:browser.crypto.randomUUID(),role:'detail',target:intent.target,depth:intent.depth,entryKey:native.key};
          write(marker);activeToken=marker.token;return marker;
        }catch{activeToken=null;return null;}
      }
      return detail(route);
    },
    restore(route:ProviderRoute,destinations:ReadonlyMap<string,string>):GraphRestoreContext|null{
      const marker=read();
      if(marker?.role!=='source'||marker.origin!=='stage3'||marker.token!==activeToken||marker.source.split('#')[0]!==routeUrl({...route,inspect:null})
        ||!destinations.has(marker.centerId)||!destinations.has(marker.focusId))return null;
      return {key:marker.token,centerId:marker.centerId,focusId:marker.focusId};
    },
    restoreStage1(route:ProviderRoute,destinations:ReadonlyMap<string,string>):Stage1RestoreContext|null{
      const marker=read();
      if(marker?.role!=='source'||marker.origin!=='stage1'||marker.token!==activeToken
        ||marker.source.split('#')[0]!==routeUrl({...route,inspect:null})
        ||canonical(destinations.get(marker.centerId)??'')!==marker.target
        ||typeof marker.readingScroll!=='number'||!Number.isFinite(marker.readingScroll)||marker.readingScroll<0)return null;
      const entries=browser.navigation?.entries()??[];
      if(![...issued.values()].some(item=>item.role==='detail'&&item.originToken===marker.token
        &&entries.some(e=>e.key===item.entryKey&&canonical(e.url??'')===item.target)))return null;
      return {key:marker.token,scrollY:marker.readingScroll,href:marker.target};
    },
    returnToOrigin(route:ProviderRoute):boolean{
      const marker=detail(route);if(!marker||!chainOwned(marker))return false;
      browser.history.go(-marker.depth);return true;
    },
    cancel,
    // Source transition completion means failure/no-op if the target has not consumed it.
    // Do not invoke this from source unmount: legitimate navigation unmounts before binding.
    settled:(token:string|null)=>{if(token)cancel(token);},
  };
}

let documentOwner:ReturnType<typeof createProviderGraphHistory>|undefined;
export function getProviderGraphHistory(){
  if(typeof window==='undefined')return null;
  return documentOwner??=createProviderGraphHistory(window);
}
export function isPlainGraphReturn(event:{button:number;defaultPrevented?:boolean;metaKey?:boolean;ctrlKey?:boolean;shiftKey?:boolean;altKey?:boolean}){
  return event.button===0&&!event.defaultPrevented&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey;
}
