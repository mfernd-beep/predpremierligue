import {isDone,byDate,teamsOf,result,pct,dec,form,standings,elo,predict,correct,backtest,metrics,validateData,attachPrediction,evaluatePrediction,validPredictionSnapshot,scoreBenchmark,evaluateExactScores,PREVIOUS_MODEL_VERSION,modelLabel} from './model.js';
const $=s=>document.querySelector(s), root=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
import {githubConfig,readSeason,writeSeason,mergeMatch} from './github.js';
let connection=null,busy=false,savedConnection=null,restoreError='';
const storageKey='football-predictor:github:v1:'+new URL('../',import.meta.url).pathname;
// Opt-in only. This is browser storage, not a secure credential vault.
function readSavedConnection(){
  try{
    const raw=globalThis.localStorage?.getItem(storageKey);
    if(!raw)return null;
    const c=JSON.parse(raw);
    return githubConfig(c.owner,c.repo,c.token);
  }catch{return null}
}
function saveConnection(c){
  try{
    if(!globalThis.localStorage)return false;
    globalThis.localStorage.setItem(storageKey,JSON.stringify({owner:c.owner,repo:c.repo,token:c.token}));
    savedConnection=c;return true;
  }catch{return false}
}
function forgetConnection(){
  try{globalThis.localStorage?.removeItem(storageKey);savedConnection=null;restoreError='';return true}
  catch{return false}
}
async function restoreConnection(button){
  if(!savedConnection||busy)return;
  safeAction(button,true);
  try{
    const c=savedConnection,r=await loadRemote(c);
    connection=c;restoreError='';replaceData(r.data);s.round=nextRound();
  }catch(err){
    connection=null;restoreError=err.message;
  }finally{safeAction(button,false);render()}
}

const leagues={
 en:{name:'Premier League',file:'data/season.json',rounds:38,total:380,teams:20,backup:'premier-league'},
 pt:{name:'Liga Portugal Betclic',file:'data/liga-portugal.json',rounds:34,total:306,teams:18,backup:'liga-portugal'}
};
let leagueId='en';
const league=()=>leagues[leagueId];
const leagueConnection=(c,id=leagueId)=>({...c,file:leagues[id].file});
const matchTime=m=>m.time??'Horário por definir';
const matchDate=m=>fmtDate(m.date)+(m.time===null?' (referência)':'');
async function loadPublished(id){
 const r=await fetch(new URL('../'+leagues[id].file,import.meta.url),{cache:'no-store'});
 if(!r.ok)throw Error('Base do campeonato indisponível.');
 const d=await r.json();validateData(d,d.matches);
 if(d.matches.length!==leagues[id].total)throw Error('Base do campeonato incorreta.');
 return d;
}
async function switchLeague(id){
 if(busy||id===leagueId||!Object.hasOwn(leagues,id))return;
 busy=true;closeModal();
 const picker=$('#league-select');if(picker)picker.disabled=true;
 try{
   const nextBase=await loadPublished(id);
   const remote=connection?await readSeason(leagueConnection(connection,id)):null;
   if(remote)validateData(remote.data,nextBase.matches);
   leagueId=id;base=nextBase;data=remote?{...base,matches:remote.data.matches}:structuredClone(base);
   refresh();s={...s,round:nextRound(),team:'all',status:s.page==='admin'?'future':'all',market:'all',min:0,query:'',historyLimit:30};
   render();
 }catch(err){toast(err.message);if(picker)picker.value=leagueId}
 finally{busy=false;if(picker)picker.disabled=false}
}

