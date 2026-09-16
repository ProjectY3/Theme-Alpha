// One foreground launcher; Ctrl+C closes the owned local server and Next child.
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {startServer} from './server.mjs';

export function demoEnvironment(inherited,context){
  const allowed=new Set(['PATH','PATHEXT','SYSTEMROOT','WINDIR','COMSPEC','TEMP','TMP',
    'USERPROFILE','HOME','APPDATA','LOCALAPPDATA','PROGRAMFILES','PROGRAMFILES(X86)',
    'PROGRAMDATA','SYSTEMDRIVE','NUMBER_OF_PROCESSORS','OS','TERM','COLORTERM','LANG','TZ']);
  const clean=Object.fromEntries(Object.entries(inherited).filter(([key])=>
    allowed.has(key.toUpperCase())));
  return {...clean,THEME_ALPHA_PROVIDER_ENABLED:'1',
    THEME_ALPHA_PROVIDER_BACKEND_URL:'http://127.0.0.1:8766',
    THEME_ALPHA_CONTEXT_CONFIG:context,NEXT_PUBLIC_API_URL:'http://127.0.0.1:8766',
    NEXT_TELEMETRY_DISABLED:'1'};
}

export function resolveMode(args){
  if(args.length===0)return 'start';
  if(args.length===1&&args[0]==='--build')return 'build';
  throw Error('Usage: node demo/run.mjs [--build]');
}

export function run(mode='start'){
  const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
  const frontend=resolve(root,'frontend');
  const context=resolve(root,'.demo/context-reader.json');
  if(mode!=='start'&&mode!=='build')throw Error('Invalid mode');
  if(mode==='start'&&!existsSync(context))throw Error('First run: python -B demo/generate.py from the repository root.');
  if(mode==='start'&&!existsSync(resolve(frontend,'.next/BUILD_ID')))throw Error('First run: node demo/run.mjs --build from the repository root.');
  // Next loads .env files itself, even when inherited environment is cleared.
  for(const name of ['.env','.env.local','.env.production','.env.production.local'])
    if(existsSync(resolve(frontend,name)))throw Error(`Remove or relocate frontend/${name} before this synthetic-only demo; it is not read.`);
  if(mode==='build'){
    const child=spawn(process.execPath,[resolve(frontend,'node_modules/next/dist/bin/next'),'build','--webpack'],
      {cwd:frontend,env:demoEnvironment(process.env,context),stdio:'inherit',windowsHide:true});
    child.on('error',error=>{console.error(error.message);process.exitCode=1;});
    child.on('exit',code=>{process.exitCode=code??1;});
    process.once('SIGINT',()=>child.kill('SIGTERM'));
    process.once('SIGTERM',()=>child.kill('SIGTERM'));
    return;
  }
  const server=startServer();
  let child;
  let stopping=false;
  function stop(code=0){
    if(stopping)return;
    stopping=true;
    server.close();
    if(child&&!child.killed)child.kill('SIGTERM');
    process.exitCode=code;
  }
  server.on('error',error=>{console.error(error.message);stop(1);});
  server.on('listening',()=>{
    child=spawn(process.execPath,[resolve(frontend,'node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port','3100'],
      {cwd:frontend,env:demoEnvironment(process.env,context),stdio:'inherit',windowsHide:true});
    child.on('error',error=>{console.error(error.message);stop(1);});
    child.on('exit',code=>stop(code??0));
    console.log('Open http://127.0.0.1:3100/?theme=AI&lang=en — SYNTHETIC DEMO ONLY. Ctrl+C stops this session.');
  });
  process.once('SIGINT',()=>stop());
  process.once('SIGTERM',()=>stop());
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))run(resolveMode(process.argv.slice(2)));
