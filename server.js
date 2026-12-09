'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname,'public','index.html'));
const num=(...values)=>values.find(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0)??null;
const name=(p,i)=>String(p.caption||p.text||p.shortCode||p.postId||`Publicación ${i+1}`).replace(/\s+/g,' ').slice(0,130);
function settings(network,username){
 const u=encodeURIComponent(username);
 if(network==='Instagram')return ['apify/instagram-profile-scraper',{usernames:[username],includeAboutSection:false}];
 if(network==='TikTok')return ['clockworks/tiktok-scraper',{profiles:[username],resultsPerPage:12,shouldDownloadVideos:false,shouldDownloadCovers:false,shouldDownloadSubtitles:false}];
 if(network==='Facebook')return ['apify/facebook-posts-scraper',{startUrls:[{url:`https://www.facebook.com/${u}/`}],resultsLimit:12}];
 throw new Error('Red no compatible.');
}
function normalize(network,username,rows){
 if(!Array.isArray(rows))throw new Error('El proveedor no devolvió una lista de resultados.');
 const valid=rows.filter(p=>p&&typeof p==='object'&&!p.error&&!p.errorDescription&&!p.errorMessage);
 if(!valid.length)throw new Error('No se encontraron datos públicos para este perfil.');
 let followers=null,totalPosts=null,accountLikes=null,posts=[];
 if(network==='Instagram'){
  const p=valid.find(p=>String(p.username||'').toLowerCase()===username.toLowerCase());
  if(!p)throw new Error('No se pudo verificar el perfil de Instagram.');
  followers=num(p.followersCount);totalPosts=num(p.postsCount);
  posts=(Array.isArray(p.latestPosts)?p.latestPosts:[]).slice(0,12).map((v,i)=>({name:name(v,i),format:v.type==='Video'?'Vídeo':v.type==='Sidecar'?'Carrusel':v.type==='Image'?'Imagen':'Otro',views:num(v.videoPlayCount,v.videoViewCount),likes:num(v.likesCount),comments:num(v.commentsCount),shares:num(v.sharesCount),date:v.timestamp||null}));
 }else if(network==='TikTok'){
  const matching=valid.filter(p=>String(p.authorMeta?.name||p['authorMeta.name']||'').toLowerCase()===username.toLowerCase());
  if(!matching.length)throw new Error('No se pudo verificar el perfil de TikTok o no tiene videos disponibles.');
  const a=matching[0].authorMeta||{};followers=num(a.fans,matching[0]['authorMeta.fans']);totalPosts=num(a.video,matching[0]['authorMeta.video']);accountLikes=num(a.heart,matching[0]['authorMeta.heart']);
  posts=matching.slice(0,12).map((v,i)=>({name:name(v,i),format:'Vídeo',views:num(v.playCount),likes:num(v.diggCount),comments:num(v.commentCount),shares:num(v.shareCount),date:v.createTimeISO||null}));
 }else{
  const matching=valid.filter(p=>p.postId||p.url||p.facebookUrl).filter(p=>typeof p.text==='string'||num(p.likes,p.comments,p.shares,p.viewsCount)!==null);
  if(!matching.length)throw new Error('No se encontraron publicaciones públicas de Facebook.');
  posts=matching.slice(0,12).map((v,i)=>({name:name(v,i),format:'Otro',views:num(v.viewsCount),likes:num(v.likes),comments:num(v.comments),shares:num(v.shares),date:v.time||null}));
 }
 if(followers===null&&totalPosts===null&&!posts.length)throw new Error('No hay métricas disponibles.');
 return {username,followers,totalPosts,accountLikes,posts,observedAt:new Date().toISOString()};
}
async function query(network,username,token,fetcher=fetch){
 const [actor,input]=settings(network,username);
 const r=await fetcher(`https://api.apify.com/v2/acts/${actor.replace('/','~')}/run-sync-get-dataset-items?timeout=180`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(200000)});
 if(!r.ok){const e=new Error(r.status===401||r.status===403?'Apify rechazó el token o los permisos.':r.status===402?'Apify no tiene saldo disponible.':`Apify respondió con código ${r.status}. Revisa las ejecuciones en Apify.`);e.status=502;throw e;}
 return normalize(network,username,await r.json());
}
function createServer({token=process.env.APIFY_TOKEN,fetcher=fetch}={}){
 let active=0;const pending=new Map();
 return http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');
  function json(status,obj){if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj));}}
  const url=new URL(req.url,'http://localhost');
  if(req.method==='GET'&&['/','/index.html','/prototipo_nexo_v5.html'].includes(url.pathname)){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);}
  if(req.method==='GET'&&url.pathname==='/api/status')return json(200,{analytics:Boolean(token),provider:'Apify'});
  if(req.method==='GET'&&url.pathname==='/health')return json(200,{ok:true});
  if(req.method!=='POST'||url.pathname!=='/api/analytics')return json(404,{error:'Ruta no encontrada.'});
  if(!token)return json(503,{error:'Configura APIFY_TOKEN en Render.'});
  if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(415,{error:'Se requiere JSON.'});
  let raw='';try{for await(const chunk of req){raw+=chunk.toString();if(Buffer.byteLength(raw)>4096)return json(413,{error:'Solicitud demasiado grande.'});}}catch{return json(400,{error:'Solicitud incompleta.'});}
  let data;try{data=JSON.parse(raw);}catch{return json(400,{error:'JSON no válido.'});}
  const network=data?.network,username=typeof data?.username==='string'?data.username.trim().replace(/^@/,''):'';
  if(!['Instagram','TikTok','Facebook'].includes(network)||!/^[A-Za-z0-9_.-]{1,80}$/.test(username)||!/[A-Za-z0-9_]/.test(username))return json(400,{error:'Elige una red y escribe un usuario público válido.'});
  const key=network+':'+username.toLowerCase();let task=pending.get(key);
  if(!task){if(active>=4)return json(503,{error:'Hay varias consultas simultáneas. Intenta nuevamente en un momento.'});active++;task=query(network,username,token,fetcher).finally(()=>{active--;pending.delete(key);});pending.set(key,task);}
  try{return json(200,await task);}catch(e){return json(e.status||502,{error:e.name==='TimeoutError'?'La consulta tardó demasiado. Revisa la ejecución en Apify.':e.message?.startsWith('fetch failed')?'No se pudo conectar con Apify.':String(e.message||'Error de consulta').slice(0,250)});}
 });
}
if(require.main===module){const port=Number(process.env.PORT)||3000;createServer().listen(port,'0.0.0.0',()=>console.log(`TriAvante disponible en puerto ${port}`));}
module.exports={settings,normalize,createServer};
