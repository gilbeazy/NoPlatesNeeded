// Existing installations poll sw.js. Keep that URL valid until the player
// explicitly downloads a verified unified pack and registers worker.js.
// No new caches, writes, deletions or forced activation.
const root=self.registration.scope;
const prefix='npn:'+root+':';
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||!req.url.startsWith(root)||req.headers.has('X-NPN-Verify'))return;
 const path=req.url.slice(root.length).split('?')[0];
 const home=req.mode==='navigate'&&(path===''||path==='index.html');
 if(!home&&!path.startsWith('assets/'))return;
 event.respondWith(fetch(req).catch(async error=>{
  const names=await caches.keys();
  const name=home?names.reverse().find(k=>k.startsWith(prefix)&&/^[a-f0-9]{64}$/.test(k.slice(prefix.length))):prefix+'media';
  if(name&&names.includes(name)){
   const hit=await (await caches.open(name)).match(home?root+'index.html':req.url);
   if(hit)return hit;
  }
  throw error;
 }));
});
