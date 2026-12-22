const scope=new URL('./',self.location.href).href;
const vault='npn.shared.prod.offline:'+scope;
const ref=key=>scope+'.offline/'+key;
const readMeta=async(cache,key)=>{const r=await cache.match(ref(key));return r?await r.json():null};
const writeMeta=(cache,key,v)=>cache.put(ref(key),new Response(JSON.stringify(v),{headers:{'Content-Type':'application/json'}}));
const selected=plan=>Object.entries(plan.catalog.files).filter(([,f])=>plan.groups.includes(f.group));

// Worker updates wait for the previous version's tabs to close.
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
function recovery(){
 return new Response(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reconnect · No Plates Needed?!</title>
 <body style="background:#21120e;color:#fff4dc;font:18px system-ui;padding:7vw;max-width:32rem;margin:auto">
 <h1>Game files unavailable</h1><p>Reconnect and try again. If you previously saved this game, open Offline play to repair the download.</p>
 <p><a style="color:#ffc85b" href="">Retry</a> · <a style="color:#ffc85b" href="${scope}offline.html">Offline play</a> · <a style="color:#ffc85b" href="${scope}">Home</a></p></body></html>`,{status:503,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
}
async function ranged(r,range){
 const m=/^bytes=(\d*)-(\d*)$/.exec(range);
 if(!m||(!m[1]&&!m[2]))return r;
 const bytes=await r.arrayBuffer(),n=bytes.byteLength;
 const from=m[1]?Number(m[1]):Math.max(n-Number(m[2]),0);
 const to=m[1]&&m[2]?Math.min(Number(m[2]),n-1):n-1;
 if(from>to)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+n}});
 const h=new Headers(r.headers);h.set('Accept-Ranges','bytes');h.set('Content-Range','bytes '+from+'-'+to+'/'+n);
 h.set('Content-Length',String(to-from+1));
 return new Response(bytes.slice(from,to+1),{status:206,headers:h});
}
let memo;
async function cached(req,path){
 const c=await caches.open(vault);
 const head=await readMeta(c,'active');
 if(!head)return;
 if(memo?.id!==head.id){
  const plan=await readMeta(c,head.id);if(!plan)return;
  memo={id:head.id,files:new Map(selected(plan))};
 }
 const item=memo.files.get(path);
 if(!item)return;
 const saved=await c.match(ref(item.hash));
 if(saved&&req.headers.has('range'))return ranged(saved,req.headers.get('range'));
 return saved;
}
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||!req.url.startsWith(scope)||req.headers.get('X-NPN-Verify'))return;
 // A bookmarked Home tab and a room query refer to the same cached files.
 let path=req.url.slice(scope.length).split(/[?#]/,1)[0];
 if(path==='offline')path='offline.html';
 if(!path||path.endsWith('/'))path+='index.html';
 if(path==='packs.json'||path==='worker.js')return;
 event.respondWith((async()=>{
  const hit=await cached(req,path).catch(()=>null);
  // A restored standalone release registers its own worker on navigation.
  // Let that document through even when the unified home is pinned offline.
  if(hit&&path==='index.html'&&req.mode==='navigate'){
   try{
    const live=await fetch(req,{cache:'no-store',signal:AbortSignal.timeout(3500)});
    if(live.ok&&live.type==='basic'&&(await live.clone().text()).includes('id="offline-save"'))return live;
   }catch{ /* Use the last verified download. */ }
  }
  if(hit)return hit;
  try{
   const r=await fetch(req);
   if(!r.ok&&req.mode==='navigate')return recovery();
   return r;
  }catch(e){if(req.mode==='navigate')return recovery();throw e}
 })());
});
