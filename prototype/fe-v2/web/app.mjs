const $=s=>document.querySelector(s),chat=$('#chat'),form=$('#form'),input=$('#question'),send=$('#send'),status=$('#status');let busy=false;
const el=(name,text,className)=>{const e=document.createElement(name);if(text)e.textContent=text;if(className)e.className=className;return e;};
function render(question,data){
 const turn=el('article',null,'turn');turn.append(el('p',question,'user'),el('p',data.message||'No pude completar ese turno.','answer'));
 if(data.cards?.length){const wrap=el('div',null,'cards');for(const c of data.cards){const card=el('details',null,'card');card.append(el('summary',c.name),el('p',c.town));if(c.fixture)card.append(el('p','Caso ficticio de demostración','synthetic'));if(c.profile){const a=el('a','Ver registro Findixi');a.href=c.profile;a.target='_blank';a.rel='noopener noreferrer';card.append(a);}if(c.photo){const button=el('button','Mostrar foto');button.type='button';button.onclick=()=>{const img=el('img');img.src=c.photo;img.alt=c.name;card.append(img);button.remove();};card.append(button);}else card.append(el('p','Sin foto verificada en esta instantánea.'));wrap.append(card);}turn.append(wrap);}
 if(data.sources?.length){const d=el('details',null,'source'),list=el('ul');d.append(el('summary','Datos consultados y lo que falta confirmar'));for(const f of data.sources){const item=el('li',`${f.name} · ${f.field}: ${f.status==='unknown'?'sin confirmar':f.text}. Fuente: ${f.source.label}. Consulta: ${f.source.observedAt||'fecha desconocida'}.`);list.append(item);}d.append(list);turn.append(d);}
 if(data.catalogOnly)turn.append(el('p','Lugares registrados en Findixi. Horarios y disponibilidad sin confirmar.','source'));
 else if(data.error)turn.append(el('p','La respuesta no superó la verificación; conservamos el contexto anterior.','source'));
 chat.append(turn);turn.scrollIntoView({behavior:'smooth',block:'nearest'});
 $('#cost').textContent=`Modo fixtures: US$0.00 de OpenAI por conversación. ${data.metrics?.stageCalls||0} etapas locales · ${data.metrics?.elapsedMs||0} ms. No se guarda historial en la base.`;
}
async function submit(question){
 if(busy||!question.trim())return;busy=true;send.disabled=true;$('#reset').disabled=true;status.textContent='Consultando la instantánea local…';
 try{const r=await fetch('/api/turn',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question,requestId:crypto.randomUUID()})});const data=await r.json();if(!r.ok)throw Error('request_failed');render(question,data);input.value='';status.textContent='Listo. Demo sin llamadas a OpenAI.';}catch{status.textContent='No pude completar la solicitud. No se ha reintentado automáticamente.';}finally{busy=false;send.disabled=false;$('#reset').disabled=false;}
}
form.addEventListener('submit',e=>{e.preventDefault();submit(input.value);});document.querySelectorAll('[data-question]').forEach(b=>b.onclick=()=>submit(b.dataset.question));
$('#reset').onclick=async()=>{if(busy)return;const r=await fetch('/api/reset',{method:'POST'});if(r.ok){chat.replaceChildren();status.textContent='Conversación local reiniciada.';}};
const r=await fetch('/api/status');if(r.ok){const s=await r.json();status.textContent=`${s.date} · ${s.catalog.places} lugares de la instantánea · ${s.catalog.synthetic} registros ficticios.`;}
