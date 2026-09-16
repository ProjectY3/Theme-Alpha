import {providerDate} from './provider-route';
export const PROVIDER_RESPONSE_LIMIT=2*1024*1024;
const error=(status:number)=>Response.json({error:'PROVIDER_UNAVAILABLE'},{status,headers:{'Cache-Control':'no-store'}});
export async function providerGateway(request:Request,config:{enabled?:string;backendUrl?:string},fetcher:typeof fetch=fetch):Promise<Response> {
  if(config.enabled!=='1')return error(503);
  if(request.method!=='GET'||request.body!==null)return error(405);
  const url=new URL(request.url);
  if(url.href.length>2048)return error(414);
  const match=/^\/api\/data-v1\/(homepage|health|stocks\/\d{6})$/.exec(url.pathname);
  if(!match)return error(404);
  const entries=[...url.searchParams];
  if(entries.length>1||entries.some(([k,v])=>k!=='as_of'||!providerDate(v))||match[1]==='health'&&entries.length)return error(400);
  let origin:URL;
  try {origin=new URL(config.backendUrl??'');if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)return error(503);}catch{return error(503);}
  const target=new URL('/api/provider/'+match[1],origin);target.search=url.search;
  const abort=new AbortController();const timeout=setTimeout(()=>abort.abort(),8000);
  try {
    const upstream=await fetcher(target,{method:'GET',headers:{Accept:'application/json'},credentials:'omit',redirect:'error',cache:'no-store',signal:abort.signal});
    if(!upstream.ok){await upstream.body?.cancel();return error([400,403,404,405,429,503].includes(upstream.status)?upstream.status:502);}
    if(Number(upstream.headers.get('content-length'))>PROVIDER_RESPONSE_LIMIT){await upstream.body?.cancel();return error(502);}
    const reader=upstream.body?.getReader();if(!reader)return error(502);
    const chunks:Uint8Array[]=[];let bytes=0;
    for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>PROVIDER_RESPONSE_LIMIT){await reader.cancel();return error(502);}chunks.push(part.value);}
    const joined=new Uint8Array(bytes);let offset=0;for(const chunk of chunks){joined.set(chunk,offset);offset+=chunk.byteLength;}
    const payload=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(joined));
    // The public page decoder is applied here before any provider payload reaches a browser.
    const {parseProviderPage,parseProviderHealth,providerPageMatches}=await import('./provider-contract');
    const page=match[1]==='health'?null:parseProviderPage(payload);
    if(match[1]!=='health'&&(!page||!providerPageMatches(page,match[1]==='homepage'?null:match[1].slice(7),url.searchParams.get('as_of'))))return error(502);
    const value=match[1]==='health'?parseProviderHealth(payload):page;
    if(!value)return error(502);
    return Response.json(value,{headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }catch{return error(502);}finally{clearTimeout(timeout);}
}
