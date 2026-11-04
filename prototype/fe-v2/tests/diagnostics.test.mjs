import test from 'node:test';import assert from 'node:assert/strict';import {draftRejections,validateDraft,createEngine} from '../engine.mjs';import {createSyntheticDiagnostics} from '../diagnostics.mjs';import {createFixtureProvider} from '../fixture-provider.mjs';import {createCatalog,syntheticRecords} from '../catalog.mjs';import {initialState} from '../state.mjs';
const facts=[{id:'f',recordId:'r',field:'hours',status:'known',value:'REAL PRIVATE HOURS',text:'REAL PRIVATE HOURS'}],records=[{id:'r',name:'Real Name',fixture:false}];
const valid=()=>({message:'Dato conocido.',claims:[{evidenceId:'f',text:'Dato conocido.',stance:'assert'}],cardIds:['r']});
test('every former local rejection gets a specific code without relaxing acceptance',()=>{
 const cases=[['schema_invalid',()=>({})],['empty_message',()=>({...valid(),message:' '})],['multiple_questions',()=>({...valid(),message:'¿Uno? ¿Dos?'})],['duplicate_cards',()=>({...valid(),cardIds:['r','r']})],['card_not_returned',()=>({...valid(),cardIds:['other']})],['evidence_not_returned',()=>({...valid(),claims:[{...valid().claims[0],evidenceId:'other'}]})],['empty_claim',()=>({...valid(),claims:[{...valid().claims[0],text:''}]})],['claim_not_literal_span',()=>({...valid(),claims:[{...valid().claims[0],text:'Texto diferente'}]})],['known_stance_mismatch',()=>({...valid(),claims:[{...valid().claims[0],stance:'unknown'}]})],['unknown_wording_unrecognized',()=>({...valid(),claims:[{...valid().claims[0],stance:'unknown'}]})]];
 assert.equal(validateDraft(valid(),facts,records),true);
 for(const [code,make]of cases){const draft=make();assert.ok(draftRejections(draft,facts,records).some(x=>x.code===code),code);assert.equal(validateDraft(draft,facts,records),false);}
 assert.ok(draftRejections(valid(),[{...facts[0],status:'unknown'}],records).some(x=>x.code==='unknown_promoted_to_known'));
});
test('trace is synthetic-only, redacts credentials and public source content, and stores no history/source/value',()=>{
 const out=[];const sink=createSyntheticDiagnostics({questions:['Synthetic Ponce question'],secrets:['exact-secret'],write:x=>out.push(x)});
 const event={question:'Synthetic Ponce question',history:[],stage:'draft_local',records,facts,draft:{message:'Real Name REAL PRIVATE HOURS exact-secret sk-test_123456789 Bearer abc user@example.com https://private.example 787-555-1234',claims:[{evidenceId:'f',text:'REAL PRIVATE HOURS',stance:'assert'}],cardIds:['r']},rejections:[{code:'claim_not_literal_span',index:0}]};
 sink({...event,question:'Actual personal question'});sink({...event,history:[{role:'user',content:'Private history'}]});assert.equal(out.length,0);sink(event);assert.equal(out.length,1);
 const text=JSON.stringify(out);for(const forbidden of ['Real Name','REAL PRIVATE HOURS','exact-secret','sk-test','Bearer abc','user@example.com','private.example','787-555','history','source','value'])assert.ok(!text.includes(forbidden),forbidden);
 assert.equal(out[0].draft.claims[0].evidenceId,'e0');assert.equal(out[0].rejections[0].code,'claim_not_literal_span');
});
test('diagnostics opt-in observes the rejection but never leaks it to ordinary output or bypasses fallback',async()=>{
 const provider=createFixtureProvider();provider.compose=async()=>({value:{...valid(),cardIds:['not-returned']},usage:null});let seen;
 const engine=createEngine({provider,catalog:createCatalog(async()=>syntheticRecords),diagnose:e=>{seen=e;throw Error('private diagnostic error');}});
 const result=await engine.turn(initialState(),'Comida en Ponce');assert.equal(result.error,'draft_unverified');assert.ok(seen.rejections.some(x=>x.code==='card_not_returned'));assert.ok(!result.draft);assert.ok(!result.rejections);assert.doesNotMatch(JSON.stringify(result),/private diagnostic error/);assert.deepEqual(result.state,initialState());
});
