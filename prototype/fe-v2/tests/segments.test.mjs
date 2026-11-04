import test from 'node:test';import assert from 'node:assert/strict';
import {assembleSegments} from '../segments.mjs';import {validateDraft,createEngine} from '../engine.mjs';import {createResponsesProvider} from '../responses-provider.mjs';import {createFixtureProvider} from '../fixture-provider.mjs';import {createCatalog,syntheticRecords} from '../catalog.mjs';import {initialState} from '../state.mjs';
const evidence={id:'event#identity',recordId:'event',name:'Encuentro del sábado (ficticio)',field:'identity',status:'known',text:'Encuentro del sábado (ficticio) está registrado en Ponce.'};
const refs=[{evidenceId:evidence.id,stance:'assert'}];
test('reported paraphrase is authored once; Unicode, punctuation and whitespace stay literal',()=>{
 for(const text of ['También aparece un evento ficticio, “Encuentro del sábado (ficticio)”.','Podemos mirar Encuentro del sábado (ficticio).','  ¡Una posibilidad!\nEncuentro del sábado (ficticio).  ']){
  const d=assembleSegments({segments:[{text,evidence:refs},{text:'¿A qué hora prefieren?',evidence:[]}],cardIds:[]});assert.equal(d.message,text+' ¿A qué hora prefieren?');assert.equal(d.claims[0].text,text);assert.equal(validateDraft(d,[evidence],[]),true);
 }
 // The old two-text form is still rejected, not repaired by relaxing substring checks.
 assert.equal(validateDraft({message:'También aparece un evento ficticio.',claims:[{...refs[0],text:evidence.text}],cardIds:[]},[evidence],[]),false);
});
test('segment limits, unknown stance, foreign evidence and card guards still apply',()=>{
 const mk=(text,evidence=refs)=>assembleSegments({segments:[{text,evidence}],cardIds:[]});
 assert.equal(validateDraft(mk('Es un evento. '),[{...evidence,status:'unknown'}],[]),false);
 assert.equal(validateDraft(mk('No tengo confirmado ese horario.',[{evidenceId:'missing',stance:'unknown'}]),[evidence],[]),false);
 assert.throws(()=>mk('x'.repeat(301)),/segments_invalid/);assert.throws(()=>mk(' '),/segments_invalid/);assert.throws(()=>mk('Texto',[...refs,...refs]),/segments_invalid/);
 assert.throws(()=>assembleSegments({segments:Array.from({length:3},()=>({text:'x'.repeat(300),evidence:refs})),cardIds:[]}),/segments_limits_invalid/);
 assert.throws(()=>assembleSegments({message:'old schema',claims:[],cardIds:[]}),/segments_invalid/);
 const d=mk('Nombre.');d.cardIds=['outside'];assert.equal(validateDraft(d,[evidence],[]),false);d.cardIds=[];d.message+=' ¿Uno? ¿Dos?';assert.equal(validateDraft(d,[evidence],[]),false);
});
const usage={input_tokens:100,output_tokens:100};
function providerFor({unsupported=false}={}){
 const director=createFixtureProvider(),requests=[];
 const provider=createResponsesProvider({request:async body=>{
  requests.push(body);const input=JSON.parse(body.input);let value;
  if(body.tools)value=(await director.decide(input)).value;
  else if(body.text.format.name==='compose'){
   const facts=input.evidence;
   const segments=unsupported?[{text:'Es tranquilo en familia y seguro para niñas.',evidence:facts[0]?[{evidenceId:facts[0].id,stance:'assert'}]:[]}]:facts.filter(f=>f.field!=='topic').map(f=>({text:f.status==='unknown'?`No tengo confirmado ese dato en ${f.name}.`:f.field==='identity'?`Podemos considerar ${f.name}.`:f.text,evidence:[{evidenceId:f.id,stance:f.status==='unknown'?'unknown':'assert'}]}));
   value={segments:segments.length?segments:[{text:'Podemos seguir afinando.',evidence:[]}],cardIds:[]};
  }else{
   const supported=!/tranquilo|seguro|niñas/.test(input.draft.message);
   value={accepted:supported,allAssertionsCovered:supported,checkedEvidenceIds:input.draft.claims.map(c=>c.evidenceId),reason:supported?'Synthetic policy fixture':'Identity cannot support these benefits'};
  }
  return {status:'completed',usage,output:body.tools?[{type:'function_call',name:'findixi_turn',arguments:JSON.stringify(value)}]:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]};
 }});return {provider,requests};
}
test('well-formed segments do not grant semantic support: unsupported family/quiet/safety claims are rejected by reviewer',async()=>{
 const {provider,requests}=providerFor({unsupported:true});const engine=createEngine({provider,catalog:createCatalog(async()=>structuredClone(syntheticRecords)),clock:()=>new Date('2026-11-03T16:00Z')});
 const r=await engine.turn(initialState(),'Comida en Ponce');assert.equal(r.error,'draft_unverified');assert.equal(requests.length,3);assert.equal(requests[2].text.format.name,'review');assert.doesNotMatch(r.message,/tranquilo|seguro|niñas/);assert.deepEqual(r.state,initialState());
});
test('full multi-turn Responses contract assembles literal claims and preserves context without category rerouting',async()=>{
 const {provider,requests}=providerFor();const engine=createEngine({provider,catalog:createCatalog(async()=>structuredClone(syntheticRecords)),clock:()=>new Date('2026-11-03T16:00Z')});let state=initialState();
 for(const q of ['Un plan el próximo weekend en Ponce con mi pareja e hijas','No tengo preferencia','Eventos y comida','¿En alguno hacen mofongo?','¿Alguno sirve pasta con vegetales?']){
  const r=await engine.turn(state,q);assert.equal(r.verified,true,JSON.stringify({q,error:r.error}));state=r.state;assert.equal(state.from,'2026-11-06');assert.ok(state.companions);assert.equal(state.children,null);
  if(q.includes('mofongo')){assert.match(r.message,/No tengo confirmado/);assert.ok(r.sources.every(f=>f.recordId.startsWith('demo:food')));}
  if(q.includes('pasta')){assert.match(r.message,/Pasta con vegetales/);assert.ok(r.sources.some(f=>f.field==='availability'&&f.status==='unknown'));}
 }
 assert.equal(requests.length,15);for(const r of requests.filter(x=>x.text?.format.name==='review')){const x=JSON.parse(r.input);for(const c of x.draft.claims)assert.ok(x.draft.message.includes(c.text));}
});
test('empty segments have an explicit safe error and retain billable usage without an opaque retry pattern',async()=>{
 const director=createFixtureProvider();const provider=createResponsesProvider({request:async b=>({status:'completed',usage,output:b.tools?[{type:'function_call',name:'findixi_turn',arguments:JSON.stringify((await director.decide(JSON.parse(b.input))).value)}]:[{type:'message',content:[{type:'output_text',text:JSON.stringify({segments:[],cardIds:[]})}]}]})});
 const engine=createEngine({provider,catalog:createCatalog(async()=>structuredClone(syntheticRecords))});const r=await engine.turn(initialState(),'Comida en Ponce');assert.equal(r.error,'segments_invalid');assert.equal(r.metrics.pricedCalls,2);assert.equal(r.cards.length,0);assert.deepEqual(r.state,initialState());
});
