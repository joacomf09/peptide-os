// sw.js — red primero y revalidando (lección de NutriciOS 1.5.7: cache-first + max-age=600 de Pages
// hacía que "Actualizar" recargara la versión vieja). La caché solo se usa sin red.
// version.json nunca se cachea. Subir CACHE junto con APP_VERSION y version.json.
const CACHE = 'peptide-os-v10';
const SHELL = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png',
  'js/app.js', 'js/engine.js', 'js/calc.js', 'js/events.js', 'js/reducer.js', 'js/plan.js', 'js/agenda.js', 'js/avisos.js',
  'js/storage.js', 'js/ui.js',
  'js/views/comun.js', 'js/views/hoy.js', 'js/views/calendario.js', 'js/views/compuestos.js', 'js/views/viales.js',
  'js/views/resumen.js', 'js/views/registrar.js', 'js/views/eventos.js', 'js/views/ajustes.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.endsWith('/version.json')) return; // siempre red
  e.respondWith((async () => {
    try {
      const r = await fetch(e.request, { cache: 'no-cache' });
      if (r.ok) {
        const c = await caches.open(CACHE);
        const key = new Request(url.origin + url.pathname); // sin query: ?v=… no duplica entradas
        c.put(key, r.clone());
      }
      return r;
    } catch {
      const c = await caches.open(CACHE);
      return (await c.match(new Request(url.origin + url.pathname))) || (await c.match('index.html')) || Response.error();
    }
  })());
});
