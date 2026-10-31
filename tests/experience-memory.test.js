import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.value='';this.hidden=false;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 setAttribute(){}
}
const allNodes=root=>[root,...root.children.filter(c=>c instanceof Element).flatMap(allNodes)];
async function fixture(consent,run){
 const oldDocument=globalThis.document;globalThis.document={createElement:tag=>new Element(tag)};
 let session={user:{id:'u1'}},authChange,fail=false,beforeUpdate=null;
 let stored=consent===null?null:{consent,messages:[{role:'user',text:'old private history'}],preferences:'old private preference'};
 const writes=[];
 const client={auth:{getSession:async()=>({data:{session}}),onAuthStateChange:fn=>{authChange=fn;}},from(table){
  let patch=null;const filters=[];
  const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},maybeSingle:async()=>({data:table==='usuarios'?{nombre:'Pedro'}:structuredClone(stored)}),upsert:async row=>{if(fail)return {error:new Error('offline')};writes.push(row);stored=structuredClone(row);return {error:null};},update(value){patch=value;return q;},then(resolve){if(beforeUpdate){beforeUpdate();beforeUpdate=null;}if(fail)return Promise.resolve({error:new Error('offline')}).then(resolve);if(!stored||filters.some(([k,v])=>k!=='user_id'&&stored[k]!==v))return Promise.resolve({data:[],error:null}).then(resolve);writes.push(structuredClone(patch));stored={...stored,...patch};return Promise.resolve({data:[{user_id:'u1'}],error:null}).then(resolve);}};
  return q;
 }};
 try{
  const source=fs.readFileSync(new URL('../public/js/experienceMemory.js',import.meta.url),'utf8').replace("import { supabase } from '../shared/supabaseClient.js';",'const supabase=null;');
  const {createExperienceMemory}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const container=new Element('section'),api=createExperienceMemory(container,{client});await api.ready;
  const click=async label=>{const button=allNodes(container).find(n=>n.tag==='button'&&n.textContent===label);assert.ok(button,'missing button '+label);await button.onclick();};
  await run({api,container,writes,click,fail:()=>{fail=true;},changeUser:id=>{session=id?{user:{id}}:null;authChange('SIGNED_IN',session);},revoke:()=>{stored={consent:false,messages:[],preferences:''};},revokeDuringUpdate:()=>{beforeUpdate=()=>{stored={consent:false,messages:[],preferences:''};};}});
 }finally{globalThis.document=oldDocument;}
}
for(const consent of [null,false])test(`no automatic history persistence when consent is ${consent}`,()=>fixture(consent,async({api,writes,container})=>{
 await api.afterReply('user text','assistant text');assert.deepEqual(writes,[]);
 api.open();assert.ok(!allNodes(container).some(n=>n.value==='old private preference'));
}));
test('explicit enable, save, revoke and erase form a complete consent lifecycle',()=>fixture(false,async({api,writes,container,click})=>{
 api.open();await click('Activar memoria y guardar preferencias');assert.equal(writes.length,1);assert.equal(writes[0].consent,true);assert.deepEqual(writes[0].messages,[]);
 await api.afterReply('Mejor bajo techo','Opciones reales');assert.equal(writes.at(-1).messages.length,2);
 api.open();await click('Desactivar memoria y borrar datos');assert.equal(writes.at(-1).consent,false);assert.deepEqual(writes.at(-1).messages,[]);assert.equal(writes.at(-1).preferences,'');
 const count=writes.length;await api.afterReply('nuevo turno','nueva respuesta');assert.equal(writes.length,count);
 assert.ok(allNodes(container).some(n=>n.textContent.includes('Memoria desactivada')));
}));
test('clearing history does not activate disabled consent',()=>fixture(false,async({api,click,writes})=>{
 api.open();await click('Borrar historial');assert.equal(writes.at(-1).consent,false);assert.deepEqual(writes.at(-1).messages,[]);
}));
test('failed consent write does not enable persistence',()=>fixture(false,async({api,click,writes,fail})=>{
 api.open();fail();await click('Activar memoria y guardar preferencias');await api.afterReply('no guardar','no guardar');assert.equal(writes.length,0);
}));
test('account change removes private controls and prevents writing for the prior account',()=>fixture(true,async({api,container,writes,changeUser})=>{
 api.open();changeUser('u2');assert.equal(container.hidden,true);assert.deepEqual(container.children[0].children,[]);
 await api.afterReply('u2','answer');assert.equal(writes.length,0);
}));

test('remote revocation is respected and ordinary history updates cannot reactivate consent',()=>fixture(true,async({api,writes,revoke})=>{
 await api.afterReply('antes','respuesta');assert.equal(writes.length,1);assert.ok(!Object.hasOwn(writes[0],'consent'));
 revoke();await api.afterReply('después','no guardar');assert.equal(writes.length,1);
}));
test('revocation between read and conditional update prevents a stale-tab write',()=>fixture(true,async({api,writes,revokeDuringUpdate})=>{
 revokeDuringUpdate();await api.afterReply('no guardar','respuesta');assert.equal(writes.length,0);
}));
