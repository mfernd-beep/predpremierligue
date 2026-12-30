import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {predict,isDone,scoreBenchmark,capturePrediction,evaluatePrediction,MODEL_VERSION,validPredictionSnapshot} from '../src/model.js';
const get=async f=>JSON.parse(await fs.readFile(new URL('./fixtures/initial-'+f,import.meta.url)));
test('V2: coherent score matrix, index in 0–100, and no leakage from same-day or future results',async()=>{
 for(const file of ['season.json','liga-portugal.json']){
   const {matches}=await get(file);
   const game=matches.find(m=>!isDone(m));
   const p=predict(game,matches);assert.equal(p.model,MODEL_VERSION);assert.equal(p.markets.find(x=>x.key==='score').options.length,2);
   assert.ok(p.momentum);assert.ok(Math.abs(p.scores.reduce((s,x)=>s+x.p,0)-1)<1e-10);
   assert.ok(p.scores.every(x=>Number.isFinite(x.p)&&x.p>=0));
   for(const x of [p.momentum.home,p.momentum.away]){assert.ok(x.index>=0&&x.index<=100);assert.ok(x.recent.games<=15);assert.ok(x.venue.games<=x.recent.games);assert.ok(Math.abs(x.index-(.3*x.components.form+.2*x.components.attack+.2*x.components.defence+.2*x.components.venue+.1*x.components.elo))<1e-10)}
   const sum=fn=>p.scores.filter(fn).reduce((s,x)=>s+x.p,0);
   assert.ok(Math.abs(sum(x=>x.h>x.a)-p.probs[0])<1e-10);
   assert.ok(Math.abs(sum(x=>x.h===x.a)-p.probs[1])<1e-10);
   assert.ok(Math.abs(sum(x=>x.h<x.a)-p.probs[2])<1e-10);
   assert.equal(p.alignedScore,p.scores.find(x=>(x.h>x.a?'1':x.h<x.a?'2':'X')===p.bestOutcome));
   assert.ok(Math.abs(p.markets.find(x=>x.key==='first').options.find(x=>x.key==='none').p-p.scores.find(x=>x.h===0&&x.a===0).p)<1e-10);
   const changed=matches.map(x=>x.date>=game.date?{...x,hg:99,ag:0}:x);
   assert.deepEqual(predict(game,changed),p);
   const current=capturePrediction(game,matches,'2026-12-30T10:00:00Z');assert.equal(current.model,'momentum-v2');
   const old={...current,picks:predict(game,matches,{legacy:true}).markets.map(m=>({market:m.key,choice:m.options[0].key,p:m.options[0].p}))};delete old.model;delete old.exactScores;assert.ok(validPredictionSnapshot(old));
   const done={...game,hg:1,ag:0,first:'home',predictionSnapshot:old};assert.deepEqual(evaluatePrediction(done,matches).snapshot,old);
 }
});
test('V2 comparative benchmark on both initial datasets',async()=>{
 for(const f of ['initial-season.json','initial-liga-portugal.json']){
   const {matches}=JSON.parse(await fs.readFile(new URL('./fixtures/'+f,import.meta.url)));
   const before=scoreBenchmark(matches,{legacy:true}),after=scoreBenchmark(matches);
   assert.equal(before.n,after.n);assert.ok(after.top3>=before.top3);assert.ok(before.hits<=before.top2&&before.top2<=before.top3);assert.ok(after.hits<=after.top2&&after.top2<=after.top3);assert.ok(after.logLoss<=before.logLoss);
   console.log(f,'before',before,'after',after);
 }
});
test('UI renders new matchup comparison, top two scores and model benchmark',async()=>{
 const app={innerHTML:''};let modalHtml='';const handlers={};
 const keys=['document','window','location','fetch','localStorage'];
 const original=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const define=(k,v)=>Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
 try {
 define('document',{querySelector:s=>s==='#app'?app:null,addEventListener:(k,fn)=>handlers[k]=fn,createElement:()=>({className:'',innerHTML:'',querySelector:()=>null}),body:{appendChild(el){if(el.className==='modalwrap')modalHtml=el.innerHTML}}});
 define('window',{scrollTo(){},addEventListener(){}});
 define('location',{hostname:'example.github.io',pathname:'/predictor/'});define('localStorage',{getItem:()=>null});
 define('fetch',async(u)=>Response.json(await get(String(u).includes('liga-portugal.json')?'liga-portugal.json':'season.json')));
 await import('../src/main.js?v2-momentum-test');
 for(let i=0;i<200&&!app.innerHTML.includes('Visão geral');i++)await new Promise(r=>setTimeout(r,10));
 assert.match(app.innerHTML,/Visão geral/);
 const click=async dataset=>handlers.click({target:{closest:()=>({dataset}),classList:{contains:()=>false}}});
 await click({act:'detail',id:'aston-villa-liverpool'});assert.match(modalHtml,/Índice de Desempenho/);assert.match(modalHtml,/Resultados exatos mais prováveis/);assert.match(modalHtml,/Alternativa alinhada com 1X2/);assert.match(modalHtml,/Aston Villa/);assert.match(modalHtml,/Liverpool/);
 assert.equal((modalHtml.match(/class="score-pick(?:"| score-pick-first")/g)||[]).length,2);
 assert.match(modalHtml,/Probabilidade de acertar um dos dois/);assert.doesNotMatch(modalHtml,/Top 3|Alternativa 2/);
 // Where the aligned score is outside the Top 2, its details must be collapsed.
 const {matches}=await get('season.json');
 const outside=matches.find(m=>{if(isDone(m))return false;const p=predict(m,matches);return p&&!p.scores.slice(0,2).includes(p.alignedScore)});
 if(outside){
   await click({act:'close'});await click({act:'detail',id:outside.id});
   assert.match(modalHtml,/<details class="score-aligned-detail">/);
   assert.equal((modalHtml.match(/class="score-pick(?:"| score-pick-first")/g)||[]).length,2);
 }
 await click({act:'close'});await click({page:'settings'});assert.match(app.innerHTML,/Comparação retrospetiva dos modelos/);assert.match(app.innerHTML,/Entre os 2 primeiros/);assert.doesNotMatch(app.innerHTML,/Entre os 3 primeiros/);
 }finally{for(const [k,d] of original){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}}
});
