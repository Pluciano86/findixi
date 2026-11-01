import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createLiveBudget} from '../tools/fe/live-budget.mjs';
import {publicSnapshotClient} from '../tools/fe/public-snapshot-client.mjs';
import {sealSession,openSession} from '../netlify/functions/_shared/experience-session.js';
import {searchCandidates,emptyConstraints} from '../netlify/functions/_shared/experience-search.js';
const request=patch=>({method:'POST',headers:{Authorization:'Bearer fake'},body:JSON.stringify({model:'gpt-5.4-mini',reasoning:{effort:'none'},store:false,max_output_tokens:2200,input:JSON.stringify({pregunta:'Caso sintético',preferencias_consentidas:''}),...patch})});
const url='https://api.openai.com/v1/responses';
const count=n=>Response.json({object:'response.input_tokens',input_tokens:n});
const generation=(input=1000,output=100)=>Response.json({status:'completed',model:'gpt-5.4-mini-2026-03-17',usage:{input_tokens:input,output_tokens:output},output:[]});
test('budget gate pre-counts tools and reserves count plus maximum output before generation',async()=>{
 const seen=[];const gate=createLiveBudget({fetchImpl:async(u,o)=>{seen.push(u);const b=JSON.parse(o.body);if(u.endsWith('input_tokens')){assert.ok(!Object.hasOwn(b,'max_output_tokens'));assert.equal(b.model,'gpt-5.4-mini');return count(1000);}return generation();}});
 await gate.fetch(url,request());assert.deepEqual(seen,[url+'/input_tokens',url]);assert.equal(gate.summary().generationCalls,1);assert.equal(gate.summary().reservedUpperUSD,0.00195);assert.equal(gate.summary().stopped,null);
 assert.ok(!JSON.stringify(gate.summary()).includes('Bearer'));
});
test('budget cannot dispatch a count request if the conservative reservation exceeds the cap',async()=>{
 let calls=0;const gate=createLiveBudget({limitUSD:0.01,fetchImpl:async()=>{calls++;return count(1);}});
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_budget_limit/);assert.equal(calls,0);assert.equal(gate.summary().reservedUpperUSD,0);
});
test('uncertain token counting retains its reservation and permanently stops this batch',async()=>{
 let calls=0;const gate=createLiveBudget({fetchImpl:async()=>{calls++;throw Error('network');}});
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_token_count_uncertain/);assert.equal(gate.summary().reservedUpperUSD,0.30);
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_token_count_uncertain/);assert.equal(calls,1);
});
test('uncertain generation retains the maximum reservation and is never retried',async()=>{
 let calls=0;const gate=createLiveBudget({fetchImpl:async u=>{calls++;return u.endsWith('input_tokens')?count(1000):new Response('',{status:503});}});
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_generation_failed/);assert.equal(gate.summary().reservedUpperUSD,0.0114);
 await assert.rejects(()=>gate.fetch(url,request()),/evaluation_generation_failed/);assert.equal(calls,2);
});
test('unknown models, private preferences, builtin tools and excessive output are blocked before network',async()=>{
 for(const patch of [{model:'gpt-6-astra'},{max_output_tokens:3000},{store:true},{reasoning:{effort:'medium'}},{service_tier:'priority'},{tools:[{type:'web_search'}]},{input:JSON.stringify({preferencias_consentidas:'private'})}]){
  let calls=0;const gate=createLiveBudget({fetchImpl:async()=>{calls++;return count(1);}});await assert.rejects(()=>gate.fetch(url,request(patch)),/evaluation_/);assert.equal(calls,0);
 }
});
test('overlarge inputs, missing usage and a different billed model cannot silently continue',async()=>{
 for(const scenario of ['input','usage','model']){
  const gate=createLiveBudget({fetchImpl:async u=>u.endsWith('input_tokens')?count(scenario==='input'?8001:1000):scenario==='usage'?Response.json({model:'gpt-5.4-mini'}):Response.json({model:'other',usage:{input_tokens:1000,output_tokens:1}})});
  await assert.rejects(()=>gate.fetch(url,request()),/evaluation_/);assert.ok(gate.summary().stopped);assert.ok(gate.summary().reservedUpperUSD<=0.5);
 }
});
test('call-count ceiling and cumulative reservation are enforced across the batch',async()=>{
 const gate=createLiveBudget({maxCalls:1,fetchImpl:async u=>u.endsWith('input_tokens')?count(1000):generation()});await gate.fetch(url,request());await assert.rejects(()=>gate.fetch(url,request()),/evaluation_call_limit/);
 const cumulative=createLiveBudget({fetchImpl:async u=>u.endsWith('input_tokens')?count(8000):generation(8000,2200)});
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
test('persisted ledger combines costs across processes and refuses an uncertain prior call',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fe-budget-test-')),ledger=path.join(dir,'ledger.json');
 try{
  const fake=async u=>u.endsWith('input_tokens')?count(1000):generation();
  const first=createLiveBudget({fetchImpl:fake,ledgerPath:pathToFileURL(ledger)});await first.fetch(url,request());
  const second=createLiveBudget({fetchImpl:fake,ledgerPath:ledger});assert.equal(second.summary().generationCalls,1);await second.fetch(url,request());assert.equal(second.summary().generationCalls,2);assert.equal(second.summary().reservedUpperUSD,0.0039);
  const stored=JSON.parse(fs.readFileSync(ledger));assert.ok(!JSON.stringify(stored).includes('Bearer'));stored.pending='generation';fs.writeFileSync(ledger,JSON.stringify(stored));
  let calls=0;const interrupted=createLiveBudget({ledgerPath:ledger,fetchImpl:async()=>{calls++;return count(1000);}});await assert.rejects(()=>interrupted.fetch(url,request()),/previous_call_uncertain/);assert.equal(calls,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('safe diagnostics distinguish a transport rejection from a received HTTP response without exposing secrets',async()=>{
 let calls=0;
 const gate=createLiveBudget({fetchImpl:async()=>{calls++;throw Object.assign(new TypeError('Bearer sk-do-not-save-this-message'),{cause:{code:'ENOTFOUND',message:'private detail'}});}});
 await assert.rejects(()=>gate.fetch(url,request()),/token_count_uncertain/);
 const state=gate.summary();assert.equal(state.generationCalls,0);assert.equal(state.tokenCountCalls,1);assert.equal(state.pending,'count');assert.equal(state.reservedUpperUSD,0.3);
 assert.deepEqual(state.diagnostics.map(d=>d.stage),['dispatch_attempted','error']);
 assert.equal(state.diagnostics[1].errorType,'TypeError');assert.deepEqual(state.diagnostics[1].causeCodes,['ENOTFOUND']);
 assert.doesNotMatch(JSON.stringify(state),/Bearer|sk-|private detail/);
 await assert.rejects(()=>gate.fetch(url,request()),/token_count_uncertain/);assert.equal(calls,1);
});

test('a received but unreadable count response records only HTTP metadata and preserves its hold',async()=>{
 const gate=createLiveBudget({fetchImpl:async()=>new Response('sk-private-body-is-not-a-diagnostic',{status:200,headers:{'x-request-id':'req_abcdef12345'}})});
 await assert.rejects(()=>gate.fetch(url,request()),/token_count_uncertain/);
 const state=gate.summary();assert.equal(state.reservedUpperUSD,0.3);assert.equal(state.pending,'count');assert.equal(state.generationCalls,0);
 assert.deepEqual(state.diagnostics.map(d=>d.stage),['dispatch_attempted','http_response','error']);assert.equal(state.diagnostics[1].httpStatus,200);assert.equal(state.diagnostics[1].providerRequestId,'req_abcdef12345');assert.equal(state.diagnostics[2].errorType,'SyntaxError');
 assert.doesNotMatch(JSON.stringify(state),/sk-private|diagnostic.*Bearer/);
});

test('an existing frozen count ledger is never released or transmitted again by diagnostic changes',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fe-budget-frozen-')),ledger=path.join(dir,'ledger.json');
 try{
  const saved={version:2,model:'gpt-5.4-mini-2026-03-17',limitUSD:0.5,reserved:390130500,calls:16,counts:17,stopped:'evaluation_token_count_uncertain',pending:'count',events:[]};fs.writeFileSync(ledger,JSON.stringify(saved));
  let calls=0;const gate=createLiveBudget({ledgerPath:ledger,fetchImpl:async()=>{calls++;throw Error('must not dispatch');}});
  await assert.rejects(()=>gate.fetch(url,request()),/token_count_uncertain/);assert.equal(calls,0);
  const after=JSON.parse(fs.readFileSync(ledger));for(const k of ['reserved','calls','counts','stopped','pending'])assert.equal(after[k],saved[k],k);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});


test('count retry planning can archive uncertainty while retaining every reserved nanodollar, but refuses an unproved bound',async()=>{
 const {planCountRetry}=await import('../tools/fe/plan-count-retry.mjs');
 const state={version:2,model:'gpt-5.4-mini-2026-03-17',limitUSD:0.5,reserved:390130500,calls:16,counts:17,pending:'count',stopped:'evaluation_token_count_uncertain',events:[{kind:'historical_combined',reservedUSD:0.0901305}]};
 const before=JSON.stringify(state),plan=planCountRetry(state);
 assert.equal(JSON.stringify(state),before);assert.equal(plan.eligibleCountOnly,true);assert.equal(plan.unknownHoldAccounted,true);
 assert.equal(plan.closureCandidate.reserved,state.reserved);assert.equal(plan.closureCandidate.closedUnknownAttempts.at(-1).heldNanodollars,300000000);assert.deepEqual(plan.closureCandidate.events,state.events);
 assert.equal(plan.countRetry.fits,false);assert.equal(plan.directGeneration.fits,false);assert.equal(plan.ready,false);assert.equal(plan.smallerTextBound.accepted,false);
 assert.equal(plan.twoDirectGenerations.maximumAffordableTotalInputTokens,120092);
 const generation=planCountRetry({...state,pending:'generation',stopped:'evaluation_generation_uncertain'});assert.equal(generation.closureCandidate,null);assert.equal(generation.eligibleCountOnly,false);
});

test('a reservation denied before dispatch does not create a fictitious pending request',async()=>{
 let calls=0;const gate=createLiveBudget({limitUSD:0.1,fetchImpl:async()=>{calls++;throw Error('not dispatched');}});
 await assert.rejects(()=>gate.fetch(url,request()),/budget_limit/);assert.equal(calls,0);assert.equal(gate.summary().pending,null);assert.equal(gate.summary().reservedUpperUSD,0);
});

test('authorized total USD2 retains uncertain count and funds exactly two targeted checks without resetting history',async()=>{
 const {planCountRetry}=await import('../tools/fe/plan-count-retry.mjs');
 const state={version:2,model:'gpt-5.4-mini-2026-03-17',limitUSD:0.5,reserved:390130500,calls:16,counts:17,pending:'count',stopped:'evaluation_token_count_uncertain',events:[{kind:'historical_combined',reservedUSD:0.0901305}]};
 const plan=planCountRetry(state,{limitUSD:2});assert.equal(plan.ready,true);assert.equal(plan.twoChecksIncludingCountAndGeneration.maximumCombinedReservedUSD,1.6099305);assert.equal(plan.closureCandidate.limitUSD,2);assert.equal(plan.closureCandidate.reserved,state.reserved);assert.equal(state.limitUSD,0.5);assert.equal(state.pending,'count');
 const approved=plan.closureCandidate;assert.equal(approved.closedUnknownAttempts[0].charge,'unknown_not_reconciled');assert.equal(approved.continuationScope.generationCeiling,18);assert.equal(planCountRetry(approved).ready,true);
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fe-budget-authorized-')),ledger=path.join(dir,'ledger.json');
 try{
  fs.writeFileSync(ledger,JSON.stringify(approved));let requests=0;
  const gate=createLiveBudget({ledgerPath:ledger,limitUSD:2,fetchImpl:async u=>{requests++;return u.endsWith('input_tokens')?count(1000):generation();}});
  const targeted=request({tools:[{type:'function',name:'search_catalog'}]});
  await gate.fetch(url,targeted);await gate.fetch(url,targeted);
  const after=JSON.parse(fs.readFileSync(ledger));assert.equal(after.calls,18);assert.equal(after.counts,19);assert.equal(after.reserved,394030500);assert.deepEqual(after.closedUnknownAttempts,approved.closedUnknownAttempts);assert.deepEqual(after.budgetAuthorizations,approved.budgetAuthorizations);assert.deepEqual(after.events[0],state.events[0]);assert.equal(after.pending,null);
  await assert.rejects(()=>gate.fetch(url,targeted),/evaluation_call_limit/);assert.equal(requests,4);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('authorization never closes an uncertain generation or accepts an unsupported total',async()=>{
 const {planCountRetry}=await import('../tools/fe/plan-count-retry.mjs');
 const state={version:2,model:'gpt-5.4-mini-2026-03-17',limitUSD:0.5,reserved:390130500,calls:16,counts:17,pending:'generation',stopped:'evaluation_generation_uncertain',events:[{reservedUSD:0.0901305}]};
 assert.equal(planCountRetry(state,{limitUSD:2}).ready,false);assert.equal(planCountRetry(state,{limitUSD:2}).closureCandidate,null);
 assert.throws(()=>planCountRetry({...state,pending:'count'},{limitUSD:3}),/retry_ledger_invalid/);
});
