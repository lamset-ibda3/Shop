/** نسخة 1.0 — كاش التطبيق بس. بيانات المحل ما بتتخزنش هنا. */
const CACHE = 'pos-cloud-shell-1.0';
const PAGE = './pos-cloud.html';
const CDN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js',
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await fetch(new Request(PAGE, { cache: 'reload' }));
      if (r && r.ok) await c.put(PAGE, r.clone());
    } catch (_) { }
    await Promise.all(CDN.map(u => fetch(new Request(u, { mode: 'no-cors' })).then(r => c.put(u, r)).catch(() => { })));
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const ks = await caches.keys();
    await Promise.all(ks.filter(k => k.indexOf('pos-cloud-') === 0 && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const SCOPE = new URL('./', self.location.href).pathname;

function ping() {
  return self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ type: 'NEW_VERSION' })));
}

async function revalidate(c) {
  try {
    const old = await c.match(PAGE, { ignoreSearch: true });
    const res = await fetch(new Request(PAGE, { cache: 'no-store' }));
    if (!res || !res.ok) return;
    const ver = t => (t.match(/name="app-ver" content="([^"]+)"/) || [])[1] || '';
    const newText = await res.clone().text();
    const oldText = old ? await old.clone().text() : '';
    const changed = old && (ver(newText) !== ver(oldText) || (res.headers.get('etag') && old.headers.get('etag') && res.headers.get('etag') !== old.headers.get('etag')));
    await c.put(PAGE, res.clone());
    if (changed) ping();
  } catch (_) { }
}

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const mine = u.origin === location.origin && u.pathname.indexOf(SCOPE) === 0;
  const cdn = u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'fonts.googleapis.com' || u.hostname.endsWith('gstatic.com');
  if (!mine && !cdn) return;

  if (mine && r.mode === 'navigate') {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(PAGE, { ignoreSearch: true });
      if (hit) {
        const job = revalidate(c);
        try { e.waitUntil(job); } catch (_) { }
        return hit;
      }
      try {
        const res = await fetch(r);
        if (res && res.ok) await c.put(PAGE, res.clone());
        return res;
      } catch (_) { return Response.error(); }
    })());
    return;
  }

  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(async res => {
      if (res && (res.ok || res.type === 'opaque')) await c.put(r, res.clone());
      return res;
    }).catch(() => hit || Response.error());
    return hit || net;
  })());
});
