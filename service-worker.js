/* CASUR Maps · service worker.
   - Aplicación: se sirve desde caché al instante y se refresca en segundo plano.
   - data/: no se toca aquí; la app administra su propia copia y solo descarga cuando cambia la versión.
   - Mapa base: caché aparte con tope, para que nunca desplace a los polígonos; los mapas de fincas guardados, en otra sin tope. */
const VERSION = 'v241226a';
const SHELL = 'casur-maps-shell-' + VERSION;
const TILES = 'casur-tiles-v1';
const TILES_MAX = 2500;
const FINCAS = 'casur-tiles-fincas-v1'; // mapas de fincas guardados a propósito (Ajustes › Mapas sin señal): no se podan
const MANUAL = 'casur-manual-v1'; // copia sin internet del manual de uso (se renueva cada vez que se abre con señal)
const CORE = ['./', './index.html', './styles.css', './manifest.json', './offline.html',
  './js/core.js', './js/map.js', './js/gps.js', './js/field.js', './js/sinsenal.js', './js/topo.js', './js/cosecha.js', './js/programa.js', './js/avance.js', './js/fichas.js', './js/calidad.js', './js/calmedir.js', './js/calplan.js', './js/calrep.js', './js/medirgps.js', './js/informe.js', './js/reporte.js', './js/calnube.js', './js/calcomp.js',
  './vendor/leaflet/leaflet.js', './vendor/leaflet/leaflet.css',
  './assets/logo_casur.png', './icons/app-180.png', './icons/app-192.png', './icons/app-512.png', './icons/app-maskable-512.png', './icons/favicon-32.png'];

// La versión nueva se instala solo si bajó completa. Si falla un archivo (mala señal), la instalación se cancela
// y el teléfono sigue con la versión anterior y su copia sin internet intacta.
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(SHELL);
  try { await c.addAll(CORE.map(u => new Request(u, {cache: 'reload'}))); }
  catch (err) { await caches.delete(SHELL); throw err; }
  await self.skipWaiting();
})()));
// La app pregunta la versión antes de guardar mapas de fincas: una versión anterior no los sabría leer sin señal.
self.addEventListener('message', e => { if (e.data === 'casur-version' && e.ports && e.ports[0]) e.ports[0].postMessage(VERSION); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  const keys = await caches.keys();
  // Solo se borran cachés de versiones anteriores de CASUR Maps; no las de datos, mapas ni CASUR Suertes.
  await Promise.all(keys.filter(k => k.startsWith('casur-maps-') && k !== SHELL).map(k => caches.delete(k)));
  await self.clients.claim();
})()));

let _podas = 0;
async function podarTiles() {
  if (++_podas % 60) return;
  const c = await caches.open(TILES), keys = await c.keys();
  if (keys.length > TILES_MAX) await Promise.all(keys.slice(0, keys.length - TILES_MAX).map(k => c.delete(k)));
}
const esTile = u => /tile\.openstreetmap\.org$/.test(u.hostname) || u.hostname === 'server.arcgisonline.com';

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (esTile(url)) {
    if (req.cache === 'reload') return; // la app está guardando una finca: va directo a internet y ella la guarda
    e.respondWith((async () => {
      const hitF = await (await caches.open(FINCAS)).match(req.url); if (hitF) return hitF;
      const c = await caches.open(TILES), hit = await c.match(req.url);
      if (hit) return hit;
      const r = await fetch(req);
      if (r.ok) { c.put(req.url, r.clone()); podarTiles(); }
      return r;
    })());
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/data/') || url.pathname.includes('/fuentes/') || url.pathname.includes('/casur_suertes_operativo/')) return;
  if (url.pathname.includes('/docs/')) {
    // Manual de uso: primero internet (siempre la versión vigente); la página y sus imágenes quedan guardadas al abrirlo,
    // para leerlo después sin señal. El PDF (descarga) y el resto de docs/ van directo a internet y no ocupan la caché.
    if (!url.pathname.includes('/docs/manual/') || /\.pdf$/i.test(url.pathname)) return;
    e.respondWith((async () => {
      const c = await caches.open(MANUAL);
      try { const r = await fetch(req); if (r.ok) await c.put(req, r.clone()); return r; }
      catch (err) { return (await c.match(req, {ignoreSearch: true})) || (req.mode === 'navigate' ? (await caches.match('./offline.html')) : Response.error()); }
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(SHELL), hit = await c.match(req, {ignoreSearch: true});
    const red = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(red); return hit; }
    return (await red) || (req.mode === 'navigate' ? (await c.match('./offline.html')) : Response.error());
  })());
});
