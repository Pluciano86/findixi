import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {approvedPlace,placeEvidence,selectPlaces,confirmedPlaceField} from '../netlify/functions/_shared/experience-places.js';
import {searchCandidates,emptyConstraints,knownEntryPrice} from '../netlify/functions/_shared/experience-search.js';
const approved={id:1,nombre:'Lugar de prueba',activo:true,fuente_aprobada:true,verification_status:'verificado_fuente_aprobada',gratis:true,precioEntrada:'0',abiertoSiempre:true,horario:'24 horas',certeza_admision:'municipal',certeza_horario:'municipal'};
test('only source-approved places are eligible; pending rows are excluded without deletion',()=>{
 const pending={...approved,id:2,fuente_aprobada:false,verification_status:'parcial'};
 const inherited={...approved,id:3,verification_status:'no_verificado'};
 const closed={...approved,id:4,cerradoTemporalmente:true};
 const municipal={...approved,id:5,verification_status:'verificado_mencion_municipal'};
 const rows=[approved,pending,inherited,closed,municipal];
 assert.deepEqual(selectPlaces(rows,{terminos:[]}).map(p=>p.id),[1,5]);assert.equal(rows.length,5);
 assert.equal(approvedPlace({...approved,estado_operativo:'temporarily_closed'}),false);
});
for(const certainty of ['inferido','inferido_por_tipo_publico','legacy_explicit','desconocido','No identificado','no_confirmado','municipal_historico','Referencia municipal con conflicto de cierre','Horario municipal aprobado; difiere del horario general'])test('uncertain place prices and schedules are not facts: '+certainty,()=>{
 const p=placeEvidence({...approved,certeza_admision:certainty,certeza_horario:certainty});
 assert.equal(p.gratis,null);assert.equal(p.precioEntrada,null);assert.equal(p.abiertoSiempre,null);assert.equal(p.horario,null);assert.equal(knownEntryPrice(p,'lugar'),null);
});
test('approved published/municipal/operator evidence remains usable and separate by field',()=>{
 for(const certainty of ['Publicado en fuente municipal aprobada','municipal','operador'])assert.ok(confirmedPlaceField({...approved,certeza_admision:certainty},'certeza_admision'));
 const p=placeEvidence({...approved,certeza_horario:'inferido'});assert.equal(p.gratis,true);assert.equal(p.horario,null);
});
test('real read-only catalog snapshot confirms 229 eligible places in 12 municipalities',()=>{
 const snapshot=JSON.parse(fs.readFileSync(new URL('../evidence/approved-places-readonly-20261031.json',import.meta.url),'utf8'));
 assert.equal(snapshot.rows.length,230);
 const rows=selectPlaces(snapshot.rows,{terminos:[]});assert.equal(rows.length,229);assert.equal(new Set(rows.map(r=>r.municipio)).size,12);
 const free=searchCandidates(rows,'lugar',{...emptyConstraints(),solo_gratis:true}).rows;
 assert.ok(free.length>0);assert.ok(free.length<rows.filter(r=>snapshot.rows.find(p=>p.id===r.id).gratis===true).length);
 assert.ok(free.every(p=>confirmedPlaceField(p,'certeza_admision')&&p.gratis===true));
 const noMuseums=searchCandidates(rows,'lugar',{...emptyConstraints(),excluir_terminos:['museos']}).rows;
 assert.ok(noMuseums.every(r=>!/(^|\s)museo(\s|$)/i.test(r.nombre)));
});
