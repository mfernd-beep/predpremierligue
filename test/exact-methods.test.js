import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {predict,isDone,capturePrediction,attachPrediction,evaluateExactScores,validPredictionSnapshot,evaluatePrediction,validateData} from '../src/model.js';
for(const file of ['season.json','liga-portugal.json']){
 test(file+': exact methods independently evaluated and persisted; old snapshots remain valid',async()=>{
   const base=JSON.parse(await fs.readFile(new URL('./fixtures/initial-'+file,import.meta.url)));
   const all=base.matches;
   for(const game of all.filter(m=>!isDone(m)).slice(0,40)){
     const p=predict(game,all);if(!p)continue;
     const snapshot=capturePrediction(game,all);
     assert.ok(validPredictionSnapshot(snapshot));
     assert.deepEqual(snapshot.exactScores.top3,p.scores.slice(0,3).map(s=>({choice:s.h+':'+s.a,p:s.p})));
     assert.deepEqual(snapshot.exactScores.aligned,{choice:p.alignedScore.h+':'+p.alignedScore.a,p:p.alignedScore.p});
     for(const actual of [...p.scores.slice(0,3),p.alignedScore,{h:99,a:99}]){
       const done={...game,hg:actual.h,ag:actual.a,first:null,predictionSnapshot:snapshot};
       const x=evaluateExactScores(done,snapshot);
       assert.equal(x.principal.hit,actual.h===p.top.h&&actual.a===p.top.a);
       assert.equal(x.top3.hit,p.scores.slice(0,3).some(s=>s.h===actual.h&&s.a===actual.a));
       assert.equal(x.top2.hit,p.scores.slice(0,2).some(s=>s.h===actual.h&&s.a===actual.a));
       assert.equal(x.top2.choices.length,2);
       assert.deepEqual(x.top2.choices,snapshot.exactScores.top3.slice(0,2));
       assert.ok(Math.abs(x.top2.p-p.scores.slice(0,2).reduce((n,s)=>n+s.p,0))<1e-12);
       assert.equal(x.aligned.hit,p.alignedScore.h===actual.h&&p.alignedScore.a===actual.a);
       assert.ok(Math.abs(x.top3.p-p.scores.slice(0,3).reduce((n,s)=>n+s.p,0))<1e-12);
       assert.equal(evaluatePrediction(done,all).rows.length,8); // no duplicate market statistics
       const corrected=attachPrediction(done,{...done,hg:9,ag:9},all);
       assert.deepEqual(corrected.predictionSnapshot,snapshot);
       const old=structuredClone(snapshot);delete old.exactScores;assert.ok(validPredictionSnapshot(old));
       const legacy=evaluateExactScores(done,old);assert.equal(legacy.principal.hit,x.principal.hit);assert.equal(legacy.top3,null);assert.equal(legacy.top2,null);assert.equal(legacy.aligned,null);
     }
     for(const corrupt of [
       s=>s.exactScores.top3.pop(),
       s=>s.exactScores.top3[1]=s.exactScores.top3[0],
       s=>s.exactScores.top3[0].p=0,
       s=>s.exactScores.aligned.choice='99:99',
       s=>s.exactScores.aligned.p=1,
       s=>s.exactScores=null
     ]){
       const changed=structuredClone(snapshot);corrupt(changed);assert.equal(validPredictionSnapshot(changed),false);
     }
   }
   const game=all.find(m=>!isDone(m)&&m.time&&predict(m,all));
   const done=attachPrediction(game,{...game,hg:1,ag:0,first:'home'},all);
   const live={...base,matches:all.map(m=>m.id===done.id?done:m)};
   assert.ok(validateData(live,all));
   assert.ok(validateData(JSON.parse(JSON.stringify(live)),all));
   const malformed=structuredClone(live);malformed.matches.find(m=>m.id===done.id).predictionSnapshot.exactScores.top3.pop();
   assert.throws(()=>validateData(malformed,all),/Prognóstico guardado inválido/);
 });
}
