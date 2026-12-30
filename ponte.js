/* LEMBREI: ponte. Guarda os lembretes, toca os avisos com o app fechado e transcreve a voz.
   Roda no Cloudflare Workers (plano gratuito). O alarme é marcado para o minuto exato do próximo aviso. */
import { DurableObject } from 'cloudflare:workers';
import { CFG0, DIA, avisosDe, proximoAviso, resolver, textoAviso, relogio, iso, doIso, quando } from './agenda.js';

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PUT,OPTIONS', 'access-control-max-age': '86400' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const enc = new TextEncoder();
const b64u = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const deB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const junta = (...a) => { const r = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { r.set(x, i); i += x.length; } return r; };
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const derivar = async (senha, sal) => b64u(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: deB64u(sal), iterations: 60000 }, await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']), 256));

/* ---- Web Push: RFC 8291 (cifra) e RFC 8292 (VAPID) ---- */
const hkdf = async (sal, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: sal, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
async function cifrar(texto, p256dh, auth) {
  const ua = deB64u(p256dh), par = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const eu = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey)), sal = crypto.getRandomValues(new Uint8Array(16));
  const seg = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, par.privateKey, 256));
  const ikm = await hkdf(deB64u(auth), seg, junta(enc.encode('WebPush: info\0'), ua, eu), 32);
  const cek = await hkdf(sal, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), non = await hkdf(sal, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: non }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), junta(enc.encode(texto), new Uint8Array([2]))));
  return junta(sal, new Uint8Array([0, 0, 16, 0, 65]), eu, c);
}

