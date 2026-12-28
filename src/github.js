const FILE='data/season.json';
const FILES=new Set([FILE,'data/liga-portugal.json']);
const BRANCH='main';
export function githubConfig(owner,repo,token){
  owner=owner.trim();repo=repo.trim();token=token.trim();
  if(!/^[a-zA-Z0-9-]+$/.test(owner)||!/^[a-zA-Z0-9_.-]+$/.test(repo)||repo==='.'||repo==='..')throw Error('Indica o utilizador e o nome do repositório, sem URL.');
  if(!token)throw Error('Indica o token de acesso GitHub.');
  return {owner,repo,token};
}
function endpoint(c){const file=c.file??FILE;if(!FILES.has(file))throw Error('Ficheiro de campeonato inválido.');return 'https://api.github.com/repos/'+encodeURIComponent(c.owner)+'/'+encodeURIComponent(c.repo)+'/contents/'+file}
function headers(c){return {Accept:'application/vnd.github+json',Authorization:'Bearer '+c.token,'X-GitHub-Api-Version':'2022-11-28'}}
function fromBase64(s){return new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)))}
function toBase64(s){const bytes=new TextEncoder().encode(s);let str='';for(const byte of bytes)str+=String.fromCharCode(byte);return btoa(str)}
async function response(r){
  if(r.ok)return r.json();
  if(r.status===401)throw Error('Token inválido ou expirado.');
  if(r.status===403)throw Error('Acesso recusado: verifica Contents (Read and write) e as regras do repositório.');
  if(r.status===404)throw Error('Repositório, branch main ou JSON do campeonato não encontrado, ou token sem acesso.');
  if(r.status===409||r.status===422)throw Error('Conflito ou alteração recusada pelo GitHub. Atualiza os dados e tenta novamente.');
  throw Error('O GitHub devolveu um erro (HTTP '+r.status+'). Não foi confirmada a gravação.');
}
export async function readSeason(c,request=fetch){
  const r=await request(endpoint(c)+'?ref='+BRANCH,{headers:headers(c),cache:'no-store',redirect:'error'});
  const j=await response(r);if(j.type!=='file'||j.encoding!=='base64'||!j.sha||typeof j.content!=='string')throw Error('Resposta inesperada do GitHub.');
  return {sha:j.sha,data:JSON.parse(fromBase64(j.content))};
}
export function mergeMatch(remote,previous,update){
  const original=remote.matches.find(m=>m.id===previous.id);
  if(!original)throw Error('Jogo não encontrado no repositório.');
  const fields=['id','round','home','away','date','time','hg','ag','first'];
  if(fields.some(k=>original[k]!==previous[k]))throw Error('Este jogo foi alterado entretanto. Atualiza os dados do GitHub e confirma novamente.');
  return {...remote,matches:remote.matches.map(m=>m.id===update.id?{...m,...update}:m)};
}
export async function writeSeason(c,data,sha,message,request=fetch){
  const r=await request(endpoint(c),{method:'PUT',headers:{...headers(c),'Content-Type':'application/json'},redirect:'error',body:JSON.stringify({message,content:toBase64(JSON.stringify(data,null,2)+'\n'),sha,branch:BRANCH})});
  const j=await response(r);if(!j.commit?.sha)throw Error('Gravação não confirmada; consulta o repositório antes de repetir.');
  return j.commit.sha;
}
