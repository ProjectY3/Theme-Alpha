import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';

test('offline provider server exists',()=>assert.ok(existsSync(new URL('./server.mjs',import.meta.url))));
test('launcher clears inherited data and injection settings',async()=>{
  assert.ok(existsSync(new URL('./run.mjs',import.meta.url)),'launcher missing');
  const {demoEnvironment}=await import('./run.mjs');
  const env=demoEnvironment({PATH:'keep',THEME_ALPHA_CONTEXT_CONFIG:'private',THEME_ALPHA_BYOD_ENABLED:'1',PYTHONPATH:'private',NEXT_PUBLIC_API_URL:'private',NODE_OPTIONS:'injection',OPENAI_API_KEY:'secret',AWS_SECRET_ACCESS_KEY:'secret',GITHUB_TOKEN:'secret'},'/demo/context.json');
  assert.equal(env.PATH,'keep');assert.equal(env.THEME_ALPHA_BYOD_ENABLED,undefined);
  assert.equal(env.PYTHONPATH,undefined);assert.equal(env.NODE_OPTIONS,undefined);
  assert.equal(env.THEME_ALPHA_CONTEXT_CONFIG,'/demo/context.json');
  assert.equal(env.THEME_ALPHA_PROVIDER_BACKEND_URL,'http://127.0.0.1:8766');
  for(const key of ['OPENAI_API_KEY','AWS_SECRET_ACCESS_KEY','GITHUB_TOKEN'])assert.equal(env[key],undefined);
});
test('launcher has an explicit sanitized build mode',async()=>{
  assert.match(readFileSync(new URL('./run.mjs',import.meta.url),'utf8'),/'build','--webpack'/);
  const launcher=await import('./run.mjs');
  assert.equal(typeof launcher.resolveMode,'function');
  assert.equal(launcher.resolveMode([]),'start');
  assert.equal(launcher.resolveMode(['--build']),'build');
  assert.throws(()=>launcher.resolveMode(['--build','extra']));
  assert.throws(()=>launcher.resolveMode(['--env','private']));
});
test('only exact loopback synthetic GET endpoints are accepted',async t=>{
  if(!existsSync(new URL('./server.mjs',import.meta.url)))return t.skip('not implemented');
  const {selectResponse}=await import('./server.mjs');
  const payload={asOf:'2026-08-24',latest:{homepage:{id:'latest'},stocks:{100001:{id:'stock'}}},dated:{homepage:{id:'dated'},stocks:{100001:{id:'dated-stock'}}}};
  for(const malformed of ['/\\[','/\\%','/\\evil.invalid/api/provider/homepage','/private/../api/provider/homepage'])assert.equal(selectResponse(payload,'GET',malformed),null);
  assert.equal(selectResponse(payload,'GET','/api/provider/homepage').id,'latest');
  assert.equal(selectResponse(payload,'GET','/api/provider/stocks/100001').id,'stock');
  assert.equal(selectResponse(payload,'GET','/api/provider/homepage?as_of=2026-08-24').id,'dated');
  for(const [method,url] of [['POST','/api/provider/homepage'],['GET','/api/provider/homepage?x=1'],['GET','/api/provider/homepage?as_of=2020-01-01'],['GET','/api/provider/stocks/100099'],['GET','/../provider.json'],['GET','http://evil.invalid/api/provider/homepage'],['GET','/api/provider/homepage?as_of=2026-08-24&as_of=2026-08-24']]){
    assert.equal(selectResponse(payload,method,url),null);
  }
});
