/* LEMBREI: abre sem internet e mostra os avisos. Os lembretes não passam pelo cache. */
import { CFG0, resolver } from './agenda.js';
import { ler, gravarNota } from './dados.js';
const V = 'lembrei-3', ARQ = ['./', 'index.html', 'agenda.js', 'dados.js', 'manifest.webmanifest', 'nunito.woff2', 'icone-192.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(ARQ.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('lembrei-') && n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  e.respondWith((async () => { const c = await caches.open(V), g = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' ? await c.match('index.html') : null); return g || fetch(e.request); })());
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch {}
  const n = d.notification || { title: 'LEMBREI', body: 'Você tem um lembrete.' };
  e.waitUntil(self.registration.showNotification(n.title, { body: n.body, lang: 'pt-BR', tag: d.id || 'lembrei', renotify: true, requireInteraction: !!d.acoes, icon: 'icone-192.png', badge: 'selo-96.png', vibrate: [200, 100, 200, 100, 400], data: { id: d.id || '' }, actions: d.acoes ? [{ action: 'feito', title: 'Já fiz' }, { action: '2h', title: 'Daqui a 2 horas' }] : [] }));
});
async function agir(id, a) {
  const n = await ler('notas', id), p = await ler('k', 'ponte'), cfg = { ...CFG0, ...await ler('k', 'cfg') };
  if (n) await gravarNota(resolver(n, a, Date.now(), cfg));
  for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage('mudou');
  if (p) await fetch(p.url + '/api/acao', { method: 'POST', headers: { authorization: 'Bearer ' + p.ficha, 'content-type': 'application/json' }, body: JSON.stringify({ id, a }) });
}
self.addEventListener('notificationclick', e => {
  const id = e.notification.data?.id; e.notification.close();
  if (e.action && id) { e.waitUntil(agir(id, e.action).catch(() => {})); return; }
  e.waitUntil((async () => {
    const alvo = new URL('./' + (id ? '#n-' + id : ''), self.registration.scope).href;
    for (const c of await self.clients.matchAll({ type: 'window' })) if (c.url.startsWith(self.registration.scope)) { await c.focus(); c.postMessage({ abrir: id }); return; }
    await self.clients.openWindow(alvo);
  })());
});
