import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {isDone,teamsOf,standings,predict,backtest,correct,metrics,validateData} from '../src/model.js';
const data=JSON.parse(fs.readFileSync(new URL('./fixtures/initial-season.json',import.meta.url)));
const m=data.matches;
test('380 unique matches; every pair plays twice, each round has ten',()=>{
 assert.equal(m.length,380);assert.equal(new Set(m.map(x=>x.id)).size,380);assert.equal(teamsOf(m).length,20);assert.equal(m.filter(isDone).length,170);assert.equal(m.filter(x=>!isDone(x)).length,210);
 for(let i=1;i<=38;i++){const r=m.filter(x=>x.round===i);assert.equal(r.length,10);assert.equal(teamsOf(r).length,20)}
 for(const a of teamsOf(m))for(const b of teamsOf(m))if(a!==b)assert.equal(m.filter(x=>x.home===a&&x.away===b).length,1);
 assert.ok(validateData(data,m));
 assert.ok(m.filter(isDone).every(x=>x.date<='2026-12-28'));
});
test('table and points reconcile',()=>{const t=standings(m);assert.equal(t.length,20);assert.equal(t.reduce((s,x)=>s+x.p,0),340);assert.equal(t.reduce((s,x)=>s+x.gf,0),t.reduce((s,x)=>s+x.ga,0));assert.equal(t[0].team,'Arsenal');assert.equal(t[0].pts,38)});
test('all future forecasts: probabilities normalized, double chances, complements and first goal',()=>{
 for(const x of m.filter(x=>!isDone(x))){const p=predict(x,m);assert.ok(p);assert.ok(Math.abs(p.probs.reduce((s,x)=>s+x,0)-1)<1e-10);
 for(const market of p.markets){assert.ok(market.options.every(o=>o.p>=0&&o.p<=1&&Number.isFinite(o.p)));if(market.key!=='score'&&market.key!=='double')assert.ok(Math.abs(market.options.reduce((s,x)=>s+x.p,0)-1)<1e-10)}
 assert.ok(Math.abs(p.markets.find(x=>x.key==='double').options.reduce((s,x)=>s+x.p,0)-2)<1e-10)}
});
test('chronological backtest ignores target, same-day and future results',()=>{
 const x=m.find(x=>x.round===12),p=predict(x,m);assert.ok(p);const changed=m.map(y=>y.date>=x.date?{...y,hg:99,ag:0}:y);assert.deepEqual(predict(x,changed),p);assert.equal(predict(m.find(x=>x.round===1),m),null);
 const rows=backtest(m),v=metrics(rows.filter(x=>x.key==='1X2'));assert.ok(v.n>0);assert.ok(v.rate>=0&&v.rate<=1);console.log('Backtest 1X2:',v,'all:',metrics(rows));
});
test('changes and backup validation',()=>{
 const x=m.find(x=>!isDone(x)),d=structuredClone(data);const y=d.matches.find(y=>y.id===x.id);Object.assign(y,{hg:2,ag:1,first:'home'});assert.ok(validateData(d,m));assert.equal(correct(y,'1X2','1'),true);assert.equal(correct(y,'goals1','over'),true);assert.equal(correct(y,'first','home'),true);
 y.first='none';assert.throws(()=>validateData(d,m));
});
test('live JSON remains valid as results are updated',()=>{
 const live=JSON.parse(fs.readFileSync(new URL('../data/season.json',import.meta.url)));
 assert.ok(validateData(live,m));assert.equal(teamsOf(live.matches).length,20);
});