const safeLink=s=>{try{const u=new URL(s);return u.protocol==='https:'?esc(u.href):'#'}catch{return '#'}};
const hostedOwner=location.hostname.endsWith('.github.io')?location.hostname.slice(0,-10):'';
const hostedRepo=hostedOwner?location.pathname.split('/').filter(Boolean)[0]||'':'';
const fmtDate=d=>new Date(d+'T12:00:00').toLocaleDateString('pt-PT',{day:'2-digit',month:'short'});
const shortNames={'AFC Bournemouth':'Bournemouth','Brighton & Hove Albion':'Brighton','Manchester United':'Man. United','Manchester City':'Man. City','Nottingham Forest':'Nott. Forest','Tottenham Hotspur':'Tottenham','Newcastle United':'Newcastle','Leeds United':'Leeds','Coventry City':'Coventry','Hull City':'Hull','Ipswich Town':'Ipswich'};
const sn=t=>shortNames[t]||t;
const teamColors={'Arsenal':['ARS','#ab2434'],'AFC Bournemouth':['BOU','#a03034'],'Aston Villa':['AVL','#7b254a'],'Brentford':['BRE','#b5363c'],'Brighton & Hove Albion':['BHA','#2462a9'],'Chelsea':['CHE','#2451a6'],'Coventry City':['COV','#4d97b9'],'Crystal Palace':['CRY','#3f539c'],'Everton':['EVE','#2459a9'],'Fulham':['FUL','#535f62'],'Hull City':['HUL','#9b6b28'],'Ipswich Town':['IPS','#305caf'],'Leeds United':['LEE','#737e47'],'Liverpool':['LIV','#ad293a'],'Manchester City':['MCI','#4586a5'],'Manchester United':['MUN','#9b3030'],'Newcastle United':['NEW','#4a5053'],'Nottingham Forest':['NFO','#992b34'],'Sunderland':['SUN','#a43b40'],'Tottenham Hotspur':['TOT','#455276']};
Object.assign(teamColors,{'SL Benfica':['SLB','#bd2238'],'FC Porto':['FCP','#2456ae'],'Sporting CP':['SCP','#237c4b'],'SC Braga':['SCB','#af2539'],'Vitória SC':['VSC','#41494c'],'FC Arouca':['FCA','#9b7a16'],'FC Famalicão':['FCF','#23538d'],'Gil Vicente FC':['GVFC','#b52f38'],'Moreirense FC':['MFC','#35734e'],'Rio Ave FC':['RAFC','#327a54'],'Estoril Praia':['EPF','#9b7a16'],'Casa Pia AC':['CPAC','#485055'],'Santa Clara':['CDSC','#9b343b'],'CD Nacional':['CDN','#4c5055'],'Marítimo':['CSM','#2e7053'],'Académico':['AVFC','#454c52'],'FC Alverca':['ALV','#3061a1'],'Estrela Amadora':['CFEA','#a3324a']});
const crest=t=>'<span class="crest" style="background:'+ (teamColors[t]?.[1]||'#405252')+'">'+esc(teamColors[t]?.[0]||t.slice(0,3).toUpperCase())+'</span>';
const navs=[['dashboard','▦','Visão geral'],['predictions','◉','Prognósticos'],['table','≡','Classificação'],['admin','✎','Backoffice'],['settings','⚙','Dados e modelo']];
const marketNames={'1X2':'Resultado final (1X2)',double:'Dupla possibilidade',goals0:'Golos 1,5',goals1:'Golos 2,5',goals2:'Golos 3,5',btts:'Ambas marcam',score:'Resultado exato',first:'Primeiro golo'};
let base,data, matches=[],table=[],history=[],forecasts=new Map(), s={page:'dashboard',round:18,team:'all',status:'all',market:'all',min:0,query:'',mode:'chronological',historyLimit:30};
let modal=null;
function refresh(){
  matches=data.matches.sort(byDate);table=standings(matches);history=backtest(matches);
  forecasts=new Map(matches.filter(m=>!isDone(m)).map(m=>[m.id,predict(m,matches)]));
}
function connectionPanel(){
  if(connection)return '<section class="panel" style="margin-bottom:18px"><div class="sectiontitle"><div><h2>Ligação ao GitHub</h2><p class="muted" style="margin:5px 0">Ligado a <b>'+esc(connection.owner+'/'+connection.repo)+'</b> · branch main</p>'+(savedConnection?'<p class="green" style="font-size:12px;margin:6px 0">✓ Token memorizado neste dispositivo</p>':'<p class="muted" style="font-size:12px;margin:6px 0">Ligação apenas nesta sessão</p>')+'</div><span class="pill live">Ligado</span></div><div class="actions" style="justify-content:flex-start"><button data-act="sync">Atualizar dados do GitHub</button><button data-act="disconnect" class="quiet">'+(savedConnection?'Desligar e esquecer token':'Desligar')+'</button></div><p class="footer">Cada resultado é gravado no ficheiro '+esc(league().file)+' do repositório, e o GitHub Actions publica a nova versão. A publicação pode demorar alguns minutos.</p></section>';
  return '<section class="panel" style="margin-bottom:18px"><div class="sectiontitle"><div><h2>Ligação ao GitHub</h2><p class="muted" style="margin:5px 0">Liga o teu repositório para editar resultados de '+esc(league().name)+'.</p></div><span class="pill pending">Desligado</span></div>'+(savedConnection?'<div class="notice" style="margin-bottom:14px">Existe uma ligação memorizada neste dispositivo.'+(restoreError?' '+esc(restoreError):'')+'<div class="actions" style="justify-content:flex-start;margin-top:10px"><button data-act="retry-connection">Voltar a ligar</button><button data-act="disconnect" class="quiet">Esquecer token</button></div></div>':'')+'<form id="connectform" class="editform" autocomplete="off"><div class="formfields"><label>Utilizador GitHub<input name="owner" required placeholder="O teu utilizador" value="'+esc(savedConnection?.owner||hostedOwner)+'"></label><label>Repositório<input name="repo" required placeholder="premier-league-predictor" value="'+esc(savedConnection?.repo||hostedRepo||'premier-league-predictor')+'"></label></div><label class="fieldlabel">Personal Access Token<input name="token" type="password" autocomplete="off" required placeholder="github_pat_…" style="display:block;width:100%;margin-top:6px"></label><label style="display:flex;align-items:center;gap:10px;margin-top:10px;cursor:pointer"><input type="checkbox" name="remember" value="yes" '+(savedConnection?'checked':'')+' style="width:18px;height:18px;flex-shrink:0;accent-color:var(--mint)"> Memorizar token neste dispositivo</label><div class="actions" style="justify-content:flex-start"><button class="primary" type="submit">Ligar ao GitHub</button></div></form><p class="footer">Sem memorizar, o token fica apenas nesta sessão. Se ativares a opção, fica guardado no armazenamento local do navegador, sem encriptação, e será reutilizado automaticamente. Usa apenas num dispositivo pessoal, com um token fine-grained limitado a este repositório (Contents: Read and write). Nunca é gravado no JSON ou no GitHub.</p></section>';
}
async function loadRemote(c){
 const record=await readSeason(leagueConnection(c));validateData(record.data,base.matches);
 return record;
}
function mergeResult(remote,previous,update){
 const existing=remote.matches.find(m=>m.id===previous.id);
 if(JSON.stringify(existing?.predictionSnapshot??null)!==JSON.stringify(previous.predictionSnapshot??null))throw Error('O prognóstico guardado foi alterado entretanto. Atualiza os dados do GitHub e confirma novamente.');
 return mergeMatch(remote,previous,update);
}
function replaceData(remote){data={...base,matches:remote.matches};refresh()}
function safeAction(button,on){busy=on;if(button){button.disabled=on;if(on){button.dataset.originalLabel=button.textContent;button.textContent='A processar…'}else if(button.dataset.originalLabel){button.textContent=button.dataset.originalLabel}}}
function toast(msg){document.querySelector('.toast')?.remove();const el=document.createElement('div');el.className='toast';el.setAttribute('role','status');el.textContent=msg;document.body.appendChild(el);setTimeout(()=>el.remove(),4000)}
function nextRound(){return matches.find(m=>!isDone(m))?.round??league().rounds}
function head(title,subtitle,action=''){return '<header class="pagehead"><div><div class="eyebrow">'+esc(league().name)+' · 2026/27</div><h1>'+title+'</h1><p>'+subtitle+'</p></div>'+action+'</header>'}
function stats(items){return '<div class="stats">'+items.map((x,i)=>'<div class="stat '+(i===0?'accent':'')+'"><label>'+x[0]+'</label><strong>'+x[1]+'</strong><small>'+x[2]+'</small></div>').join('')+'</div>'}
function formTags(x){return '<div class="tagform">'+x.map(f=>'<span class="'+f.r+'" title="'+esc(f.match.home+' '+f.match.hg+'–'+f.match.ag+' '+f.match.away)+'">'+f.r+'</span>').join('')+'</div>'}
function roundOptions(all=false){return (all?'<option value="all" '+(s.round==='all'?'selected':'')+'>Todas as jornadas</option>':'')+Array.from({length:league().rounds},(_,i)=>'<option value="'+(i+1)+'" '+(s.round===i+1?'selected':'')+'>Jornada '+(i+1)+'</option>').join('')}
function roundControl(all=false){return '<div class="roundnav"><button data-act="prev" class="quiet" aria-label="Jornada anterior">‹</button><select aria-label="Jornada" data-filter="round">'+roundOptions(all)+'</select><button data-act="next" class="quiet" aria-label="Jornada seguinte">›</button></div>'}
function teamSelect(){return '<select data-filter="team" aria-label="Equipa"><option value="all">Todas as equipas</option>'+teamsOf(matches).map(t=>'<option '+(s.team===t?'selected':'')+' value="'+esc(t)+'">'+esc(t)+'</option>').join('')+'</select>'}
function statusSelect(){return '<select data-filter="status" aria-label="Estado">'+[['all','Todos os estados'],['future','Por realizar'],['done','Concluídos']].map(([k,v])=>'<option value="'+k+'" '+(s.status===k?'selected':'')+'>'+v+'</option>').join('')+'</select>'}
function marketSelect(){return '<select data-filter="market" aria-label="Mercado"><option value="all">Todos os mercados</option>'+Object.entries(marketNames).map(([k,v])=>'<option '+(s.market===k?'selected':'')+' value="'+k+'">'+v+'</option>').join('')+'</select>'}
function filterMatches(list){return list.filter(m=>(s.round==='all'||m.round===s.round)&&(s.team==='all'||[m.home,m.away].includes(s.team))&&(s.status==='all'||(s.status==='done')===isDone(m))&&(!s.query||(m.home+' '+m.away).toLowerCase().includes(s.query.toLowerCase())))}
function probBar(p){return '<div class="probbar"><div style="width:'+Math.round(p*100)+'%"></div></div>'}
function outcomeLabel(m,market,choice){
 if(market==='1X2')return choice==='1'?m.home:choice==='2'?m.away:'Empate';
 if(market==='double')return ({'1X':'1X · Casa ou empate','X2':'X2 · Empate ou fora','12':'12 · Casa ou fora'})[choice]??choice;
 if(market.startsWith('goals'))return (choice==='over'?'Mais de ':'Menos de ')+['1,5','2,5','3,5'][+market.at(-1)];
 if(market==='btts')return choice==='yes'?'Sim':'Não';
 if(market==='score')return choice.replace(':',' – ');
 return choice==='home'?m.home:choice==='away'?m.away:choice==='none'?'Sem golos':'Desconhecido';
}
function realOutcome(m,market){
 if(market==='1X2'||market==='double')return outcomeLabel(m,'1X2',result(m));
 if(market.startsWith('goals'))return outcomeLabel(m,market,m.hg+m.ag>[1.5,2.5,3.5][+market.at(-1)]?'over':'under');
 if(market==='btts')return outcomeLabel(m,market,m.hg>0&&m.ag>0?'yes':'no');
 if(market==='score')return m.hg+' – '+m.ag;
 return outcomeLabel(m,'first',m.first);
}
function tally(rows){const hits=rows.filter(r=>r.hit===true).length,misses=rows.filter(r=>r.hit===false).length,unknown=rows.filter(r=>r.hit===null).length,n=hits+misses;return {hits,misses,unknown,n,rate:n?hits/n:null}}
// Saved predictions and retroactively reconstructed forecasts are separate.
const exactMethods=[['principal','Resultado principal'],['top2','Entre os 2 previstos'],['aligned','Alinhado com 1X2']];
function exactResultEntry(m,e=null){
 if(!isDone(m))return null;
 const mode=e?.mode??(validPredictionSnapshot(m.predictionSnapshot)?'saved':'unavailable');
 const snapshot=e?.snapshot??(mode==='saved'?m.predictionSnapshot:null);
 const scores=evaluateExactScores(m,snapshot);
 return {m,mode,scores};
}
function exactHasHit(entry){return exactMethods.some(([k])=>entry.scores[k]?.hit===true)}
function exactResultRows(entries,withReportButton=false){
 return '<div class="exact-results-list">'+entries.map(({m,mode,scores})=>{
   const recorded=mode==='saved',hit=recorded&&exactHasHit({scores});
   const cell=([key,label])=>{
      const x=scores[key],status=!x?'— Não guardado':(x.hit?'✓ Certo':'✕ Errado')+(mode==='retrospective'?' · retrospetivo':'');
      return '<div class="exact-method-cell" data-exact-method="'+key+'" data-exact-hit="'+(x?String(x.hit):'unavailable')+'"><small>'+label+'</small>'+
      (x?'<div class="exact-method-picks">'+x.choices.map(p=>'<div class="'+(correct(m,'score',p.choice)&&recorded?'exact-choice-hit':'')+'"><strong>'+esc(outcomeLabel(m,'score',p.choice))+'</strong><span>'+pct(p.p)+'</span></div>').join('')+'</div>':'<div class="exact-method-picks muted">—</div>')+
      '<b class="'+(x&&recorded?(x.hit?'green':'red'):'muted')+'">'+status+'</b></div>';
   };
   return '<div class="exact-result-row exact-method-row '+(hit?'exact-result-hit':'')+'" data-exact-mode="'+mode+'"><div class="exact-game-header"><div class="exact-result-game"><strong>'+esc(m.home)+' – '+esc(m.away)+'</strong><small>Jornada '+m.round+' · '+fmtDate(m.date)+(mode==='retrospective'?' · análise retrospetiva':mode==='unavailable'?' · sem prognóstico':'')+'</small></div><div class="exact-game-final"><small>Final</small><strong>'+m.hg+' – '+m.ag+'</strong></div>'+(withReportButton?'<button class="mini quiet" data-act="report" data-id="'+esc(m.id)+'">Ver acertos</button>':'')+'</div><div class="exact-method-grid">'+exactMethods.map(cell).join('')+'</div></div>';
 }).join('')+'</div>';
}
function exactResultStats(entries){
 const recorded=entries.filter(x=>x.mode==='saved');
 return '<div class="exact-result-stats">'+exactMethods.map(([key,label])=>{
   const evaluated=recorded.filter(x=>x.scores[key]!==null),hits=evaluated.filter(x=>x.scores[key].hit).length,n=evaluated.length;
   return '<div data-exact-stat="'+key+'" data-hits="'+hits+'" data-n="'+n+'"><small>'+label+'</small><strong class="'+(n?'green':'muted')+'">'+(n?pct(hits/n):'—')+'</strong><small>Taxa de acerto · <b>'+hits+' / '+n+'</b> certos'+(n?' · '+(n-hits)+' errados':'')+'</small></div>';
 }).join('')+'</div>';
}
function exactResultsDashboard(){
 const entries=matches.filter(m=>isDone(m)&&validPredictionSnapshot(m.predictionSnapshot)).slice().sort((a,b)=>byDate(b,a)).map(m=>exactResultEntry(m));
 const hits=entries.filter(exactHasHit),misses=entries.filter(x=>!exactHasHit(x)),old=entries.filter(x=>!x.scores.top2).length;
 return '<section class="panel exact-results-panel" aria-label="Resultados exatos certos"><div class="sectiontitle"><div><h2>Resultados exatos certos</h2><p class="muted momentum-caption">Três indicadores independentes, comparados com os resultados finais.</p></div></div>'+exactResultStats(entries)+
 (hits.length?exactResultRows(hits.slice(0,5),true)+(hits.length>5?'<details class="exact-result-details"><summary>Ver mais '+(hits.length-5)+' jogos com acertos</summary>'+exactResultRows(hits.slice(5),true)+'</details>':''):'<p class="exact-result-empty muted">'+(entries.length?'Ainda não há resultados exatos acertados.':'Assim que registares resultados com prognóstico guardado, os acertos aparecem aqui.')+'</p>')+
 (misses.length?'<details class="exact-result-details"><summary>Ver jogos sem resultados exatos certos ('+misses.length+')</summary>'+exactResultRows(misses,true)+'</details>':'')+
 '<p class="muted momentum-caption">Só contam prognósticos guardados antes de aplicar o resultado. Cada método tem a sua própria amostra.'+(old?' '+old+' jogo(s) com registo antigo: só o resultado principal está disponível.':'')+' Os três indicadores podem acertar no mesmo jogo.</p></section>';
}
function exactResultsReport(evaluated){
 const entries=evaluated.map(({m,e})=>exactResultEntry(m,e)).filter(Boolean);
 return '<section class="momentum-panel exact-results-panel exact-results-report"><div class="sectiontitle"><h2>Resultado exato · comparação</h2></div>'+exactResultStats(entries)+exactResultRows(entries)+
 '<p class="muted momentum-caption">Cada método é avaliado uma vez por jogo. Alternativas não guardadas e análises retrospetivas ficam fora da respetiva taxa. Acertar um dos dois resultados conta como um acerto no Top 2.</p></section>';
}
function reportCard(m,e,open=false){
 const t=tally(e.rows);
 return '<details class="panel" style="margin-top:12px;padding:14px" '+(open?'open':'')+'><summary style="cursor:pointer"><strong>'+esc(m.home)+' '+m.hg+' – '+m.ag+' '+esc(m.away)+'</strong><span style="display:block;margin:6px 0 0;font-size:13px" class="muted">'+(t.n?'<b class="green">'+t.hits+' / '+t.n+' certos · '+pct(t.rate)+'</b> · '+t.misses+' errados'+(t.unknown?' · '+t.unknown+' não avaliado(s)':''):'Dados insuficientes para avaliar')+'</span></summary>'+
  '<p class="muted" style="font-size:12px;margin:12px 0">'+(e.mode==='saved'?'Prognóstico guardado no momento do registo, antes de aplicar o resultado. · '+modelLabel(e.snapshot.model) :e.mode==='retrospective'?'Análise retrospetiva: não existia um prognóstico guardado para este jogo.':'Amostra insuficiente na data do jogo.')+'</p>'+
  (e.rows.length?'<div class="tablewrap"><table class="smalltable"><thead><tr><th>Mercado / prognóstico</th><th>Real</th><th>Acerto</th></tr></thead><tbody>'+e.rows.map(r=>'<tr><td><strong>'+esc(marketNames[r.market])+'</strong><div class="muted" style="font-size:12px;margin-top:3px">'+esc(outcomeLabel(m,r.market,r.choice))+' · '+pct(r.p)+'</div></td><td>'+esc(realOutcome(m,r.market))+'</td><td><span class="'+(r.hit===true?'green':r.hit===false?'red':'muted')+'" style="white-space:nowrap;font-weight:650">'+(r.hit===true?'✓ Certo':r.hit===false?'✕ Errado':'— N/A')+'</span></td></tr>').join('')+'</tbody></table></div>':'')+
  '</details>';
}
function showReport(ids,afterSave=false){const completed=ids.filter(id=>matches.some(m=>m.id===id&&isDone(m)));if(!completed.length)return;modal={type:'report',ids:completed,afterSave};}
function reportBody(){
 const games=modal.ids.map(id=>matches.find(m=>m.id===id&&isDone(m))).filter(Boolean),evaluated=games.map(m=>({m,e:evaluatePrediction(m,matches)}));
 const t=tally(evaluated.flatMap(x=>x.e.rows)),saved=evaluated.filter(x=>x.e.mode==='saved').length,retro=evaluated.filter(x=>x.e.mode==='retrospective').length,noModel=evaluated.length-saved-retro;
 return '<div class="modalheader"><div><div class="eyebrow">'+esc(league().name)+'</div><h2>'+ (modal.afterSave?'Resultados guardados · acertos':'Acertos dos prognósticos')+'</h2><p class="muted">'+games.length+' '+(games.length===1?'jogo concluído':'jogos concluídos')+'</p></div><button class="quiet" data-act="close">Fechar</button></div>'+
 '<div class="modalstats"><div class="stat"><label>Acerto</label><strong class="green">'+(t.rate===null?'—':pct(t.rate))+'</strong></div><div class="stat"><label>Certos</label><strong class="green">'+t.hits+'</strong></div><div class="stat"><label>Errados</label><strong class="red">'+t.misses+'</strong></div></div>'+
 '<p class="muted" style="font-size:13px">'+t.n+' mercados avaliados'+(t.unknown?' · '+t.unknown+' não avaliados (primeiro golo desconhecido)':'')+'. '+(saved?saved+' jogo(s) com prognóstico guardado. ':'')+(retro?retro+' jogo(s) com análise retrospetiva. ':'')+(noModel?noModel+' sem amostra suficiente. ':'')+'Uma seleção por mercado; o primeiro golo desconhecido não conta como erro.</p>'+
 exactResultsReport(evaluated)+
 evaluated.map(({m,e})=>reportCard(m,e,evaluated.length<=3)).join('')+
 '<div class="actions" style="margin-top:16px"><button class="primary" data-act="close">Concluir</button></div>';
}
function savedAccuracyPanel(){
 const saved=matches.filter(m=>isDone(m)&&validPredictionSnapshot(m.predictionSnapshot));const t=tally(saved.flatMap(m=>evaluatePrediction(m,matches).rows));
 return '<section class="panel" style="margin:0 0 18px"><div class="sectiontitle"><div><h2>Acertos dos prognósticos guardados</h2><p class="muted" style="margin:5px 0;font-size:13px">'+(saved.length?saved.length+' jogos · '+t.hits+' certos / '+t.n+' mercados avaliados'+(t.unknown?' · '+t.unknown+' não avaliados':''):'Os próximos resultados registados passam a guardar o prognóstico para comparar com o resultado real.')+'</p></div><strong class="green" style="font-size:24px">'+(t.rate===null?'—':pct(t.rate))+'</strong></div><button class="mini quiet" data-act="finished-games">Ver jogos concluídos</button></section>';
}

