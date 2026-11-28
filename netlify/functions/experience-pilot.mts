import { DEFAULT_FE_MODEL } from './_shared/experience-model.js';
import { interpretSearch } from './_shared/experience-intent.js';
import { openSession, sealSession } from './_shared/experience-session.js';
import { emptyConstraints, completeExplicitMinorCount, requireExplicitBudgetBasis, mergeConstraints, constraintQuestion, searchCandidates, searchLimitations, validPosition, prClock, positiveLocationMention } from './_shared/experience-search.js';
import { marineReport } from './_shared/experience-marine.js';
import { namedBeachWeatherReply, areaBeachWeatherReply, weatherQuestionMode } from './_shared/experience-weather.js';
import { recommendBeaches } from './_shared/experience-beach-engine.js';
import { loadBeachEvidence } from './_shared/experience-beach-evidence.js';
import { recommendationChoices, describePlan, compactPlanGroups } from './_shared/experience-recommendations.js';
import { resolveSearchLocation, withinSearchLocation, explicitSearchAreas } from './_shared/experience-location.js';
import { puertoRicoDate, validDate, currentWeekend, selectEvents, eventCard, eventAlternatives, rankEventOccurrences } from './_shared/experience-events.js';
import { contextCatalog, contextSummary, resolveResultReference } from './_shared/experience-context.js';
import { pendingExperienceReply, planChoiceReply, selectedPlanCategories, planCategoryIntent, planCategoryLabels, shouldAskPlan, gratitudeReply } from './_shared/experience-conversation.js';
import { selectPlaces, placeCard, approvedPlace, approvedPlaceStatuses, placeEvidence, catalogOnlyPlaceReply } from './_shared/experience-places.js';
import { selectBeaches, beachCard } from './_shared/experience-beaches.js';
import { resolveLandmark, coordinates, nearbyMerchants, nearestCatalogTown } from './_shared/experience-geography.js';
import { describeRecommendations } from './_shared/experience-commentary.js';
import { createClient } from '@supabase/supabase-js';
import { validIntent, menuMean, selectRestaurants } from './_shared/experience.js';
const sendReply = (status, body) => Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const checked = async query => { const {data,error}=await query; if(error) throw new Error('database_unavailable'); return data || []; };
export default async function(request, context) {
 let searchMunicipio=null;
 let sessionState=null, sessionUser=null, sessionSecret=null;
 const reply=(status,body)=>sendReply(status,{...body,searchMunicipio,...(status===200&&sessionState?{session:sealSession({...sessionState,location:searchMunicipio,lastReply:typeof body.message==='string'?body.message.slice(0,1200):sessionState.lastReply||''},sessionUser,sessionSecret)}:{})});
 if(context.site.id !== 'f935bb3d-8904-43cc-b67d-448fde9f7b5b') return reply(404,{error:'not_found'});
 if(request.method !== 'POST') return reply(405,{error:'method_not_allowed'});
 const origin=request.headers.get('origin');
 if(origin && origin !== 'https://test.findixi.com') return reply(403,{error:'origin_denied'});
 const get=key=>Netlify.env.get(key)?.trim();
 const url=get('SUPABASE_URL'), key=get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!key) return reply(503,{error:'configuration_pending'});
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const token=request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token) return reply(401,{error:'login_required'});
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user) return reply(401,{error:'login_required'});
 // TEST pilot uses normal authenticated Findixi access.
 const apiKey=get('OPENAI_KEY') || get('OPENAI_API_KEY');
 if(!apiKey) return reply(503,{error:'openai_configuration_pending'});
 let body;
 try { const raw=await request.text(); if(raw.length>32000) return reply(413,{error:'question_too_long'}); body=JSON.parse(raw); } catch {return reply(400,{error:'invalid_request'});}
 if(!body || typeof body.question!=='string'||!body.question.trim()||body.question.length>1000) return reply(400,{error:'invalid_question'});
 let priorSession;
 try { priorSession=openSession(body.session,auth.user.id,key); } catch { return reply(400,{error:'invalid_session'}); }
 sessionUser=auth.user.id;sessionSecret=key;
 if(priorSession){body={...body,history:priorSession.history,searchMunicipio:priorSession.location,contextIds:priorSession.contextIds,contextType:priorSession.contextType,contextResults:priorSession.contextResults};}
 const pendingReply=pendingExperienceReply(body.question);
 if(pendingReply)return reply(200,{message:pendingReply,cards:[],count:0});
 // Only user text is accepted as history: clients cannot supply system instructions.
 const history=Array.isArray(body.history)?body.history.filter(x=>typeof x==='string'&&x.length<=1000).slice(-8):[];
 const thanks=gratitudeReply(body.question,history,body.thanksCount);
 if(thanks)return reply(200,{message:thanks,cards:[],count:0,keepContext:true,social:true});
 let contextIds=Array.isArray(body.contextIds)?body.contextIds.filter(id=>Number.isSafeInteger(id)&&id>0).slice(0,12):[];
 const {data:savedMemory}=await db.from('fe_user_memory').select('consent,preferences').eq('user_id',auth.user.id).maybeSingle();
 const preferences=savedMemory?.consent===true?String(savedMemory.preferences||'').slice(0,1000):'';
 let contextType=['playa','lugar','evento','mixto'].includes(body.contextType)?body.contextType:'comercio';
 let followup=false;
 try {
  let intent;
  const [municipalityRows,areaRows,eventCategoryRows]=await Promise.all([checked(db.from('Municipios').select('id,nombre,idArea,costa,latitud,longitud')),checked(db.from('Area').select('idArea,nombre,slug')),checked(db.from('categoriaEventos').select('id,nombre'))]);
  const resolveLocation=value=>resolveSearchLocation(value,municipalityRows,areaRows);
  const normalizeTown=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  let priorLocation=resolveLocation(body.searchMunicipio);
  searchMunicipio=priorLocation?.label||null;
  let previousResults=[];
  if(contextType==='mixto'){
   const raw=Array.isArray(body.contextResults)?body.contextResults.slice(0,12):[];
   for(const type of ['comercio','playa','lugar','evento']){
    const ids=raw.filter(r=>r&&r.tipo===type&&Number.isSafeInteger(r.id)&&r.id>0).map(r=>r.id);
    if(!ids.length)continue;
    const source=contextCatalog(type);
    let query=db.from(source.table).select(type==='evento'?'id,nombre':'id,nombre,municipio').in('id',ids);
    if(source.active)query=query.eq(source.active,true);
    if(source.approved)query=query.eq('fuente_aprobada',true).in('verification_status',approvedPlaceStatuses);
    if(type==='comercio')query=query.eq('estado_listing','publicado');
    previousResults.push(...contextSummary(await checked(query),ids).map(r=>({...r,tipo:type})));
   }
  }else if(contextIds.length){
   const source=contextCatalog(contextType);
   let query=db.from(source.table).select(contextType==='evento'?'id,nombre':'id,nombre,municipio').in('id',contextIds);
   if(source.active)query=query.eq(source.active,true);
    if(source.approved)query=query.eq('fuente_aprobada',true).in('verification_status',approvedPlaceStatuses);
   if(contextType==='comercio')query=query.eq('estado_listing','publicado');
   previousResults=contextSummary(await checked(query),contextIds).map(r=>({...r,tipo:contextType}));
  }
  intent=await interpretSearch({apiKey,model:get('FE_OPENAI_MODEL')||DEFAULT_FE_MODEL,question:body.question.trim(),history,previous:priorSession?{...priorSession.intent,restricciones:priorSession.constraints,respuesta_anterior:priorSession.lastReply||''}:null,preferences,results:previousResults,municipalities:municipalityRows,areas:areaRows,eventCategories:eventCategoryRows,location:searchMunicipio});
  const reference=resolveResultReference(body.question,previousResults);
  const changedTown=municipalityRows.some(m=>positiveLocationMention(body.question,m.nombre)&&m.nombre!==searchMunicipio);
  if(reference&&!changedTown){
   if(reference.ambiguous){sessionState=priorSession;return reply(200,{message:'¿Te refieres a los restaurantes, eventos u otras opciones anteriores?',cards:[],count:0,keepContext:true});}
   intent.tipo_resultado=reference.type;intent.tipo_consulta='detalle';intent.categorias_plan=[];intent.necesita_tipo_plan=false;intent.nueva_busqueda=false;intent.aclaracion=null;
   if(reference.type!=='evento'){intent.categorias_evento=[];intent.terminos_evento=[];}
   contextIds=reference.ids;
  }
  // A model label alone cannot establish a detail follow-up. Only rows
  // revalidated from the previous result type may suppress constraint patches.
  const verifiedDetail=intent.tipo_consulta==='detalle'&&!intent.nueva_busqueda&&previousResults.some(r=>(r.tipo||contextType)===intent.tipo_resultado);
  if(intent.tipo_consulta==='detalle'&&!verifiedDetail)intent.tipo_consulta='busqueda';
  const constraints=verifiedDetail?(priorSession?.constraints||emptyConstraints()):mergeConstraints(priorSession?.constraints||emptyConstraints(),requireExplicitBudgetBasis(body.question,completeExplicitMinorCount(body.question,intent.restricciones)),intent.reiniciar_restricciones,intent.nueva_busqueda);
  const fullIntent=structuredClone(intent);
  if(intent.nueva_busqueda){searchMunicipio=intent.municipio;priorLocation=null;contextIds=[];previousResults=[];}
  sessionState={history:[...(intent.nueva_busqueda?[]:history),body.question.trim()].slice(-8),intent:fullIntent,constraints,contextIds:contextIds,contextType,contextResults:previousResults.map(r=>({id:r.id,tipo:r.tipo||contextType}))};
  sessionState.intent={...fullIntent,nueva_busqueda:false,reiniciar_restricciones:[],restricciones:constraints};
  delete intent.restricciones;delete intent.reiniciar_restricciones;delete intent.nueva_busqueda;delete intent.motivo_aclaracion;
  const needed=intent.tipo_consulta==='detalle'?null:constraintQuestion(constraints,{hasLocation:validPosition(body.userLocation)||validPosition(municipalityRows.find(m=>positiveLocationMention(intent.municipio||searchMunicipio,m.nombre))),today:prClock().date});
  if(needed)return reply(200,{message:needed,cards:[],count:0,keepContext:true});
  if(!intent || !['busqueda','detalle'].includes(intent.tipo_consulta))return reply(502,{error:'engine_invalid_response'});
  if(typeof intent.necesita_tipo_plan!=='boolean')return reply(502,{error:'engine_invalid_response'});
  if(!Array.isArray(intent.categorias_plan)||intent.categorias_plan.some(c=>!Object.hasOwn(planCategoryLabels,c)))return reply(502,{error:'engine_invalid_response'});
  const acceptsAnyPlan=priorSession?.awaitingPlanChoice===true&&/^\s*(?:no tengo preferencias?|sin preferencias?|me da igual|cualquiera|lo que sea)\s*[.!?…]*\s*$/i.test(body.question);
  const explicitSelection=acceptsAnyPlan?Object.keys(planCategoryLabels):selectedPlanCategories(body.question);
  let planCategories=explicitSelection.length?explicitSelection:[...new Set(intent.categorias_plan)];
  const weatherMode=weatherQuestionMode(body.question);
  const beachQuestion=String(body.question||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const normalizePlace=s=>' '+String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' ';
  const otherBeaches=/\b(?:otras?|alternativas?)\b/.test(beachQuestion)&&(/\bplayas?\b/.test(beachQuestion)||contextType==='playa');
  const goodToday=/\bhoy\b/.test(beachQuestion)&&/\b(?:buena|bueno|mejor|recomiendas|recomienda)\b/.test(beachQuestion)&&intent.tipo_resultado==='playa';
  const previousWeatherPlan=history.some(q=>/clima|lluvia|lloviendo|buena.*hoy|hoy.*buena/i.test(q));
  const weatherAlternative=/\b(?:con (?:este|el) clima|clima asi|lluvia|lloviendo)\b/.test(beachQuestion)&&/\b(?:aparte|hacer|recomiendas|otro plan)\b/.test(beachQuestion);
  // A broad alternative to the beach is a mixed plan, not a tourism-only request.
  const nonBeachAlternative=/\b(?:aparte de (?:la )?playa|ademas de (?:la )?playa|otra cosa (?:que no sea|aparte de) (?:la )?playa|en vez de (?:la )?playa)\b/.test(beachQuestion)
   && /\b(?:hacer|recomiendas|opciones|planes)\b/.test(beachQuestion)
   && !/\b(?:restaurantes?|comer|comida|museos?|eventos?|jangueo|parques?|bares?)\b/.test(beachQuestion);
  const mixedAlternative=weatherAlternative||nonBeachAlternative;
  const explicitTowns=municipalityRows.filter(m=>positiveLocationMention(body.question,m.nombre));
  const explicitAreas=explicitSearchAreas(body.question,areaRows).filter(a=>positiveLocationMention(body.question,a.nombre));
  if(explicitAreas.length===1)intent.municipio=explicitAreas[0].nombre;
  else if(explicitTowns.length===1)intent.municipio=explicitTowns[0].nombre;
  const inferredTown=!intent.municipio&&!priorLocation?nearestCatalogTown(municipalityRows,body.userLocation):null;
  const inferredLocation=!!inferredTown;
  if(inferredTown){intent.municipio=inferredTown.nombre;searchMunicipio=inferredTown.nombre;}
  if(otherBeaches){
   intent.tipo_resultado='playa';intent.tipo_consulta='busqueda';intent.nombre_playa=null;intent.terminos=[];intent.aclaracion=null;intent.fuera_de_alcance=false;
   planCategories=['playas'];
  }
  if(mixedAlternative){
   intent.tipo_resultado='lugar';intent.tipo_consulta='busqueda';intent.nombre_playa=null;intent.terminos=[];intent.aclaracion=null;intent.fuera_de_alcance=false;
   planCategories=['turismo','comida','jangueo','eventos'];
  }
  const weatherReport=!mixedAlternative&&intent.tipo_resultado==='playa'&&weatherMode.report;
  const weatherSearch=!mixedAlternative&&(intent.clima_playa_actual===true||weatherReport||goodToday||(otherBeaches&&previousWeatherPlan));
  const marineSearch=!mixedAlternative&&!otherBeaches&&((goodToday&&!!intent.nombre_playa)||(intent.mar_playa_actual===true&&(!goodToday||!!intent.nombre_playa)&&(!weatherMode.weather||weatherMode.marine)));

  const beachNearby=intent.playa_cerca===true,withoutBoat=intent.playa_sin_bote===true;
  delete intent.mar_playa_actual;delete intent.playa_cerca;delete intent.playa_sin_bote;
  delete intent.clima_playa_actual;
  const needsPlan=!acceptsAnyPlan&&!mixedAlternative&&!otherBeaches&&!weatherSearch&&!marineSearch&&shouldAskPlan(body.question,intent.necesita_tipo_plan);
  delete intent.categorias_plan;
  delete intent.necesita_tipo_plan;
  followup=contextIds.length>0 && intent.tipo_consulta==='detalle';
  const resultType=intent.tipo_resultado,beachName=intent.nombre_playa,activities=intent.actividades_playa;
  if(!['comercio','playa','lugar','evento'].includes(resultType)||!(beachName===null||typeof beachName==='string')||!Array.isArray(activities)||activities.some(a=>!['nadar','surfear','snorkeling'].includes(a)))return reply(502,{error:'engine_invalid_response'});
  if(contextType==='mixto'){
   contextIds=previousResults.filter(r=>r.tipo===resultType).map(r=>r.id);
   followup=contextIds.length>0&&intent.tipo_consulta==='detalle';
   contextType=resultType;
  }
  followup=followup&&contextType===resultType;
  if(!weatherSearch&&!marineSearch&&followup&&intent.aclaracion&&!intent.fuera_de_alcance)return reply(200,{message:intent.aclaracion,cards:[],count:0,keepContext:true});
  const weekend=currentWeekend(body.question,puertoRicoDate());
  const temporal=/\b(?:hoy|ma[nñ]ana|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|semana|weekend|fecha|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}/i.test(body.question);
  const inheritedWindow=!fullIntent.nueva_busqueda&&!temporal?priorSession?.eventWindow:null;
  const desde=weekend?.desde||inheritedWindow?.desde||(fullIntent.nueva_busqueda&&!temporal?null:intent.fecha_desde),hasta=weekend?.hasta||inheritedWindow?.hasta||(fullIntent.nueva_busqueda&&!temporal?null:intent.fecha_hasta);
  sessionState.eventWindow={desde,hasta};
  const eventCategories=intent.categorias_evento||[],eventTerms=intent.terminos_evento||[];
  if(!Array.isArray(eventCategories)||eventCategories.some(id=>!Number.isInteger(id)||!eventCategoryRows.some(c=>c.id===id))||!Array.isArray(eventTerms)||eventTerms.some(t=>typeof t!=='string'))return reply(502,{error:'engine_invalid_response'});
  delete intent.categorias_evento;delete intent.terminos_evento;
  if(!validDate(desde)||!validDate(hasta)||(desde&&hasta&&desde>hasta))return reply(502,{error:'engine_invalid_response'});
  delete intent.fecha_desde;delete intent.fecha_hasta;
  delete intent.tipo_resultado;delete intent.nombre_playa;delete intent.actividades_playa;
  delete intent.tipo_consulta;
  if(!validIntent(intent)) return reply(502,{error:'engine_invalid_response'});
  searchMunicipio=intent.municipio||searchMunicipio;
  const requestedLocation=resolveLocation(searchMunicipio);
  if(searchMunicipio&&!requestedLocation&&!followup)return reply(200,{message:'No pude ubicar esa zona. ¿Qué municipio o área de Puerto Rico quieres explorar?',cards:[],count:0});
  if(requestedLocation){searchMunicipio=requestedLocation.label;intent.municipio=searchMunicipio;}
  sessionState.intent={...sessionState.intent,municipio:searchMunicipio,categorias_plan:planCategories,tipo_resultado:resultType,fecha_desde:desde,fecha_hasta:hasta};
  if(needsPlan&&!followup){
   sessionState.awaitingPlanChoice=true;
   const hasCoast=requestedLocation&&municipalityRows.some(m=>requestedLocation.towns.includes(m.nombre)&&m.costa===true);
   return reply(200,{message:planChoiceReply(searchMunicipio,!!hasCoast),cards:[],count:0});
  }
  const searchReasons=new Set();
  const distanceOrigin=validPosition(body.userLocation)?body.userLocation:municipalityRows.find(m=>m.nombre===searchMunicipio);
  function constrained(rows,type,hours=[]){const result=searchCandidates(rows,type,constraints,{origin:distanceOrigin,question:body.question,hours});for(const reason of result.reasons)searchReasons.add(reason);return result.rows;}
  function finish(result){
   if(result.cards?.length){sessionState.contextIds=result.cards.map(c=>c.id);sessionState.contextType=result.tipo||resultType;sessionState.contextResults=result.cards.map(c=>({id:c.id,tipo:c.tipo||result.tipo||resultType}));}
   else if(!result.keepContext){sessionState.contextIds=[];sessionState.contextResults=[];}
   const notes=searchLimitations(constraints,[...searchReasons]);
   if(constraints.cerca_de_mi&&!validPosition(body.userLocation)&&distanceOrigin)notes.push('Tomé como referencia el centro de '+distanceOrigin.nombre+', no tu ubicación exacta.');
   if(notes.length&&!followup)result.message+='\n\n'+notes.join(' ');
   return reply(200,result);
  }
  async function runSearch(intent,resultType,compact=false){
   let allMatches=[];let evidence=[];
   const reply=(_status,body)=>({...body,...(compact?{listing:{ids:[...new Set(allMatches.map(r=>r.id))],occurrences:resultType==='evento'?allMatches.map(r=>r.fecha_id):null,...body.listing},evidence}:{} )});
   const scope=!followup?resolveLocation(intent.municipio):null;
   const regional=scope?.regional===true;
   const scopedRows=rows=>regional?withinSearchLocation(rows,scope):rows;
   const scopedIntent=regional||constraints.cerca_de_mi?{...intent,municipio:null}:intent;
   const narrate=compact?async ({fallback,selected,cards})=>{evidence=selected.map((r,i)=>({id:r.id,nombre:r.nombre,municipio:r.municipio,descripcion:String(r.descripcion||'').slice(0,1400),sucursales:r.sucursales||[],fe_evidence:r.fe_evidence,distancia_km:r.distancia_km,caracteristicas:r.experience,alternativa:cards[i]?.alternativa||null}));return fallback;}:describeRecommendations;
  if(resultType==='evento'){
   if(!followup&&intent.fuera_de_alcance)return reply(200,{message:intent.aclaracion||'No puedo confirmar ese dato de los eventos actualmente.',cards:[],count:0,tipo:'evento'});
   const eventCriteria={categorias:eventCategories,terminos:eventCategories.length||eventTerms.length?eventTerms:intent.terminos,desde,hasta};
   const events=[];
   for(let offset=0;;offset+=500){
    let query=db.from('eventos').select('id,nombre,descripcion,imagen,costo,gratis,activo,categoria,enlaceboletos,boletos_por_localidad,eventos_municipios(id,municipio_id,lugar,direccion,enlaceboletos,eventoFechas(id,fecha,horainicio))').eq('activo',true).order('id').range(offset,offset+499);
    if(followup)query=query.in('id',contextIds);
    const page=await checked(query);events.push(...page);if(page.length<500)break;
   }
   const towns=await checked(db.from('Municipios').select('id,nombre,latitud,longitud'));
   let matches=selectEvents(events,towns,{...eventCriteria,municipio:followup||regional||inferredLocation||constraints.cerca_de_mi?null:intent.municipio,terminos:followup?[]:eventCriteria.terminos},puertoRicoDate());
   matches=scopedRows(matches);
   if(inferredLocation)matches=rankEventOccurrences(matches,body.userLocation);
   let alternatives=false;
   if(!matches.length&&!followup&&!regional&&intent.municipio){
    matches=eventAlternatives(events,towns,{...eventCriteria,municipio:intent.municipio},puertoRicoDate());
    alternatives=matches.length>0;
   }
   if(!followup)matches=constrained(matches,'evento');
   alternatives=alternatives&&matches.length>0;
   allMatches=matches;
   const eventIds=[...new Set(matches.map(e=>e.id))];
   const ticketResult=eventIds.length?await db.from('eventos_boleterias').select('evento_id,source_display,source,logo_key,prioridad,activo').in('evento_id',eventIds).eq('activo',true).order('prioridad'):{data:[]};
   const ticketRows=ticketResult?.data||[];
  const selected=recommendationChoices(matches,resultType,3).map(e=>({...e,boleteriaNombre:ticketRows.find(t=>Number(t.evento_id)===Number(e.id))?.source_display||ticketRows.find(t=>Number(t.evento_id)===Number(e.id))?.source||null,amenidades:[],experience:{tipo:'evento',fecha:e.fecha,hora:e.horainicio,lugar:e.lugar,direccion:e.direccion,costo:e.costo,gratis:e.gratis}}));
   const cards=selected.map(e=>({...eventCard(e),alternativa:alternatives?(e.municipio===intent.municipio?'Otra fecha en '+e.municipio:'Alternativa en '+e.municipio):null}));
   const fallback=inferredLocation&&cards.length?`Te muestro primero los eventos más cercanos a ${inferredTown.nombre}. ¿Estás buscando en ${inferredTown.nombre} o en otro municipio?`:alternatives?`No encontré eventos para la búsqueda original en ${intent.municipio}. Estas son alternativas en municipios cercanos o para otras fechas de la misma semana; revisa el día y municipio de cada tarjeta.`:cards.length?`Encontré ${matches.length} fechas de eventos${intent.municipio?' en '+intent.municipio:''}. Te muestro las próximas opciones.`:'No encontré eventos publicados para esa búsqueda. ¿Quieres probar otra fecha o municipio?';
   const message=await narrate({apiKey,model:get('FE_OPENAI_MODEL')||DEFAULT_FE_MODEL,question:body.question.trim(),history,selected,cards,fallback,followup,eventSearch:alternatives?{alternativas:true,municipio_solicitado:intent.municipio,desde,hasta}:null});
   const listing={ids:[...new Set(matches.map(e=>e.id))],occurrences:matches.map(e=>e.fecha_id),categoryIds:eventCategories};
   const labelFilters=[eventCategoryRows.filter(c=>eventCategories.includes(c.id)).map(c=>c.nombre).join(', ')||'Eventos',...eventCriteria.terminos,intent.municipio,desde&&hasta?`${desde} a ${hasta}`:null].filter(Boolean).join(' · ');
   return reply(200,{message,cards,count:cards.length,tipo:'evento',listing,sections:[{category:'eventos',label:'Eventos',cards,listing,labelFilters}]});
  }
  if(resultType==='lugar'){
   if(!followup&&intent.fuera_de_alcance)return reply(200,{message:intent.aclaracion||'No puedo confirmar ese dato actualmente.',cards:[],count:0,tipo:'lugar'});
   if(!followup&&!intent.municipio&&!intent.terminos.length)return reply(200,{message:'¿En qué pueblo quieres visitar lugares turísticos?',cards:[],count:0,tipo:'lugar'});
   const places=[];
   for(let offset=0;;offset+=500){
    const page=await checked(db.from('LugaresTuristicos').select('id,nombre,municipio,descripcion,imagen,latitud,longitud,telefono,horario,precioEntrada,gratis,activo,cerradoTemporalmente,abiertoSiempre,fuente_aprobada,verification_status,certeza_admision,certeza_horario,estado_operativo,fecha_consulta').eq('activo',true).order('id').range(offset,offset+499));
    places.push(...page);if(page.length<500)break;
   }
   const verifiedPlaces=places.filter(approvedPlace).map(placeEvidence);
   const placePool=weatherAlternative?verifiedPlaces.filter(p=>/museo|galer[ií]a|teatro|bajo techo|interior/i.test(p.nombre+' '+p.descripcion)&&!/mirador|sendero|al aire libre/i.test(p.nombre+' '+p.descripcion)):verifiedPlaces;
   let matches=followup?placePool.filter(p=>contextIds.includes(p.id)):selectPlaces(scopedRows(placePool),scopedIntent);
   if(!followup)matches=constrained(matches,'lugar');
   allMatches=matches;
  const selected=recommendationChoices(matches,resultType,3).map(p=>({...p,amenidades:[],experience:{tipo:'lugar',horario:p.horario,precioEntrada:p.precioEntrada,gratis:p.gratis,cerradoTemporalmente:p.cerradoTemporalmente,abiertoSiempre:p.abiertoSiempre}}));
   const cards=selected.map(placeCard);
   const fallback=!cards.length&&constraints.ambiente==='interior'?'No tengo confirmado qué lugares cumplen el requisito de espacio interior o cubierto con los demás filtros. ¿Quieres ampliar la búsqueda o cambiar algún requisito?':inferredLocation&&cards.length?`Te muestro primero lugares en ${inferredTown.nombre}. ¿Estás buscando en ${inferredTown.nombre} o en otro municipio?`:cards.length?`Encontré ${matches.length} lugares turísticos. ${matches.length>12?'Te muestro los primeros 12.':''}`:'No encontré lugares turísticos con esa búsqueda. ¿Quieres probar otro nombre o municipio?';
   const catalogOnly=catalogOnlyPlaceReply(selected,cards,{constraints,followup,compact,inferredLocation,weatherAlternative,terms:intent.terminos,dated:Boolean(desde||hasta||constraints.fecha_visita)});
   let visibleCards=cards;
   const catalogFallback=catalogOnly?()=>{visibleCards=catalogOnly.cards;return catalogOnly.message;}:null;
   const message=await narrate({apiKey,model:get('FE_OPENAI_MODEL')||DEFAULT_FE_MODEL,question:body.question.trim(),history,selected,cards,fallback,followup,catalogFallback});
   return reply(200,{message,cards:visibleCards,count:visibleCards.length,tipo:'lugar'});
  }
  if(resultType==='playa'){
   if(!weatherSearch&&!marineSearch&&!followup&&intent.fuera_de_alcance)return reply(200,{message:intent.aclaracion||'Todavía no puedo confirmar esas condiciones actuales. ¿Qué playa o municipio te interesa?',cards:[],count:0,tipo:'playa'});
   if(!weatherSearch&&!marineSearch&&!beachNearby&&!followup&&!intent.municipio&&!beachName)return reply(200,{message:'¡Claro! ¿En qué pueblo prefieres buscar playas?',cards:[],count:0,tipo:'playa'});
   const beaches=[];
   for(let offset=0;;offset+=500){
    const page=await checked(db.from('playas').select('id,nombre,municipio,descripcion,costa,acceso,estacionamiento,imagen,nadar,surfear,snorkeling,bote,activo,experience_engine_enabled,latitud,longitud').order('id').range(offset,offset+499));
    beaches.push(...page);if(page.length<500)break;
   }
   if(otherBeaches){
    const excluded=new Set(previousResults.filter(r=>contextType==='playa'||r.tipo==='playa').map(r=>r.id));
    for(let i=beaches.length-1;i>=0;i--){
     const p=beaches[i];
     if(excluded.has(p.id)||history.some(q=>normalizePlace(q).includes(normalizePlace(p.nombre))))beaches.splice(i,1);
    }
   }
   const activeBeaches=beaches.filter(p=>p.activo!==false);
   const eligibleBeaches=followup?activeBeaches:constrained(activeBeaches,'playa');
   let matches=followup?eligibleBeaches.filter(p=>contextIds.includes(p.id)):selectBeaches(scopedRows(eligibleBeaches),{municipio:scopedIntent.municipio,nombre:beachName,actividades:activities});
   if(marineSearch){
    const marineMatches=selectBeaches(scopedRows(eligibleBeaches),{municipio:scopedIntent.municipio,nombre:beachName,actividades:[]});
    const marineEvidence=await loadBeachEvidence(db,marineMatches);
    let marine=marineReport(marineMatches,marineEvidence,{question:body.question});
    if(weatherSearch){
     const weatherOptions={name:beachName,evidence:marineEvidence,apiKey:get('OPENWEATHER_API_KEY')||get('OPENWEATHER_BROWSER_KEY')||get('NEXT_PUBLIC_OPENWEATHER_API_KEY')||get('VITE_OPENWEATHER_API_KEY')};
     const weather=beachName?await namedBeachWeatherReply(marineMatches,weatherOptions):await areaBeachWeatherReply(marineMatches,weatherOptions);
     marine=marineReport(marineMatches,marineEvidence,{question:body.question,weatherCards:weather.cards});
    }
    return marine;
   }
   if(weatherReport&&!beachName){
    const weatherMatches=selectBeaches(scopedRows(eligibleBeaches),{municipio:scopedIntent.municipio,nombre:null,actividades:[]});
    const evidence=await loadBeachEvidence(db,weatherMatches);
    return areaBeachWeatherReply(weatherMatches,{evidence,apiKey:get('OPENWEATHER_API_KEY')||get('OPENWEATHER_BROWSER_KEY')||get('NEXT_PUBLIC_OPENWEATHER_API_KEY')||get('VITE_OPENWEATHER_API_KEY')});
   }
   if(weatherSearch&&beachName){
    const namedMatches=selectBeaches(scopedRows(eligibleBeaches),{municipio:scopedIntent.municipio,nombre:beachName,actividades:[]});
    const evidence=await loadBeachEvidence(db,namedMatches);
    return namedBeachWeatherReply(namedMatches,{name:beachName,evidence,apiKey:get('OPENWEATHER_API_KEY')||get('OPENWEATHER_BROWSER_KEY')||get('NEXT_PUBLIC_OPENWEATHER_API_KEY')||get('VITE_OPENWEATHER_API_KEY')});
   }
   if(!followup||weatherSearch||marineSearch){
    const origin=body.userLocation&&coordinates(body.userLocation)?body.userLocation:null;
    if(beachNearby&&!origin&&!intent.municipio)return reply(200,{message:'Para buscar playas cerca de ti necesito tu ubicación. Puedes activarla o decirme en qué municipio estás.',cards:[],count:0,tipo:'playa'});
    const evidence=weatherSearch||marineSearch?await loadBeachEvidence(db,matches):new Map();
    const result=await recommendBeaches(matches,{activities,withoutBoat,nearby:beachNearby,origin,currentWeather:weatherSearch,currentMarine:marineSearch,evidence,apiKey:get('OPENWEATHER_API_KEY')||get('OPENWEATHER_BROWSER_KEY')||get('NEXT_PUBLIC_OPENWEATHER_API_KEY')||get('VITE_OPENWEATHER_API_KEY')});
    if(!compact&&result.cards.length)result.sections=[{label:'Playas',category:'playas',cards:result.cards,listing:result.listing,labelFilters:[intent.municipio,activities.join(', '),withoutBoat?'Sin bote':null,weatherSearch?'Clima actual consultado':null].filter(Boolean).join(' · ')}];
    if(!compact)delete result.evidence;
    return result;
   }
   allMatches=matches;
  const selected=recommendationChoices(matches,resultType,3).map(p=>({...p,amenidades:[],experience:{tipo:'playa',costa:p.costa,acceso:p.acceso,estacionamiento:p.estacionamiento,nadar:p.nadar,surfear:p.surfear,snorkeling:p.snorkeling}}));
   const cards=selected.map(beachCard);
   const fallback=inferredLocation&&cards.length?`Te muestro primero playas en ${inferredTown.nombre}. ¿Estás buscando en ${inferredTown.nombre} o en otro municipio?`:cards.length?`Encontré ${matches.length} playas que coinciden. ${matches.length>12?'Te muestro las primeras 12.':''}`:'No encontré playas con esos datos. ¿Quieres probar otro municipio o actividad?';
   const message=await narrate({apiKey,model:get('FE_OPENAI_MODEL')||DEFAULT_FE_MODEL,question:body.question.trim(),history,selected,cards,fallback,followup});
   return reply(200,{message,cards,count:cards.length,tipo:'playa'});
  }
  searchMunicipio=intent.municipio||searchMunicipio;
  let landmark=null;
  if(!followup && intent.referencia && !intent.fuera_de_alcance){
   const places=[];
   for(let offset=0;;offset+=500){
    const page=await checked(db.from('LugaresTuristicos').select('id,nombre,municipio,latitud,longitud,activo,fuente_aprobada,verification_status,cerradoTemporalmente,estado_operativo').eq('activo',true).order('id').range(offset,offset+499));
    places.push(...page.filter(approvedPlace));if(page.length<500)break;
   }
   for(let offset=0;;offset+=500){
    const page=await checked(db.from('playas').select('id,nombre,municipio,latitud,longitud').order('id').range(offset,offset+499));
    places.push(...page.map(p=>({...p,tipo:'playa'})));if(page.length<500)break;
   }
   const found=resolveLandmark(places,intent.referencia,intent.municipio);
   if(found.length!==1)return reply(200,{message:found.length?('Encontré varios lugares con ese nombre: '+found.slice(0,4).map(p=>p.nombre+' en '+p.municipio).join('; ')+'. ¿Cuál prefieres?'):'No pude identificar ese lugar en Findixi. ¿Puedes darme el nombre completo y el pueblo?',cards:[],count:0});
   landmark=found[0];
   if(!coordinates(landmark))return reply(200,{message:'Encontré '+landmark.nombre+', pero todavía no tengo su ubicación precisa para buscar cerca. ¿Quieres buscar por municipio?',cards:[],count:0});
   intent.municipio=landmark.municipio;
   intent.aclaracion=null;
  }
  if(!followup && (!intent.municipio || intent.aclaracion||intent.fuera_de_alcance)) return reply(200,{message:intent.aclaracion||'¡Claro! Vamos a buscar ese lugar. ¿En qué pueblo o área prefieres?',cards:[],count:0});
  // Page through the published catalog instead of silently accepting the API row cap.
  const merchants=[];
  for(let offset=0;;offset+=500){
   const page=await checked(db.from('Comercios').select('id,nombre,descripcion,municipio,latitud,longitud,categoria,tieneSucursales,nombreSucursal,logo,portada,telefono_publico,telefono,permite_perfil,permite_menu').eq('activo',true).eq('estado_listing','publicado').order('id').range(offset,offset+499));
   merchants.push(...page); if(page.length<500)break;
  }
  const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const expandNearby=!regional&&!followup&&!landmark&&(constraints.cerca_de_mi||inferredLocation||/\bcerca\b|cercanos?|alrededor|pueblos vecinos/i.test(body.question));
  const nearbyRadius=constraints.cerca_de_mi?constraints.radio_km??15:30;
  const townOrigin=expandNearby&&constraints.cerca_de_mi&&validPosition(distanceOrigin)?distanceOrigin:expandNearby?municipalityRows.find(m=>normalizeTown(m.nombre)===normalizeTown(intent.municipio)):null;
  if(expandNearby&&!coordinates(townOrigin||{}))return reply(200,{message:`Para buscar alrededor necesito ubicar el pueblo. ¿Desde qué municipio quieres que busque?`,cards:[],count:0});
  const localMerchants=regional?scopedRows(merchants):expandNearby?nearbyMerchants(merchants,townOrigin,nearbyRadius):landmark?nearbyMerchants(merchants,landmark,10):merchants.filter(m=>followup?contextIds.includes(m.id):normalize(m.municipio)===normalize(intent.municipio));
  if(!localMerchants.length)return reply(200,{message:landmark?'No encontré comercios con ubicación registrada dentro de 10 km de '+landmark.nombre+'. ¿Quieres buscar en todo '+landmark.municipio+'?':expandNearby?`No encontré comercios registrados dentro de ${nearbyRadius} km de ${intent.municipio}. ¿Qué otro pueblo te queda bien?`:`No encontré comercios registrados en ${intent.municipio}. Puedo buscar en los pueblos cercanos, ¿te parece?`,cards:[],count:0});
  const ids=localMerchants.map(m=>m.id);
  const [experience,relations,amenities]=await Promise.all([
   checked(db.from('comercio_restaurante_experience').select('comercio_id,tipos_cocina,menu_infantil,sillas_altas,cambiador,bano_accesible,acepta_grupos,opciones_veganas,sirve_almuerzo,sirve_cena,codigo_vestimenta,acepta_reservaciones,requiere_reservacion,canal_reservacion,telefono_reservacion').in('comercio_id',ids)),
   checked(db.from('comercioAmenidades').select('idComercio,idAmenidad').in('idComercio',ids)),
   checked(db.from('Amenidades').select('id,nombre'))]);
  const restaurants=localMerchants.map(m=>({...m,experience:experience.find(e=>e.comercio_id===m.id)||{},amenidades:relations.filter(r=>r.idComercio===m.id).map(r=>amenities.find(a=>a.id===r.idAmenidad)?.nombre).filter(Boolean)}));
  const foodCandidates=intent.busca_comida?restaurants.filter(r=>/restauran|coffee|caf[eé]|panader|comida|pizza|sushi|bistro|taquer/i.test([r.categoria,r.descripcion].join(' '))||r.experience.sirve_almuerzo===true||r.experience.sirve_cena===true):restaurants;
  let matches=followup?restaurants:selectRestaurants(foodCandidates,(landmark||expandNearby)?{...intent,municipio:null}:scopedIntent);
  const candidateHours=matches.length?await checked(db.from('Horarios').select('idComercio,diaSemana,apertura,cierre,cerrado').in('idComercio',matches.map(r=>r.id))):[];
  if(!followup)matches=constrained(matches,'comercio',candidateHours);
  if(landmark||expandNearby)matches.sort((a,b)=>a.distancia_km-b.distancia_km);
  allMatches=matches;
  const selected=recommendationChoices(matches,resultType,3);
  const menus=selected.length?await checked(db.from('menus').select('id,idComercio,titulo').in('idComercio',selected.map(m=>m.id)).eq('activo',true)):[];
  const products=menus.length?await checked(db.from('productos').select('idMenu,nombre,descripcion,precio,precio_texto,variantes,activo').in('idMenu',menus.map(m=>m.id)).eq('activo',true)):[];
  const cardHours=candidateHours;
  const cards=selected.map(r=>({
   horarios:cardHours.filter(h=>h.idComercio===r.id),latitud:r.latitud,longitud:r.longitud,distancia_km:r.distancia_km??null,referencia:landmark?.nombre??null,id:r.id,nombre:r.nombre,nombreSucursal:r.nombreSucursal,sucursales:r.sucursales||[],descripcion:r.descripcion,municipio:r.municipio,logo:r.logo,portada:r.portada,telefono:r.telefono_publico||r.telefono,
   cocina:r.experience.tipos_cocina||[],vista_al_mar:r.amenidades.some(a=>a.toLowerCase().trim()==='vista al mar'),codigo_vestimenta:r.experience.codigo_vestimenta,
   perfil:`/perfilComercio.html?id=${r.id}`,
   menu:r.permite_menu||r.id===7?`/menu/menucomercio?idComercio=${r.id}&modo=pickup&source=app`:null,
   menu_items:products.filter(p=>p.activo!==false&&menus.some(m=>m.id===p.idMenu&&m.idComercio===r.id)).map(p=>String(p.nombre||'').slice(0,160)),
   media_menu:menuMean(products.filter(p=>menus.some(m=>m.id===p.idMenu&&m.idComercio===r.id)).map(p=>({...p,seccion:menus.find(m=>m.id===p.idMenu)?.titulo})))
  }));
  const fallback=inferredLocation&&cards.length?`Te muestro primero las opciones más cercanas a ${inferredTown.nombre}. ¿Estás buscando en ${inferredTown.nombre} o en otro municipio?`:expandNearby?(cards.length?`Encontré ${cards.length} opciones alrededor de ${intent.municipio}; las tarjetas indican el pueblo de cada una.`:`Busqué también alrededor de ${intent.municipio}, pero no encontré opciones que coincidan con lo que pides. ¿Quieres que busque otro tipo de comida?`):landmark?(cards.length?'Encontré '+cards.length+' opciones a menos de 10 km de '+landmark.nombre+', ordenadas por distancia en línea recta.':'No encontré opciones con esos requisitos a menos de 10 km de '+landmark.nombre+'. ¿Quieres buscar en todo '+landmark.municipio+'?'):cards.length?`Encontré ${cards.length} ${cards.length===1?'opción':'opciones'} en el catálogo que coinciden con tu búsqueda.${matches.length>cards.length ? ` Muestro ${cards.length} de ${matches.length} coincidencias; puedes precisar la búsqueda.` : ''}`:'No encontré una opción que pueda confirmar con lo que buscas. ¿Quieres que probemos en un pueblo cercano?';
  const message=await narrate({apiKey,model:get('FE_OPENAI_MODEL')||DEFAULT_FE_MODEL,question:body.question.trim(),history,selected,cards,fallback,followup,landmark});
  return reply(200,{message,cards,count:cards.length});
  }
  if(!followup&&planCategories.length>1){
   if(!searchMunicipio)return reply(200,{message:'¡Dale! Buscamos esas opciones. ¿En qué pueblo o área prefieres?',cards:[],count:0});
   const allGroups=await Promise.all(planCategories.map(async category=>{
    const categoryIntent=planCategoryIntent(intent,category,searchMunicipio);
    const data=await runSearch(categoryIntent.intent,categoryIntent.type,true);
    return {category,label:planCategoryLabels[category],...data,cards:(data.cards||[]).map(card=>({...card,tipo:card.tipo||categoryIntent.type,grupo:planCategoryLabels[category]}))};
   }));
   const groups=compactPlanGroups(allGroups,{desde,hasta});
   const cards=groups.flatMap(g=>g.cards);
   const missingEvents=!acceptsAnyPlan&&planCategories.includes('eventos')&&!allGroups.some(g=>g.category==='eventos'&&g.cards?.length);
   const message=await describePlan({groups,location:searchMunicipio,desde,hasta,missingEvents});
   const sections=groups.map(g=>({label:g.label,category:g.category,cards:g.cards,listing:g.listing,labelFilters:g.sections?.[0]?.labelFilters||[g.label,searchMunicipio,desde&&hasta?`${desde} a ${hasta}`:null].filter(Boolean).join(' · ')}));
   return finish({message,cards,sections,count:cards.length,tipo:'mixto'});
  }
  if(!followup&&planCategories.length===1&&explicitSelection.length){
   const selected=planCategoryIntent(intent,planCategories[0],searchMunicipio);
   return finish(await runSearch(selected.type==='evento'?intent:selected.intent,selected.type));
  }
  return finish(await runSearch(intent,resultType));
 } catch(error) {return reply(503,{error:['engine_unavailable','engine_incomplete','engine_invalid_response'].includes(error?.message)?error.message:'temporarily_unavailable'});}
}
export const config = { rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip','domain'] } };
