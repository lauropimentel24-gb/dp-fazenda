/* Cada versão guarda uma cópia completa dos arquivos públicos do DP. */
const escopo = self.registration.scope;
const prefixo = 'soldin-dp:' + escopo + ':';
const versao = prefixo + '3.1';
const arquivos = new Set([
  './', 'index.html', 'css/app.css', 'css/dp.css', 'css/mobile.css', 'js/calc.js', 'js/pdf-import.js',
  'js/pdf-gerar.js', 'js/dp-dados.js', 'js/dp.js', 'js/dp-pwa.js', 'js/dp-vales.js', 'js/app.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  'assets/fazenda.webp', 'assets/dm-sans.woff2', 'assets/manrope.woff2', 'vendor/pdf.min.mjs',
  'vendor/pdf.worker.min.mjs', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js'
].map(arquivo => new URL(arquivo, escopo).href));

self.addEventListener('install', evento => {
  evento.waitUntil(caches.open(versao).then(cache => {
    return cache.addAll([...arquivos].map(url => new Request(url, { cache: 'reload' })));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', evento => {
  evento.waitUntil(caches.keys().then(nomes => Promise.all(nomes
    .filter(nome => nome.startsWith(prefixo) && nome !== versao)
    .map(nome => caches.delete(nome)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', evento => {
  if (evento.request.method !== 'GET') return;
  const url = new URL(evento.request.url);
  url.search = '';
  url.hash = '';
  if (!arquivos.has(url.href)) return;
  evento.respondWith(caches.open(versao).then(async cache => {
    return await cache.match(url.href) || fetch(evento.request);
  }));
});
