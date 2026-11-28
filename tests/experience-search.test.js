import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyConstraints,mergeConstraints,constraintQuestion,searchCandidates,knownEntryPrice,indoorEvidence,regularHoursState,prClock,positiveLocationMention,matchesSchema} from '../netlify/functions/_shared/experience-search.js';
import {DEFAULT_FE_MODEL,modelRequestOptions} from '../netlify/functions/_shared/experience-model.js';
import {searchIntentSchema,interpretSearch} from '../netlify/functions/_shared/experience-intent.js';
import {sealSession,openSession} from '../netlify/functions/_shared/experience-session.js';
import {recommendationFacts,groundedNarrative} from '../netlify/functions/_shared/experience-grounding.js';
const c=patch=>({...emptyConstraints(),...patch});
const rows=[{id:1,nombre:'Museo de prueba',municipio:'Ponce',descripcion:'Área interior bajo techo',gratis:true,activo:true,latitud:18.01,longitud:-66.61},{id:2,nombre:'Mirador de prueba',municipio:'Ponce',descripcion:'Al aire libre',precioEntrada:'$10',activo:true,latitud:18.02,longitud:-66.62},{id:3,nombre:'Importado',descripcion:'Nivel de precio Google: gratis',gratis:null,activo:true},{id:4,nombre:'Cerrado',activo:false,gratis:true}];
test('budget basis and party size are asked only when decisive',()=>{
 assert.match(constraintQuestion(c({presupuesto_max:50})),/por persona/);
 assert.match(constraintQuestion(c({presupuesto_max:50,presupuesto_base:'total'})),/adultos y menores/);
 assert.equal(constraintQuestion(c({presupuesto_max:50,presupuesto_base:'persona'})),null);
 assert.equal(constraintQuestion(c({presupuesto_preferencia:'economico'})),null);
 assert.match(constraintQuestion(c({fecha_visita:'2026-02-30'})),/fecha no es válida/);
 assert.match(constraintQuestion(c({fecha_visita:'2025-02-28'}),{today:'2026-10-31'}),/ya pasó/);
 assert.match(constraintQuestion(c({edades_menores:[3],menores:2})),/edades/);
});
test('constraints survive eight refinements and explicit reversals clear only their fields',()=>{
 let state=c({presupuesto_max:30,presupuesto_base:'persona',menores:2,excluir_terminos:['sushi']});
 for(let i=0;i<8;i++)state=mergeConstraints(state,c({ambiente:'interior'}));
 assert.equal(state.presupuesto_max,30);assert.equal(state.menores,2);
 state=mergeConstraints(state,c({excluir_terminos:[],ambiente:'indiferente',solo_gratis:false}),['presupuesto_max','presupuesto_base']);
 assert.equal(state.presupuesto_max,null);assert.deepEqual(state.excluir_terminos,[]);assert.equal(state.menores,2);assert.equal(state.solo_gratis,false);
 assert.deepEqual(mergeConstraints(state,c({}),[],true),emptyConstraints());
});
test('economic does not mean free; numeric budgets never use Google price levels or menu means',()=>{
 assert.equal(searchCandidates(rows,'lugar',c({presupuesto_preferencia:'economico'})).rows.length,3);
 assert.deepEqual(searchCandidates(rows,'lugar',c({solo_gratis:true})).rows.map(r=>r.id),[1]);
 assert.deepEqual(searchCandidates(rows,'lugar',c({presupuesto_max:12,presupuesto_base:'persona'})).rows.map(r=>r.id),[1,2]);
 assert.equal(knownEntryPrice({precioEntrada:'Nivel de precio Google: 0',gratis:null},'lugar'),null);
 assert.equal(knownEntryPrice({precioEntrada:'0',gratis:false},'lugar'),null);
 assert.equal(knownEntryPrice({costo:'$10–$20'},'evento'),null);
 assert.equal(knownEntryPrice({costo:'desde $10'},'evento'),null);
 assert.equal(knownEntryPrice({media_menu:{valor:12},precioEntrada:12},'comercio'),null);
 assert.deepEqual(searchCandidates(rows,'lugar',c({presupuesto_max:60,presupuesto_base:'total',adultos:2,menores:2})).rows.map(r=>r.id),[1]);
});
test('hard roof, exclusions, inactive rows and proximity filter before recommendation limits',()=>{
 assert.deepEqual(searchCandidates(rows,'lugar',c({ambiente:'interior'})).rows.map(r=>r.id),[1]);
 assert.equal(indoorEvidence({nombre:'Museo'}),null);
 assert.equal(indoorEvidence({descripcion:'No tiene área interior'}),false);
 assert.equal(indoorEvidence({descripcion:'Área cubierta al aire libre'}),false);
 assert.deepEqual(searchCandidates(rows,'lugar',c({excluir_terminos:['museo de prueba','mirador de prueba']})).rows.map(r=>r.id),[3]);
 assert.deepEqual(searchCandidates(rows,'lugar',c({cerca_de_mi:true,radio_km:1}),{origin:{latitud:18.01,longitud:-66.61}}).rows.map(r=>r.id),[1]);
 assert.equal(searchCandidates(rows,'lugar',c({cerca_de_mi:true}),{origin:{latitud:null,longitud:null}}).rows.length,0);
 const nearLandmark={...rows[0],distancia_km:0.2};
 const differentOrigin={latitud:18.1,longitud:-66.7};
 assert.equal(searchCandidates([nearLandmark],'comercio',c({}),{origin:differentOrigin}).rows[0].distancia_km,0.2);
 assert.ok(searchCandidates([nearLandmark],'comercio',c({cerca_de_mi:true,radio_km:30}),{origin:differentOrigin}).rows[0].distancia_km>1);
});
test('regular hours handle previous-day overnight shifts without opening tomorrow morning',()=>{
 const h=[{idComercio:1,diaSemana:5,apertura:'20:00',cierre:'02:00',cerrado:false},{idComercio:1,diaSemana:6,apertura:'20:00',cierre:'02:00',cerrado:false},{idComercio:1,diaSemana:0,cerrado:true}];
 assert.equal(regularHoursState(h,'2026-10-31','01:00'),true);
 assert.equal(regularHoursState([h[1]],'2026-10-31','01:00'),null);
 assert.equal(regularHoursState(h,'2026-11-01','01:00'),true);
 assert.equal(regularHoursState(h,'2026-11-01','02:00'),false);
 assert.equal(regularHoursState([{diaSemana:6,apertura:'25:00',cierre:'26:00',cerrado:false}],'2026-10-31','12:00'),null);
 assert.equal(regularHoursState([{diaSemana:6,apertura:'00:00',cierre:'00:00',cerrado:false}],'2026-10-31','12:00'),null);
 assert.equal(regularHoursState([],'2026-10-31','12:00'),null);
 assert.deepEqual(prClock(new Date('2027-01-01T02:30:00Z')),{date:'2026-12-31',time:'22:30'});
 const filtered=searchCandidates([{id:1},{id:2}],'comercio',c({abierto_ahora:true}),{now:new Date('2026-11-01T05:00:00Z'),hours:h});
 assert.deepEqual(filtered.rows.map(r=>r.id),[1]);
});
test('explicit geographic corrections cannot promote a negated town',()=>{
 assert.equal(positiveLocationMention('No quiero Ponce, prefiero San Juan','Ponce'),false);
 assert.equal(positiveLocationMention('No quiero Ponce, prefiero San Juan','San Juan'),true);
 assert.equal(positiveLocationMention('Restaurantes en Ponce','Ponce'),true);
 assert.equal(positiveLocationMention('No en el Oeste','Oeste'),false);
});
test('session signatures bind context to a user, expire and reject tampering',()=>{
 const token=sealSession({constraints:c({menores:2}),history:['niños']},'u1','test-secret',1000);
 assert.equal(openSession(token,'u1','test-secret',2000).constraints.menores,2);
 assert.throws(()=>openSession(token,'u2','test-secret',2000),/invalid_session/);
 assert.throws(()=>openSession(token,'u1','other-secret',2000),/invalid_session/);
 assert.throws(()=>openSession(token+'x','u1','test-secret',2000),/invalid_session/);
 assert.throws(()=>openSession(token,'u1','test-secret',1000+7200000),/invalid_session/);
 assert.throws(()=>openSession('x'.repeat(24000),'u1','test-secret'),/invalid_session/);
});
const blankIntent=()=>Object.fromEntries(Object.entries(searchIntentSchema.properties).map(([key,schema])=>[key,key==='restricciones'?emptyConstraints():schema.type==='boolean'?false:schema.type==='array'?[]:Array.isArray(schema.type)?null:schema.enum?.[0]||null]));
test('provider contract is strict, nonpersistent and allows only a bounded search tool',async()=>{
 const intent=blankIntent();let sent;
 const answer=await interpretSearch({apiKey:'fake',question:'Mejor bajo techo',previous:{municipio:'Ponce'},eventCategories:[],fetchImpl:async(url,opts)=>{sent=JSON.parse(opts.body);assert.equal(url,'https://api.openai.com/v1/responses');return Response.json({status:'completed',output:[{type:'function_call',name:'search_catalog',arguments:JSON.stringify(intent)}]});}});
 assert.equal(sent.model,DEFAULT_FE_MODEL);assert.deepEqual(sent.reasoning,{effort:'none'});assert.ok(!Object.hasOwn(sent,'temperature'));assert.equal(sent.store,false);assert.equal(sent.parallel_tool_calls,false);assert.equal(sent.tools.length,1);assert.equal(sent.tools[0].strict,true);assert.equal(sent.tools[0].parameters.additionalProperties,false);assert.deepEqual(answer,intent);assert.equal(JSON.parse(sent.input).busqueda_anterior.municipio,'Ponce');
 assert.ok(!matchesSchema({...intent,sql:'DROP TABLE'},searchIntentSchema));
 assert.ok(!matchesSchema({...intent,restricciones:c({menores:0.5})},searchIntentSchema));
});
for(const [label,payload] of [
 ['refusal',{status:'completed',output:[{type:'message',content:[{type:'refusal',refusal:'no'}]}]}],
 ['truncation',{status:'incomplete',output:[]}],
 ['wrong tool',{status:'completed',output:[{type:'function_call',name:'sql',arguments:'{}'}]}],
 ['invalid JSON',{status:'completed',output:[{type:'function_call',name:'search_catalog',arguments:'{'}]}],
 ['unknown event category',{status:'completed',output:[{type:'function_call',name:'search_catalog',arguments:JSON.stringify({...blankIntent(),categorias_evento:[999]})}]}],
 ['duplicate calls',{status:'completed',output:[1,2].map(()=>({type:'function_call',name:'search_catalog',arguments:JSON.stringify(blankIntent())}))}],
 ['null payload',null],
 ['invalid output container',{status:'completed',output:{type:'function_call'}}],
])test('interpreter rejects '+label,async()=>assert.rejects(()=>interpretSearch({apiKey:'fake',question:'hola',fetchImpl:async()=>Response.json(payload)}),/engine_/));
test('provider timeout and non-200 are surfaced without manufacturing results',async()=>{
 await assert.rejects(()=>interpretSearch({apiKey:'fake',question:'test',fetchImpl:async()=>new Response('',{status:429})}),/engine_unavailable/);
 await assert.rejects(()=>interpretSearch({apiKey:'fake',question:'test',fetchImpl:async()=>{throw new DOMException('timeout','TimeoutError');}}),/timeout/);
});
test('clarification text cannot smuggle fabricated recommendations into a reply',async()=>{
 const parsed={...blankIntent(),municipio:'Ponce',aclaracion:'Ve a Restaurante Inventado; cuesta $5.',motivo_aclaracion:'referencia_ambigua'};
 const result=await interpretSearch({apiKey:'fake',question:'ese lugar',fetchImpl:async()=>Response.json({status:'completed',output:[{type:'function_call',name:'search_catalog',arguments:JSON.stringify(parsed)}]})});
 assert.match(result.aclaracion,/cuál de las opciones/);assert.doesNotMatch(result.aclaracion,/Inventado|\$5/);
});
test('grounded replies reject fabricated facts and preserve a useful fallback',async()=>{
 const entries=[{nombre:'Real',municipio:'Ponce',hechos:['Su descripción indica: área interior.']}];
 for(const value of [{opciones:[{opcion:4,hechos:[0]}]},{opciones:[{opcion:0,hechos:[99]}]},{opciones:[{opcion:0,hechos:[]}],texto:'Inventado'},null]){
  const result=await groundedNarrative({entries,apiKey:'fake',question:'techo',fetchImpl:async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(value)}]}]})});
  assert.match(result,/Real/);assert.doesNotMatch(result,/Inventado|99/);
 }
 const result=await groundedNarrative({entries,apiKey:'fake',fetchImpl:async()=>{throw Error('offline');}});assert.match(result,/área interior/);
});
test('follow-up facts distinguish false from unknown and accepting from requiring reservations',()=>{
 const row={nombre:'Real',experience:{acepta_reservaciones:true,requiere_reservacion:null,menu_infantil:false},amenidades:[]};
 const facts=recommendationFacts(row,{},'¿Tengo que reservar?',true).join(' ');
 assert.match(facts,/No está confirmado si requiere/);assert.match(facts,/Acepta reservaciones: sí/);assert.doesNotMatch(facts,/tienes que reservar/);
 assert.match(recommendationFacts(row,{},'¿Tiene menú de niños?',true).join(' '),/no, según/);
 assert.match(recommendationFacts(row,{},'¿Estacionamiento?',true).join(' '),/No tengo confirmado/);
});

