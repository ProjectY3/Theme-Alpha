// Offline read-only DTO server. No SDK, fetch(), credentials or provider traffic.
import {createServer} from 'node:http';
import {readFileSync,lstatSync,realpathSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export function selectResponse(payload,method,target){
  if(method!=='GET'||typeof target!=='string'||!target.startsWith('/')||target.startsWith('//')||target.includes('\\')||target.length>2048)return null;
  let url;
  try{url=new URL(target,'http://127.0.0.1');}catch{return null;}
  if(url.origin!=='http://127.0.0.1'||url.pathname!==target.split('?')[0])return null;
  const match=/^\/api\/provider\/(homepage|stocks\/\d{6})$/.exec(url.pathname);
  if(!match||url.hash)return null;
  const query=[...url.searchParams];
  if(query.length>1||query.some(([key,value])=>key!=='as_of'||value!==payload.asOf))return null;
  const data=query.length?payload.dated:payload.latest;
  return match[1]==='homepage'?data.homepage:data.stocks[match[1].slice(7)]??null;
}

function loadPayload(){
  const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
  const file=resolve(root,'.demo/provider.json');
  for(let current=file;;current=dirname(current)){
    if(lstatSync(current).isSymbolicLink())throw Error('Demo path alias rejected');
    if(dirname(current)===current)break;
  }
  if(realpathSync(file).toLowerCase()!==file.toLowerCase())throw Error('Demo path alias rejected');
  const stat=lstatSync(file);
  if(!stat.isFile()||stat.nlink!==1||stat.size>16*1024*1024)throw Error('Demo input rejected');
  const payload=JSON.parse(readFileSync(file,'utf8'));
  if(payload.marker!=='SYNTHETIC_DEMO_ONLY')throw Error('Not synthetic demo data');
  for(const mode of ['latest','dated'])for(const page of [payload[mode].homepage,...Object.values(payload[mode].stocks)]){
    if(!page.sources.length||page.sources.some(source=>source.source_kind!=='SYNTHETIC')||
       page.reference_sources.some(source=>source.origin!=='SYNTHETIC')||
       (page.subject&&!page.subject.name.startsWith('SYNTHETIC '))||
       page.stocks?.some(stock=>!stock.name.startsWith('SYNTHETIC ')))throw Error('Non-synthetic input rejected');
  }
  return payload;
}

export function startServer(port=8766){
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local port');
  const payload=loadPayload();
  const server=createServer((request,response)=>{
    const host=request.headers.host;
    // DNS rebinding and browser cross-site requests cannot expose local data.
    const allowedHost=host===`127.0.0.1:${port}`||host===`localhost:${port}`;
    const origin=request.headers.origin;
    const result=allowedHost&&!origin?selectResponse(payload,request.method,request.url):null;
    response.writeHead(result?200:404,{'Content-Type':'application/json','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','Connection':'close'});
    response.end(JSON.stringify(result??{error:'SYNTHETIC_DEMO_ROUTE_UNAVAILABLE'}));
  });
  server.requestTimeout=5000;
  server.headersTimeout=5000;
  server.listen(port,'127.0.0.1',()=>console.log(`SYNTHETIC DEMO ONLY: http://127.0.0.1:${port}; no real market data or provider access.`));
  return server;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.length>3)throw Error('Usage: node demo/server.mjs [port]');
  startServer(process.argv[2]===undefined?8766:Number(process.argv[2]));
}
