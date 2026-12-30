/* LEMBREI: entende datas faladas em português e calcula os avisos.
   Usado pelo app (navegador) e pela ponte (servidor). Sem dependências.
   "Relógio" = milissegundos com a hora local escrita como se fosse UTC. off = minutos de getTimezoneOffset(). */
export const DIA = 864e5, MIN = 6e4;
const p2 = n => String(n).padStart(2, '0');
export const relogio = (ms, off) => ms - off * MIN;
export const iso = r => new Date(r).toISOString().slice(0, 10);
export const doIso = s => Date.parse(s + 'T00:00:00Z');
const sem = r => new Date(r).getUTCDay();
const data = (a, m, d) => { const x = Date.UTC(a, m, d), y = new Date(x); return y.getUTCMonth() === ((m % 12) + 12) % 12 && y.getUTCDate() === d ? x : null; };

const SEMANA = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const NUM = { um: 1, uma: 1, primeiro: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50 };
const UN = 'um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove';
const N = `(?:\\d{1,3}|(?:vinte|trinta|quarenta|cinquenta) e (?:${UN})|${Object.keys(NUM).join('|')})`;
const valor = s => /^\d/.test(s) ? +s : s.split(' e ').reduce((t, x) => t + NUM[x], 0);
/* sem acento, com o mesmo comprimento do original, para cortar pelo índice */
export const plano = s => [...s.normalize('NFC')].map(c => { const x = c.normalize('NFD')[0].toLowerCase(); return x.length === c.length ? x : c; }).join('');