test('supported mini migration preserves legacy explicit callers without selecting them by default',()=>{
 assert.equal(DEFAULT_FE_MODEL,'gpt-5.4-mini-2026-03-17');
 assert.deepEqual(modelRequestOptions(DEFAULT_FE_MODEL),{reasoning:{effort:'none'}});
 assert.deepEqual(modelRequestOptions('gpt-4.1-mini'),{});
});


test('explicit omitted minor counts require affirmative group evidence and corroborated child ages',async()=>{
 const {completeExplicitMinorCount:fill}=await import('../netlify/functions/_shared/experience-search.js');
 assert.equal(fill('Lugares con mis dos hijos de 5 y 9 años y gastar poco',c({edades_menores:[5,9]})).menores,2);
 assert.equal(fill('Vamos tres menores',c({})).menores,3);
 for(const q of ['No vamos con dos niños','Con dos niños o tres','Quizás vamos tres menores','Mis dos hijos adultos','Tengo hijos de cinco y nueve'])assert.equal(fill(q,c({})).menores,null,q);
 assert.equal(fill('Mis dos hijos',c({edades_menores:[5]})).menores,null);
 assert.equal(fill('Con mis dos hijos',c({menores:3,edades_menores:[5,9]})).menores,3);
 assert.equal(fill('Con mis dos hijos y con tres nenes',c({edades_menores:[5,9]})).menores,null);
});


