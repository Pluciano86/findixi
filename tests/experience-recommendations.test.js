import test from 'node:test';import assert from 'node:assert/strict';
import {recommendationChoices,describePlan} from '../netlify/functions/_shared/experience-recommendations.js';
test('branches share one slot while distinct businesses remain visible; server ranking is preserved ahead of duplicate imports',()=>{
 const rows=[{id:1,nombre:'La Pachanga',municipio:'Bayamón',tieneSucursales:true},{id:2,nombre:'La Pachanga',municipio:'Guaynabo',tieneSucursales:true},{id:3,nombre:'Otro restaurante',municipio:'San Juan'}];
 const chosen=recommendationChoices(rows,'comercio');assert.deepEqual(chosen.map(r=>r.id),[1,3]);assert.equal(chosen[0].sucursales.length,2);
 const places=[{id:1,nombre:'Museo',municipio:'San Juan'},{id:2,nombre:'Castillo San Felipe del Morro',municipio:'San Juan'},{id:3,nombre:'Castillo San Felipe del Morro',municipio:'San Juan'}];
 assert.deepEqual(recommendationChoices(places,'lugar').map(r=>r.id),[1,2]);
});
test('combined answer covers every requested category using only catalog evidence without an extra model call',async()=>{
 const groups=[{label:'Para comer',cards:[{id:1,nombre:'La Pachanga',municipio:'Bayamón'}],evidence:[{id:1,nombre:'La Pachanga',descripcion:'Cocina mexicana',sucursales:[{municipio:'Bayamón'},{municipio:'Guaynabo'}]}]},{label:'Eventos',cards:[],evidence:[]}];
 const result=await describePlan({groups,question:'comida y jangueo',location:'Metro',fetchImpl:()=>{throw Error('unexpected network');}});
 assert.match(result,/Cocina mexicana/);assert.match(result,/eventos/i);assert.match(result,/no encontré opciones/);assert.match(result,/Metro/);
});
