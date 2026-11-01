import test from 'node:test';import assert from 'node:assert/strict';
import {recommendationChoices,describePlan,compactPlanGroups} from '../netlify/functions/_shared/experience-recommendations.js';
test('branches share one slot while distinct businesses remain visible; server ranking is preserved ahead of duplicate imports',()=>{
 const rows=[{id:1,nombre:'La Pachanga',municipio:'Bayamón',tieneSucursales:true},{id:2,nombre:'La Pachanga',municipio:'Guaynabo',tieneSucursales:true},{id:3,nombre:'Otro restaurante',municipio:'San Juan'}];
 const chosen=recommendationChoices(rows,'comercio');assert.deepEqual(chosen.map(r=>r.id),[1,3]);assert.equal(chosen[0].sucursales.length,2);
 const places=[{id:1,nombre:'Museo',municipio:'San Juan'},{id:2,nombre:'Castillo San Felipe del Morro',municipio:'San Juan'},{id:3,nombre:'Castillo San Felipe del Morro',municipio:'San Juan'}];
 assert.deepEqual(recommendationChoices(places,'lugar').map(r=>r.id),[1,2]);
});
test('combined answer is brief and uses only catalog evidence without an extra model call',async()=>{
 const groups=[{label:'Para comer',cards:[{id:1,nombre:'La Pachanga',municipio:'Bayamón'}],evidence:[{id:1,nombre:'La Pachanga',descripcion:'Cocina mexicana',sucursales:[{municipio:'Bayamón'},{municipio:'Guaynabo'}]}]},{label:'Eventos',cards:[],evidence:[]}];
 const result=await describePlan({groups,question:'comida y jangueo',location:'Metro',fetchImpl:()=>{throw Error('unexpected network');}});
 assert.match(result,/La Pachanga/);assert.match(result,/Metro/);assert.doesNotMatch(result,/Cocina mexicana|Su descripción/);assert.equal((result.match(/\?/g)||[]).length,1);
});

test('broad plan selects three distinct proposals across categories without copied descriptions or dates outside the window',async()=>{
 const place={id:1,tipo:'lugar',nombre:'Parque Tricentenario',municipio:'Ponce',descripcion:'Su descripción indica: '+ 'texto '.repeat(200)};
 const food={id:2,tipo:'comercio',nombre:'Campioni',municipio:'Ponce',descripcion:place.descripcion};
 const groups=[{category:'turismo',cards:[place]},{category:'parques',cards:[{...place,id:9}]},{category:'jangueo',cards:[food,{...food,id:4,nombre:'Gallo'}]},{category:'comida',cards:[food]},{category:'playas',cards:[]},{category:'eventos',cards:[{id:5,tipo:'evento',nombre:'Evento fuera',fecha:'2026-11-14'},{id:6,tipo:'evento',nombre:'Evento dentro',fecha:'2026-11-07'}]}];
 const window={desde:'2026-11-06',hasta:'2026-11-08'};
 const chosen=compactPlanGroups(groups,window),cards=chosen.flatMap(g=>g.cards);
 assert.equal(cards.length,3);assert.equal(new Set(cards.map(c=>c.nombre)).size,3);assert.ok(cards.some(c=>c.id===6));assert.ok(!cards.some(c=>c.id===5));
 const message=await describePlan({groups,location:'Ponce',...window});
 assert.ok(message.length<400);assert.equal((message.match(/Campioni/g)||[]).length,1);assert.equal((message.match(/Tricentenario/g)||[]).length,1);assert.equal((message.match(/\?/g)||[]).length,1);assert.doesNotMatch(message,/Su descripción|texto|Evento fuera/);
});