test('budget basis requires explicit evidence and an omitted patch preserves prior confirmed basis',async()=>{
 const {requireExplicitBudgetBasis:check}=await import('../netlify/functions/_shared/experience-search.js');
 for(const q of ['Tengo 50 dólares de presupuesto','No es por persona','No para todo el grupo']){
  assert.equal(check(q,c({presupuesto_max:50,presupuesto_base:'total'})).presupuesto_base,null);
  assert.equal(check(q,c({presupuesto_max:50,presupuesto_base:'persona'})).presupuesto_base,null);
 }
 assert.equal(check('Máximo 20 dólares por persona',c({presupuesto_base:'persona'})).presupuesto_base,'persona');
 assert.equal(check('Para todo el grupo',c({presupuesto_base:'total'})).presupuesto_base,'total');
 assert.equal(mergeConstraints(c({presupuesto_base:'persona'}),check('Ahora máximo 15',c({presupuesto_max:15,presupuesto_base:'total'}))).presupuesto_base,'persona');
});


test('computed distances identify town center versus actual user origin',()=>{
 const town=searchCandidates(rows,'lugar',c({}),{origin:{nombre:'Ponce',latitud:18.01,longitud:-66.61}}).rows.find(r=>r.id===1);
 assert.equal(town.distancia_referencia,'el centro de Ponce');
 assert.ok(recommendationFacts(town,{},'Lugares',false).some(t=>t.includes('del centro de Ponce')));
 const gps=searchCandidates(rows,'lugar',c({}),{origin:{latitud:18.01,longitud:-66.61}}).rows.find(r=>r.id===1);
 assert.equal(gps.distancia_referencia,'tu ubicación');
});

