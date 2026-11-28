// Explicit opt-in for the fixed synthetic evaluator ONLY. Never wired into HTTP/UI.
// Do not retain sources, values, raw provider payloads, headers, plans or histories.
export function createSyntheticDiagnostics({questions,write,secrets=[]}){
 const allowed=new Set(questions);if(!allowed.size||typeof write!=='function')throw Error('synthetic_scope_required');
 const redact=value=>{
  let s=String(value??'').slice(0,3000);
  for(const secret of secrets)if(secret)s=s.split(secret).join('[SECRET]');
  return s.replace(/sk-[A-Za-z0-9_-]{8,}/g,'[SECRET]').replace(/Bearer\s+\S+/gi,'[AUTH]').replace(/https?:\/\/[^\s)]+/gi,'[URL]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[EMAIL]').replace(/\+?\d[\d ()-]{7,}\d/g,'[NUMBER]');
 };
 return event=>{
  if(!allowed.has(event.question)||event.history.some(h=>h.role==='user'&&!allowed.has(h.content)))return;
  if(event.stage==='draft_review'){
   const reviewCodes=new Set(['review_schema_invalid','review_not_accepted','review_incomplete_coverage','review_evidence_unchecked']);
   write({version:1,mode:'SYNTHETIC_EVALUATOR_DIAGNOSTIC',questionIndex:questions.indexOf(event.question),stage:'draft_review',rejections:event.rejections.filter(x=>reviewCodes.has(x.code)).map(x=>({code:x.code,...(Number.isInteger(x.index)&&x.index>=0?{index:x.index}:{})}))});
   return;
  }
  if(event.stage!=='draft_local')return;
  const realNames=event.records.filter(r=>!r.fixture).map(r=>r.name).filter(Boolean);
  const publicFragments=event.facts.filter(f=>event.records.some(r=>r.id===f.recordId&&!r.fixture)).flatMap(f=>[f.text,typeof f.value==='string'?f.value:null,...(event.draft.claims||[]).filter(c=>c.evidenceId===f.id).map(c=>c.text)]).filter(Boolean).sort((a,b)=>b.length-a.length);
  const text=value=>{let raw=String(value??'');publicFragments.forEach((fragment,i)=>{raw=raw.split(fragment).join('[PUBLIC_FACT_'+i+']');});let s=redact(raw);realNames.forEach((n,i)=>{s=s.split(n).join('[PUBLIC_RECORD_'+i+']');});return s;};
  const factAlias=id=>{const i=event.facts.findIndex(f=>f.id===id);return i<0?'unreturned_evidence':'e'+i;};
  const recordAlias=id=>{const i=event.records.findIndex(r=>r.id===id);return i<0?'unreturned_record':'r'+i;};
  write({version:1,mode:'SYNTHETIC_EVALUATOR_DIAGNOSTIC',questionIndex:questions.indexOf(event.question),stage:'draft_local',rejections:event.rejections.map(x=>({code:x.code,...(x.index===undefined?{}:{index:x.index})})),draft:{message:text(event.draft.message),claims:(event.draft.claims||[]).slice(0,8).map(c=>({evidenceId:factAlias(c.evidenceId),text:text(c.text),stance:c.stance})),cardIds:(event.draft.cardIds||[]).slice(0,3).map(recordAlias)},evidence:event.facts.map((f,i)=>({id:'e'+i,field:f.field,status:f.status}))});
 };
}
