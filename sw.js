/* منصة تحليل نتائج التقويم — Service Worker
   - الصفحة الرئيسية: الشبكة أولًا (يظهر أحدث إصدار تلقائيًا عند الاتصال)، مع نسخة احتياطية سريعة عند بطء الشبكة.
   - الأيقونات والمكتبات والخطوط: تُعرض من الذاكرة فورًا وتُحدَّث في الخلفية. */
const VERSION = '2026-12-09.1';
const SHELL = 'quizan-shell-' + VERSION;
const RUNTIME = 'quizan-rt-v1';
const CORE = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    if (self.registration.navigationPreload) { try { await self.registration.navigationPreload.disable(); } catch (_) {} }
    for (const k of await caches.keys()) if (k.startsWith('quizan-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

const timeout = (ms) => new Promise(r => setTimeout(() => r(null), ms));

async function pageNetworkFirst(e) {
  const cache = await caches.open(SHELL);
  const net = (async () => {
    try {
      const res = await fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'follow' });
      if (res && res.ok) await cache.put('./index.html', res.clone());
      return res;
    } catch (_) { return null; }
  })();
  e.waitUntil(net.then(() => {}));
  const first = await Promise.race([net, timeout(3500)]);
  if (first) return first;
  const cached = await cache.match('./index.html');
  if (cached) return cached;          // شبكة بطيئة: اعرض المحفوظ فورًا، والتحديث يكتمل في الخلفية
  const late = await net;
  return late || new Response('<!doctype html><meta charset=utf-8><body dir=rtl style="font-family:system-ui;text-align:center;padding:40px">تعذّر الاتصال بالإنترنت — أعد المحاولة.</body>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

async function staleWhileRevalidate(e) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(e.request);
  const net = fetch(e.request).then(res => {
    if (res && (res.ok || res.type === 'opaque')) cache.put(e.request, res.clone());
    return res;
  }).catch(() => null);
  if (hit) { e.waitUntil(net); return hit; }
  return (await net) || Response.error();
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate' && url.origin === location.origin) { e.respondWith(pageNetworkFirst(e)); return; }
  const sameOrigin = url.origin === location.origin;
  const cdn = /(^|\.)(fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)$/.test(url.hostname);
  if (sameOrigin || cdn) e.respondWith(staleWhileRevalidate(e));
});
