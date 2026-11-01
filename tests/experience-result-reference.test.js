import test from 'node:test';import assert from 'node:assert/strict';
import {resolveResultReference} from '../netlify/functions/_shared/experience-context.js';
import {recommendationFacts} from '../netlify/functions/_shared/experience-grounding.js';
const food=[{id:21,tipo:'comercio'},{id:22,tipo:'comercio'}],mixed=[...food,{id:21,tipo:'evento'}];
test('group references preserve every eligible result, while mixed ambiguous and singular references ask',()=>{
 assert.deepEqual(resolveResultReference('En alguno hacen pizza?',food),{type:'comercio',ids:[21,22]});
 assert.deepEqual(resolveResultReference('En alguno hacen actividades?',mixed),{ambiguous:true});
 assert.deepEqual(resolveResultReference('En alguno sirven pasta?',mixed),{type:'comercio',ids:[21,22]});
 assert.deepEqual(resolveResultReference('Alguno de los eventos?',mixed),{type:'evento',ids:[21]});
 assert.deepEqual(resolveResultReference('Ese tiene estacionamiento?',food),{ambiguous:true});
 assert.equal(resolveResultReference('Mejor busca otros restaurantes',food),null);
 assert.equal(resolveResultReference('Alguno que no sea museo?',food),null);
 assert.equal(resolveResultReference('Alguno bajo techo?',food),null);
 assert.equal(resolveResultReference('En alguno hacen pizza?',[]),null);
});
test('dish evidence belongs to that merchant menu and never guarantees current availability',()=>{
 const listed=recommendationFacts({},{menu_items:['Mofongo de camarones']},'En alguno hacen Mofongo ?',true).join(' ');
 assert.match(listed,/menú publicado registra: Mofongo de camarones/);assert.match(listed,/disponibilidad actual queda por confirmar/);
 const unknown=recommendationFacts({},{menu_items:['Pizza']},'En alguno hacen Mofongo ?',true).join(' ');assert.match(unknown,/No tengo confirmado/);assert.doesNotMatch(unknown,/registra: Mofongo/);
});
