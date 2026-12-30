/* version 1.9 — app shell cache only. Shop data is never stored here. */
const CACHE = 'pos-cloud-shell-2.0';
const PAGE = './pos-cloud.html';
const MARK = './pos-cloud-ver';
const CDN = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js',
  'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await fetch(new Request(PAGE, { cache: 'reload' }));
      if (r && r.ok) {
        const t = await r.clone().text();
        await c.put(PAGE, r.clone());
        const v = ver(t);
        if (v) await c.put(MARK, new Response(v));
      }
    } catch (_) { }
    await Promise.all(CDN.map(u => fetch(new Request(u, { mode: 'no-cors' })).then(r => c.put(u, r)).catch(() => { })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const have = await c.match(PAGE, { ignoreSearch: true });
    if (have) {
      const ks = await caches.keys();
      await Promise.all(ks.filter(k => k.indexOf('pos-cloud-') === 0 && k !== CACHE).map(k => caches.delete(k)));
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

const SCOPE = new URL('./', self.location.href).pathname;

function ver(t) {
  const m = String(t || '').match(/name="app-ver" content="([^"]+)"/);
  return m ? m[1] : '';
}

function ping(skipId) {
  return self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => {
    if (c.id && c.id === skipId) return;
    try { c.postMessage({ type: 'NEW_VERSION' }); } catch (_) { }
  }));
}

/* A new page is stored under PAGE and under its own URL. The bar is raised once
   per new app-ver, so a failed cache write can never make it repeat forever. */
async function takePage(c, res, skipId, keyUrl) {
  try {
    const newText = await res.clone().text();
    const nv = ver(newText);
    const old = await c.match(PAGE, { ignoreSearch: true });
    const oldText = old ? await old.clone().text() : '';
    const ov = ver(oldText);
    try { await c.put(PAGE, res.clone()); } catch (_) { }
    if (keyUrl && keyUrl !== PAGE) { try { await c.put(keyUrl, res.clone()); } catch (_) { } }
    if (nv && ov && nv !== ov) {
      const mk = await c.match(MARK);
      const mv = mk ? (await mk.text()) : '';
      if (mv !== nv) {
        try { await c.put(MARK, new Response(nv)); } catch (_) { }
        await ping(skipId);
      }
    }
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
      try {
        const res = await Promise.race([
          fetch(new Request(r.url, { cache: 'no-store', credentials: 'same-origin' })),
          new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 4000))
        ]);
        if (res && res.ok) { await takePage(c, res.clone(), e.clientId, r.url); return res; }
      } catch (_) { }
      const hit = await caches.match(PAGE, { ignoreSearch: true });
      return hit || Response.error();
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
