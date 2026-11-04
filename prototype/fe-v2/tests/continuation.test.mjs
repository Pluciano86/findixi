import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {continuationPlan,beginContinuation,runOneContinuation,firstQuestion,hash,originalHashes} from '../continuation.mjs';import {createBudgetedRequest} from '../budgeted-request.mjs';import {MODEL} from '../contracts.mjs';
const budgetBytes=fs.readFileSync(new URL('./fixtures/terminal-synthetic-budget.json',import.meta.url)),resultBytes=fs.readFileSync(new URL('./fixtures/terminal-synthetic-result.json',import.meta.url));
test('known terminal synthetic outcome fits cumulative ceiling without changing original holds/call caps',()=>{
 assert.equal(hash(budgetBytes),originalHashes.budget);assert.equal(hash(resultBytes),originalHashes.result);
 const p=continuationPlan({budgetBytes,resultBytes});assert.equal(p.ready,true);assert.equal(p.existingReservedUSD,0.005145);assert.equal(p.maxAdditionalTurnAttempts,1);assert.equal(p.maxAdditionalGenerations,3);assert.equal(p.conservativeAfterUSD,0.088845);assert.equal(p.withUncertainCountHoldUSD,0.388845);assert.ok(p.withUncertainCountHoldUSD<=2);
 for(const flags of [{started:true},{locked:true}])assert.equal(continuationPlan({budgetBytes,resultBytes,...flags}).ready,false);
 const b=JSON.parse(budgetBytes);b.pending='generation';assert.equal(continuationPlan({budgetBytes:Buffer.from(JSON.stringify(b)),resultBytes}).ready,false);
 assert.equal(continuationPlan({budgetBytes,resultBytes:Buffer.from('{}')}).ready,false);
 assert.equal(JSON.parse(resultBytes).conversations[0].turns[0].question,firstQuestion);
});
test('exclusive pre-dispatch ticket survives simulated crash and prevents second start',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fe-v2-continue-'));try{
 const b=path.join(dir,'budget.json'),r=path.join(dir,'result.json'),ticket=path.join(dir,'ticket.json');fs.writeFileSync(b,budgetBytes);fs.writeFileSync(r,resultBytes);
 assert.equal(beginContinuation({budgetPath:b,resultPath:r,ticketPath:ticket}).ready,true);
 assert.throws(()=>beginContinuation({budgetPath:b,resultPath:r,ticketPath:ticket}),/already_started/);
 assert.equal(hash(fs.readFileSync(b)),originalHashes.budget);assert.equal(hash(fs.readFileSync(r)),originalHashes.result);
 }finally{fs.rmSync(dir,{recursive:true});}
});
test('a rejected diagnostic turn is terminal, never auto-retried or followed by other questions',async()=>{
 let calls=0,saves=0;const result=await runOneContinuation({engine:{async turn(state,q){calls++;assert.equal(q,firstQuestion);assert.deepEqual(state.history,[]);return {error:'draft_unverified'};}},onResult:r=>{saves++;assert.equal(r.error,'draft_unverified');}});assert.equal(calls,1);assert.equal(saves,1);assert.equal(result.error,'draft_unverified');
});
test('budget appends to known history, retains prior reservation, and blocks uncertain generation duplication',async()=>{
 let saved=JSON.parse(budgetBytes),calls=0;const oldEntries=structuredClone(saved.entries),oldReserved=saved.reserved;
 const store={load:()=>structuredClone(saved),save:x=>{saved=structuredClone(x);}};
 const b=createBudgetedRequest({authorized:true,key:'fake-offline-key',store,fetchImpl:async url=>{calls++;if(url.endsWith('input_tokens'))return Response.json({object:'response.input_tokens',input_tokens:1000});throw Error('simulated timeout');}});
 const body={model:MODEL,store:false,reasoning:{effort:'none'},max_output_tokens:2200,input:'synthetic question'};
 await assert.rejects(b.request(body),/request_uncertain/);assert.equal(saved.generations,3);assert.equal(saved.counts,3);assert.equal(saved.pending,'generation');assert.deepEqual(saved.entries.slice(0,oldEntries.length),oldEntries);assert.ok(saved.reserved>=oldReserved);assert.ok(saved.reserved<=2e9);
 await assert.rejects(b.request(body),/request_uncertain/);assert.equal(calls,2);
 const restarted=createBudgetedRequest({authorized:true,key:'fake-offline-key',store,fetchImpl:()=>{throw Error('must not dispatch');}});await assert.rejects(restarted.request(body),/request_uncertain/);
});
