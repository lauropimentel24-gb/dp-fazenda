/* Guarda o app no celular para abrir rápido e funcionar sem internet. */
var VERSAO = 'soldin-dp-v2.1';
var ARQUIVOS = ['./', 'index.html', 'css/app.css', 'css/dp.css', 'js/calc.js', 'js/pdf-import.js',
  'js/pdf-gerar.js', 'js/dp-dados.js', 'js/dp.js', 'js/app.js', 'manifest.webmanifest', 'icons/icon.svg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'assets/fazenda.webp',
  'assets/dm-sans.woff2', 'assets/manrope.woff2', 'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs',
  'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSAO).then(function (c) { return c.addAll(ARQUIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return (k.indexOf('soldin-dp-') === 0 || k === 'folha-fazenda-v1') && k !== VERSAO; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* Usa o que está guardado e, por trás, busca a versão nova para a próxima vez. */
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || !ARQUIVOS.some(function (a) {
    var url = new URL(a, self.registration.scope);
    return url.pathname === new URL(e.request.url).pathname;
  })) return;
  e.respondWith(caches.open(VERSAO).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (guardado) {
      var rede = fetch(e.request).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; })
        .catch(function () { return guardado || (e.request.mode === 'navigate' ? c.match('index.html') : undefined); });
      return guardado || rede;
    });
  }));
});
