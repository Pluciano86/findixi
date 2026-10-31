import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveBudget} from '../tools/fe/live-budget.mjs';
import {publicSnapshotClient} from '../tools/fe/public-snapshot-client.mjs';
import {sealSession,openSession} from '../netlify/functions/_shared/experience-session.js';
import {searchCandidates,emptyConstraints} from '../netlify/functions/_shared/experience-search.js';
const request=patch=>({method:'POST',headers:{Authorization:'Bearer fake'},body:JSON.stringify({model:'gpt-4.1-mini',store:false,max_output_tokens:2200,input:JSON.stringify({pregunta:'Caso sintético',preferencias_consentidas:''}),...patch})});
const url='https://api.openai.com/v1/responses';
const count=n=>Response.json({object:'response.input_tokens',input_tokens:n});
const generation=(input=1000,output=100)=>Response.json({status:'completed',model:'gpt-4.1-mini-2025-04-14',usage:{input_tokens:input,output_tokens:output},output:[]});
test('budget gate pre-counts tools and reserves count plus maximum output before generation',async()=>{
 const seen=[];const gate=createLiveBudget({fetchImpl:async(u,o)=>{seen.push(u);const b=JSON.parse(o.body);if(u.endsWith('input_tokens')){assert.ok(!Object.hasOwn(b,'max_output_tokens'));assert.equal(b.model,'gpt-4.1-mini');return count(1000);}return generation();}});
 await gate.fetch(url,request());assert.deepEqual(seen,[url+'/input_tokens',url]);assert.equal(gate.summary().generationCalls,1);assert.equal(gate.summary().reservedUpperUSD,0.00096);assert.equal(gate.summary().stopped,null);
 assert.ok(!JSON.stringify(gate.summary()).includes('Bearer'));
});
test('budget cannot dispatch a count request if the conservative reservation exceeds the cap',async()=>{
 let calls=0;const gate=createLiveBudget({limitUSD:0.01,fetchImpl:async()=>{calls++;return count(1);}});
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_budget_limit/);assert.equal(calls,0);assert.equal(gate.summary().reservedUpperUSD,0);
});
test('uncertain token counting retains its reservation and permanently stops this batch',async()=>{
 let calls=0;const gate=createLiveBudget({fetchImpl:async()=>{calls++;throw Error('network');}});
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_token_count_uncertain/);assert.equal(gate.summary().reservedUpperUSD,0.42);
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_token_count_uncertain/);assert.equal(calls,1);
});
test('uncertain generation retains the maximum reservation and is never retried',async()=>{
 let calls=0;const gate=createLiveBudget({fetchImpl:async u=>{calls++;return u.endsWith('input_tokens')?count(1000):new Response('',{status:503});}});
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_generation_failed/);assert.equal(gate.summary().reservedUpperUSD,0.00432);
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_generation_failed/);assert.equal(calls,2);
});
test('unknown models, private preferences, builtin tools and excessive output are blocked before network',async()=>{
 for(const patch of [{model:'gpt-6-astra'},{max_output_tokens:3000},{store:true},{service_tier:'priority'},{tools:[{type:'web_search'}]},{input:JSON.stringify({preferencias_consentidas:'private'})}]){
  let calls=0;const gate=createLiveBudget({fetchImpl:async()=>{calls++;return count(1);}});await assert.rejects(()=>gate.fetch(url,request(patch)),/evaluation_/);assert.equal(calls,0);
 }
});
test('overlarge inputs, missing usage and a different billed model cannot silently continue',async()=>{
 for(const scenario of ['input','usage','model']){
  const gate=createLiveBudget({fetchImpl:async u=>u.endsWith('input_tokens')?count(scenario==='input'?16001:1000):scenario==='usage'?Response.json({model:'gpt-4.1-mini'}):Response.json({model:'other',usage:{input_tokens:1000,output_tokens:1}})});
  await assert.rejects(()=>gate.fetch(url,request()),/evaluation_/);assert.ok(gate.summary().stopped);assert.ok(gate.summary().reservedUpperUSD<=0.5);
 }
});
test('call-count ceiling and cumulative reservation are enforced across the batch',async()=>{
 const gate=createLiveBudget({maxCalls:1,fetchImpl:async u=>u.endsWith('input_tokens')?count(1000):generation()});await gate.fetch(url,request());await assert.rejects(()=>gate.fetch(url,request()),/evaluation_call_limit/);
 const cumulative=createLiveBudget({fetchImpl:async u=>u.endsWith('input_tokens')?count(10000):generation(10000,2200)});
 for(let i=0;i<20;i++){try{await cumulative.fetch(url,request());}catch{break;}}
 assert.equal(cumulative.summary().stopped,'evaluation_budget_limit');assert.ok(cumulative.summary().generationCalls<20);assert.ok(cumulative.summary().reservedUpperUSD<=0.50);
});
test('public snapshot adapter has no real authentication, preferences or mutation capability',async()=>{
 const db=publicSnapshotClient({Municipios:[{id:1,nombre:'Ponce'}],fe_user_memory:[{consent:true,preferences:'private'}]});
 assert.equal((await db.from('fe_user_memory').select().maybeSingle()).data,null);assert.equal((await db.from('Municipios').select().eq('id',1)).data[0].nombre,'Ponce');
 assert.throws(()=>db.from('usuarios'),/source_not_allowed/);assert.equal(db.from('Municipios').update,undefined);
 assert.ok((await db.auth.getUser('real-user-token')).error);assert.equal((await db.auth.getUser('synthetic-evaluation')).data.user.id,'synthetic-evaluation-user');
});
test('bounded Unicode session history preserves effective constraints and user binding',()=>{
 const state={history:Array(8).fill('漢'.repeat(1000)),lastReply:'respuesta'.repeat(100),constraints:{menores:2,ambiente:'interior'},intent:{municipio:'Ponce',restricciones:{menores:2,ambiente:'interior'}}};
 const token=sealSession(state,'u1','secret',1000),opened=openSession(token,'u1','secret',2000);
 assert.ok(token.length<=22100);assert.ok(opened.history.length<8);assert.deepEqual(opened.constraints,state.constraints);assert.equal(opened.intent.municipio,'Ponce');assert.equal(state.history.length,8);assert.throws(()=>openSession(token,'u2','secret',2000),/invalid_session/);
});
test('absence of interior evidence is not positive evidence of an outdoor space',()=>{
 const result=searchCandidates([{id:1,descripcion:'No tiene área interior'},{id:2,descripcion:'Área exterior al aire libre'}],'comercio',{...emptyConstraints(),ambiente:'exterior'});
 assert.deepEqual(result.rows.map(r=>r.id),[2]);
});
