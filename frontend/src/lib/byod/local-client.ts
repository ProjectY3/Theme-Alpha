import {decodeLocalWorkspace,type LocalWorkspace} from './local-contract';
import {localOrigin,type LocalRoute} from './local-route';

export function createLocalRequestOwner<T>(load:(signal:AbortSignal)=>Promise<T>){
  let generation=0,controller:AbortController|null=null;
  return {
    async run():Promise<{current:true;value:T}|{current:false}>{
      const mine=++generation;controller?.abort();controller=new AbortController();
      try {const value=await load(controller.signal);return mine===generation?{current:true,value}:{current:false};}
      catch(error){if(mine!==generation)return {current:false};throw error;}
    },
    dispose(){generation++;controller?.abort();controller=null;},
  };
}
export async function fetchLocalWorkspace(route:LocalRoute,hostname:string,signal:AbortSignal):Promise<LocalWorkspace>{
  if(!['localhost','127.0.0.1'].includes(hostname)||localOrigin(route.origin)!==route.origin)throw new Error('LOCAL_ONLY');
  const url=`${route.origin}/byod/v1/datasets/${encodeURIComponent(route.dataset)}/stocks/${encodeURIComponent(route.code)}?as_of=${route.date}`;
  const response=await fetch(url,{signal,cache:'no-store',credentials:'omit',redirect:'error'});
  if(!response.ok||!response.body)throw new Error('LOCAL_UNAVAILABLE');
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  try {
    while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>2*1024*1024){await reader.cancel();throw new Error('INVALID_LOCAL_RESPONSE');}chunks.push(value);}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    return decodeLocalWorkspace(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),route);
  }finally{reader.releaseLock();}
}
