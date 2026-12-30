export const isDone = m => Number.isInteger(m.hg) && Number.isInteger(m.ag);
export const byDate=(a,b)=>(a.date+a.time).localeCompare(b.date+b.time);
export const teamsOf=matches=>[...new Set(matches.flatMap(m=>[m.home,m.away]))].sort();
export const result=m=>m.hg>m.ag?'1':m.hg<m.ag?'2':'X';
export const pct=p=>(p*100).toLocaleString('pt-PT',{maximumFractionDigits:1})+'%';
export const dec=n=>n.toLocaleString('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2});
const avg=(a,f)=>a.length?a.reduce((s,x)=>s+f(x),0)/a.length:0;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function form(team,matches,n=5){
  return matches.filter(m=>isDone(m)&&(m.home===team||m.away===team)).sort(byDate).slice(-n).map(m=>{
    const h=m.home===team,g=h?m.hg:m.ag,a=h?m.ag:m.hg;
    return {match:m,g,a,r:g>a?'V':g<a?'D':'E'};
  });
}
export function standings(matches){
  return teamsOf(matches).map(team=>{
    const games=form(team,matches,1000);let w=0,d=0,l=0,gf=0,ga=0;
    games.forEach(x=>{gf+=x.g;ga+=x.a;if(x.r==='V')w++;else if(x.r==='E')d++;else l++});
    return {team,p:games.length,w,d,l,gf,ga,gd:gf-ga,pts:3*w+d,form:games.slice(-5)};
  }).sort((a,b)=>b.pts-a.pts||b.gd-a.gd||b.gf-a.gf||a.team.localeCompare(b.team));
}
export function elo(matches){
  const r={};const sorted=matches.filter(isDone).sort(byDate);
  // Same-day results are batched so the ordering of simultaneous games cannot affect ratings.
  const dates=[...new Set(sorted.map(m=>m.date))];
  for(const date of dates){const changes={};for(const m of sorted.filter(x=>x.date===date)){
    let h=r[m.home]??1500,a=r[m.away]??1500;
    let predicted=1/(1+10**((a-h-65)/400));
    let actual=m.hg>m.ag?1:m.hg===m.ag?.5:0;
    let delta=24*(actual-predicted);
    changes[m.home]=(changes[m.home]||0)+delta;changes[m.away]=(changes[m.away]||0)-delta;
  }for(const [team,d] of Object.entries(changes))r[team]=(r[team]??1500)+d}
  return r;
}
function poisson(l,n=18){let p=[Math.exp(-l)];for(let i=1;i<=n;i++)p.push(p[i-1]*l/i);const s=p.reduce((a,b)=>a+b,0);return p.map(x=>x/s)}
// Original index (0–100), built from results of this season only.
// 30% form, 20% attack, 20% defence, 20% venue form, 10% Elo.
// Recency weights: the newest game is 1.0; each older game is multiplied by 0.92.
export const MODEL_VERSION='momentum-v2';
const MOMENTUM_WEIGHT=.35;
function summarizeForm(games){
 return {games:games.length,w:games.filter(x=>x.r==='V').length,d:games.filter(x=>x.r==='E').length,l:games.filter(x=>x.r==='D').length,gf:games.reduce((n,x)=>n+x.g,0),ga:games.reduce((n,x)=>n+x.a,0)};
}
function momentumProfile(team,past,ratings,lh,la,venue){
 const f=form(team,past,15);
 let w=0,g=0,c=0,pp=0,vw=0,vg=0,vc=0,vp=0;
 f.forEach((x,i)=>{
   const weight=.92**(f.length-1-i),home=x.match.home===team,other=home?x.match.away:x.match.home;
   // Opponent rating as known on the forecast date, not from later matches.
   const opp=clamp(Math.exp(((ratings[other]??1500)-1500)/1800),.85,1.18);
   const gf=x.g/(home?lh:la)*opp,ga=x.a/(home?la:lh)/opp,points=x.r==='V'?3:x.r==='E'?1:0;
   w+=weight;g+=gf*weight;c+=ga*weight;pp+=points*weight;
   if(home===venue){vw+=weight;vg+=gf*weight;vc+=ga*weight;vp+=points*weight}
 });
 // Four equivalent games shrink the goal ratios towards the league average.
 const attack=(g+4)/(w+4),defence=(c+4)/(w+4);
 const venueAttack=(vg+4*attack)/(vw+4),venueDefence=(vc+4*defence)/(vw+4);
 const formScore=(pp+4*1.35)/(w+4)/3,venueForm=(vp+4*formScore*3)/(vw+4)/3;
 const rating=ratings[team]??1500,eloScore=1/(1+10**((1500-rating)/400));
 const components={form:100*formScore,attack:100*clamp(attack/2,0,1),defence:100*clamp(1/(2*defence),0,1),venue:100*venueForm,elo:100*eloScore};
 const index=.30*components.form+.20*components.attack+.20*components.defence+.20*components.venue+.10*components.elo;
 return {index,components,rating,recent:summarizeForm(f),venue:summarizeForm(f.filter(x=>(x.match.home===team)===venue)),last:f.slice(-5).map(x=>x.r),attack:Math.sqrt(attack*venueAttack),defence:Math.sqrt(defence*venueDefence)};
}
function momentumRates(match,past,ratings,lh,la){
 const home=momentumProfile(match.home,past,ratings,lh,la,true),away=momentumProfile(match.away,past,ratings,lh,la,false);
 const adjustment=clamp(Math.exp((home.index-away.index)/170),.85,1.18);
 return {home,away,h:clamp(lh*Math.pow(home.attack*away.defence,.7)*adjustment,.15,4.5),a:clamp(la*Math.pow(away.attack*home.defence,.7)/adjustment,.15,4.5)};
}

export function predict(match,all,{legacy=false}={}){
  // Strict date cutoff: never uses the match itself, same-day or future results.
  const past=all.filter(m=>isDone(m)&&m.date<match.date).sort(byDate);
  const recentH=form(match.home,past,6),recentA=form(match.away,past,6);
  if(past.length<20||recentH.length<3||recentA.length<3)return null;
  const lh=Math.max(.4,avg(past,m=>m.hg)),la=Math.max(.4,avg(past,m=>m.ag));
  const splitH=past.filter(m=>m.home===match.home),splitA=past.filter(m=>m.away===match.away);
  const shrink=(games,f,prior)=>(games.reduce((s,m)=>s+f(m),0)+4*prior)/(games.length+4);
  const hAtt=shrink(splitH,m=>m.hg,lh)/lh,aDef=shrink(splitA,m=>m.hg,lh)/lh;
  const aAtt=shrink(splitA,m=>m.ag,la)/la,hDef=shrink(splitH,m=>m.ag,la)/la;
  const general=(lh+la)/2;
  const recH=(avg(recentH,x=>x.g)+general)/(avg(recentH,x=>x.a)+general);
  const recA=(avg(recentA,x=>x.g)+general)/(avg(recentA,x=>x.a)+general);
  const ratings=elo(past),eh=ratings[match.home]??1500,ea=ratings[match.away]??1500;
  const adjustment=clamp(Math.exp((eh-ea)/1400)*Math.pow(recH/recA,.09),.78,1.28);
  const baseH=clamp(lh*Math.sqrt(hAtt*aDef)*adjustment,.15,4.5);
  const baseA=clamp(la*Math.sqrt(aAtt*hDef)/adjustment,.15,4.5);
  const momentum=legacy?null:momentumRates(match,past,ratings,lh,la),w=legacy?0:MOMENTUM_WEIGHT;
  const h=(1-w)*baseH+w*(momentum?.h??baseH),a=(1-w)*baseA+w*(momentum?.a??baseA);
  // Blend two complete score distributions, not separately invented market probabilities.
  const hp=poisson(baseH),ap=poisson(baseA),mh=momentum?poisson(momentum.h):hp,ma=momentum?poisson(momentum.a):ap;
  const scores=[];let win=0,draw=0,loss=0,btts=0,overs=[0,0,0];
  for(let i=0;i<hp.length;i++)for(let j=0;j<ap.length;j++){
    const p=(1-w)*hp[i]*ap[j]+w*mh[i]*ma[j];scores.push({h:i,a:j,p});if(i>j)win+=p;else if(i===j)draw+=p;else loss+=p;
    if(i>0&&j>0)btts+=p;[1.5,2.5,3.5].forEach((l,k)=>{if(i+j>l)overs[k]+=p});
  }
  scores.sort((a,b)=>b.p-a.p);
  const p0base=hp[0]*ap[0],p0mom=mh[0]*ma[0],noGoal=(1-w)*p0base+w*p0mom;
  const ownFirst=(x,y,p0)=>(1-p0)*x/(x+y);
  const fh=(1-w)*ownFirst(baseH,baseA,p0base)+w*ownFirst(momentum?.h??baseH,momentum?.a??baseA,p0mom);
  const fa=1-noGoal-fh;
  const bestOutcome=[['1',win],['X',draw],['2',loss]].sort((x,y)=>y[1]-x[1])[0][0];
  const alignedScore=scores.find(s=> (s.h>s.a?'1':s.h<s.a?'2':'X')===bestOutcome);
  const markets=[
    {key:'1X2',label:'Resultado final',options:[['1',match.home,win],['X','Empate',draw],['2',match.away,loss]]},
    {key:'double',label:'Dupla possibilidade',options:[['1X','1X · Casa ou empate',win+draw],['X2','X2 · Empate ou fora',draw+loss],['12','12 · Casa ou fora',win+loss]]},
    ...overs.map((p,i)=>({key:'goals'+i,label:'Total de golos '+[1.5,2.5,3.5][i].toLocaleString('pt-PT'),options:[['over','Mais de '+[1.5,2.5,3.5][i].toLocaleString('pt-PT'),p],['under','Menos de '+[1.5,2.5,3.5][i].toLocaleString('pt-PT'),1-p]]})),
    {key:'btts',label:'Ambas marcam',options:[['yes','Sim',btts],['no','Não',1-btts]]},
    {key:'score',label:'Resultado exato',options:scores.slice(0,2).map(s=>[s.h+':'+s.a,s.h+' – '+s.a,s.p])},
    {key:'first',label:'Primeiro golo',options:[['home',match.home,fh],['away',match.away,fa],['none','Sem golos',noGoal]]}
  ].map(m=>({...m,options:m.options.map(([key,label,p])=>({key,label,p:clamp(p,0,1)})).sort((a,b)=>b.p-a.p)}));
  return {h,a,eh,ea,n:past.length,markets,top:scores[0],probs:[win,draw,loss],scores,alignedScore,bestOutcome,momentum,model:legacy?'poisson-v1':MODEL_VERSION};
}
export function correct(m,key,option){
  if(!isDone(m))return null;
  const r=result(m),total=m.hg+m.ag;
  if(key==='1X2')return option===r;
  if(key==='double')return option.includes(r);
  if(key.startsWith('goals'))return (total>[1.5,2.5,3.5][+key.at(-1)])===(option==='over');
  if(key==='btts')return (m.hg>0&&m.ag>0)===(option==='yes');
  if(key==='score')return option===m.hg+':'+m.ag;
  if(key==='first')return m.first?option===m.first:null;
  return null;
}
export function backtest(matches){
  const rows=[];for(const m of matches.filter(isDone).sort(byDate)){
    const p=predict(m,matches);if(!p)continue;
    for(const market of p.markets){const top=market.options[0],hit=correct(m,market.key,top.key);
      if(hit!==null)rows.push({match:m,key:market.key,market:market.label,p:top.p,pick:top.label,hit,choice:top.key});
    }
  }return rows;
}
// Chronological model comparison, kept apart from actually stored predictions.
export function scoreBenchmark(matches,{legacy=false}={}){
 let n=0,hits=0,top2=0,top3=0,outcomeHits=0,marketHits=0,marketN=0,logLoss=0;
 for(const m of matches.filter(isDone)){
   const p=predict(m,matches,{legacy});if(!p)continue;
   n++;
   const rank=p.scores.findIndex(s=>s.h===m.hg&&s.a===m.ag);
   hits+=Number(rank===0);top2+=Number(rank>=0&&rank<2);top3+=Number(rank>=0&&rank<3);
   logLoss-=Math.log(Math.max(1e-15,p.scores[rank]?.p??0));
   outcomeHits+=Number(correct(m,'1X2',p.markets[0].options[0].key));
   for(const market of p.markets){const hit=correct(m,market.key,market.options[0].key);if(hit!==null){marketN++;marketHits+=Number(hit)}}
 }
 return {n,hits,top2,top3,outcomeHits,marketHits,marketN,logLoss:n?logLoss/n:null};
}
export function metrics(rows){const n=rows.length,hits=rows.filter(r=>r.hit).length;return {n,hits,rate:n?hits/n:null,brier:n?rows.reduce((s,r)=>s+(r.p-(r.hit?1:0))**2,0)/n:null,average:n?avg(rows,r=>r.p):null}}
// The snapshot is captured from the data loaded immediately before the final
// result is registered (not proof of pre-kickoff publication). The optional
// exactScores extension keeps version 1 snapshots backward-compatible. Keep
// the original 3 stored candidates as compatibility data; the displayed and
// evaluated Top 2 uses only their first two, including for past snapshots.
const SNAPSHOT_CHOICES={ '1X2':['1','X','2'],double:['1X','X2','12'],goals0:['over','under'],goals1:['over','under'],goals2:['over','under'],btts:['yes','no'],score:null,first:['home','away','none'] };
export function capturePrediction(match,all,capturedAt=new Date().toISOString()){
 const p=predict(match,all);if(!p)return null;
 const score=s=>({choice:s.h+':'+s.a,p:s.p});
 return {version:1,model:MODEL_VERSION,capturedAt,matchDate:match.date,picks:p.markets.map(m=>({market:m.key,choice:m.options[0].key,p:m.options[0].p})),exactScores:{top3:p.scores.slice(0,3).map(score),aligned:score(p.alignedScore)}};

}
export function attachPrediction(previous,update,all,capturedAt){
 if(!isDone(update))return previous.predictionSnapshot?{...update,predictionSnapshot:null}:update;
 if(isDone(previous))return update; // correction: preserve the recorded forecast, never fabricate one for historical results
 const snapshot=capturePrediction(update,all,capturedAt);
 return snapshot?{...update,predictionSnapshot:snapshot}:update;
}
export function validPredictionSnapshot(s){
 if(!s||s.version!==1||typeof s.capturedAt!=='string'||!Number.isFinite(Date.parse(s.capturedAt))||typeof s.matchDate!=='string'||!/^202[67]-\d\d-\d\d$/.test(s.matchDate)||!Number.isFinite(Date.parse(s.matchDate))||!Array.isArray(s.picks)||s.picks.length!==Object.keys(SNAPSHOT_CHOICES).length)return false;
 const seen=new Set();
 const picksValid=s.picks.every(p=>{
   if(!p||!Object.hasOwn(SNAPSHOT_CHOICES,p.market)||seen.has(p.market)||typeof p.choice!=='string'||!Number.isFinite(p.p)||p.p<0||p.p>1)return false;
   seen.add(p.market);const allowed=SNAPSHOT_CHOICES[p.market];
   return allowed?allowed.includes(p.choice):/^\d{1,2}:\d{1,2}$/.test(p.choice);
 });
 if(!picksValid)return false;
 // Old snapshots have no exact-score alternatives. Never fabricate them or
 // silently count their missing outcomes as losses.
 if(!Object.hasOwn(s,'exactScores'))return true;
 const extra=s.exactScores,validScore=x=>x&&typeof x.choice==='string'&&/^\d{1,2}:\d{1,2}$/.test(x.choice)&&Number.isFinite(x.p)&&x.p>=0&&x.p<=1;
 if(!extra||!Array.isArray(extra.top3)||extra.top3.length!==3||!extra.top3.every(validScore)||!validScore(extra.aligned))return false;
 const top=extra.top3,aligned=extra.aligned,main=s.picks.find(p=>p.market==='score'),outcome=s.picks.find(p=>p.market==='1X2').choice;
 const same=(a,b)=>a.choice===b.choice&&Math.abs(a.p-b.p)<1e-12;
 const scoreOutcome=x=>{const [h,a]=x.choice.split(':').map(Number);return h>a?'1':h<a?'2':'X'};
 if(new Set(top.map(x=>x.choice)).size!==3||!same(top[0],main)||top.some((x,i)=>i>0&&x.p>top[i-1].p+1e-12)||top.reduce((n,x)=>n+x.p,0)>1+1e-12)return false;
 if(scoreOutcome(aligned)!==outcome||aligned.p>main.p+1e-12)return false;
 const bestAlignedInTop=top.find(x=>scoreOutcome(x)===outcome);
 return bestAlignedInTop?same(bestAlignedInTop,aligned):aligned.p<=top[2].p+1e-12;
}
// Three independent exact-score indicators. Each is one observation per game;
// unavailable alternatives are null, not an incorrect prediction.
export function evaluateExactScores(match,snapshot){
 if(!isDone(match)||!validPredictionSnapshot(snapshot))return {principal:null,top2:null,top3:null,aligned:null};
 const evaluate=choices=>({choices,hit:choices.some(x=>correct(match,'score',x.choice)),p:choices.reduce((n,x)=>n+x.p,0)});
 const principal=evaluate([snapshot.picks.find(p=>p.market==='score')]);
 const extra=snapshot.exactScores;
 return {principal,top2:extra?evaluate(extra.top3.slice(0,2)):null,top3:extra?evaluate(extra.top3):null,aligned:extra?evaluate([extra.aligned]):null};
}
export function evaluatePrediction(match,all){
 if(!isDone(match))return {mode:'unavailable',rows:[]};
 const saved=validPredictionSnapshot(match.predictionSnapshot);
 const snapshot=saved?match.predictionSnapshot:capturePrediction(match,all);
 if(!snapshot)return {mode:'unavailable',rows:[]};
 return {mode:saved?'saved':'retrospective',snapshot,rows:snapshot.picks.map(p=>({...p,hit:correct(match,p.market,p.choice)}))};
}

export function validateData(data,base){
  const count=base.length,league=count===306?'pt':'en';
  if(![306,380].includes(count)||data?.season!=='2026/2027'||(data.league??'en')!==league||!Array.isArray(data.matches)||data.matches.length!==count)throw Error('A base tem de conter os '+count+' jogos do campeonato selecionado, época 2026/2027.');
  const original=new Map(base.map(x=>[x.id,x])),seen=new Set();
  for(const m of data.matches){const o=original.get(m.id);if(!o||seen.has(m.id)||m.home!==o.home||m.away!==o.away||m.round!==o.round)throw Error('Calendário inválido ou com jogos duplicados.');
    seen.add(m.id);if(!/^202[67]-\d\d-\d\d$/.test(m.date)||Number.isNaN(Date.parse(m.date))||new Date(m.date).toISOString().slice(0,10)!==m.date||!(m.time===null&&!isDone(m)||/^([01]\d|2[0-3]):[0-5]\d$/.test(m.time)))throw Error('Data ou hora inválida.');
    if(m.predictionSnapshot!=null&&(!isDone(m)||!validPredictionSnapshot(m.predictionSnapshot)))throw Error('Prognóstico guardado inválido.');
    if(m.hg===null&&m.ag===null){if(m.first!==null)throw Error('Primeiro golo sem resultado.');continue}
    if(!isDone(m)||m.hg<0||m.ag<0||m.hg>99||m.ag>99)throw Error('Resultado inválido.');
    if(![null,'home','away','none'].includes(m.first)||(m.first==='home'&&!m.hg)||(m.first==='away'&&!m.ag)||(m.first==='none'&&m.hg+m.ag>0))throw Error('Primeiro golo incompatível com o resultado.');
  }
  return true;
}
