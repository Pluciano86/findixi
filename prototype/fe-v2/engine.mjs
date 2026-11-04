import {initialState,transition,decisiveQuestion} from './state.mjs';
import {validate,planSchema,draftSchema,reviewSchema,norm} from './contracts.mjs';
import {publicCard} from './catalog.mjs';
import {createMeter} from './costs.mjs';
export function draftRejections(draft,facts,records){
 if(!validate(draft,draftSchema))return [{code:'schema_invalid'}];
 const issues=[];const add=(code,index)=>issues.push(index===undefined?{code}:{code,index});
 if(!draft.message.trim())add('empty_message');
 if((draft.message.match(/\?/g)||[]).length>1)add('multiple_questions');
 if(new Set(draft.cardIds).size!==draft.cardIds.length)add('duplicate_cards');
 draft.cardIds.forEach((id,i)=>{if(!records.some(r=>r.id===id))add('card_not_returned',i);});
 draft.claims.forEach((c,i)=>{
  const fact=facts.find(f=>f.id===c.evidenceId);
  if(!fact)add('evidence_not_returned',i);
  if(!c.text.trim())add('empty_claim',i);
  if(!draft.message.includes(c.text))add('claim_not_literal_span',i);
  if(fact?.status==='unknown'&&c.stance!=='unknown')add('unknown_promoted_to_known',i);
  if(fact?.status==='known'&&c.stance!=='assert')add('known_stance_mismatch',i);
  if(c.stance==='unknown'&&!/no .{0,45}confirmad|desconoc|sin confirmar/i.test(c.text))add('unknown_wording_unrecognized',i);
 });
 return issues;
}
export function validateDraft(draft,facts,records){return draftRejections(draft,facts,records).length===0;}
const safeFallback='No puedo respaldar esa respuesta con los datos disponibles. Podemos precisar lo que necesitas sin darlo por confirmado.';
export function createEngine({catalog,provider,clock=()=>new Date(),diagnose=null}){
 return {mode:provider.mode,async turn(previous=initialState(),question){
  if(typeof question!=='string'||!question.trim()||question.length>1000)throw Error('invalid_question');
  if(previous.turn>=20)throw Error('conversation_limit');
  const meter=createMeter(),now=clock(),started=Date.now();let state;
  const call=async(stage,input)=>{let r;try{r=await provider[stage](input);}catch(error){meter.record(stage,error.usage||null);throw error;}meter.record(stage,r.usage);return r.value;};
  const finish=(message,records=[],facts=[],flags={},referenceIds=null)=>{
   state.history=[...state.history,{role:'user',content:question},{role:'assistant',content:message}].slice(-12);
   state.offered=referenceIds||(flags.clarification?previous.offered:records.map(r=>r.id));
   state.referents=flags.clarification?previous.referents:state.offered.map(id=>{const r=records.find(r=>r.id===id)||flags.references?.find(r=>r.id===id)||previous.referents?.find(r=>r.id===id);return r?{id:r.id,name:r.name,kind:r.kind}:null;}).filter(Boolean);
   return {message,cards:records.map(publicCard),sources:facts,state,mode:provider.mode,metrics:{...meter.summary(),unknownCostCalls:provider.mode==='openai'?meter.summary().entries.filter(e=>!e.usage).length:0,elapsedMs:Date.now()-started},...Object.fromEntries(Object.entries(flags).filter(([k])=>k!=='references'))};
  };
  try{
   const plan=await call('decide',{question,state:previous,clockPR:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Puerto_Rico',dateStyle:'short'}).format(now)});
   if(!validate(plan,planSchema))throw Error('plan_invalid');
   state=transition(previous,plan,question,now);
   const decisive=plan.operation==='chat'?null:decisiveQuestion(state);
   if(decisive)return finish(decisive,[],[],{clarification:true});
   if(plan.operation==='inspect'){
    const q=norm(question),pertinent=(previous.referents||[]).filter(r=>plan.detail!=='menu'||r.kind==='food');
    const named=pertinent.filter(r=>q.includes(norm(r.name)));
    if(/\b(?:ese|esa)\b/.test(q)&&pertinent.length>1&&!named.length)return finish('¿A cuál de las opciones anteriores te refieres?',[],[],{clarification:true});
    if(named.length===1)plan.targetIds=[named[0].id];
    else if(/\b(?:alguno|alguna|ellos|ellas|ese|esa)\b/.test(q))plan.targetIds=[];
   }
   const data=plan.operation==='chat'?{records:[],facts:[],notFound:false}:await catalog.execute(plan,state,now);
   const draft=await call('compose',{question,state,evidence:data.facts,records:data.records.map(publicCard),notFound:data.notFound,request:{operation:plan.operation,detail:plan.detail,product:plan.product}});
   const rejections=draftRejections(draft,data.facts,data.records);
   if(diagnose){try{diagnose({stage:'draft_local',question,history:previous.history,draft,facts:data.facts,records:data.records,rejections});}catch{/* Diagnostics never change validation or expose errors. */}}
   if(rejections.length)throw Error('draft_unverified');
   const review=await call('review',{question,state,draft,evidence:data.facts});
   if(!validate(review,reviewSchema)||!review.accepted||!review.allAssertionsCovered||draft.claims.some(c=>!review.checkedEvidenceIds.includes(c.evidenceId)))throw Error('draft_unverified');
   const cards=draft.cardIds.map(id=>data.records.find(r=>r.id===id));
   let referenced=plan.operation==='chat'?previous.offered:[...new Set([...cards.map(c=>c.id),...draft.claims.map(c=>data.facts.find(f=>f.id===c.evidenceId).recordId)])];
   if(!referenced.length&&!data.notFound)referenced=previous.offered.filter(id=>data.records.some(r=>r.id===id));
   return finish(draft.message,cards,data.facts,{verified:true,references:data.records},referenced);
  }catch(error){
   // No state or references are committed on provider/catalog/verification failure.
   const failures=new Set(['draft_unverified','segments_invalid','segments_limits_invalid','provider_incomplete','provider_schema_invalid','provider_tool_invalid','plan_invalid','catalog_unavailable','catalog_limit','catalog_truncated','unoffered_reference','unsupported_detail','invalid_window','invalid_time','invalid_budget','invalid_group','budget_limit','request_uncertain']);
   return {message:safeFallback,cards:[],sources:[],state:structuredClone(previous),mode:provider.mode,error:failures.has(error.message)?error.message:'engine_unavailable',verified:false,metrics:{...meter.summary(),unknownCostCalls:provider.mode==='openai'?meter.summary().entries.filter(e=>!e.usage).length:0,elapsedMs:Date.now()-started}};
  }
 }};
}
