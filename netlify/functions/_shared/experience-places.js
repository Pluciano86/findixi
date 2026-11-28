const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const approvedPlaceStatuses=['verificado_fuente_aprobada','verificado_mencion_municipal'];
export function approvedPlace(p){return p.activo===true&&p.fuente_aprobada===true&&approvedPlaceStatuses.includes(p.verification_status)&&p.cerradoTemporalmente!==true&&p.estado_operativo!=='temporarily_closed';}
// Lugar sin fuente aprobada que FE igual puede recomendar: activo, visible, con ubicación y una
// descripción real, y sin cierre conocido. Su horario y precio salen "sin confirmar" (placeEvidence).
export function recommendablePlace(p){
 const lat=Number(p.latitud),lon=Number(p.longitud);
 return p.activo===true&&p.visible_publico!==false&&p.cerradoTemporalmente!==true
  &&!['temporarily_closed','closed_permanently','permanently_closed'].includes(p.estado_operativo)
  &&Number.isFinite(lat)&&Number.isFinite(lon)&&String(p.descripcion||'').trim().length>=40;
}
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

// Server-owned wording for a broad place search when the model selection cannot be validated.
export function catalogOnlyPlaceReply(rows,cards,{constraints,followup,compact,inferredLocation,weatherAlternative,terms,dated}){
 if(followup||compact||inferredLocation||weatherAlternative||!cards.length||
    constraints.presupuesto_max!=null||constraints.solo_gratis||constraints.presupuesto_preferencia==='economico'||
    ['interior','exterior'].includes(constraints.ambiente)||constraints.hora_visita||constraints.abierto_ahora||
    terms.some(t=>! /^(lugares?|turisticos?|lugares turisticos|turismo|visitar|atracciones?)$/.test(norm(t))))return null;
 const grounded=cards.filter(card=>rows.some(row=>row.id===card.id&&approvedPlace(row))).slice(0,2);
 if(!grounded.length)return null;
 const plural=grounded.length>1, period=dated?' para esas fechas':'';
 return {cards:grounded,message:plural
  ? `Encontré estos lugares en Findixi. No tengo confirmados sus horarios${period}. ¿Quieres que revisemos el horario de alguno?`
  : `Encontré este lugar en Findixi. No tengo confirmado su horario${period}. ¿Quieres que lo revisemos?`};
}
