const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const approvedPlaceStatuses=['verificado_fuente_aprobada','verificado_mencion_municipal'];
export function approvedPlace(p){return p.activo===true&&p.fuente_aprobada===true&&approvedPlaceStatuses.includes(p.verification_status)&&p.cerradoTemporalmente!==true&&p.estado_operativo!=='temporarily_closed';}
export function confirmedPlaceField(p,field){
 const certainty=norm(p[field]);
 return p.fuente_aprobada===true&&!/inferid|desconocid|unknown|legacy|no.identificad|no.confirmad|conflicto|diferencia|difiere|referencia|historico/.test(certainty)&&/municipal|operador|publicad/.test(certainty);
}
export function placeEvidence(p){
 const admission=confirmedPlaceField(p,'certeza_admision'),hours=confirmedPlaceField(p,'certeza_horario');
 return {...p,gratis:admission?p.gratis:null,precioEntrada:admission?p.precioEntrada:null,horario:hours?p.horario:null,abiertoSiempre:hours?p.abiertoSiempre:null};
}
export function selectPlaces(rows,intent){
 const terms=(intent.terminos||[]).filter(t=>! /^(lugares?|turisticos?|lugares turisticos|turismo|visitar|atracciones?)$/.test(norm(t)));
 return rows.filter(p=>approvedPlace(p)&&(!intent.municipio||norm(p.municipio)===norm(intent.municipio))&&(!terms.length||terms.some(t=>norm(p.nombre+' '+p.descripcion).includes(norm(t))))).map(placeEvidence);
}
export function placeCard(p){return {tipo:'lugar',id:p.id,nombre:p.nombre,municipio:p.municipio,portada:p.imagen,telefono:p.telefono,latitud:p.latitud,longitud:p.longitud,perfil:`/perfilLugar.html?id=${p.id}`,horarios:[],logo:null};}
