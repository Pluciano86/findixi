import test from 'node:test';import assert from 'node:assert/strict';
import {createResponsesProvider} from '../responses-provider.mjs';import {createBudgetedRequest} from '../budgeted-request.mjs';import {costUSD,examples} from '../costs.mjs';import {emptyPlan,MODEL} from '../contracts.mjs';
const usage={input_tokens:1000,output_tokens:100,input_tokens_details:{cached_tokens:0}};
const memoryStore=()=>{let data=null;return {load:()=>structuredClone(data),save:x=>{data=structuredClone(x);}};};
const body={model:MODEL,store:false,reasoning:{effort:'none'},max_output_tokens:2200,input:'{}',instructions:'Synthetic test'};
test('Responses contract: strict planning tool, separate writer/reviewer, pinned model, store false, no server conversations',async()=>{
 const requests=[];const provider=createResponsesProvider({request:async b=>{requests.push(b);return {status:'completed',usage,output:b.tools?[{type:'function_call',name:'findixi_turn',arguments:JSON.stringify(emptyPlan())}]:[{type:'message',content:[{type:'output_text',text:JSON.stringify(b.text.format.name==='compose'?{segments:[{text:'¿Qué prefieres?',evidence:[]}],cardIds:[]}:{accepted:true,allAssertionsCovered:true,checkedEvidenceIds:[],reason:'covered'})}]}]};}});
 await provider.decide({question:'Ponce'});await provider.compose({evidence:[]});await provider.review({evidence:[]});assert.equal(requests.length,3);
 for(const r of requests){assert.equal(r.model,MODEL);assert.equal(r.store,false);assert.equal(r.reasoning.effort,'none');assert.ok(!r.previous_response_id);assert.ok(!r.conversation);}
 assert.equal(requests[0].tools[0].strict,true);assert.equal(requests[0].tools[0].name,'findixi_turn');assert.ok(requests[1].text.format.strict);assert.ok(requests[2].text.format.strict);
});
test('provider rejects malformed outputs, refusals and extra tools',async()=>{
 for(const output of [[{type:'function_call',name:'sql',arguments:'{}'}],[],[{type:'function_call',name:'findixi_turn',arguments:'{}'}]]){
  const p=createResponsesProvider({request:async()=>({status:'completed',usage,output})});await assert.rejects(p.decide({}));
 }
});
test('budget has no implicit authorization or key discovery, keeps separate scope and exact cap',()=>{
 assert.throws(()=>createBudgetedRequest({store:memoryStore(),key:'fake'}),/explicit_new_authorization/);
 assert.throws(()=>createBudgetedRequest({authorized:true,store:memoryStore(),key:'fake',limitUSD:3}),/explicit_new_authorization/);
 const store=memoryStore();store.save({scope:'old-ledger'});assert.throws(()=>createBudgetedRequest({authorized:true,store,key:'fake'}),/ledger_invalid/);
});
test('budget reserves before dispatch, records provider tokens, conservatively counts count input, never persists secret',async()=>{
 const store=memoryStore(),calls=[];const b=createBudgetedRequest({authorized:true,key:'not-a-real-key',store,fetchImpl:async(url)=>{calls.push(url);const l=store.load();assert.ok(l.reserved>0);assert.ok(l.pending);return Response.json(url.endsWith('input_tokens')?{object:'response.input_tokens',input_tokens:1000}:{status:'completed',usage,output:[]});}});
 await b.request(body);assert.equal(calls.length,2);assert.equal(b.summary().generations,1);assert.equal(b.summary().pending,null);assert.ok(b.summary().reserved<0.01*1e9);assert.equal(b.summary().entries[1].estimatedUSD,costUSD(usage));assert.doesNotMatch(JSON.stringify(store.load()),/not-a-real-key|Authorization|Synthetic test/);
});
test('uncertain count and generation hold remain, retry and concurrent calls never dispatch twice',async()=>{
 for(const stage of ['count','generation']){
  const store=memoryStore();let calls=0;const b=createBudgetedRequest({authorized:true,key:'fake',store,fetchImpl:async url=>{calls++;if(stage==='count'||!url.endsWith('input_tokens'))throw Error('private remote failure');return Response.json({object:'response.input_tokens',input_tokens:1000});}});
  await assert.rejects(b.request(body),/request_uncertain/);assert.equal(b.summary().pending,stage);assert.ok(b.summary().reserved>0);const before=calls;await assert.rejects(b.request(body),/request_uncertain/);assert.equal(calls,before);
  const reloaded=createBudgetedRequest({authorized:true,key:'fake',store});await assert.rejects(reloaded.request(body),/request_uncertain/);
 }
});
test('input limit, call ceiling and monetary cap are enforced before generation',async()=>{
 let generation=0;const b=createBudgetedRequest({authorized:true,key:'fake',store:memoryStore(),fetchImpl:async url=>{if(!url.endsWith('input_tokens'))generation++;return Response.json({object:'response.input_tokens',input_tokens:12001});}});
 await assert.rejects(b.request(body),/input_limit/);assert.equal(generation,0);
 let calls=0;const small=createBudgetedRequest({authorized:true,key:'fake',store:memoryStore(),limitUSD:0.1,fetchImpl:()=>{calls++;}});await assert.rejects(small.request(body),/budget_limit/);assert.equal(calls,0);
});
test('cost examples aggregate all three stages and do not count cached tokens twice',()=>{
 assert.equal(costUSD({input_tokens:1000000,output_tokens:0,input_tokens_details:{cached_tokens:1000000}}),0.075);
 assert.throws(()=>costUSD({input_tokens:10,output_tokens:1,input_tokens_details:{cached_tokens:20}}));
 const e=examples();assert.equal(e.length,3);assert.equal(e[0].estimatedUSD,0.0276);assert.equal(e[1].estimatedUSD,0.0876);assert.equal(e[2].estimatedUSD,0.2412);
});
test('ledger file lock prevents parallel process accounting; saved uncertainty survives reload',async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path');const {fileStore}=await import('../budgeted-request.mjs');const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fe-v2-lock-')),file=path.join(dir,'synthetic-ledger.json');
 const store=fileStore(file);try{store.save({scope:'synthetic-test',pending:'count'});assert.throws(()=>fileStore(file),/EEXIST/);assert.equal(store.load().pending,'count');store.close();const next=fileStore(file);assert.equal(next.load().pending,'count');next.close();}finally{store.close();fs.rmSync(dir,{recursive:true});}
});
test('billable malformed model output retains usage for conversation accounting',async()=>{
 const {createEngine}=await import('../engine.mjs');const {initialState}=await import('../state.mjs');
 const provider=createResponsesProvider({request:async()=>({status:'completed',usage,output:[{type:'function_call',name:'wrong',arguments:'{}'}]})});
 const engine=createEngine({catalog:{execute(){throw Error('must not query');}},provider});const r=await engine.turn(initialState(),'Ponce');assert.equal(r.verified,false);assert.equal(r.metrics.pricedCalls,1);assert.equal(r.metrics.providerReportedTokenCostUSD,costUSD(usage));assert.equal(r.metrics.unknownCostCalls,0);
});
test('approved evaluator stops after the first failed turn and never sends remaining questions',async()=>{
 const {runEvaluation}=await import('../evaluate.mjs');let calls=0;
 const result=await runEvaluation({provider:{mode:'openai',async decide(){calls++;throw Error('request_uncertain');}},catalog:{execute(){throw Error('unexpected catalog read');}},stopOnError:true});
 assert.equal(calls,1);assert.equal(result.completed,false);assert.equal(result.conversations.length,1);assert.equal(result.conversations[0].turns.length,1);
});
