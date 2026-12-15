// Network first for public static assets only. Plan data is managed by storage.js.
// Never intercept OAuth, Apps Script calls, personal JSON or unrelated Pages sites.
const scope = self.registration.scope
const cacheName = 'ranch-fieldbook-shell:' + scope
const assets = [
  './','index.html','style.css','studio.css','fieldbook.webmanifest',
  ...['app','analytics','atlas','board','engine','forecast','forms','guide','log','session','sheets','storage','sync','timeline','ui','views'].map(name=>'js/'+name+'.js'),
  ...['badlands','book','checklist','core','echo-wilds','flag','forest','hourglass','hub','map','plains','ranch','ranch-phone','sprout'].map(name=>'assets/'+name+'.svg'),
  'assets/fonts/jersey-10-latin-400-normal.woff2','assets/fonts/dm-sans-latin-wght-normal.woff2',
  'assets/book-180.png','assets/book-192.png','assets/book-512.png'
].map(path=>new URL(path,scope).href)
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(assets)))
})
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))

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
