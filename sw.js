// تطبيق البرنامج: بيشتغل من غير نت.
// - ملفات البرنامج: من النت الأول (أحدث نسخة)، ولو النت قاطع من النسخة المحفوظة.
// - مكتبات CDN (بإصدار ثابت) والخطوط: من المحفوظ الأول، ومن النت لو مش موجودة.
// - طلبات Supabase (البيانات) مبتتخزنش هنا خالص؛ البرنامج نفسه بيحفظ نسخته وطابوره.
// - صفحة فاتورة العميل (/f/) مبتتخزنش.
const CACHE = 'vet-erp-v2', LIBS = 'vet-erp-libs-v1';
const SHELL = ['./', './index.html', './css/app.css', './js/app.js', './js/config.js', './img/logo.jpg', './manifest.json'];
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))));
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== LIBS).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (/(^|\.)(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(u.hostname)) {
    e.respondWith(caches.open(LIBS).then(c => c.match(r).then(m => m || fetch(r).then(res => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }))));
    return;
  }
  if (u.origin !== location.origin || u.pathname.includes('/f/')) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(ca => ca.put(r, c)); } return res; })
    .catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || (r.mode === 'navigate' ? caches.match('./index.html', { ignoreSearch: true }) : Response.error()))));
});
