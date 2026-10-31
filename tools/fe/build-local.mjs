// Use the installed official Netlify bundler directly. Unlike the CLI command,
// this does not rewrite the user's global Netlify config or read account tokens.
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require=createRequire(import.meta.url);
const globalRoot=execFileSync('npm',['root','-g'],{encoding:'utf8'}).trim();
const modulePath=require.resolve('@netlify/zip-it-and-ship-it',{paths:[path.join(globalRoot,'netlify-cli')]});
const {zipFunctions}=await import(pathToFileURL(modulePath).href);
const output=mkdtempSync(path.join(os.tmpdir(),'findixi-fe-build-'));
const functions=await zipFunctions(new URL('../../netlify/functions/',import.meta.url).pathname,output,{config:{'*':{nodeBundler:'esbuild'}}});
console.log(JSON.stringify({bundler:'@netlify/zip-it-and-ship-it',version:require(path.join(path.dirname(modulePath),'../package.json')).version,output,functions:functions.map(f=>({name:f.name,runtime:f.runtime,size:f.size}))},null,2));
