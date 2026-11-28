import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const here=path.dirname(fileURLToPath(import.meta.url));
const out=process.argv[2];if(!out)throw Error('output_directory_required');
await fs.mkdir(out,{recursive:true});
const read=f=>fs.readFile(path.join(here,'../web',f),'utf8');
let html=(await read('index.html'))
 .replace('<title>','<meta name="robots" content="noindex,nofollow"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'self\'; style-src \'self\'; img-src \'self\'; base-uri \'none\'; form-action \'none\'"><title>')
 .replace('href="/style.css"','href="./style.css"').replace('src="/app.mjs"','src="./app.mjs"')
 .replace('Demo local · sin OpenAI · sin guardar historial','TEST · demostración sin OpenAI · sin guardar historial')
 .replace('Los lugares vienen de una instantánea pública; los comercios y eventos de ejemplo son ficticios.','La fecha está fijada al 3 de noviembre de 2026 para repetir el mismo caso. No uses esta vista para planificar una salida real.')
 .replace('<button data-question="No tengo preferencia ..">','<button id="simulate" type="button">Simular rechazo del revisor</button><button data-question="No tengo preferencia ..">');
await fs.writeFile(path.join(out,'index.html'),html);
await fs.writeFile(path.join(out,'style.css'),await read('style.css'));
let app=await read('app.mjs');
app="import {previewTurn,resetPreview} from './engine.mjs';\n"+app.slice(0,app.indexOf('async function submit'));
app+=`
const sample=document.querySelector('[data-question]').dataset.question;
async function submit(question,reject=false){
 if(busy||!question.trim()||question.length>1000)return;
 busy=true;send.disabled=true;$('#reset').disabled=true;status.textContent='Consultando los ejemplos…';
 try{const data=await previewTurn(question,{reject});render(question,data);input.value='';status.textContent=reject?'Caso simulado, sin usar OpenAI.':'Demo sin llamadas a OpenAI.';}
 catch{status.textContent='No se pudo completar el turno.';}
 finally{busy=false;send.disabled=false;$('#reset').disabled=false;}
}
form.addEventListener('submit',e=>{e.preventDefault();submit(input.value);});
document.querySelectorAll('[data-question]').forEach(b=>b.onclick=()=>submit(b.dataset.question));
$('#simulate').onclick=()=>submit(sample,true);
$('#reset').onclick=()=>{if(!busy){resetPreview();chat.replaceChildren();status.textContent='Conversación reiniciada.';}};
`;
await fs.writeFile(path.join(out,'app.mjs'),app);
const r=spawnSync(process.env.ESBUILD_BIN??'/usr/local/lib/node_modules/netlify-cli/node_modules/esbuild/bin/esbuild',[path.join(here,'client-engine.mjs'),'--bundle','--platform=browser','--format=esm','--outfile='+path.join(out,'engine.mjs')],{stdio:'inherit'});
if(r.status!==0)throw Error('bundle_failed');
