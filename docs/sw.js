// Network first for public static assets only. Plan data is managed by storage.js.
// Never intercept OAuth, Apps Script calls, personal JSON or unrelated Pages sites.
const scope = self.registration.scope
const cacheName = 'ranch-fieldbook-shell:' + scope
const assets = [
  './','index.html','style.css','studio.css','fieldbook.webmanifest',
  ...['app','analytics','atlas','board','engine','forecast','forms','guide','log','sheets','storage','sync','timeline','ui','views'].map(name=>'js/'+name+'.js'),
  ...['badlands','book','checklist','core','echo-wilds','flag','forest','hourglass','hub','map','plains','ranch','ranch-phone','sprout'].map(name=>'assets/'+name+'.svg'),
  'assets/fonts/jersey-10-latin-400-normal.woff2','assets/fonts/dm-sans-latin-wght-normal.woff2',
  'assets/book-180.png','assets/book-192.png','assets/book-512.png'
].map(path=>new URL(path,scope).href)
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(assets)))
})
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))

// Temporary memory only, scoped to the planner page and a random tab ticket.
// A worker restart, expiration or one successful transfer discards the grant.
const reloads=new Map()
self.addEventListener('message',event=>{
  const page=event.source
  if(page?.type!=='window'||event.origin!==self.location.origin)return
  const url=new URL(page.url)
  if(![scope,scope+'index.html'].includes(url.origin+url.pathname))return
  const {kind,ticket,clientId,deploymentId,token,expiry}=event.data||{}
  if(typeof ticket!=='string'||ticket.length!==36)return
  if(kind==='fieldbook-leave'&&typeof token==='string'&&expiry>Date.now()){
    reloads.set(ticket,{clientId,deploymentId,token,expiry,until:Date.now()+15000})
    setTimeout(()=>reloads.delete(ticket),15000)
  }else if(kind==='fieldbook-resume'&&event.ports[0]){
    const grant=reloads.get(ticket)
    reloads.delete(ticket)
    const valid=grant&&grant.clientId===clientId&&grant.deploymentId===deploymentId&&
      grant.until>Date.now()&&grant.expiry>Date.now()
    event.ports[0].postMessage(valid?{token:grant.token,expiry:grant.expiry}:null)
  }
})

self.addEventListener('fetch',event=>{
  const {request}=event
  if(request.method!=='GET'||!assets.includes(request.url))return
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName)
    try{
      const response=await fetch(request)
      if(response.ok&&!response.redirected)await cache.put(request,response.clone()).catch(()=>{})
      return response
    }catch(error){
      const cached=await cache.match(request)
      if(cached)return cached
      throw error
    }
  })())
})
