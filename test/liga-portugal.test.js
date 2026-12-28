import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {isDone,teamsOf,standings,predict,backtest,validateData} from '../src/model.js';
import {readSeason,writeSeason,githubConfig} from '../src/github.js';
const get=async name=>JSON.parse(await fs.readFile(new URL(name,import.meta.url)));
const baseline=await get('./fixtures/initial-liga-portugal.json');
const english=await get('./fixtures/initial-season.json');
const m=baseline.matches;
test('Portuguese league complete: 306 games, 18 teams, 34 rounds, home and away',()=>{
 assert.equal(m.length,306);assert.equal(teamsOf(m).length,18);assert.equal(new Set(m.map(x=>x.id)).size,306);
 for(let round=1;round<=34;round++){const games=m.filter(x=>x.round===round);assert.equal(games.length,9);assert.equal(teamsOf(games).length,18)}
 for(const a of teamsOf(m))for(const b of teamsOf(m))if(a!==b)assert.equal(m.filter(x=>x.home===a&&x.away===b).length,1);
 assert.equal(m.filter(isDone).length,135);assert.equal(m.filter(x=>x.first!==null).length,103);
 assert.equal(m.filter(x=>x.time===null).length,144);assert.ok(m.filter(isDone).every(x=>x.date<='2026-12-27'));
 assert.ok(validateData(baseline,m));
});
test('Portuguese live file, standings, forecasts, chronological model',async()=>{
 const live=await get('../data/liga-portugal.json');assert.ok(validateData(live,m));const t=standings(m);
 assert.equal(t.reduce((sum,team)=>sum+team.p,0),270);assert.equal(t[0].team,'FC Porto');assert.equal(t[0].pts,43);
 for(const game of m.filter(x=>!isDone(x))){const p=predict(game,m);assert.ok(p);assert.ok(Math.abs(p.probs.reduce((s,x)=>s+x,0)-1)<1e-10)}
 const x=m.find(x=>x.round===13);assert.deepEqual(predict(x,m),predict(x,m.map(y=>y.date>=x.date?{...y,hg:99,ag:0}:y)));
 assert.ok(backtest(m).length>0);assert.throws(()=>validateData(english,m));assert.throws(()=>validateData(baseline,english.matches));
 const d=structuredClone(baseline);const game=d.matches.find(x=>x.time===null);game.hg=1;game.ag=0;game.first='home';assert.throws(()=>validateData(d,m));game.time='20:00';assert.ok(validateData(d,m));
});
test('GitHub reads and writes Portuguese file, separate from English',async()=>{
 const c={...githubConfig('owner','predictor','sample-token'),file:'data/liga-portugal.json'};
 const url='https://api.github.com/repos/owner/predictor/contents/data/liga-portugal.json';
 const remote=await readSeason(c,async u=>{assert.equal(u,url+'?ref=main');return Response.json({type:'file',sha:'old',encoding:'base64',content:Buffer.from(JSON.stringify(baseline)).toString('base64')})});
 assert.equal(remote.data.league,'pt');
 const commit=await writeSeason(c,remote.data,remote.sha,'Resultado',async(u,opt)=>{assert.equal(u,url);const b=JSON.parse(opt.body);assert.equal(b.sha,'old');assert.equal(JSON.parse(Buffer.from(b.content,'base64')).league,'pt');assert.ok(!opt.body.includes(c.token));return Response.json({commit:{sha:'new'}})});
 assert.equal(commit,'new');await assert.rejects(readSeason({...c,file:'other.json'},async()=>{throw Error('must not fetch')}),/inválido/);
});
test('UI changes league and returns to England without mixing data',async()=>{
 const app={innerHTML:''}; const picker={value:'en',disabled:false}; const handlers={};
 const original={document:globalThis.document,location:globalThis.location,fetch:globalThis.fetch};
 try {
 globalThis.document={querySelector:s=>s==='#app'?app:s==='#league-select'?picker:null,addEventListener:(event,fn)=>handlers[event]=fn};
 globalThis.location={hostname:'example.github.io',pathname:'/predictor/'};
 const fetched=[];globalThis.fetch=async (url,opt)=>{fetched.push(String(url));assert.equal(opt.cache,'no-store');return new Response(await fs.readFile(url))};
 await import('../src/main.js');
 for(let i=0;i<50&&!app.innerHTML.includes('Visão geral');i++)await new Promise(r=>setTimeout(r,20));
 assert.ok(app.innerHTML.includes(' / 380'));assert.ok(app.innerHTML.includes('league-select'));
 picker.value='pt';picker.id='league-select';await handlers.change({target:picker});
 assert.ok(app.innerHTML.includes('135 / 306')||app.innerHTML.includes(' / 306'));assert.ok(app.innerHTML.includes('Liga Portugal Betclic'));assert.ok(!app.innerHTML.includes(' / 380'));assert.ok(fetched.at(-1).endsWith('/data/liga-portugal.json'));
 picker.value='en';await handlers.change({target:picker});assert.ok(app.innerHTML.includes(' / 380'));assert.ok(!app.innerHTML.includes(' / 306'));assert.ok(fetched.at(-1).endsWith('/data/season.json'));
 }finally{Object.assign(globalThis,original)}
});
