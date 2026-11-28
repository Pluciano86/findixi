import test from 'node:test';
import assert from 'node:assert/strict';
import {createEngine} from '../engine.mjs';
import {createLocalServer} from '../server.mjs';
import {evidenceFor} from '../catalog.mjs';
import {emptyPlan} from '../contracts.mjs';
import {initialState} from '../state.mjs';

const q='¿Qué puedo hacer el próximo weekend en Ponce, con mi pareja e hijas?';
const now=new Date('2026-11-03T16:00:00Z');
const make=(id,kind='place',fixture=false,town='Ponce')=>({id,kind,fixture,town,name:id,active:true,source:{label:'Caso de prueba',observedAt:null},values:{identity:id+' está registrado en '+town+'.'}});
const rows=[make('A'),make('Evento','event',true),make('Otro pueblo','place',false,'Caguas'),make('B'),make('C')];
function fixture({patch={},operation='discover',reviewPatch={},records=rows}={}){
 const calls=[],plan={...emptyPlan(),operation};
 Object.assign(plan.patch,{destination:'Ponce'},patch);
 const facts=evidenceFor(records,{now});
 const fact=facts[0];
 const draft={message:'A es adecuado para todos.',claims:[{evidenceId:fact.id,text:'A es adecuado para todos.',stance:'assert'}],cardIds:[records[0].id]};
 const provider={mode:'fixtures',decide:async()=>{calls.push('decide');return {value:plan,usage:null}},compose:async()=>{calls.push('compose');return {value:draft,usage:null}},review:async()=>{calls.push('review');return {value:{accepted:false,allAssertionsCovered:false,checkedEvidenceIds:[fact.id],reason:'Sin respaldo suficiente',...reviewPatch},usage:null}}};
 return {calls,engine:createEngine({catalog:{execute:async()=>({records,facts,notFound:false})},provider,clock:()=>now})};
}
test('coverage rejection offers only known real places, without another model call or rejected prose',async()=>{
 const {engine,calls}=fixture();
 const r=await engine.turn(initialState(),q);
 assert.deepEqual(calls,['decide','compose','review']);
 assert.equal(r.catalogOnly,true);
 assert.equal(r.verified,false);
 assert.equal(r.error,undefined);
 assert.doesNotMatch(r.message,/adecuado|abierto|confirmados los/);
 assert.match(r.message,/No tengo confirmado el horario/);
 assert.deepEqual(r.cards.map(c=>c.id),['A','B']);
 assert.deepEqual(r.sources.map(f=>f.recordId),['A','B']);
 assert.deepEqual(r.state.offered,['A','B']);
 assert.deepEqual(r.state.referents.map(x=>x.name),['A','B']);
 assert.deepEqual([r.state.from,r.state.to],['2026-11-06','2026-11-08']);
});
test('explicit constraints, specific follow-ups and unchecked evidence still use the safe default',async()=>{
 for(const config of [{patch:{roof:true}},{patch:{budget:20,basis:'person'}},{patch:{cheap:true}},{operation:'inspect'},{operation:'chat'},{reviewPatch:{checkedEvidenceIds:[]}},{records:[make('Evento','event',true)]}]){
  const {engine}=fixture(config);
  const previous={...initialState(),destination:'Ponce'};
  const r=await engine.turn(previous,config.patch?.budget? q+' Tengo $20 por persona.':q);
  assert.equal(r.catalogOnly,undefined,JSON.stringify(config));
  assert.equal(r.error,'draft_unverified',JSON.stringify(config));
  assert.deepEqual(r.cards,[]);
  assert.deepEqual(r.state,previous);
 }
});
test('local chat returns catalog cards with unconfirmed-hours wording',async()=>{
 const {engine,calls}=fixture();
 const s=await createLocalServer({engine});
 await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve);});
 const root='http://127.0.0.1:'+s.address().port;
 try{
  const status=await fetch(root+'/api/status'),cookie=status.headers.get('set-cookie').split(';')[0];
  const response=await fetch(root+'/api/turn',{method:'POST',headers:{'content-type':'application/json',origin:root,cookie},body:JSON.stringify({question:q,requestId:'catalog-only-001'})});
  assert.equal(response.status,200);
  const result=await response.json();
  assert.equal(result.catalogOnly,true);
  assert.deepEqual(result.cards.map(c=>c.id),['A','B']);
  assert.match(result.message,/No tengo confirmado el horario/);
  assert.equal(result.state,undefined);
  assert.deepEqual(calls,['decide','compose','review']);
 }finally{s.closeAllConnections();await new Promise(resolve=>s.close(resolve));}
});