test('normal FE location fallback shows no more than two catalog identities without asserting hours',async()=>{
 const {catalogOnlyPlaceReply}=await import('../netlify/functions/_shared/experience-places.js');
 const {describeRecommendations}=await import('../netlify/functions/_shared/experience-commentary.js');
 const selected=[1,2,3,4].map(id=>({id,nombre:'Lugar '+id,municipio:'Ponce',activo:true,fuente_aprobada:id!==2,verification_status:'verificado_fuente_aprobada',descripcion:'Texto de catálogo que no debe copiarse.'}));
 const cards=selected.map(({id,nombre})=>({id,nombre,tipo:'lugar'}));
 const args={constraints:emptyConstraints(),followup:false,compact:false,inferredLocation:false,weatherAlternative:false,terms:[],dated:true};
 const variant=catalogOnlyPlaceReply(selected,cards,args);
 assert.deepEqual(variant.cards.map(x=>x.id),[1,3]);
 assert.match(variant.message,/No tengo confirmados sus horarios para esas fechas/);
 for(const patch of [{followup:true},{compact:true},{inferredLocation:true},{weatherAlternative:true},{terms:['Castillo']},{constraints:c({presupuesto_max:20})},{constraints:c({ambiente:'interior'})},{constraints:c({hora_visita:'17:00'})}])assert.equal(catalogOnlyPlaceReply(selected,cards,{...args,...patch}),null);
 let calls=0;
 const runner={apiKey:'fake',question:'¿Qué hacer el próximo weekend en Ponce?',selected,cards, fallback:'Sin datos',catalogFallback:()=>{calls++;return variant.message;}};
 const invalid=await describeRecommendations({...runner,fetchImpl:async()=>Response.json({status:'completed',output:[]})});
 assert.equal(invalid,variant.message); assert.equal(calls,1);
 const valid=await describeRecommendations({...runner,fetchImpl:async()=>Response.json({status:'completed',output:[{content:[{type:'output_text',text:'{"opciones":[{"opcion":0,"hechos":[0]}]}'}]}]})});
 assert.match(valid,/Lugar 1/);assert.equal(calls,1);
});