const FER = '(?:-| )?(?:feira)?', DS = `(domingo|segunda|terca|quarta|quinta|sexta|sabado)`;
const NAO_DIA = '(?! (?:via|vez|parcela|dose|opcao|etapa|fase|chamada|mao|parte|aula|prova|sessao|consulta|serie))';
const PRE = '(?:(?:para|pra|ate|desde) )?(?:(?:o|a|na|no|em|nesta|neste|nessa|nesse|esta|este|essa|esse) )?';
const PER = '(?:(?: d[ae]| pela| a)? ?(manha|tarde|noite|madrugada))';
const R = (s, f) => new RegExp('(?<![\\p{L}\\d])' + s + '(?![\\p{L}\\d])', f || 'u');
/* cada regra devolve o que achou; a ordem importa */
const REGRAS = [
  ['aviso', R(`(?:e )?(?:me |quero que me )?(?:avis[ae]r?|lembr[ae]r?|quero (?:o )?aviso|com aviso)(?: me)?(?: de)? (?:(meia) hora|(${N}) (minutos?|horas?|dias?)( e meia)?) antes`), m => ({ aviso: m[1] ? 30 : valor(m[2]) * (/^m/.test(m[3]) ? 1 : /^h/.test(m[3]) ? 60 : 1440) + (m[4] ? 30 : 0) })],
  ['daqui', R(`(?:daqui(?: a)?|dentro de|em) (?:(meia) hora|(${N}) (minutos?|horas?|dias?|semanas?|mes(?:es)?)( e meia)?)`), m => m[1] ? { mais: 30 } : /^m[ei]n|^mi|^h/.test(m[3]) ? { mais: valor(m[2]) * (m[3][0] === 'h' ? 60 : 1) + (m[4] ? 30 : 0) } : /^mes/.test(m[3]) ? { meses: valor(m[2]) } : { dias: valor(m[2]) * (m[3][0] === 's' ? 7 : 1) }],
  ['rep', R(`(?:todo|cada) (?:o )?dia (${N})(?: d[eo] (?:cada )?mes)?`), m => ({ rep: { f: 'm', d: valor(m[1]) } })],
  ['rep', R(`(?:tod[oa]s? (?:[oa]s )?|aos? |as )${DS}${FER}s?(?:(?:,| e|, e)(?: (?:tod[oa]s? )?(?:[oa]s )?)?${DS}${FER}s?)?(?:(?:,| e|, e)(?: (?:tod[oa]s? )?(?:[oa]s )?)?${DS}${FER}s?)?`), m => /^(?:aos? |as )/.test(m[0]) && !/s$/.test(m[0]) ? null : ({ rep: { f: 's', dias: [m[1], m[2], m[3]].filter(Boolean).map(x => SEMANA.indexOf(x)) } })],
  ['rep', R('(?:de segunda a sexta|(?:todo|em) dia util|(?:todos os |nos )?dias uteis)'), () => ({ rep: { f: 's', dias: [1, 2, 3, 4, 5] } })],
  ['rep', R(`(?:a )?cada (${N}) (dias|semanas|meses)`), m => ({ rep: { f: m[2][0] === 'm' ? 'm' : 'd', n: valor(m[1]) * (m[2][0] === 's' ? 7 : 1) } })],
  ['rep', R('(?:todos os dias|todo (?:o )?(?:santo )?dia|diariamente|cada dia)'), () => ({ rep: { f: 'd' } })],
  ['rep', R('toda (?:a )?(manha|tarde|noite)'), m => ({ rep: { f: 'd' }, per: m[1] })],
  ['rep', R('(?:toda (?:a )?semana|semanalmente)'), () => ({ rep: { f: 'd', n: 7 } })],
  ['rep', R('(?:todo (?:o )?mes|mensalmente)'), () => ({ rep: { f: 'm' } })],
  ['rep', R('(?:todo (?:o )?ano|anualmente)'), () => ({ rep: { f: 'a' } })],
  ['dia', R('depois de amanha' + PER + '?'), m => ({ dias: 2, per: m[1] })],
  ['dia', R(PRE + 'amanha' + PER + '?'), m => ({ dias: 1, per: m[1] })],
  ['dia', R(PRE + 'hoje' + PER + '?'), m => ({ dias: 0, per: m[1] })],
  ['dia', R(PRE + `(?:dia )?(${N})[ºo]? d[eo] (${MESES.join('|')})(?: d[eo] (\\d{4}))?`), (m) => ({ d: valor(m[1]), m: MESES.indexOf(m[2]), a: m[3] && +m[3] })],
  ['dia', R(PRE + '(?:dia )?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2}))?'), m => ({ d: +m[1], m: m[2] - 1, a: m[3] && (+m[3] < 100 ? 2000 + +m[3] : +m[3]) })],
  ['dia', R(PRE + `dia (${N})[ºo]?(?: (do mes que vem|do proximo mes|deste mes|desse mes))?`), m => ({ d: valor(m[1]), prox: /que vem|proximo/.test(m[2] || '') })],
  ['dia', R(PRE + `(?:proxim[ao] )?${DS}${NAO_DIA}${FER}(?: (?:que vem|agora|da semana que vem|da proxima semana))?` + PER + '?'), m => ({ sem: SEMANA.indexOf(m[1]), outra: /da (?:proxima )?semana/.test(m[0]), per: m[2] })],
  ['dia', R(PRE + '(?:semana que vem|proxima semana)'), () => ({ dias: 7 })],
  ['dia', R(PRE + '(?:mes que vem|proximo mes)'), () => ({ meses: 1 })],
  ['dia', R(PRE + '(?:fim de semana|final de semana)(?: que vem)?'), () => ({ sem: 6 })],
  ['hora', R('(?:ao |a |as |no )?(meio(?:-| )dia|meia(?:-| )noite)( e meia)?'), m => ({ h: m[1][4] === '-' || m[1][4] === ' ' ? (/noite/.test(m[1]) ? 0 : 12) : 12, mi: m[2] ? 30 : 0, certo: 1 })],
  ['hora', R(`(?:(?:por volta d[ae]s?|a partir d[ae]s?|ate|para|pra|pras) )?(?:as |a |ao |das |la pelas |pelas )?(\\d{1,2})(?::|h| h | horas? e )(\\d{2})(?: ?(?:h|min|minutos|horas))?` + PER + '?'), m => ({ h: +m[1], mi: +m[2], per: m[3], hp: 1 })],
  ['hora', R(`(?:(?:por volta d[ae]s?|a partir d[ae]s?|ate|para|pra) )?(?:as|a|pras|das|pelas|la pelas) (${N})(?: ?(?:h|horas?))?(?: e (meia|${N})(?: minutos)?)?(?: em ponto)?` + PER + '?'), m => ({ h: valor(m[1]), mi: m[2] ? m[2] === 'meia' ? 30 : valor(m[2]) : 0, per: m[3], hp: 1 })],
  ['hora', R(`(${N}) ?(?:h|horas?)(?: e (meia|${N}))?` + PER + '?'), m => ({ h: valor(m[1]), mi: m[2] ? m[2] === 'meia' ? 30 : valor(m[2]) : 0, per: m[3], hp: 1 })],
  ['hora', R(`(${N})(?: e (meia))? (?:da|de) (manha|tarde|noite|madrugada)`), m => ({ h: valor(m[1]), mi: m[2] ? 30 : 0, per: m[3], hp: 1 })],
  ['per', R('(?:de|a|pela|na|no fim da|no comeco da|no inicio da|hoje) (manha|tarde|noite|madrugada)(?: toda)?'), m => ({ per: m[1] })],
  ['per', R('(?:mais tarde|daqui a pouco|depois do almoco|antes de dormir|quando eu chegar em casa|quando chegar em casa)'), m => ({ vago: m[0] })],
];
/* acha todos os pedaços de data e hora de uma frase, sem sobrepor */
function achar(fr) {
  let s = plano(fr); const L = [];
  for (const [t, re, f] of REGRAS) {
    const g = new RegExp(re.source, 'gu'); let m;
    while ((m = g.exec(s))) {
      const v = f(m); if (!v) continue;
      if (t === 'hora' && (v.h > 24 || v.mi > 59)) continue;
      if ('d' in v && (v.d < 1 || v.d > 31 || v.m > 11)) continue;
      L.push({ t, v, i: m.index, f: m.index + m[0].length });
      s = s.slice(0, m.index) + '\u0001'.repeat(m[0].length) + s.slice(m.index + m[0].length); g.lastIndex = m.index + m[0].length;
    }
  }
  return L.sort((a, b) => a.i - b.i);
}
const ENCHE = /^(?:[\s,.;:!?\-–\u0001]+|(?:(?:me |nos )?lembr(?:a|e|ar)(?:-me)?(?: de| que| do| da| pra| para)?|me avis(?:a|e)(?: de| que| do| da| para| pra)?|avisar(?: que| de)?|(?:eu )?(?:preciso|tenho|tem|temos|precisa|quero|devo|vou ter)(?: que| de)?|nao (?:posso )?(?:me )?esquecer(?: de| do| da)?|nao esquec(?:e|a)(?: de)?|(?:anota|anotar|marca|marcar|agenda|agendar|cria|criar)(?: ai| um lembrete(?: de| para| pra)?| uma? (?:tarefa|nota)(?: de| para)?)|lembrete(?: de| para| pra)?|e|eh|vai ser|vai ter|sera|por favor|ai|entao|tambem|depois|que|de|do|da|para|pra|o|as|os|um|uma|na|no|em|oi|ola)(?= |$|\u0001))/;
const RABO = /(?:[\s,.;:!?\-–\u0001]+|(?<= |^)(?:e|de|do|da|das|dos|na|no|em|para|pra|as|a|o|ate|que|me|por favor|tambem|ai|tenho|preciso|vai ser|ta|ok|viu)(?= *$))$/;
function limpar(fr, L) {
  let o = [...fr]; for (const x of L) for (let k = x.i; k < x.f; k++) o[k] = '\u0001';
  o = o.join(''); let ant;
  do { ant = o; const m = ENCHE.exec(plano(o)); if (m && !/^(?:o|a|os|as|um|uma) \S/.test(plano(o)) || m && /^[\s\u0001,.]/.test(m[0])) o = o.slice(m[0].length); else { const a = /^(?:os?|as?) /.exec(plano(o)); if (a) o = o.slice(a[0].length); } } while (o !== ant && o);
  do { ant = o; o = o.replace(/\s+$/, ''); const m = RABO.exec(plano(o)); if (m) o = o.slice(0, o.length - m[0].length); } while (o !== ant && o);
  o = o.replace(/\s*\u0001+\s*/g, ' ').replace(/ ,/g, ',').replace(/\s+/g, ' ').trim();
  return o && o[0].toUpperCase() + o.slice(1);
}
const eDia = x => x.t === 'dia' || x.t === 'daqui' || x.t === 'rep';
/* separa vários lembretes ditos de uma vez */
function separar(txt) {
  const sai = [];
  for (let fr of txt.normalize('NFC').split(/(?<!\d)[.;!?]+(?=\s|$)|(?<=\d)[.;!?](?=\s|$)|\n+/)) {
    fr = fr.trim(); if (!fr) continue;
    const L = achar(fr), s = plano(fr);
    /* junta dia e hora vizinhos em um grupo só */
    const G = [];
    for (const x of L) {
      const u = G.at(-1), meio = u && s.slice(u.f, x.i);
      if (u && (/^[\s,]*(?:e|de|do|da|as|a|ate)?[\s,]*$/.test(meio) || x.t === 'aviso' || x.t === 'per') && !(u.dia && eDia(x) && u.hora)) { u.f = x.f; u.dia ||= eDia(x); u.hora ||= x.t === 'hora'; }
      else G.push({ i: x.i, f: x.f, dia: eDia(x), hora: x.t === 'hora', aviso: x.t === 'aviso' });
    }
    const forte = G.filter(g => g.dia);
    if (forte.length < 2) {
      /* mesma data, dois afazeres ligados por "e" + verbo de pedido */
      const c = [...s.matchAll(/(?:,| e|, e) (?=(?:tambem )?(?:me lembr|lembrar de|preciso|tenho que|nao esquecer))/g)][0];
      if (c && limpar(fr.slice(0, c.index), achar(fr.slice(0, c.index)))) { sai.push(fr.slice(0, c.index), fr.slice(c.index + c[0].length)); } else sai.push(fr);
      continue;
    }
    const antes = limpar(fr.slice(0, forte[0].i), []), cortes = [];
    if (antes) { /* "comprar carne na quinta, aniversário no sábado às 19" : corta depois de cada data */
      for (let k = 0; k < forte.length - 1; k++) {
        let f = forte[k].f; const prox = forte[k + 1];
        /* hora ou aviso solto logo depois ainda é do mesmo */
        for (const g of G) if (!g.dia && g.i >= f && g.f <= prox.i && s.slice(f, g.i).trim().split(/\s+/).length <= 2) f = g.f;
        const sep = /,| e (?=\S+ )/.exec(s.slice(f, prox.i));
        cortes.push(sep && limpar(s.slice(f + sep.index + sep[0].length, prox.i), []) ? f + sep.index : f);
      }
    } else for (let k = 1; k < forte.length; k++) cortes.push(forte[k].i);
    let a = 0; const ps = []; for (const c of [...cortes, fr.length]) { ps.push(fr.slice(a, c)); a = c; }
    /* pedaço sem título volta para o vizinho */
    for (const p of ps) { if (!limpar(p, achar(p)) && sai.length && ps.indexOf(p) > 0) sai[sai.length - 1] += ' ' + p; else sai.push(p); }
  }
  return sai;
}
const PERH = { manha: [5, 11], tarde: [12, 18], noite: [18, 23], madrugada: [0, 5] };
export function entender(txt, agora, off) {
  const r0 = relogio(agora, off), hoje = r0 - r0 % DIA, sai = [];
  for (const fr of separar(txt)) {
    const L = achar(fr), it = { t: limpar(fr, L), dia: null, hora: null, rep: null, per: null, duvida: false, aviso: null, fala: fr.trim().replace(/^[\s,]+(?:e )?/, '') };
    let d = null, H = null, bruto = null;
    for (const { t, v } of L) {
      if (v.aviso) it.aviso = v.aviso;
      if (v.per) it.per ||= v.per;
      if (v.vago) it.vago = v.vago;
      if (v.rep) it.rep ||= v.rep;
      if (t === 'hora' && !H) H = v;
      if (d != null) continue;
      if (v.mais) { const x = r0 + v.mais * MIN; d = x - x % DIA; bruto = x; }
      else if (v.dias != null) d = hoje + v.dias * DIA;
      else if (v.meses) d = maisMes(hoje, v.meses, new Date(hoje).getUTCDate());
      else if (v.sem != null) { const q = (v.sem - sem(hoje) + 7) % 7 || 7; d = hoje + q * DIA; if (v.outra && q < 7 - (sem(hoje) + 6) % 7) d += 7 * DIA; }
      else if (v.d && v.m != null) { const h = new Date(hoje); let a = v.a || h.getUTCFullYear(); d = data(a, v.m, v.d); if (d != null && d < hoje && !v.a) d = data(a + 1, v.m, v.d) ?? d; }
      else if (v.d && t === 'dia') { const h = new Date(hoje); let m = h.getUTCMonth() + (v.prox ? 1 : 0); for (let k = 0; k < 3 && (d == null || d < hoje); k++) d = data(h.getUTCFullYear(), m++, v.d); }
    }
    if (H) {
      let h = H.h % 24; const p = H.per || it.per;
      if (p === 'tarde' || p === 'noite') { if (h < 12 && !(p === 'noite' && h === 0)) h += 12; else if (p === 'noite' && h === 12) h = 0; }
      else if (!p && !H.certo && h >= 1 && h <= 11) it.duvida = true;
      it.hora = p2(h) + ':' + p2(H.mi);
    } else if (bruto) it.hora = new Date(bruto).toISOString().slice(11, 16);
    if (it.rep) {
      const x = it.rep; if (x.f === 'm' && !x.d) x.d = new Date(d ?? hoje).getUTCDate();
      if (d == null) d = primeira(x, hoje, it.hora && !it.duvida && min(it.hora) * MIN <= r0 - hoje);
    }
    if (d == null && (it.hora || it.per)) { d = hoje; if (it.hora) { if (min(it.hora) * MIN <= r0 - hoje) { if (it.duvida && (min(it.hora) + 720) * MIN > r0 - hoje) it.hora = p2(+it.hora.slice(0, 2) + 12) + it.hora.slice(2); else d += DIA; } } else if (r0 - hoje > PERH[it.per][1] * 60 * MIN) d += DIA; }
    /* "hoje às 7" dito à tarde só pode ser 19 */
    if (d === hoje && it.duvida && min(it.hora) * MIN <= r0 - hoje && (min(it.hora) + 720) * MIN > r0 - hoje) { it.hora = p2(+it.hora.slice(0, 2) + 12) + it.hora.slice(2); it.duvida = false; }
    if (d != null) it.dia = iso(d);
    if (!it.t) {
      if (!L.length) continue;
      const u = sai.at(-1); /* "Me avise uma hora antes." ou "É às 8." completa o anterior */
      if (u && L.every(x => x.t === 'hora' || x.t === 'per' || x.t === 'aviso')) {
        if (it.aviso) u.aviso = it.aviso;
        if (it.hora && !u.hora) { u.hora = it.hora; u.duvida = it.duvida; u.dia ||= it.dia; }
        continue;
      }
    }
    sai.push(it);
  }
  return sai;
}
const min = h => +h.slice(0, 2) * 60 + +h.slice(3);
function maisMes(r, n, d) { const x = new Date(r), a = x.getUTCFullYear(), m = x.getUTCMonth() + n; return Date.UTC(a, m, Math.min(d, new Date(Date.UTC(a, m + 1, 0)).getUTCDate())); }
function primeira(rep, hoje, passou) {
  const ini = passou ? hoje + DIA : hoje;
  if (rep.f === 's') { for (let k = 0; k < 7; k++) if (rep.dias.includes(sem(ini + k * DIA))) return ini + k * DIA; }
  if (rep.f === 'm') { let r = maisMes(hoje, 0, rep.d); return r < ini ? maisMes(hoje, 1, rep.d) : r; }
  return ini;
}
/* próxima data de uma repetição, depois do dia dado */
export function proximaVez(rep, dia) {
  const r = doIso(dia);
  if (rep.f === 's') { for (let k = 1; k < 8; k++) if (rep.dias.includes(sem(r + k * DIA))) return iso(r + k * DIA); }
  if (rep.f === 'm') return iso(maisMes(r, rep.n || 1, rep.d || new Date(r).getUTCDate()));
  if (rep.f === 'a') return iso(maisMes(r, 12, new Date(r).getUTCDate()));
  return iso(r + (rep.n || 1) * DIA);
}
/* ---- avisos ---- */
export const CFG0 = { av: [1440, 720, 60, 0], padrao: '09:00', resumo: '07:30', silencio: ['22:00', '07:00'], cobrar: 60 };
/* momento do compromisso, em ms reais */
export const quando = (n, cfg) => n.dia ? doIso(n.dia) + min(n.hora || cfg.padrao) * MIN + n.off * MIN : null;
/* avisos de uma ocorrência: [{q: ms, a: minutos antes, ou -1 para "conseguiu?"}] */
export function avisosDe(n, cfg) {
  const base = quando(n, cfg); if (base == null) return [];
  const L = (n.hora ? (n.av || cfg.av).filter(a => a < 720 || !(n.rep && n.rep.f === 'd' && (n.rep.n || 1) === 1)) : [0]).map(a => {
    let q = base - a * MIN;
    if (a >= 720) { /* aviso distante não acorda ninguém: vai para antes do silêncio */
      const r = relogio(q, n.off), h = (r % DIA) / MIN, i = min(cfg.silencio[0]), f = min(cfg.silencio[1]);
      if (h > i) q -= (h - i) * MIN; else if (h < f) q -= (h + 1440 - i) * MIN;
    }
    return { q, a };
  });
  if (cfg.cobrar && n.hora) L.push({ q: base + cfg.cobrar * MIN, a: -1 });
  return L.sort((x, y) => x.q - y.q).filter((x, k, A) => !k || x.q !== A[k - 1].q);
}
/* primeiro aviso depois de "apos"; null se não há mais */
export function proximoAviso(n, cfg, apos) {
  if (n.del || n.feito) return null;
  if (n.soneca && n.soneca > apos) return { q: n.soneca, a: 0, dia: n.dia, s: 1 };
  if (!n.dia) return null;
  let x = n;
  for (let k = 0; k < 800; k++) {
    const v = avisosDe(x, cfg).find(v => v.q > apos && v.q >= n.criado);
    if (v) return { ...v, dia: x.dia };
    if (!n.rep) return null;
    x = { ...x, dia: proximaVez(n.rep, x.dia) };
  }
  return null;
}
/* resposta a um aviso: devolve o lembrete atualizado */
export function resolver(n, acao, agora, cfg) {
  const x = { ...n, soneca: 0, mod: agora }, hoje = iso(relogio(agora, n.off));
  if (acao === 'feito' || acao === 'pular') {
    if (n.rep && n.dia) { let d = n.dia; do d = proximaVez(n.rep, d); while (d < hoje); x.dia = d; if (acao === 'feito') x.ult = agora; }
    else { x.feito = agora; if (acao === 'pular') x.nao = true; }
  } else if (acao === '2h') x.soneca = agora + 120 * MIN;
  else if (acao === 'amanha') { const a = iso(doIso(hoje) + DIA); if (n.rep) x.soneca = doIso(a) + min(n.hora || cfg.padrao) * MIN + n.off * MIN; else x.dia = a; }
  return x;
}
/* ---- textos ---- */
const DN = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MN = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export function falaDia(dia, hojeIso) {
  const q = Math.round((doIso(dia) - doIso(hojeIso)) / DIA), x = new Date(doIso(dia));
  if (q === 0) return 'Hoje'; if (q === 1) return 'Amanhã'; if (q === -1) return 'Ontem';
  const s = DN[x.getUTCDay()], c = s[0].toUpperCase() + s.slice(1), a = x.getUTCFullYear() !== +hojeIso.slice(0, 4) && Math.abs(q) > 60 ? ' de ' + x.getUTCFullYear() : '';
  return `${c}, ${x.getUTCDate()} de ${MN[x.getUTCMonth()]}${a}`;
}
export function falaRep(r) {
  if (!r) return '';
  if (r.f === 'd') return !r.n || r.n === 1 ? 'Todo dia' : r.n === 7 ? 'Toda semana' : `A cada ${r.n} dias`;
  if (r.f === 's') return r.dias.join() === '1,2,3,4,5' ? 'De segunda a sexta' : ([0, 6].includes(r.dias[0]) ? 'Todo ' : 'Toda ') + r.dias.map(d => DN[d]).join(' e ');
  if (r.f === 'm') return r.n > 1 ? `A cada ${r.n} meses` : `Todo dia ${r.d}`;
  return 'Todo ano';
}
export const falaAviso = a => a < 0 ? 'Conseguiu resolver?' : a === 0 ? 'Agora' : a < 60 ? `Faltam ${a} minutos` : a === 60 ? 'Falta 1 hora' : a < 1440 ? `Faltam ${a / 60} horas` : a === 1440 ? 'Falta 1 dia' : `Faltam ${a / 1440} dias`;
/* título e texto do aviso; o tempo é recalculado, porque o silêncio pode ter adiantado o aviso */
export function textoAviso(n, v, cfg) {
  const x = { ...n, dia: v.dia || n.dia }, h = iso(relogio(v.q, n.off)), onde = x.dia ? falaDia(x.dia, h) + (x.hora ? ' às ' + x.hora : '') : 'Você pediu para lembrar';
  if (v.a < 0) return { title: 'Conseguiu? ' + n.t, body: 'Era ' + onde.toLowerCase() + '. Toque para resolver.' };
  return { title: n.t, body: v.s || !v.a ? onde : `${v.a >= 720 ? '' : falaAviso(v.a) + '. '}${onde}` };
}
