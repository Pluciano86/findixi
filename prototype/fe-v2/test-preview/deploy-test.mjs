import {readFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const cli='/usr/local/lib/node_modules/netlify-cli';
const siteId='f935bb3d-8904-43cc-b67d-448fde9f7b5b',previous='6ae7d381f6c96e5b1bb233e1';
const sitePath='/sites/'+siteId;
const publicOrigin='https://test.findixi.com', apiOrigin='https://api.netlify.com/api/v1';
const here=dirname(fileURLToPath(import.meta.url));
function check(ok,message){if(!ok)throw Error(message);}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sha=b=>createHash('sha1').update(b).digest('hex');
const normalize=s=>'/'+s.replace(/^\/+/, '');
function funcs(deploy){
 check(Array.isArray(deploy.available_functions),'Netlify no devolvió la lista de funciones.');
 check(!deploy.available_edge_functions?.length&&!deploy.available_server?.length,'Hay otros componentes que requieren un plan de conservación.');
 const m=new Map();
 for(const f of deploy.available_functions){
  check(f.n&&!m.has(f.n)&&/^[0-9a-f]{64}$/.test(f.d),'Identificador de función no verificable.');
  m.set(f.n,[f.d, f.r??null, f.im??null, f.bd?.bootstrapVersion??null, f.bd?.runtimeAPIVersion??null]);
 }
 return Object.fromEntries([...m.entries()].sort(([a],[b])=>a.localeCompare(b)));
}
async function main(){
 const checkOnly=process.argv.includes('--check');
 const {getToken}=await import(cli+'/dist/utils/command-helpers.js');
 const [token]=await getToken();
 check(token,'No hay sesión de Netlify CLI en esta Mac. No se cambió nada.');
 async function api(path,{method='GET',body,type='application/json'}={}){
  const r=await fetch(apiOrigin+path,{method,redirect:'error',headers:{authorization:'Bearer '+token,accept:'application/json',...(body?{'content-type':type}:{})},body,signal:AbortSignal.timeout(18000)});
  check(r.ok,'Netlify respondió '+r.status+' al '+method+'. No repitas hasta comprobar el estado.');
  return r.json();
 }
 async function current(expected){
  const p=await api(sitePath);
  check(p.id===siteId&&p.name==='test-findixi'&&new URL(p.ssl_url??p.url).origin===publicOrigin,'El destino no es TEST; detenido.');
  check((p.published_deploy?.id??p.deploy_id)===expected,'Cambió la versión activa de TEST; detenido.');
 }
 await current(previous);
 const old=await api(sitePath+'/deploys/'+previous), list=await api(sitePath+'/files');
 await current(previous);
 check(old.site_id===siteId&&Array.isArray(list)&&list.length===169,'El inventario de TEST no coincide con la versión comprobada.');
 const files=Object.create(null), base=funcs(old), functions=Object.create(null);
 check(Object.keys(base).length===30&&base['experience-pilot'],'Faltan funciones de TEST.');
 for(const f of list){check(typeof f.path==='string'&&/^[0-9a-f]{40}$/.test(f.sha),'El inventario contiene un archivo sin huella.');const p=normalize(f.path);check(!Object.hasOwn(files,p)&&!p.startsWith('/fe-v2/'),'El inventario no es único o FE ya existe.');files[p]=f.sha;}
 for(const [n,[digest]] of Object.entries(base))functions[n]=digest;
 check(files['/index.html']&&files['/js/experience.js']&&files['/perfilLugar.html'],'No están las rutas que deben conservarse.');
 const dir=await mkdtemp(join(tmpdir(),'findixi-fe-v2-'));
 const b=spawnSync(process.execPath,[join(here,'build.mjs'),dir],{stdio:'inherit'});
 check(b.status===0,'No se pudo preparar FE.');
 const added=new Map();
 for(const f of ['index.html','style.css','app.mjs','engine.mjs']){
  const data=await readFile(join(dir,f)),p='/fe-v2/'+f,h=sha(data);
  check(!/api\.openai\.com|OPENAI_API_KEY|sk-[A-Za-z0-9_-]{20,}/.test(data.toString()),'El archivo para publicar no pasó la revisión.');
  files[p]=h;added.set(h,{p,data});
 }
 console.log('Verificado: 169 archivos y 30 funciones existentes; solo se agregan 4 archivos a /fe-v2/.');
 if(checkOnly)return;
 async function asset(url,hash){
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(12000)});
  check(r.ok&&sha(Buffer.from(await r.arrayBuffer()))===hash,'No coincidió un archivo publicado.');
  if(url.endsWith('.mjs'))check(/javascript|ecmascript/i.test(r.headers.get('content-type')??''),'Netlify no está sirviendo el módulo como JavaScript.');
 }
 let last='';let draft=false;
 async function deploy(isDraft){
  draft=isDraft;
  const kind=isDraft?'borrador':'publicación';
  const payload={files,functions,draft:isDraft,title:'FE V2 · vista de prueba aislada'};
  console.log('Creando '+kind+' solo en test-findixi…');
  const job=await api(sitePath+'/deploys',{method:'POST',body:JSON.stringify(payload)});
  last=job.id;check(/^[0-9a-f]{24}$/.test(last)&&job.site_id===siteId,'No se verificó el identificador del despliegue.');
  check(Array.isArray(job.required)&&Array.isArray(job.required_functions)&&job.required_functions.length===0&&!job.required_edge_functions?.length&&!job.required_server?.length,'Netlify solicitó componentes existentes. Se detuvo sin subirlos.');
  check(job.required.every(h=>added.has(h)),'Netlify solicitó archivos ajenos a FE. Se detuvo sin subirlos.');
  for(const h of job.required){
   const {p,data}=added.get(h);
   await api('/deploys/'+last+'/files'+p,{method:'PUT',body:data,type:'application/octet-stream'});
  }
  for(let i=0;i<25;i++){
   const ready=await api(sitePath+'/deploys/'+last);
   if(ready.state==='ready'){
    check(JSON.stringify(funcs(ready))===JSON.stringify(base),'El despliegue no conservó las funciones.');
    return ready;
   }
   check(!['error','failed','canceled','rejected'].includes(ready.state),'No terminó el despliegue: '+ready.state);
   await pause(1500);
  }
  throw Error('Netlify todavía no confirmó el despliegue. No lo repitas.');
 }
 try{
  const preview=await deploy(true);
  const u=new URL(preview.deploy_ssl_url);
  check(u.protocol==='https:'&&u.hostname===preview.id+'--test-findixi.netlify.app','No se verificó la URL del borrador.');
  for(const [h,{p}] of added)await asset(u.origin+p,h);
  for(const p of ['/js/experience.js','/perfilLugar.html'])await asset(u.origin+p,files[p]);
  await current(previous);
  const live=await deploy(false);
  await current(live.id);
  for(const [h,{p}] of added)await asset(publicOrigin+p,h);
  for(const p of ['/js/experience.js','/perfilLugar.html'])await asset(publicOrigin+p,files[p]);
  console.log('Publicado y verificado: '+publicOrigin+'/fe-v2/ (sitio TEST).');
 }catch(e){if(last)console.log('Último despliegue '+(draft?'en borrador':'solicitado')+': '+last);throw e;}
}
main().catch(e=>{console.error('Detenido: '+(e.name==='TypeError'||e.name==='TimeoutError'||e.name==='AbortError'?'No hubo conexión o respuesta de Netlify.':e.message));process.exitCode=1;});
