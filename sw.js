// Supaya aplikasi tetap terbuka tanpa internet setelah dipasang di HP.
// Selalu coba versi terbaru dulu; kalau jaringan lambat atau putus, pakai simpanan.
const NAME = 'money-tracker-5';
const FILES = ['./', 'index.html', 'gaya.css', 'manifest.webmanifest', 'fonts/SpecialGothic.woff2', 'fonts/SpecialGothic-ext.woff2', 'ikon/ikon.svg', 'ikon/ikon-180.png', 'ikon/ikon-192.png', 'ikon/ikon-512.png',
  ...['tema', 'bahasa', 'uang', 'inti', 'ramal', 'simpan', 'server', 'sinkron', 'berkas', 'contoh', 'ikon', 'alat', 'kurs', 'dompet', 'layar', 'laporan', 'grafik', 'rencana', 'catat', 'atur', 'buku', 'app'].map(f => `js/${f}.js`)];

self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('money-tracker-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(NAME), saved = await cache.match(request, { ignoreSearch: true });
    const fresh = fetch(request).then(r => { if (r.ok) cache.put(request, r.clone()); return r; });
    if (!saved) return fresh.catch(async () => (request.mode === 'navigate' && await cache.match('index.html')) || Response.error());
    fresh.catch(() => {});
    return Promise.race([fresh.catch(() => saved), new Promise(r => setTimeout(r, 1500, saved))]);
  })());
});
