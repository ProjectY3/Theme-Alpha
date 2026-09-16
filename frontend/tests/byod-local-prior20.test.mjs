// SYNTHETIC actual Python -> strict TS transport, not a market fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {runTestPython} from './test-python.mjs';
const require=createRequire(import.meta.url);
const {decodeLocalWorkspace}=require('../.test-build-byod/lib/byod/local-contract.js');
const page=JSON.parse(runTestPython(['-B','-c',`import sys,json;sys.path.insert(0,'tests');from test_byod_position_activity import dataset;from data.byod.local_view import prepare_entry,project;d=dataset(list(range(1,22)));print(json.dumps(project(prepare_entry('synthetic',d,metadata=None,theme_id='DEMO_THEME',benchmark_id=None,comparison_codes=[]),'000001',d.points[-1].date)))`],{cwd:'..',encoding:'utf8',timeout:15000}));
const identity={dataset:page.dataset_id,code:page.subject.code,date:page.as_of,theme:page.theme.id};
test('LOCAL v5 carries strict prior20 facts and rejects v4 or old methods',()=>{
 assert.equal(page.schema_version,'byod-workspace.v5');
 const dto=decodeLocalWorkspace(page,identity),facts=dto.analytics.price_date_facts.at(-1);
 assert.equal(dto.analytics.schema_version,'selected-date-facts.v3');assert.equal(facts.activity.baseline.value,10.5);assert.equal(facts.activity.ratio.value,2);
 const old=structuredClone(page);old.schema_version='byod-workspace.v4';assert.throws(()=>decodeLocalWorkspace(old,identity),/UNSUPPORTED_LOCAL_RESPONSE/);
 for(const mutate of [x=>x.analytics.schema_version='selected-date-facts.v2',x=>x.analytics.price_date_facts.at(-1).activity.baseline.method_version='position-activity.v1']){
  const copy=structuredClone(page);mutate(copy);assert.throws(()=>decodeLocalWorkspace(copy,identity),/INVALID_LOCAL_RESPONSE/);
 }
});
