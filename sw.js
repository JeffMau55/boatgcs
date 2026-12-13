// BoatGCS offline support: keeps the app working at the lake with no signal.
// - The app itself: fetched fresh when online, saved copy used when offline.
// - The map library: saved once.
// - Map tiles: every tile you look at is saved (up to MAX_TILES), so pan around your
//   lake at home and the map works there offline.
const APP = 'boatgcs-app-v1', TILES = 'boatgcs-tiles-v1', MAX_TILES = 6000;
const LEAFLET = ['https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
                 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'];
const SHELL = ['./', './index.html', './BoatGCS.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(async c => {
    await Promise.allSettled(SHELL.map(u => c.add(u)));
    await Promise.allSettled(LEAFLET.map(u => c.add(new Request(u, { mode: 'cors' }))));
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== TILES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
const isTile = u => /arcgisonline\.com\/ArcGIS\/rest\/services\/.*\/tile\/|tile\.openstreetmap\.org\//.test(u);
let trimming = false;
async function trimTiles() {
  if (trimming) return; trimming = true;
  try { const c = await caches.open(TILES), keys = await c.keys(); for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]); }
  finally { trimming = false; }
}
self.addEventListener('fetch', e => {
  const req = e.request, url = req.url;
  if (req.method !== 'GET') return;
  if (isTile(url)) {                       // map tiles: saved copy first, then the network
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') { c.put(req, res.clone()); trimTiles(); }
      return res;
    }));
    return;
  }
  if (LEAFLET.includes(url)) {             // map library: saved copy first
    e.respondWith(caches.match(url).then(hit => hit || fetch(req).then(res => { caches.open(APP).then(c => c.put(url, res.clone())); return res; })));
    return;
  }
  if (new URL(url).origin === location.origin) {   // the app: fresh when online, saved when offline
    e.respondWith(fetch(req).then(res => { if (res.ok) { const cp = res.clone(); caches.open(APP).then(c => c.put(req, cp)); } return res; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(hit => hit || caches.match('./index.html'))));
  }
});
