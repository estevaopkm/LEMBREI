/* LEMBREI: guarda tudo no aparelho (IndexedDB). Usado pelo app e pelo sw.js. */
let bd;
const abrir = () => bd ||= new Promise((ok, no) => {
  const r = indexedDB.open('lembrei', 1);
  r.onupgradeneeded = () => { for (const s of ['notas', 'fotos', 'audios', 'k']) r.result.createObjectStore(s); };
  r.onsuccess = () => ok(r.result); r.onerror = () => { bd = null; no(r.error); };
});
/* se o navegador proíbe guardar (arquivo aberto no celular, modo anônimo), funciona só na memória */
let mem = null;
export const soMemoria = () => !!mem;
const pronto = async () => { if (mem) return null; try { return await abrir(); } catch { mem = { notas: new Map(), fotos: new Map(), audios: new Map(), k: new Map() }; return null; } };
const falso = m => ({ get: c => ({ result: m.get(c) }), getAll: () => ({ result: [...m.values()] }), getAllKeys: () => ({ result: [...m.keys()] }), put: (v, c) => ({ result: m.set(c, v) && c }), delete: c => ({ result: void m.delete(c) }) });
const op = async (s, modo, f) => { const d = await pronto(); if (!d) return f(falso(mem[s])).result; return new Promise((ok, no) => { const t = d.transaction(s, modo), r = f(t.objectStore(s)); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }); };
export const ler = (s, c) => op(s, 'readonly', o => o.get(c));
export const todos = s => op(s, 'readonly', o => o.getAll());
export const chavesDe = s => op(s, 'readonly', o => o.getAllKeys());
export const por = (s, c, v) => op(s, 'readwrite', o => o.put(v, c));
export const tirar = (s, c) => op(s, 'readwrite', o => o.delete(c));
/* grava o lembrete e marca para sincronizar */
export const gravarNota = async n => { const d = await pronto(); if (!d) { mem.notas.set(n.id, n); return; } return new Promise((ok, no) => { const t = d.transaction(['notas', 'k'], 'readwrite'); t.objectStore('notas').put(n, n.id); const k = t.objectStore('k'), r = k.get('sujas'); r.onsuccess = () => k.put([...new Set([...(r.result || []), n.id])], 'sujas'); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); };
