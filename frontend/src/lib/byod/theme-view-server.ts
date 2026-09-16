import 'server-only';
import {readdir,readFile,stat,realpath} from 'node:fs/promises';
import path from 'node:path';
import {registryView} from './theme-view';
import {providerGateway} from './provider-gateway';
import {parseProviderPage} from './provider-contract';
import {ensure} from '../theme-context/contract';
export async function readThemeRegistry(root:string,codes:readonly string[]){
  const base=await realpath(root),dirs=(await readdir(base,{withFileTypes:true})).filter(d=>d.isDirectory());
  ensure(dirs.length<=32);
  const rows=await Promise.all(dirs.map(async d=>{const file=path.join(base,d.name,'stocks.json');let resolved:string;try{resolved=await realpath(file);}catch(error){if(error instanceof Error&&'code' in error&&error.code==='ENOENT')return null;throw error;}ensure(path.dirname(path.dirname(resolved))===base);const info=await stat(resolved);ensure(info.isFile()&&info.size<=512000);return{id:d.name,value:JSON.parse(await readFile(resolved,'utf8'))};}));
  return registryView(rows.filter(row=>row!==null),codes);
}
export async function themeViewGateway(request:Request,config:{enabled?:string;backendUrl?:string},root=path.resolve(process.cwd(),'../themes')):Promise<Response>{
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},fail=(status:number)=>Response.json({error:'THEME_VIEW_UNAVAILABLE'},{status,headers});
  if(request.method!=='GET'||request.body!==null)return fail(405);
  const url=new URL(request.url),origin=request.headers.get('origin');
  if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||(origin!==null&&origin!==url.origin)||request.headers.get('sec-fetch-site')==='cross-site')return fail(403);
  if(url.pathname!=='/api/theme-view'||url.href.length>2048)return fail(400);
  try{
    // Reuse the validated read-only provider gateway; no raw backend payload is exposed here.
    const upstream=new URL(url);upstream.pathname='/api/data-v1/homepage';
    const response=await providerGateway(new Request(upstream,{headers:request.headers}),config);
    if(!response.ok)return fail(response.status);
    const dto=parseProviderPage(await response.json());if(!dto||dto.schema_version!=='provider-homepage.v1')return fail(503);
    const entries=await readThemeRegistry(root,dto.stocks.map(s=>s.code));
    return Response.json({version:'theme-registry-view.v1',generation:dto.generation_id,asOf:dto.as_of,entries},{headers});
  }catch{return fail(503);}
}