export class Caderno extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS notas(id TEXT PRIMARY KEY, j TEXT, prox INTEGER, seq INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS fotos(id TEXT PRIMARY KEY, b BLOB)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS aparelhos(fim TEXT PRIMARY KEY, j TEXT)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS k(c TEXT PRIMARY KEY, v TEXT)');
  }
  k(c, v) { if (v !== undefined) { this.sql.exec('INSERT OR REPLACE INTO k VALUES(?,?)', c, JSON.stringify(v)); return v; } const r = [...this.sql.exec('SELECT v FROM k WHERE c=?', c)][0]; return r ? JSON.parse(r.v) : null; }
  get cfg() { return { ...CFG0, ...this.k('cfg') }; }
  async chaves() {
    const v = this.k('vapid'); if (v) return v;
    const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
    return this.k('vapid') || this.k('vapid', { pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)), jwk: await crypto.subtle.exportKey('jwk', p.privateKey) });
  }
  async fetch(req) {
    const u = new URL(req.url), rota = req.method + ' ' + u.pathname; this.k('origem') || this.k('origem', u.origin);
    if (rota === 'GET /api/ola') return json({ lembrei: 1, nova: !this.k('senha') });
    if (rota === 'POST /api/entrar') return this.entrar(await req.json());
    const t = (req.headers.get('authorization') || '').replace('Bearer ', '');
    if (!t || !(this.k('fichas') || []).includes(await sha(t))) return json({ erro: 'senha' }, 401);
    if (rota === 'POST /api/sinc') return this.sinc(await req.json());
    if (rota === 'POST /api/acao') return this.acao(await req.json());
    if (rota === 'POST /api/aparelho') { const s = await req.json(); if (!/^https:\/\//.test(s.endpoint) || !s.keys?.p256dh || !s.keys?.auth) return json({ erro: 'aparelho' }, 400); this.sql.exec('INSERT OR REPLACE INTO aparelhos VALUES(?,?)', s.endpoint, JSON.stringify(s)); return json({ ok: 1 }); }
    if (rota === 'POST /api/testar') { const n = await this.enviar({ title: 'Os avisos estão funcionando', body: 'É assim que o LEMBREI vai chamar você.', id: '' }); return json({ enviados: n.ok, erros: n.erros }); }
    if (rota === 'POST /api/ouvir') return this.ouvir(req);
    const f = /^\/api\/foto\/([\w-]{1,40})$/.exec(u.pathname);
    if (f && req.method === 'PUT') { const b = await req.arrayBuffer(); if (b.byteLength > 1.9e6) return json({ erro: 'grande' }, 413); this.sql.exec('INSERT OR REPLACE INTO fotos VALUES(?,?)', f[1], b); return json({ ok: 1 }); }
    if (f && req.method === 'GET') { const r = [...this.sql.exec('SELECT b FROM fotos WHERE id=?', f[1])][0]; return r ? new Response(r.b, { headers: { ...CORS, 'content-type': 'image/jpeg' } }) : json({ erro: 'foto' }, 404); }
    return json({ erro: 'rota' }, 404);
  }
  async entrar({ senha }) {
    if (typeof senha !== 'string' || senha.length < 6) return json({ erro: 'curta' }, 400);
    const agora = Date.now(), e = this.k('erros') || { n: 0, ate: 0 };
    if (e.ate > agora) return json({ erro: 'espere' }, 429);
    const g = this.k('senha');
    if (!g) { const sal = b64u(crypto.getRandomValues(new Uint8Array(16))), h = await derivar(senha, sal); if (this.k('senha')) return json({ erro: 'senha' }, 401); this.k('senha', { sal, h }); }
    else if (await derivar(senha, g.sal) !== g.h) { e.n++; if (e.n >= 5) { e.ate = agora + 15 * 6e4; e.n = 0; } this.k('erros', e); return json({ erro: 'senha' }, 401); }
    this.k('erros', { n: 0, ate: 0 });
    const ficha = b64u(crypto.getRandomValues(new Uint8Array(32)));
    const h = await sha(ficha); this.k('fichas', [...(this.k('fichas') || []), h].slice(-20));
    return json({ ficha, vapid: (await this.chaves()).pub });
  }
  gravar(n, prox) { const s = (this.k('seq') || 0) + 1; this.k('seq', s); this.sql.exec('INSERT OR REPLACE INTO notas VALUES(?,?,?,?)', n.id, JSON.stringify(n), prox, s); if (n.del) this.sql.exec('DELETE FROM fotos WHERE id=?', n.id); }
  ler(id) { const r = [...this.sql.exec('SELECT * FROM notas WHERE id=?', id)][0]; return r && { ...r, n: JSON.parse(r.j) }; }
  async sinc({ notas = [], desde = 0, cfg, cfgMod = 0, off }) {
    const agora = Date.now(); let mudouCfg = false;
    if (cfg && cfgMod > (this.k('cfgMod') || 0)) { this.k('cfg', cfg); this.k('cfgMod', cfgMod); mudouCfg = true; }
    if (Number.isFinite(off)) this.k('off', off);
    for (const n of notas) {
      if (!n || !/^[\w-]{1,40}$/.test(n.id)) continue;
      const v = this.ler(n.id); if (v && v.n.mod >= n.mod) continue;
      this.gravar(n, proximoAviso(n, this.cfg, agora)?.q ?? null);
    }
    if (mudouCfg) for (const r of [...this.sql.exec('SELECT id, j FROM notas')]) this.sql.exec('UPDATE notas SET prox=? WHERE id=?', proximoAviso(JSON.parse(r.j), this.cfg, agora)?.q ?? null, r.id);
    if (mudouCfg || !this.k('resumo')) this.marcarResumo(agora);
    await this.armar();
    return json({ notas: [...this.sql.exec('SELECT j FROM notas WHERE seq>?', desde)].map(r => JSON.parse(r.j)), seq: this.k('seq') || 0, cfg: this.k('cfg'), cfgMod: this.k('cfgMod') || 0, vapid: (await this.chaves()).pub, aparelhos: [...this.sql.exec('SELECT count(*) c FROM aparelhos')][0].c });
  }
  async acao({ id, a }) {
    const v = this.ler(id); if (!v || !['feito', 'pular', '2h', 'amanha'].includes(a)) return json({ erro: 'nota' }, 404);
    const agora = Date.now(), n = resolver(v.n, a, Math.max(agora, v.n.mod + 1), this.cfg);
    this.gravar(n, proximoAviso(n, this.cfg, agora)?.q ?? null); await this.armar(); return json({ nota: n });
  }
  marcarResumo(agora) {
    const c = this.cfg, off = this.k('off') ?? 180; if (!c.resumo) return this.k('resumo', { q: 0 });
    const r = relogio(agora, off); let q = r - r % DIA + (+c.resumo.slice(0, 2) * 60 + +c.resumo.slice(3)) * 6e4 + off * 6e4; if (q <= agora) q += DIA;
    this.k('resumo', { q });
  }
  async armar() {
    const a = [...this.sql.exec('SELECT min(prox) q FROM notas WHERE prox IS NOT NULL')][0].q, b = this.k('resumo')?.q || null, q = Math.min(a ?? Infinity, b ?? Infinity);
    if (q < Infinity) await this.ctx.storage.setAlarm(Math.max(q, Date.now())); else await this.ctx.storage.deleteAlarm();
  }
  async alarm() {
    const agora = Date.now(), cfg = this.cfg;
    for (const r of [...this.sql.exec('SELECT * FROM notas WHERE prox<=? ORDER BY prox LIMIT 20', agora)]) {
      const n = JSON.parse(r.j), v = proximoAviso(n, cfg, r.prox - 1);
      if (v && v.q === r.prox) {
        const e = await this.enviar({ ...textoAviso(n, v, cfg), id: n.id, acoes: 1 }, v.a > 60 ? 6 * 3600 : 24 * 3600);
        /* serviço de avisos fora do ar: tenta de novo em 1 minuto, por até 10 minutos */
        if (e.repetir && !e.ok && agora - r.prox < 6e5) { await this.ctx.storage.setAlarm(agora + 6e4); return; }
      }
      const atual = this.ler(n.id); if (atual?.prox === r.prox) this.sql.exec('UPDATE notas SET prox=? WHERE id=?', proximoAviso(atual.n, cfg, r.prox)?.q ?? null, n.id);
    }
    const s = this.k('resumo');
    if (s?.q && s.q <= agora) {
      const off = this.k('off') ?? 180, hoje = iso(relogio(agora, off));
      const L = [...this.sql.exec('SELECT j FROM notas')].map(r => JSON.parse(r.j)).filter(n => !n.del && !n.feito && n.dia && n.dia <= hoje);
      const h = L.filter(n => n.dia === hoje).sort((a, b) => quando(a, cfg) - quando(b, cfg)), p = L.length - h.length;
      if (L.length) await this.enviar({ title: h.length ? h.length === 1 ? 'Hoje você tem 1 lembrete' : `Hoje você tem ${h.length} lembretes` : 'Ficou coisa para resolver', body: [...h.slice(0, 4).map(n => (n.hora ? n.hora + ' ' : '') + n.t), p ? p === 1 ? '1 pendente de antes' : p + ' pendentes de antes' : ''].filter(Boolean).join('\n'), id: '' }, 4 * 3600);
      this.marcarResumo(agora);
    }
    await this.armar();
  }
  async enviar(m, ttl = 3600) {
    const v = await this.chaves(), ap = [...this.sql.exec('SELECT * FROM aparelhos')], res = { ok: 0, erros: [], repetir: false };
    const chave = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    await Promise.all(ap.map(async ({ fim, j }) => {
      const s = JSON.parse(j), base = s.app || this.k('origem') + '/';
      /* formato que o iPhone (iOS 18.4+) mostra sozinho, mesmo se o app tiver sido descarregado */
      const corpo = JSON.stringify({ web_push: 8030, notification: { title: m.title, body: m.body, lang: 'pt-BR', navigate: base + (m.id ? '#n-' + m.id : ''), silent: false, tag: m.id || 'lembrei' }, id: m.id, acoes: m.acoes || 0 });
      try {
        const c = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64u(enc.encode(JSON.stringify({ aud: new URL(fim).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: this.k('origem').replace(/^http:/, 'https:') })));
        const ass = b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, enc.encode(c)));
        const r = await fetch(fim, { method: 'POST', headers: { authorization: `vapid t=${c}.${ass}, k=${v.pub}`, 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high' }, body: await cifrar(corpo, s.keys.p256dh, s.keys.auth) });
        if (r.ok) res.ok++; else { res.erros.push(r.status); if (r.status === 404 || r.status === 410) this.sql.exec('DELETE FROM aparelhos WHERE fim=?', fim); else if (r.status === 429 || r.status >= 500) res.repetir = true; }
      } catch (e) { res.erros.push('rede'); res.repetir = true; }
    }));
    return res;
  }
  async ouvir(req) {
    const b = new Uint8Array(await req.arrayBuffer()); if (b.length > 4e6) return json({ erro: 'longo' }, 413);
    let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
    try {
      const r = await this.env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio: btoa(s), language: 'pt', task: 'transcribe', vad_filter: true, initial_prompt: 'Lembretes ditados em português do Brasil. Comprar carne na quinta-feira. Aniversário da Juliana no sábado, às 19 horas.' });
      return json({ texto: (r.text || '').trim() });
    } catch (e) { console.error(e); return json({ erro: 'voz' }, 502); }
  }
}
export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const u = new URL(req.url);
    if (!u.pathname.startsWith('/api/')) return new Response(`<!doctype html><html lang="pt-BR"><meta name="viewport" content="width=device-width"><title>LEMBREI</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#5B2EE5;color:#fff;font:800 22px/1.4 system-ui;text-align:center;padding:24px;box-sizing:border-box"><div>A ponte do LEMBREI está ligada.<p style="font-weight:600;font-size:17px">Copie este endereço e cole no app, em Ajustes:</p><p style="background:#FFD02E;color:#1E1147;padding:14px 18px;border-radius:18px 18px 18px 6px;user-select:all;overflow-wrap:anywhere">${u.origin}</p></div>`, { headers: { 'content-type': 'text/html;charset=utf-8' } });
    try { return await env.CADERNO.get(env.CADERNO.idFromName('eu')).fetch(req); } catch (e) { console.error(e); return json({ erro: 'interno' }, 500); }
  }
};
