import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
test('the static app boots without Vite variables and uses the deployed JSON path', async()=>{
 const app={innerHTML:''}; const original={document:globalThis.document,location:globalThis.location,fetch:globalThis.fetch};
 try{
  globalThis.document={querySelector:s=>s==='#app'?app:null,addEventListener(){}};
  globalThis.location={hostname:'example.github.io',pathname:'/premier-league-predictor/'};
  const root=fileURLToPath(new URL('../',import.meta.url));
  let called=false;
  globalThis.fetch=async (url,options)=>{
   called=true;
   assert.equal(fileURLToPath(url),path.join(root,'data','season.json'));
   assert.equal(options.cache,'no-store');
   return new Response(await fs.readFile(url),{headers:{'Content-Type':'application/json'}});
  };
  await import('../src/main.js');
  for(let i=0;i<50&&!app.innerHTML.includes('Visão geral');i++)await new Promise(r=>setTimeout(r,20));
  assert.ok(called);assert.ok(app.innerHTML.includes('Visão geral'));assert.ok(app.innerHTML.includes(' / 380'));assert.ok(!app.innerHTML.includes('Não foi possível carregar'));
 }finally{Object.assign(globalThis,original)}
});
