import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {predict,isDone} from '../src/model.js';
const get=async f=>JSON.parse(await fs.readFile(new URL('./fixtures/initial-'+f,import.meta.url)));
test('exact results: saved hits and misses, correction, refresh, old matches and league separation',async()=>{
 const live={en:await get('season.json'),pt:await get('liga-portugal.json')};
 const original=structuredClone(live);
 const app={innerHTML:''},handlers={};let report='';let puts=0;
 const keys=['document','window','location','fetch','localStorage','FormData','setTimeout','confirm'];
 const old=new Map(keys.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const define=(k,v)=>Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});
 const fakeBtn=()=>({dataset:{},disabled:false,textContent:'Guardar'});
 const realTimeout=globalThis.setTimeout;
 try{
 define('document',{querySelector:s=>s==='#app'?app:null,querySelectorAll:()=>[],addEventListener:(k,fn)=>handlers[k]=fn,createElement:()=>({className:'',setAttribute(){},remove(){}}),body:{appendChild(el){if(el.className==='modalwrap')report=el.innerHTML}}});
 define('window',{scrollTo(){},addEventListener(){}});define('location',{hostname:'example.github.io',pathname:'/predictor/'});
 define('localStorage',{getItem:()=>null,setItem(){},removeItem(){}});define('confirm',()=>true);
 define('FormData',class{constructor(form){this.fields=form.fields}get(k){return this.fields[k]??null}});
 define('setTimeout',(fn,ms)=>ms===4000?0:realTimeout(fn,ms));
 define('fetch',async(u,opt)=>{
  const l=String(u).includes('liga-portugal.json')?'pt':'en';
  if(!String(u).startsWith('https://api.github.com/'))return Response.json(original[l]);
  if(opt.method==='PUT'){
   puts++;const req=JSON.parse(opt.body);live[l]=JSON.parse(Buffer.from(req.content,'base64'));
   return Response.json({commit:{sha:'new-sha'}});
  }
  return Response.json({type:'file',sha:'test-sha',encoding:'base64',content:Buffer.from(JSON.stringify(live[l])).toString('base64')});
 });
 const click=async dataset=>handlers.click({target:{closest:()=>({...fakeBtn(),dataset}),classList:{contains:()=>false}}});
 const submit=async(id,fields)=>handlers.submit({preventDefault(){},target:{id,fields,querySelector:fakeBtn}});
 const edit=async(m,hg,ag)=>{await click({act:'edit',id:m.id});await submit('editform',{date:m.date,time:m.time,hg:String(hg),ag:String(ag),first:''});};
 const panel=()=>app.innerHTML.match(/<section class="panel exact-results-panel"[\s\S]*?<\/section>/)?.[0]??'';
 await import('../src/main.js?exact-results-ui');
 for(let i=0;i<200&&!app.innerHTML.includes('Visão geral');i++)await new Promise(r=>realTimeout(r,10));
 assert.match(panel(),/0 \/ 0/);
 assert.match(panel(),/Taxa de acerto/);
 await click({page:'admin'});await submit('connectform',{owner:'example',repo:'predictor',token:'test-token'});
 const [a,b]=live.en.matches.filter(m=>!isDone(m)&&m.time&&predict(m,live.en.matches));
 const p=predict(a,live.en.matches).top;
 await edit(a,p.h,p.a);assert.equal(puts,1);assert.match(report,/Resultado exato · comparação/);assert.match(report,/1 \/ 1/);assert.match(report,/data-exact-mode="saved"/);assert.match(report,/✓ Certo/);
 const saved=structuredClone(live.en.matches.find(m=>m.id===a.id).predictionSnapshot);
 await click({act:'close'});const p2=predict(b,live.en.matches).scores[1];
 await edit(b,p2.h,p2.a);assert.equal(puts,2);assert.match(report,/0 \/ 1/);assert.match(report,/✕ Errado/);
 await click({page:'dashboard'});assert.match(panel(),/1 \/ 2/);assert.match(panel(),/50%/);assert.match(panel(),/data-exact-stat="top2" data-hits="2" data-n="2"/);
 assert.match(panel(),/class="exact-result-row exact-method-row exact-result-hit"/);
 await click({page:'admin'});await click({act:'sync'});await click({page:'dashboard'});assert.match(panel(),/1 \/ 2/);
 // Corrections change status, not the original prediction.
 await edit(a,9,9);assert.equal(puts,3);assert.deepEqual(live.en.matches.find(m=>m.id===a.id).predictionSnapshot,saved);
 assert.match(report,/0 \/ 1/);await click({page:'dashboard'});assert.match(panel(),/0 \/ 2/);assert.match(panel(),/data-exact-stat="top2" data-hits="1" data-n="2"/);assert.match(panel(),/Ver jogos sem resultados exatos certos \(1\)/);
 // Old snapshots still count in the primary metric but not the new alternatives.
 const oldSaved=live.en.matches.find(m=>m.id===a.id);delete oldSaved.predictionSnapshot.exactScores;
 await click({page:'admin'});await click({act:'sync'});await click({page:'dashboard'});
 assert.match(panel(),/data-exact-stat="principal" data-hits="0" data-n="2"/);
 assert.match(panel(),/data-exact-stat="top2" data-hits="1" data-n="1"/);
 assert.match(panel(),/data-exact-stat="aligned" data-hits="[01]" data-n="1"/);
 await click({act:'report',id:a.id});assert.match(report,/data-exact-method="top2" data-exact-hit="unavailable"/);assert.match(report,/data-exact-method="aligned" data-exact-hit="unavailable"/);await click({act:'close'});
 // Historical reconstructed predictions never inflate the recorded figures.
 const retro=live.en.matches.find(m=>isDone(m)&&!m.predictionSnapshot&&predict(m,live.en.matches));
 await click({act:'report',id:retro.id});assert.match(report,/data-exact-mode="retrospective"/);assert.match(report,/0 \/ 0/);assert.match(report,/retrospetivo/);
 await click({act:'close'});await handlers.change({target:{id:'league-select',value:'pt'}});assert.match(panel(),/0 \/ 0/);assert.match(panel(),/Assim que registares resultados/);
 await handlers.change({target:{id:'league-select',value:'en'}});assert.match(panel(),/0 \/ 2/);
 // The third prediction is still present in storage, but it no longer counts
 // for the displayed Top 2, even when it happens to be the aligned score.
 const third=live.en.matches.find(m=>m.id===b.id).predictionSnapshot.exactScores.top3[2];
 const [h,ag]=third.choice.split(':').map(Number);
 await edit(b,h,ag);assert.match(report,/data-exact-method="top2" data-exact-hit="false"/);
 assert.doesNotMatch(report,/data-exact-method="top3"/);
 await click({page:'dashboard'});assert.match(panel(),/data-exact-stat="top2" data-hits="0" data-n="1"/);
 assert.doesNotMatch(panel(),/data-exact-stat="top3"/);

 }finally{for(const [k,d] of old){if(d)Object.defineProperty(globalThis,k,d);else delete globalThis[k]}}
});
