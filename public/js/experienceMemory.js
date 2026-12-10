import { supabase } from '../shared/supabaseClient.js';
import { perfilUsuario } from '../shared/perfilUsuario.js';
export function createExperienceMemory(container, {client = supabase} = {}) {
 let user=null, consent=null, messages=[], preferences='', busy=false, loaded=false;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 const status=el('p');status.setAttribute('role','status');
 const controls=el('div');container.append(controls,status);
 const api={name:'',ready:null,afterReply,open:()=>render(true)};
 async function write(nextConsent,nextMessages,nextPreferences){
  const {data:{session}}=await client.auth.getSession();
  if(!user||session?.user.id!==user.id)throw Error('session');
  const safeMessages=nextConsent===true?nextMessages.slice(-100):[];
  const safePreferences=nextConsent===true?nextPreferences.slice(0,1000):'';
  const {error}=await client.from('fe_user_memory').upsert({user_id:user.id,consent:nextConsent===true,messages:safeMessages,preferences:safePreferences,updated_at:new Date().toISOString()});
  if(error)throw error;
  consent=nextConsent===true;messages=safeMessages;preferences=safePreferences;
 }
 function button(label,action){const b=el('button',label);b.type='button';b.onclick=async()=>{if(busy)return;busy=true;b.disabled=true;try{await action();}catch{status.textContent='No se pudo guardar el cambio. Inténtalo nuevamente.';}finally{busy=false;b.disabled=false;}};return b;}
 function render(settings=false){
  controls.replaceChildren();status.textContent='';container.hidden=!user||!loaded;
  if(!user||!loaded)return;
  if(settings){
   controls.append(el('p','Historial y preferencias'));
   const label=el('label','¿Qué quieres que Findixi tenga en cuenta?');const input=el('textarea');input.maxLength=1000;input.value=preferences;input.placeholder='Ej.: prefiero comida criolla y lugares pet friendly';label.append(input);controls.append(label);
   controls.append(el('p',consent===true?'Memoria activada. Puedes desactivarla y borrar los datos guardados.':'Memoria desactivada. Esta conversación mantiene su contexto sin guardarse en tu historial.'));
   controls.append(button(consent===true?'Guardar preferencias':'Activar memoria y guardar preferencias',async()=>{await write(true,messages,input.value);status.textContent='Preferencias guardadas.';}));
   if(consent===true)controls.append(button('Desactivar memoria y borrar datos',async()=>{await write(false,[],'');render(true);status.textContent='Memoria desactivada y datos borrados.';}));
   controls.append(button('Ver historial',async()=>{const list=el('div');list.className='saved-history';for(const message of messages){if(typeof message.text==='string')list.append(el('p',`${message.role==='user'?'Tú':'Findixi'}: ${message.text}`));}controls.append(list);}));
   controls.append(button('Borrar historial',async()=>{await write(consent===true,[],preferences);render(true);status.textContent='Historial borrado.';}));
   controls.append(button('Cerrar',async()=>{container.hidden=true;}));
  }else container.hidden=true;
 }
 async function afterReply(question,reply){
  await api.ready;
  if(!user||!loaded||consent!==true)return;
  const pair=[{role:'user',text:question.slice(0,1000)},{role:'assistant',text:reply.slice(0,1500)}];
  try{
   const userId=user.id;
   const {data:{session}}=await client.auth.getSession();
   if(session?.user.id!==userId||user?.id!==userId)return;
   const {data:current,error}=await client.from('fe_user_memory').select('consent,messages').eq('user_id',userId).maybeSingle();
   if(error)throw error;
   if(current?.consent!==true){consent=false;messages=[];preferences='';return;}
   const saved=Array.isArray(current.messages)?current.messages.filter(m=>m&&['user','assistant'].includes(m.role)&&typeof m.text==='string').slice(-100).map(m=>({role:m.role,text:m.text.slice(0,1500)})):[];
   const next=[...saved,...pair].slice(-100);
   // A stale tab may never reactivate consent. The conditional UPDATE also
   // handles revocation between the read above and the write below.
   const result=await client.from('fe_user_memory').update({messages:next,updated_at:new Date().toISOString()}).eq('user_id',userId).eq('consent',true).select('user_id');
   if(result.error)throw result.error;
   if(user?.id!==userId)return;
   if(!result.data?.length){consent=false;messages=[];preferences='';return;}
   messages=next;
  }catch{container.hidden=false;status.textContent='Esta respuesta no se pudo guardar en el historial.';}
 }
 api.ready=(async()=>{
  const {data:{session}}=await client.auth.getSession();user=session?.user;if(!user)return;
  const initialUserId=user.id;
  const [profile,memory]=await Promise.all([perfilUsuario(user.id),client.from('fe_user_memory').select('consent,messages,preferences').eq('user_id',user.id).maybeSingle()]);
  if(user?.id!==initialUserId)return;
  api.name=String(profile.data?.nombre||'').trim().split(/\s+/)[0];
  if(memory.error)return;
  if(memory.data){consent=memory.data.consent===true;messages=consent&&Array.isArray(memory.data.messages)?memory.data.messages.filter(m=>m&&['user','assistant'].includes(m.role)&&typeof m.text==='string').slice(-100).map(m=>({role:m.role,text:m.text.slice(0,1500)})):[];preferences=consent?String(memory.data.preferences||'').slice(0,1000):'';}loaded=true;
 })().catch(()=>{});
 client.auth.onAuthStateChange((event,session)=>{if(user&&session?.user.id!==user.id){user=null;messages=[];api.name='';container.hidden=true;controls.replaceChildren();}});
 return api;
}