function matchCard(m,admin=false){
  const done=isDone(m),p=done?null:forecasts.get(m.id),top=p?.markets[0].options[0];
  const t=done?tally(validPredictionSnapshot(m.predictionSnapshot)?evaluatePrediction(m,matches).rows:history.filter(x=>x.match.id===m.id)):null;
  const exact=done&&validPredictionSnapshot(m.predictionSnapshot)?exactResultEntry(m):null;
  return '<article class="matchcard"><div class="matchmeta"><span>J'+m.round+' · '+matchDate(m)+' · '+esc(matchTime(m))+'</span><span class="pill '+(done?'live':'pending')+'">'+(done?'Final':'Agendado')+'</span></div>'+
    '<div class="teamrow"><span class="teamlabel">'+crest(m.home)+esc(m.home)+'</span><b class="score '+(!done?'expected':'')+'">'+(done?m.hg:p?p.top.h:'–')+'</b></div>'+
    '<div class="teamrow"><span class="teamlabel">'+crest(m.away)+esc(m.away)+'</span><b class="score '+(!done?'expected':'')+'">'+(done?m.ag:p?p.top.a:'–')+'</b></div>'+
    (p?'<div class="probs">'+p.probs.map(v=>'<span style="width:'+v*100+'%"></span>').join('')+'</div><div class="probtext"><span>1 <b>'+pct(p.probs[0])+'</b></span><span>X <b>'+pct(p.probs[1])+'</b></span><span>2 <b>'+pct(p.probs[2])+'</b></span></div>':done?'<p class="muted" style="font-size:12px;margin:12px 0 0">Primeiro golo: '+esc(m.first==='home'?sn(m.home):m.first==='away'?sn(m.away):m.first==='none'?'Sem golos':'Desconhecido')+'</p>':'<p class="muted" style="font-size:12px">Dados insuficientes para previsão.</p>')+
    (exact?'<div class="exact-match-methods">'+exactMethods.map(([k,label])=>{const x=exact.scores[k];return '<div class="exact-match-badge"><span>'+label+'</span><b class="'+(x?(x.hit?'green':'red'):'muted')+'">'+(x?(x.hit?'✓ Certo':'✕ Errado'):'—')+'</b></div>'}).join('')+'</div>':'')+
    '<div class="footmatch" style="flex-wrap:wrap"><span>'+(p?'Previsão: <b class="green">'+esc(top.label==='Empate'?'X':top.key)+' · '+pct(top.p)+'</b>':done?(t.n?'Acertos: <b class="green">'+t.hits+'/'+t.n+'</b> · '+pct(t.rate):'Resultado registado'):'')+'</span>'+(done&&admin?'<button class="mini quiet" data-act="report" data-id="'+m.id+'">Ver acertos</button>':'')+'<button class="mini" data-act="'+(admin?'edit':done?'report':'detail')+'" data-id="'+m.id+'">'+(admin?(done?'Editar resultado':'Inserir resultado'):(done?'Ver acertos':'Analisar jogo'))+'</button></div></article>'
}
function rankItems(list){let options=[];for(const m of list){const p=forecasts.get(m.id);if(!p)continue;for(const market of p.markets){if(s.market!=='all'&&market.key!==s.market)continue;const o=market.options[0];if(o.p*100>=s.min)options.push({m,market,o});}}
return options.sort((a,b)=>b.o.p-a.o.p)}
function rankRow(x){const{m,market,o}=x;return '<div class="rankitem"><div class="row"><strong>'+esc(o.label)+'</strong><b class="green">'+pct(o.p)+'</b></div><p>'+esc(sn(m.home)+' – '+sn(m.away))+' · '+esc(market.label)+'</p>'+probBar(o.p)+'<div class="row" style="margin-top:7px"><span class="muted" style="font-size:12px">Odd justa '+dec(1/o.p)+'</span><button class="mini quiet" data-act="detail" data-id="'+m.id+'">Ver</button></div></div>'}
function tableView(full=true){return '<div class="tablewrap"><table class="smalltable"><thead><tr><th>#</th><th>Equipa</th><th class="num">J</th>'+(full?'<th class="num">V</th><th class="num">E</th><th class="num">D</th><th class="num">GM</th><th class="num">GS</th>':'')+'<th class="num">DG</th><th class="num">Pts</th>'+(full?'<th>Forma</th>':'')+'</tr></thead><tbody>'+table.slice(0,full?league().teams:5).map((t,i)=>'<tr><td class="'+(i<4?'green':'muted')+'">'+(i+1)+'</td><td><span class="teamlabel">'+crest(t.team)+esc(full?t.team:sn(t.team))+'</span></td><td class="num">'+t.p+'</td>'+(full?['w','d','l','gf','ga'].map(k=>'<td class="num">'+t[k]+'</td>').join(''):'')+'<td class="num">'+(t.gd>0?'+':'')+t.gd+'</td><td class="num"><b>'+t.pts+'</b></td>'+(full?'<td>'+formTags(t.form)+'</td>':'')+'</tr>').join('')+'</tbody></table></div>'}
function renderDashboard(){const done=matches.filter(isDone).length, upcoming=matches.filter(m=>m.round===nextRound()&&!isDone(m)),m=metrics(history.filter(x=>x.key==='1X2'));const total=metrics(history);
  return head('Visão geral','Os teus dados, previsões e resultados da época em curso.','<button class="primary" data-page="admin">Registar resultados</button>')+
  stats([['Jogos concluídos',done+' / '+league().total,Math.round(done/league().total*100)+'% da época'],['Por realizar',league().total-done,'Jornada '+nextRound()+' a seguir'],['Acerto 1X2',m.rate===null?'—':pct(m.rate),m.hits+' / '+m.n+' · retrospetivo'],['Acerto global',total.rate===null?'—':pct(total.rate),total.n+' mercados · retrospetivo']])+savedAccuracyPanel()+exactResultsDashboard()+
  '<div class="layout2"><section><div class="sectiontitle"><div><h2>Próximos jogos</h2><small>Jornada '+nextRound()+' · '+upcoming.length+' jogos</small></div><button class="quiet mini" data-act="allgames">Ver todos os jogos</button></div><div class="matchgrid">'+(upcoming.length?upcoming.slice(0,6).map(x=>matchCard(x)).join(''):'<div class="empty">Época concluída.</div>')+'</div></section><aside><section class="panel"><div class="sectiontitle"><h2>Maiores probabilidades</h2></div>'+rankItems(upcoming).slice(0,5).map(rankRow).join('')+'<button class="quiet" style="width:100%;margin-top:12px" data-page="predictions">Ver prognósticos</button></section><section class="panel" style="margin-top:16px"><div class="sectiontitle"><h2>Classificação</h2></div>'+tableView(false)+'<button class="mini quiet" style="width:100%;margin-top:12px" data-page="table">Ver tabela completa</button></section></aside></div>';
}
// Drafts are separate by league and remain in memory until a confirmed commit.
const batchDrafts={en:new Map(),pt:new Map()};
let batchMode=false;
const batch=()=>batchDrafts[leagueId];
const batchFields=['hg','ag','first','date','time'];
function batchValues(m){return {hg:m.hg===null?'':String(m.hg),ag:m.ag===null?'':String(m.ag),first:m.first??'',date:m.date,time:m.time??''}}
function rememberBatchInput(el){
 const {matchId:id,batchField:key}=el.dataset;
 if(!batchFields.includes(key)||!id)return;
 const m=matches.find(x=>x.id===id);if(!m)return;
 const entry=batch().get(id)??{previous:{...m},values:batchValues(m)};
 entry.values[key]=el.value;
 const original=batchValues(entry.previous);
 if(batchFields.every(k=>entry.values[k]===original[k]))batch().delete(id);else batch().set(id,entry);
 updateBatchUi();
}
function updateBatchUi(){
 const count=batch().size;
 const shown=new Set(filterMatches(matches).map(m=>m.id));
 const hidden=[...batch().keys()].filter(id=>!shown.has(id)).length;
 document.querySelectorAll('[data-batch-count]').forEach(el=>{el.textContent=count+' '+(count===1?'jogo com alterações':'jogos com alterações')+(hidden?' · '+hidden+' fora dos filtros':'')});
 document.querySelectorAll('[data-act="batch-save"]').forEach(el=>{el.disabled=busy||!connection||count===0;el.textContent='Guardar '+(count||'')+' '+(count===1?'jogo':'jogos')});
 document.querySelectorAll('[data-batch-card]').forEach(el=>{const dirty=batch().has(el.dataset.batchCard);el.style.borderColor=dirty?'var(--mint2)':'';const mark=el.querySelector('[data-batch-mark]');if(mark)mark.textContent=dirty?'Por guardar':''});
}
function batchCard(m){
 const entry=batch().get(m.id),v=entry?.values??batchValues(m);
 const attr=k=>' data-match-id="'+esc(m.id)+'" data-batch-field="'+k+'"';
 const score=(k,team)=>'<div class="editrow"><label for="batch-'+k+'-'+esc(m.id)+'" class="teamlabel">'+crest(team)+esc(team)+'</label><input id="batch-'+k+'-'+esc(m.id)+'" type="number" min="0" max="99" step="1" inputmode="numeric" placeholder="–" value="'+esc(v[k])+'"'+attr(k)+'></div>';
 return '<article class="matchcard" data-batch-card="'+esc(m.id)+'" style="'+(entry?'border-color:var(--mint2)':'')+'"><div class="matchmeta"><span>J'+m.round+' · '+matchDate(m)+' · '+esc(matchTime(m))+'</span><span class="green" data-batch-mark>'+ (entry?'Por guardar':'')+'</span></div>'+
 score('hg',m.home)+score('ag',m.away)+
 '<label class="fieldlabel" style="display:block;margin-top:12px;font-size:12px">Primeiro golo (opcional)<select style="display:block;width:100%;margin-top:5px"'+attr('first')+'>'+[['','Desconhecido'],['home',m.home],['away',m.away],['none','Sem golos']].map(([k,label])=>'<option value="'+k+'" '+(v.first===k?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'+
 '<details style="margin-top:12px" '+(!m.time?'open':'')+'><summary class="muted" style="font-size:12px;cursor:pointer">'+(!m.time?'Confirmar data e hora':'Editar data e hora')+'</summary><div class="formfields" style="margin-top:8px"><label>Data<input style="width:100%" type="date" value="'+esc(v.date)+'"'+attr('date')+'></label><label>Hora<input style="width:100%" type="time" value="'+esc(v.time)+'"'+attr('time')+'></label></div></details>'+
 '<div class="actions" style="margin-top:8px">'+(isDone(m)?'<button class="mini quiet" data-act="report" data-id="'+esc(m.id)+'">Ver acertos</button>':'')+'<button class="mini quiet" data-act="batch-reset" data-id="'+esc(m.id)+'">Limpar alterações</button></div></article>'
}
function batchBar(){
 const n=batch().size;
 const visible=new Set(filterMatches(matches).map(m=>m.id)),hidden=[...batch().keys()].filter(id=>!visible.has(id)).length;
 return '<section class="panel" style="margin:12px 0;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px"><div><strong data-batch-count>'+n+' '+(n===1?'jogo com alterações':'jogos com alterações')+(hidden?' · '+hidden+' fora dos filtros':'')+'</strong><p class="muted" style="font-size:12px;margin:5px 0 0">Todas as alterações deste campeonato serão guardadas num único commit.</p></div><div class="actions" style="flex-wrap:wrap;margin:0"><button data-act="batch-reset-all" class="quiet mini">Limpar rascunhos</button><button data-act="batch-save" class="primary" '+(!n||!connection?'disabled':'')+'>Guardar '+(n||'')+' '+(n===1?'jogo':'jogos')+'</button></div></section>'
}
function batchUpdate(entry){
 const m=entry.previous,v=entry.values,label=m.home+' – '+m.away;
 let hg=null,ag=null,first=v.first||null;
 if(v.hg===''&&v.ag===''){
   if(isDone(m))throw Error(label+': para apagar um resultado usa a edição individual.');
   if(first!==null)throw Error(label+': primeiro golo sem resultado.');
 }else{
   if(!/^\d{1,2}$/.test(v.hg)||!/^\d{1,2}$/.test(v.ag))throw Error(label+': indica os dois golos (0 a 99).');
   hg=Number(v.hg);ag=Number(v.ag);
   if(hg===0&&ag===0)first='none';else if(hg===0)first='away';else if(ag===0)first='home';
   else if(first==='none')throw Error(label+': seleciona a equipa que marcou primeiro ou Desconhecido.');
   if(!v.time)throw Error(label+': confirma a data e hora reais do jogo.');
 }
 return {...m,date:v.date,time:v.time||null,hg,ag,first,source:'Registo manual em lote',...(leagueId==='pt'?{scheduleStatus:hg!==null?'played':v.time?'scheduled':'provisional'}:{})};
}
async function saveBatch(button){
 if(!connection||!batch().size||busy)return;
 const drafts=batch(),entries=[...drafts.values()];
 let updates;
 try{
   updates=entries.map(e=>({previous:e.previous,update:attachPrediction(e.previous,batchUpdate(e),matches)}));
   // Validate against the currently displayed data before any network request.
   let local=data;
   for(const e of updates)local=mergeResult(local,e.previous,e.update);
   validateData(local,base.matches);
 }catch(err){toast(err.message);return}
 const visible=new Set(filterMatches(matches).map(m=>m.id));
 if(updates.some(e=>!visible.has(e.update.id))&&!confirm('Guardar '+updates.length+' jogos, incluindo alterações fora dos filtros atuais?'))return;
 safeAction(button,true);
 document.querySelectorAll('[data-batch-field], [data-act="batch-save"]').forEach(el=>el.disabled=true);
 try{
   const remote=await loadRemote(connection);let next=remote.data;
   for(const e of updates){
     try{next=mergeResult(next,e.previous,e.update)}
     catch(err){throw Error(e.previous.home+' – '+e.previous.away+': '+err.message+' Limpa as alterações desse jogo e volta a introduzi-las.')}
   }
   validateData(next,base.matches);
   await writeSeason(leagueConnection(connection),next,remote.sha,'Atualizar '+updates.length+' jogos · '+league().name);
   drafts.clear();replaceData(next);showReport(updates.map(e=>e.update.id),true);toast(updates.length+' jogo(s) guardado(s) num único commit. Publicação pendente.');
 }catch(err){toast(err.message)}
 finally{safeAction(button,false);render()}
}

function renderCalendar(admin=false){
 const list=filterMatches(matches),editing=admin&&connection&&batchMode;
 const actions=admin?'<div class="actions" style="flex-wrap:wrap;margin:0"><button data-act="batch-mode" class="'+(editing?'quiet':'primary')+'">'+(editing?'Edição individual':'Registar vários resultados')+'</button><button data-act="export" class="quiet">Exportar backup</button></div>':'';
 return head(admin?'Backoffice':'Calendário',admin?(editing?'Preenche os golos dos jogos que pretendes atualizar. Os jogos que não alterares mantêm-se.':'Insere o resultado final e, se souberes, a equipa que marcou primeiro.'):'Todos os '+league().total+' jogos de '+league().name+' — '+league().rounds+' jornadas.',actions)+
  (admin?connectionPanel():'')+
  '<div class="filters">'+roundControl(true)+teamSelect()+statusSelect()+'<input class="search" data-filter="query" placeholder="Pesquisar equipa…" value="'+esc(s.query)+'" aria-label="Pesquisar equipa"></div><div class="sectiontitle"><h2>'+list.length+' jogos</h2><small>'+list.filter(isDone).length+' concluídos</small></div>'+
  (editing?batchBar():admin&&batch().size?'<div class="notice">'+batch().size+' rascunho(s) por guardar. <button class="mini" data-act="batch-mode">Continuar edição em lote</button></div>':'')+
  '<div class="matchgrid">'+(list.length?list.map(m=>editing?batchCard(m):matchCard(m,admin)).join(''):'<div class="empty">Nenhum jogo corresponde aos filtros.</div>')+'</div>'+
  (editing&&list.length?batchBar():'')
}
function renderPred(){const list=filterMatches(matches.filter(m=>!isDone(m))),rank=rankItems(list);return head('Prognósticos','Probabilidades do modelo e odds justas teóricas — não são odds de mercado.')+
  '<div class="filters">'+roundControl(true)+teamSelect()+marketSelect()+'<div class="filter"><label>Probabilidade mínima</label><select data-filter="min">'+[0,50,60,70,80,90].map(v=>'<option value="'+v+'" '+(v===s.min?'selected':'')+'>'+v+'%</option>').join('')+'</select></div></div><div class="layout2"><section><div class="sectiontitle"><h2>Ranking de previsões</h2><small>'+rank.length+' seleções</small></div><div class="panel">'+(rank.length?rank.map(rankRow).join(''):'<div class="empty">Sem previsões disponíveis para os filtros atuais.</div>')+'</div></section><aside class="panel"><div class="sectiontitle"><h2>Como interpretar</h2></div><p class="muted">Cada linha apresenta a opção mais provável do respetivo mercado. As probabilidades de mercados diferentes não são mutuamente exclusivas.</p><p class="muted">Odd justa = 1 ÷ probabilidade. É apenas uma medida teórica do modelo.</p><p class="muted">Maior probabilidade estimada não equivale a maior taxa de acerto comprovada.</p></aside></div>'}
function renderTable(){return head('Classificação','Tabela calculada a partir dos resultados introduzidos.')+'<section class="panel">'+tableView()+'</section><p class="footer">Desempate por pontos, diferença de golos e golos marcados; em igualdade total é utilizada ordem alfabética, não todos os critérios oficiais de desempate.</p>'}
function renderTeams(){const ratings=elo(matches);const tt=table.filter(t=>s.team==='all'||s.team===t.team);return head('Equipas','Forma recente, médias de golos e rating Elo.')+'<div class="filters">'+teamSelect()+'</div><div class="teamcards">'+tt.map(t=>{const f=form(t.team,matches,1000),home=f.filter(x=>x.match.home===t.team),away=f.filter(x=>x.match.away===t.team),a=(g,fn)=>g.length?(g.reduce((n,x)=>n+fn(x),0)/g.length).toLocaleString('pt-PT',{maximumFractionDigits:2}):'—';return '<article class="panel teamcard"><div class="teamlabel">'+crest(t.team)+'<h3>'+esc(t.team)+'</h3></div><div class="teamnumbers"><div>Posição<b>'+ (table.indexOf(t)+1)+'</b></div><div>Pontos<b>'+t.pts+'</b></div><div>Elo<b>'+Math.round(ratings[t.team]??1500)+'</b></div></div>'+formTags(t.form)+'<div class="teamnumbers"><div>GM/jogo<b>'+a(f,x=>x.g)+'</b></div><div>GS/jogo<b>'+a(f,x=>x.a)+'</b></div><div>Vitórias<b>'+(t.p?pct(t.w/t.p):'—')+'</b></div></div><div class="teamnumbers"><div>Casa GM<b>'+a(home,x=>x.g)+'</b></div><div>Fora GM<b>'+a(away,x=>x.g)+'</b></div><div>+2,5 golos<b>'+ (f.length?pct(f.filter(x=>x.g+x.a>2.5).length/f.length):'—')+'</b></div></div><button class="mini quiet" data-act="teamcal" data-team="'+esc(t.team)+'">Ver jogos</button></article>'}).join('')+'</div>'}
function renderHistory(){const r=history.filter(x=>(s.market==='all'||x.key===s.market)&&(s.team==='all'||[x.match.home,x.match.away].includes(s.team))&&x.p*100>=s.min),m=metrics(r);return head('Histórico de acertos','Teste retrospetivo cronológico do modelo, utilizando apenas resultados anteriores à data de cada jogo.')+
  '<div class="notice">As previsões históricas são reconstruídas sem informação do próprio dia ou de datas posteriores. Não são prognósticos que tenham sido publicados antes dos jogos; as primeiras jornadas com amostra insuficiente são excluídas.</div>'+
  '<div class="filters">'+marketSelect()+teamSelect()+'<select data-filter="min" aria-label="Probabilidade mínima">'+[0,50,60,70,80,90].map(v=>'<option value="'+v+'" '+(s.min===v?'selected':'')+'>Prob. ≥ '+v+'%</option>').join('')+'</select></div>'+
  stats([['Taxa de acerto',m.rate===null?'—':pct(m.rate),m.hits+' previsões certas'],['Previsões avaliadas',m.n,'Uma seleção por mercado/jogo'],['Probabilidade média',m.average===null?'—':pct(m.average),'Estimativa do modelo'],['Brier binário',m.brier===null?'—':dec(m.brier),'Menor é melhor']])+
  '<section class="panel"><div class="sectiontitle"><h2>Desempenho por mercado</h2></div><div class="metricrow header"><span>Mercado</span><span>Certas</span><span>Testadas</span><span>Acerto</span></div>'+Object.entries(marketNames).filter(([k])=>s.market==='all'||k===s.market).map(([k,label])=>{let a=metrics(r.filter(x=>x.key===k));return '<div class="metricrow"><strong>'+label+'</strong><span>'+a.hits+'</span><span>'+a.n+'</span><span class="green">'+(a.rate===null?'—':pct(a.rate))+'</span>'+probBar(a.rate??0).replace('class="probbar"','class="probbar"')+'</div>'}).join('')+'</section>'+
  '<section class="panel" style="margin-top:18px"><div class="sectiontitle"><h2>Últimas previsões avaliadas</h2><small>'+Math.min(s.historyLimit,r.length)+' de '+r.length+'</small></div><div class="tablewrap"><table class="smalltable"><thead><tr><th>Jogo</th><th>Real</th><th>Mercado / previsão</th><th class="num">Prob.</th><th>Acerto</th></tr></thead><tbody>'+r.slice().reverse().slice(0,s.historyLimit).map(x=>'<tr><td>'+esc(sn(x.match.home)+' – '+sn(x.match.away))+'<br><small class="muted">'+fmtDate(x.match.date)+'</small></td><td>'+x.match.hg+'–'+x.match.ag+'</td><td>'+esc(x.market)+'<br><small class="muted">'+esc(x.pick)+'</small></td><td class="num">'+pct(x.p)+'</td><td class="'+(x.hit?'green':'red')+'">'+(x.hit?'Certo':'Erro')+'</td></tr>').join('')+'</tbody></table></div>'+(r.length>s.historyLimit?'<button class="quiet" data-act="more" style="margin-top:14px">Mostrar mais</button>':'')+'</section>'}
function renderSettings(){return head('Dados e modelo','Base de dados GitHub, backups e metodologia de previsão.')+
  '<div class="layout2"><section class="panel"><h2>Dados da época</h2><p class="muted">Calendário oficial: '+league().total+' jogos, '+league().teams+' equipas e '+league().rounds+' jornadas. Cópia inicial em 28/12/2026. Horários futuros podem mudar; datas de referência não são horários confirmados.</p><p class="muted">Os resultados são guardados no GitHub quando estás ligado no Backoffice. A versão publicada é atualizada pelo GitHub Actions. Exporta regularmente uma cópia JSON.</p><div class="actions" style="justify-content:start"><button data-act="export" class="primary">Exportar JSON</button><button data-act="import">Importar backup</button><button data-page="admin" class="quiet">Ligar ao GitHub</button></div><input hidden type="file" id="importfile" accept=".json,application/json"><hr style="border:0;border-top:1px solid var(--line);margin:24px 0"><h2>Fontes</h2><div class="source-list"><a target="_blank" rel="noopener" href="'+safeLink(base.sources?.calendar)+'">Calendário oficial · '+esc(league().name)+'</a><a target="_blank" rel="noopener" href="'+safeLink(base.sources?.results)+'">Open Matchday · resultados</a>'+[['fixtures','Datas e horários'],['goals','Eventos de golo'],['reschedule','Reagendamento'],['resultConfirmation','Confirmação de resultado']].filter(([k])=>base.sources?.[k]).map(([k,label])=>'<a target="_blank" rel="noopener" href="'+safeLink(base.sources[k])+'">'+label+'</a>').join('')+'</div><p class="footer">Emparelhamentos conferidos no calendário oficial. Resultados provenientes do dataset indicado, com confirmações pontuais; não constituem auditoria individual. Na liga portuguesa, o primeiro golo é inferido apenas quando o resultado final ou ao intervalo permite identificá-lo; nos restantes fica desconhecido.</p></section>'+
  '<section class="panel"><h2>Modelo estatístico</h2><p class="muted">Modelo V3: preserva pelo menos 90% da distribuição do V2 (Poisson + Elo + Índice de Desempenho) e acrescenta até 10% de calibração pelas frequências reais de padrões de resultado, equipas que não marcam e totais de golos. A calibração combina 70% do histórico da liga com 15% dos últimos jogos de cada equipa e dá maior peso aos jogos no local correspondente. O H2H da própria época contribui com, no máximo, 1% da previsão total. O peso da correção reduz-se se a amostra for pequena.</p><p class="muted">O índice V2 mantém forma (30%), ataque (20%), defesa (20%), casa/fora (20%) e Elo (10%), com médias suavizadas. A base estatística (reduzida, razoável ou ampla) descreve a quantidade de jogos disponíveis, não é uma garantia de acerto. Não usa xG, lesões, odds ou outras épocas. São necessárias pelo menos três partidas anteriores por equipa e 20 jogos anteriores na liga.</p><p class="muted">Primeiro golo: aproximação das duas componentes de Poisson e da distribuição calibrada por resultado, proporcional aos golos de cada equipa. O resultado exato mostra as duas combinações mais prováveis. O resultado alinhado com o desfecho 1X2 é um indicador separado. A avaliação Top 2 utiliza apenas as duas primeiras previsões dos registos guardados; os registos sem alternativas contam apenas para o resultado principal. Odds justas calculadas por 1/p.</p><p class="muted">Validação cronológica por dia, sem resultados do próprio dia; pesos heurísticos explorados na amostra inicial da época. O desempenho retrospetivo não é uma validação independente. Prognósticos são estimativas, não garantias.</p></section></div>'+modelBenchmarkPanel()}
function render(){const p=s.page;const content=p==='dashboard'?renderDashboard():p==='predictions'?renderPred():p==='table'?renderTable():p==='admin'?renderCalendar(true):renderSettings();
  root.innerHTML='<div class="layout"><aside class="sidebar"><div class="brand"><div class="brandmark">FP</div><div><strong>Football Predictor</strong><small>Football analytics</small></div></div><div class="league-picker"><label for="league-select">Campeonato</label><select id="league-select" aria-label="Campeonato">'+Object.entries(leagues).map(([k,v])=>'<option value="'+k+'" '+(k===leagueId?'selected':'')+'>'+esc(v.name)+'</option>').join('')+'</select></div><nav aria-label="Navegação">'+navs.map(([k,i,l])=>'<button class="navlink '+(k===p?'active':'')+'" data-page="'+k+'"><span class="navicon" aria-hidden="true">'+i+'</span>'+l+'</button>').join('')+'</nav><div class="sidefoot"><strong>Época 2026/27</strong><br>Dados no GitHub · Resultados manuais<br>Modelo V3 · Poisson + Elo</div></aside><main class="main"><div class="topbar"><span class="crumb">Football Predictor / '+navs.find(x=>x[0]===p)[2]+'</span><span class="seasonpill"><span class="dot"></span> Época 2026/2027</span></div>'+content+'<footer class="footer">Dados da época 2026/27 · Probabilidades estimadas, não garantias · Atualização manual</footer></main></div>';
  if(modal)renderModal();
}
const indexNumber=n=>n.toLocaleString('pt-PT',{maximumFractionDigits:1,minimumFractionDigits:1});
function momentumComparison(m,p){
 if(!p.momentum)return '';
 const {home,away}=p.momentum;
 const formLine=x=>'<div class="tagform" aria-label="Últimos jogos">'+x.last.map(r=>'<span class="'+r+'">'+r+'</span>').join('')+'</div>';
 const points=(team,x,venue)=>'<div class="momentum-team"><div class="teamlabel">'+crest(team)+'<strong>'+esc(team)+'</strong></div><div class="momentum-index"><strong>'+indexNumber(x.index)+'</strong><span> / 100</span></div>'+probBar(x.index/100)+formLine(x)+'<div class="momentum-caption">Elo '+Math.round(x.rating)+' · '+x.recent.games+' jogos analisados</div><div class="momentum-summary"><div><small>V / E / D</small><b>'+x.recent.w+' / '+x.recent.d+' / '+x.recent.l+'</b></div><div><small>GM / GS</small><b>'+x.recent.gf+' / '+x.recent.ga+'</b></div></div><p class="momentum-caption">'+venue+' · '+x.venue.games+' jogos: '+x.venue.w+' V · '+x.venue.d+' E · '+x.venue.l+' D</p></div>';
 const rows=[['form','Forma recente',30],['attack','Ataque',20],['defence','Defesa',20],['venue','Casa / fora',20],['elo','Elo',10]];
 return '<section class="momentum-panel"><div class="sectiontitle"><div><h2>Índice de Desempenho</h2><p class="muted momentum-caption">Até 15 jogos da época, com maior peso nos mais recentes. Índice próprio, não é uma probabilidade de vitória.</p></div></div><div class="momentum-teams">'+points(m.home,home,'Em casa')+points(m.away,away,'Fora')+'</div><details class="momentum-breakdown"><summary>Ver fatores do índice</summary>'+rows.map(([k,label,weight])=>'<div class="momentum-factor"><div><span>'+indexNumber(home.components[k])+'</span>'+probBar(home.components[k]/100)+'</div><div class="momentum-factor-label">'+label+'<small>'+weight+'%</small></div><div><span>'+indexNumber(away.components[k])+'</span>'+probBar(away.components[k]/100)+'</div></div>').join('')+'</details></section>';
}
function matchVerdict(m,p){
 if(!p.context)return '';
 const ctx=p.context;
 const keys=[['1X2','Resultado final'],['double','Dupla possibilidade'],['btts','Ambas marcam'],['goals1','Total de golos 2,5']];
 const picks=keys.map(([key,label])=>{const pick=p.markets.find(x=>x.key===key).options[0];
   return '<div class="verdict-item"><div><small>'+label+'</small><strong>'+esc(outcomeLabel(m,key,pick.key))+'</strong></div><b class="green">'+pct(pick.p)+'</b>'+probBar(pick.p)+'</div>';
 });
 return '<section class="momentum-panel verdict-panel"><div class="sectiontitle"><div><h2>Veredito do prognóstico</h2><p class="muted momentum-caption">As opções mais prováveis em cada mercado, de acordo com o Modelo V3.</p></div><span class="pill live">V3</span></div><div class="verdict-grid">'+picks.join('')+'</div><div class="verdict-coverage"><div><small>Base estatística</small><strong>'+esc(ctx.coverage)+'</strong></div><p class="muted">'+ctx.home.games+' jogos de '+esc(sn(m.home))+' · '+ctx.away.games+' jogos de '+esc(sn(m.away))+' · '+ctx.leagueGames+' na liga antes da partida. Não é uma probabilidade de acerto.</p></div></section>';
}
function contextComparison(m,p){
 if(!p.context)return '';
 const c=p.context;
 const value=(n,total)=>total?pct(n/total)+' ('+n+'/'+total+')':'—';
 const lines=[
  ['Marcou pelo menos um golo',value(c.home.scored,c.home.games),value(c.away.scored,c.away.games)],
  ['Sem sofrer golos',value(c.home.clean,c.home.games),value(c.away.clean,c.away.games)],
  ['Ambas marcaram',value(c.home.btts,c.home.games),value(c.away.btts,c.away.games)],
  ['Mais de 2,5 golos',value(c.home.over25,c.home.games),value(c.away.over25,c.away.games)],
  ['Variação de golos por jogo (DP)',dec(c.home.totalSD),dec(c.away.totalSD)],
  ['Jogos no local relevante',String(c.home.venueGames),String(c.away.venueGames)]
 ];
 return '<section class="momentum-panel context-panel"><div class="sectiontitle"><div><h2>Tendências e regularidade</h2><p class="muted momentum-caption">Frequências observadas nos últimos '+Math.max(c.home.games,c.away.games)+' jogos por equipa, não probabilidades futuras.</p></div></div><div class="context-grid"><div class="muted">Indicador</div><strong>'+esc(sn(m.home))+'</strong><strong>'+esc(sn(m.away))+'</strong>'+lines.map(([label,h,a])=>'<div class="context-label">'+label+'</div><div class="context-value">'+h+'</div><div class="context-value">'+a+'</div>').join('')+'</div><p class="muted momentum-caption">DP = desvio-padrão do total de golos. Quanto menor, mais regulares foram os totais observados; não mede a qualidade da equipa.</p>'+
 '<div class="context-h2h"><div class="sectiontitle"><h2>Confrontos diretos (H2H)</h2><small>'+c.h2h.length+' '+(c.h2h.length===1?'jogo':'jogos')+'</small></div>'+
 (c.h2h.length?c.h2h.slice().reverse().map(x=>'<div class="context-h2h-row"><div><small>'+fmtDate(x.date)+'</small><strong>'+esc(sn(x.home))+' – '+esc(sn(x.away))+'</strong></div><b>'+x.hg+' – '+x.ag+'</b></div>').join(''):'<p class="muted momentum-caption">Ainda não se defrontaram nesta época antes deste jogo. O H2H não influencia o prognóstico.</p>')+
 '<p class="muted momentum-caption">Peso da calibração V3: '+pct(c.weight)+' · peso adicional H2H na previsão total: '+pct(c.weight*c.h2hWeight)+'.</p></div></section>';
}

function exactScorePanel(m,p){
 const top=p.scores.slice(0,2),alt=p.alignedScore,altRank=top.findIndex(x=>alt&&x.h===alt.h&&x.a===alt.a);
 const choice=p.bestOutcome==='1'?'Vitória '+m.home:p.bestOutcome==='2'?'Vitória '+m.away:'Empate';
 return '<section class="momentum-panel"><div class="sectiontitle"><div><h2>Resultados exatos mais prováveis</h2><p class="muted momentum-caption">As duas combinações com maior probabilidade individual.</p></div></div><div class="score-rank">'+top.map((x,i)=>'<div class="score-pick'+(i===0?' score-pick-first':'')+'"><span class="muted">'+(i===0?'Mais provável':'Alternativa')+'</span><strong>'+x.h+' – '+x.a+'</strong><b class="green">'+pct(x.p)+'</b><small>Odd justa '+dec(1/x.p)+'</small>'+(i===altRank?'<small class="score-aligned-label">Alinhado com 1X2</small>':'')+'</div>').join('')+'</div>'+
 '<p class="muted momentum-caption">Probabilidade de acertar um dos dois: <strong class="green">'+pct(top.reduce((n,x)=>n+x.p,0))+'</strong>.</p>'+
 (altRank>=0?'<p class="muted momentum-caption">Alternativa alinhada com 1X2: já incluída no Top 2 ('+esc(choice)+').</p>':alt?'<details class="score-aligned-detail"><summary>Alternativa alinhada com 1X2 · fora do Top 2</summary><div class="score-aligned"><div><strong>'+esc(choice)+'</strong><p class="muted momentum-caption">Melhor resultado dentro deste desfecho; indicador separado.</p></div><div><strong>'+alt.h+' – '+alt.a+'</strong><span class="green">'+pct(alt.p)+'</span></div></div></details>':'')+
 '<p class="muted momentum-caption">O resultado principal, o Top 2 e o resultado alinhado com 1X2 são avaliados separadamente.</p></section>';
}
function modelBenchmarkPanel(){
 const one=scoreBenchmark(matches,{version:PREVIOUS_MODEL_VERSION}),two=scoreBenchmark(matches);
 const rate=(hits,n)=>n?pct(hits/n):'—';
 const rows=[['Resultado exato',rate(one.hits,one.n),rate(two.hits,two.n)],['Entre os 2 primeiros',rate(one.top2,one.n),rate(two.top2,two.n)],['Alinhado com 1X2',rate(one.alignedHits,one.n),rate(two.alignedHits,two.n)],['Acerto 1X2',rate(one.outcomeHits,one.n),rate(two.outcomeHits,two.n)],['Acerto global',rate(one.marketHits,one.marketN),rate(two.marketHits,two.marketN)],['Perda logarítmica',one.n?one.logLoss.toFixed(3).replace('.',','):'—',two.n?two.logLoss.toFixed(3).replace('.',','):'—']];
 return '<section class="panel" style="margin-top:16px"><div class="sectiontitle"><h2>Comparação retrospetiva dos modelos</h2><small>'+two.n+' jogos avaliáveis</small></div><div class="tablewrap"><table class="smalltable"><thead><tr><th>Métrica</th><th>V2</th><th>V3</th></tr></thead><tbody>'+rows.map(([label,b,c])=>'<tr><td>'+label+'</td><td>'+b+'</td><td><b>'+c+'</b></td></tr>').join('')+'</tbody></table></div><p class="muted momentum-caption">Menor perda logarítmica é melhor; mede a probabilidade atribuída ao resultado real. Comparação na época selecionada, não é uma validação independente nem uma garantia de melhoria futura.</p></section>';
}

function renderModal(){const m=matches.find(x=>x.id===modal.id);if(!m&&modal.type!=='report')return;const done=m&&isDone(m);let body='';
 if(modal.type==='report'){body=reportBody()}else if(modal.type==='edit'){
  body='<div class="modalheader"><div><div class="eyebrow">Jornada '+m.round+'</div><h2>Registar resultado</h2><p class="muted">'+esc(m.home)+' – '+esc(m.away)+'</p></div><button class="quiet" data-act="close">Fechar</button></div><form id="editform" class="editform"><div class="formfields"><label>Data<input name="date" type="date" value="'+m.date+'" required></label><label>Hora<input name="time" type="time" value="'+(m.time??'')+'"></label></div><div class="editrow"><label class="teamlabel" for="hg">'+crest(m.home)+esc(m.home)+'</label><input id="hg" type="number" min="0" max="99" name="hg" placeholder="–" value="'+(done?m.hg:'')+'"></div><div class="editrow"><label class="teamlabel" for="ag">'+crest(m.away)+esc(m.away)+'</label><input id="ag" type="number" min="0" max="99" name="ag" placeholder="–" value="'+(done?m.ag:'')+'"></div><label class="fieldlabel">Primeiro golo (opcional)<select name="first" style="display:block;width:100%;margin-top:6px">'+[[null,'Desconhecido'],['home',m.home],['away',m.away],['none','Sem golos']].map(([k,l])=>'<option value="'+(k??'')+'" '+(m.first===k?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label><p class="muted" style="font-size:13px">Deixa ambos os golos vazios para alterar apenas a data/hora de um jogo pendente. Confirma a data e hora reais antes de registar um resultado. Se preencheres um resultado, o modelo é atualizado automaticamente.</p><div class="actions"><button type="button" class="quiet" data-act="close">Cancelar</button><button type="submit" class="primary">Guardar</button></div></form>';
 }else{
   const p=done?predict(m,matches):forecasts.get(m.id);
   body='<div class="modalheader"><div><div class="eyebrow">Jornada '+m.round+' · '+matchDate(m)+' · '+esc(matchTime(m))+'</div><h2>'+esc(m.home)+' – '+esc(m.away)+'</h2><p class="muted">'+(done?'Resultado real '+m.hg+' – '+m.ag+' · análise retrospetiva':'Análise pré-jogo')+'</p></div><button class="quiet" data-act="close">Fechar</button></div>'+
   (p?'<div class="modalstats"><div class="stat"><label>Golos esperados · Casa</label><strong>'+dec(p.h)+'</strong></div><div class="stat"><label>Resultado mais provável</label><strong class="green">'+p.top.h+' – '+p.top.a+'</strong></div><div class="stat"><label>Golos esperados · Fora</label><strong>'+dec(p.a)+'</strong></div></div><div class="notice">Modelo V3 baseado em '+p.n+' jogos de dias anteriores. Odd justa = 1/p. '+(done?'Acertos relativos à validação retrospetiva.':'Estimativas sujeitas a incerteza.')+'</div>'+matchVerdict(m,p)+exactScorePanel(m,p)+momentumComparison(m,p)+contextComparison(m,p)+'<div class="detailsgrid">'+p.markets.filter(market=>market.key!=='score').map(market=>'<section class="marketbox"><h3>'+esc(market.label)+'</h3><div class="marketrow markethead"><span>Opção</span><b>Prob.</b><span>Odd justa</span></div>'+market.options.map(o=>'<div class="marketrow"><span>'+esc(o.label)+(done&&correct(m,market.key,o.key)===true?' <b class="green">✓</b>':'')+'</span><b class="green">'+pct(o.p)+'</b><span>'+dec(1/o.p)+'</span><div class="bar">'+probBar(o.p)+'</div></div>').join('')+'</section>').join('')+'</div>':'<div class="empty">Amostra insuficiente para calcular previsões fiáveis no início da época.</div>')+'<div class="actions" style="margin-top:18px"><button data-act="edit" data-id="'+m.id+'">Editar resultado / data</button></div>';
 }
 document.querySelector('.modalwrap')?.remove();const el=document.createElement('div');el.className='modalwrap';el.innerHTML='<section class="modal" role="dialog" aria-modal="true" aria-label="'+(modal.type==='edit'?'Editar jogo':'Análise do jogo')+'">'+body+'</section>';document.body.appendChild(el);el.querySelector?.('button')?.focus();
}
function closeModal(){modal=null;document.querySelector('.modalwrap')?.remove()}
function go(page){closeModal();s={...s,page,round:page==='admin'||page==='predictions'?nextRound():s.round,team:'all',status:'all',market:'all',min:0,query:'',historyLimit:30};if(page==='admin')s.status='future';render();window.scrollTo(0,0)}
function download(){const b=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=league().backup+'-2026-27-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),500)}
document.addEventListener('click',async e=>{if(busy)return;const b=e.target.closest('button');if(e.target.classList.contains('modalwrap')){closeModal();return}if(!b)return;if(b.dataset.page){go(b.dataset.page);return}const a=b.dataset.act;
  if(a==='edit'&&!connection){go('admin');toast('Liga-te primeiro ao GitHub para editar resultados.');return}
  if(a==='batch-mode'){
   if(!connection){toast('Liga-te primeiro ao GitHub para editar vários resultados.');return}
   batchMode=!batchMode;closeModal();render();return;
  }
  if(a==='batch-reset'){batch().delete(b.dataset.id);render();return}
  if(a==='batch-reset-all'){if(batch().size&&confirm('Limpar todas as alterações ainda não guardadas deste campeonato?')){batch().clear();render()}return}
  if(a==='batch-save'){await saveBatch(b);return}
  if(a==='report'){showReport([b.dataset.id]);if(modal)renderModal();return}
  if(a==='finished-games'){go('admin');s.round='all';s.status='done';render();return}
  if(a==='detail'||a==='edit'){modal={type:a,id:b.dataset.id};renderModal()}
  else if(a==='close')closeModal();
  else if(a==='prev'||a==='next'){s.round=Math.min(league().rounds,Math.max(1,(s.round==='all'?nextRound():s.round)+(a==='prev'?-1:1)));render()}
  else if(a==='allgames'){go('admin');s.round='all';s.status='all';render()}
  else if(a==='export')download();
  else if(a==='import'){if(!connection){go('admin');toast('Liga-te ao GitHub antes de importar um backup.')}else $('#importfile')?.click()}
  else if(a==='disconnect'){connection=null;const cleared=forgetConnection();render();toast(cleared?'Ligação encerrada. Token removido deste dispositivo.':'Ligação encerrada, mas não foi possível limpar o armazenamento local. Limpa os dados do site no navegador.')}
  else if(a==='retry-connection'){await restoreConnection(b);toast(connection?'Ligação recuperada.':restoreError||'Não foi possível recuperar a ligação.')}
  else if(a==='sync'){safeAction(b,true);try{const remote=await loadRemote(connection);replaceData(remote.data);render();toast('Dados atuais do GitHub carregados.')}catch(err){toast(err.message)}finally{safeAction(b,false)}}
  
  else if(a==='more'){s.historyLimit+=50;render()}
  else if(a==='teamcal'){go('admin');s.status='all';s.team=b.dataset.team;s.round='all';render()}
});
document.addEventListener('keydown',e=>{if(!busy&&e.key==='Escape')closeModal()});
document.addEventListener('change',async e=>{const el=e.target;if(el.dataset?.batchField){if(!busy)rememberBatchInput(el);return}if(el.id==='league-select'){if(busy){el.value=leagueId;return}await switchLeague(el.value);return}if(busy)return;if(el.dataset.filter){const k=el.dataset.filter;s[k]=k==='round'?(el.value==='all'?'all':+el.value):k==='min'?+el.value:el.value;render()}
  if(el.id==='importfile'&&el.files[0]&&connection&&!busy){
    busy=true;
    try{
      const d=JSON.parse(await el.files[0].text());validateData(d,base.matches);
      if(!confirm('Substituir TODOS os resultados de '+league().name+' pelo backup selecionado e publicar no GitHub?'))return;
      const remote=await loadRemote(connection);
      const current=new Map(data.matches.map(x=>[x.id,x]));
      const fields=['date','time','hg','ag','first'];
      if(remote.data.matches.some(x=>fields.some(k=>x[k]!==current.get(x.id)?.[k])||JSON.stringify(x.predictionSnapshot??null)!==JSON.stringify(current.get(x.id)?.predictionSnapshot??null)))throw Error('Existem alterações no GitHub. Atualiza os dados antes de importar.');
      const next={...remote.data,matches:d.matches.map(x=>({id:x.id,round:x.round,home:x.home,away:x.away,date:x.date,time:x.time,hg:x.hg,ag:x.ag,first:x.first,source:'Backup importado',...(x.scheduleStatus?{scheduleStatus:x.scheduleStatus}:{}),...(x.predictionSnapshot?{predictionSnapshot:x.predictionSnapshot}:{})}))};
      await writeSeason(leagueConnection(connection),next,remote.sha,'Importar backup de resultados');
      replaceData(next);render();toast('Backup guardado no GitHub. Publicação pendente.');
    }catch(err){toast(err.message)}finally{busy=false;el.value=''}
  }
});
document.addEventListener('input',e=>{if(!busy&&e.target.dataset?.batchField){rememberBatchInput(e.target);return}if(!busy&&e.target.dataset.filter==='query'){s.query=e.target.value;const pos=e.target.selectionStart;render();const i=$('[data-filter="query"]');i?.focus();i?.setSelectionRange(pos,pos)}});
document.addEventListener('submit',async e=>{
  if(e.target.id==='connectform'){
    e.preventDefault();if(busy)return;const f=new FormData(e.target),button=e.target.querySelector('button[type="submit"]');
    safeAction(button,true);
    try{
      const c=githubConfig(f.get('owner'),f.get('repo'),f.get('token'));const r=await loadRemote(c);
      connection=c;replaceData(r.data);restoreError='';
      const remember=f.get('remember')==='yes',stored=remember?saveConnection(c):forgetConnection();
      render();toast(remember?(stored?'Ligado ao GitHub. Token memorizado neste dispositivo.':'Ligado nesta sessão, mas o navegador não permitiu guardar o token.'):(stored?'Ligado ao GitHub. Dados atualizados.':'Ligado, mas não foi possível remover o token anterior do armazenamento.'))
    }
    catch(err){toast(err.message)}finally{safeAction(button,false)}
    return;
  }
  if(e.target.id!=='editform')return;e.preventDefault();if(busy||!connection){toast('Liga-te ao GitHub antes de guardar.');return}const m=matches.find(x=>x.id===modal.id),f=new FormData(e.target);let hg=f.get('hg'),ag=f.get('ag'),first=f.get('first')||null;
  if((hg==='')!==(ag==='')){toast('Preenche ambos os resultados ou mantém ambos vazios.');return}
  if(hg===''){hg=null;ag=null;first=null;if(isDone(m)&&!confirm('Remover o resultado já registado?'))return}
  else {hg=Number(hg);ag=Number(ag);if(hg===0&&ag===0)first='none';else if(hg===0)first='away';else if(ag===0)first='home';if(first==='none'&&hg+ag>0){toast('O primeiro golo é incompatível com o resultado.');return}}
  const update=attachPrediction(m,{...m,date:f.get('date'),time:f.get('time')||null,hg,ag,first,source:'Registo manual',...(leagueId==='pt'?{scheduleStatus:hg!==null?'played':f.get('time')?'scheduled':'provisional'}:{})},matches);const newData={...data,matches:matches.map(x=>x.id===m.id?update:x)};
  try{validateData(newData,base.matches)}catch(err){toast(err.message);return}
  const btn=e.target.querySelector('button[type="submit"]');safeAction(btn,true);
  try{
    const remote=await loadRemote(connection);
    const next=mergeResult(remote.data,m,update);validateData(next,base.matches);
    await writeSeason(leagueConnection(connection),next,remote.sha,'Resultado: '+m.home+' vs '+m.away+' ('+(hg===null?'data/horário':hg+'-'+ag)+')');
    replaceData(next);closeModal();showReport([update.id],true);render();toast('Resultado guardado no GitHub. Publicação pendente.');
  }catch(err){toast(err.message)}finally{safeAction(btn,false)}
});
if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('beforeunload',e=>{if(Object.values(batchDrafts).some(d=>d.size)){e.preventDefault();e.returnValue=''}});
(async()=>{try{base=await loadPublished(leagueId);data=structuredClone(base);refresh();s.round=nextRound();savedConnection=readSavedConnection();render();if(savedConnection)await restoreConnection()}catch(e){root.innerHTML='<div class="empty">Não foi possível carregar a base de dados. '+esc(e.message)+'</div>'}})();
