// Restricted, explicitly authorized bridge: one site-scoped OpenAI variable.
// No list-env endpoint, no secret file, no credentials in argv or output.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
if(process.env.FE_LIVE_EVAL_APPROVED!=='YES')throw new Error('explicit_evaluation_approval_required');
const site='f935bb3d-8904-43cc-b67d-448fde9f7b5b',account='682e34a70de9a91649c5a09e';
const config=JSON.parse(fs.readFileSync(path.join(os.homedir(),'Library/Preferences/netlify/config.json'),'utf8'));
const token=config.users?.[config.userId]?.auth?.token;
if(!token)throw new Error('existing_netlify_connection_unavailable');
const headers={Authorization:'Bearer '+token};
let key=null,selectedName=null;
for(const name of ['OPENAI_KEY','OPENAI_API_KEY']){
 const response=await fetch(`https://api.netlify.com/api/v1/accounts/${account}/env/${name}?site_id=${site}`,{headers,signal:AbortSignal.timeout(20000)});
 if(response.status===404)continue;
 if(!response.ok)throw new Error('scoped_openai_variable_read_failed_'+response.status);
 const variable=await response.json();
 if(variable.key!==name)throw new Error('scoped_variable_identity_mismatch');
 if(process.env.FE_KEY_METADATA_ONLY==='YES'){
  console.log(JSON.stringify({key:name,isSecret:variable.is_secret??variable.isSecret??null,scopes:variable.scopes,contexts:(variable.values||[]).map(v=>({context:v.context,context_parameter:v.context_parameter,hasUsableValue:typeof v.value==='string'&&/^sk-[A-Za-z0-9_-]{20,}$/.test(v.value.trim()),valueType:typeof v.value}))}));
  process.exit(0);
 }
 const value=(variable.values||[]).find(v=>v.context==='production')||(variable.values||[]).find(v=>v.context==='all');
 if(typeof value?.value!=='string'||!/^sk-[A-Za-z0-9_-]{20,}$/.test(value.value.trim()))throw new Error('existing_key_is_masked_or_unavailable');
 key=value.value.trim();selectedName=name;break;
}
if(!key)throw new Error('existing_findixi_openai_key_not_found');
console.log('Scoped Findixi key obtained temporarily ('+selectedName+'); no value saved or printed.');
const childEnv={PATH:process.env.PATH,TMPDIR:process.env.TMPDIR,OPENAI_KEY:key,FE_LIVE_EVAL_APPROVED:'YES',FE_OPENAI_MODEL:'gpt-5.4-mini-2026-03-17'};
const child=spawn(process.execPath,[new URL('./evaluate-live.mjs',import.meta.url).pathname],{cwd:new URL('../../',import.meta.url),env:childEnv,stdio:['ignore','pipe','pipe']});
const redact=chunk=>String(chunk).replaceAll(key,'[REDACTED]').replace(/sk-[A-Za-z0-9_-]{20,}/g,'[REDACTED]');
child.stdout.on('data',chunk=>process.stdout.write(redact(chunk)));
child.stderr.on('data',chunk=>process.stderr.write(redact(chunk)));
child.on('error',()=>{console.error('evaluation_process_failed');process.exitCode=1;});
child.on('exit',code=>{key=null;process.exitCode=code??1;});
