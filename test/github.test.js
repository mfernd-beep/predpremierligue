import test from 'node:test';
import assert from 'node:assert/strict';
import {githubConfig,readSeason,writeSeason,mergeMatch} from '../src/github.js';
const config=githubConfig('owner','predictor','example-test-token');
const x={id:'a',round:1,home:'Equipa A',away:'Equipa B',date:'2026-12-29',time:'19:30',hg:null,ag:null,first:null};
const obj={season:'2026/2027',matches:[x,{id:'b',hg:2}]};
test('read uses only GitHub API and decodes UTF-8 data',async()=>{
 const r=await readSeason(config,async(url,options)=>{
 assert.equal(url,'https://api.github.com/repos/owner/predictor/contents/data/season.json?ref=main');
 assert.equal(options.headers.Authorization,'Bearer example-test-token');assert.equal(options.redirect,'error');
 return Response.json({type:'file',sha:'old-sha',encoding:'base64',content:Buffer.from(JSON.stringify(obj)).toString('base64')})
 });assert.deepEqual(r.data,obj);
});
test('write sends current SHA and UTF-8 JSON, never token in content',async()=>{
 const next=mergeMatch(obj,x,{...x,hg:2,ag:0,first:'home'});assert.equal(next.matches[1].hg,2);
 const sha=await writeSeason(config,next,'old-sha','Atualizar resultado',async(url,opt)=>{
 assert.equal(opt.method,'PUT');const b=JSON.parse(opt.body);assert.equal(b.sha,'old-sha');assert.equal(b.branch,'main');
 assert.deepEqual(JSON.parse(Buffer.from(b.content,'base64').toString('utf8')),next);assert.ok(!opt.body.includes(config.token));return Response.json({commit:{sha:'new-sha'}});
 });assert.equal(sha,'new-sha');
});
test('stale same-match updates are rejected',()=>assert.throws(()=>mergeMatch({...obj,matches:[{...x,hg:1,ag:0},obj.matches[1]]},x,{...x,hg:2,ag:0}),/alterado/));
test('invalid repository and token errors',async()=>{assert.throws(()=>githubConfig('https://bad','repo','x'));await assert.rejects(readSeason(config,async()=>new Response('',{status:401})),/Token inválido/)});
