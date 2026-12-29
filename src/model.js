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
export function predict(match,all){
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
  const h=clamp(lh*Math.sqrt(hAtt*aDef)*adjustment,.15,4.5);
  const a=clamp(la*Math.sqrt(aAtt*hDef)/adjustment,.15,4.5);
  const hp=poisson(h),ap=poisson(a),scores=[];let win=0,draw=0,loss=0,btts=0,overs=[0,0,0];
  for(let i=0;i<hp.length;i++)for(let j=0;j<ap.length;j++){
    const p=hp[i]*ap[j];scores.push({h:i,a:j,p});if(i>j)win+=p;else if(i===j)draw+=p;else loss+=p;
    if(i>0&&j>0)btts+=p;[1.5,2.5,3.5].forEach((l,k)=>{if(i+j>l)overs[k]+=p});
  }
  scores.sort((a,b)=>b.p-a.p);
  const noGoal=Math.exp(-h-a),fh=(1-noGoal)*h/(h+a),fa=(1-noGoal)*a/(h+a);
  const markets=[
    {key:'1X2',label:'Resultado final',options:[['1',match.home,win],['X','Empate',draw],['2',match.away,loss]]},
    {key:'double',label:'Dupla possibilidade',options:[['1X','1X · Casa ou empate',win+draw],['X2','X2 · Empate ou fora',draw+loss],['12','12 · Casa ou fora',win+loss]]},
    ...overs.map((p,i)=>({key:'goals'+i,label:'Total de golos '+[1.5,2.5,3.5][i].toLocaleString('pt-PT'),options:[['over','Mais de '+[1.5,2.5,3.5][i].toLocaleString('pt-PT'),p],['under','Menos de '+[1.5,2.5,3.5][i].toLocaleString('pt-PT'),1-p]]})),
    {key:'btts',label:'Ambas marcam',options:[['yes','Sim',btts],['no','Não',1-btts]]},
    {key:'score',label:'Resultado exato',options:scores.slice(0,5).map(s=>[s.h+':'+s.a,s.h+' – '+s.a,s.p])},
    {key:'first',label:'Primeiro golo',options:[['home',match.home,fh],['away',match.away,fa],['none','Sem golos',noGoal]]}
  ].map(m=>({...m,options:m.options.map(([key,label,p])=>({key,label,p:clamp(p,0,1)})).sort((a,b)=>b.p-a.p)}));
  return {h,a,eh,ea,n:past.length,markets,top:scores[0],probs:[win,draw,loss]};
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
export function metrics(rows){const n=rows.length,hits=rows.filter(r=>r.hit).length;return {n,hits,rate:n?hits/n:null,brier:n?rows.reduce((s,r)=>s+(r.p-(r.hit?1:0))**2,0)/n:null,average:n?avg(rows,r=>r.p):null}}
// The snapshot contains only the top pick of each market from the data loaded
// immediately before the final result is registered (not a proof of pre-kickoff publication).
const SNAPSHOT_CHOICES={ '1X2':['1','X','2'],double:['1X','X2','12'],goals0:['over','under'],goals1:['over','under'],goals2:['over','under'],btts:['yes','no'],score:null,first:['home','away','none'] };
export function capturePrediction(match,all,capturedAt=new Date().toISOString()){
 const p=predict(match,all);if(!p)return null;
 return {version:1,capturedAt,matchDate:match.date,picks:p.markets.map(m=>({market:m.key,choice:m.options[0].key,p:m.options[0].p}))};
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
 return s.picks.every(p=>{
   if(!p||!Object.hasOwn(SNAPSHOT_CHOICES,p.market)||seen.has(p.market)||typeof p.choice!=='string'||!Number.isFinite(p.p)||p.p<0||p.p>1)return false;
   seen.add(p.market);const allowed=SNAPSHOT_CHOICES[p.market];
   return allowed?allowed.includes(p.choice):/^\d{1,2}:\d{1,2}$/.test(p.choice);
 });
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
