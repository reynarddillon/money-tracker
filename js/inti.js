// Inti perhitungan: tanggal, saldo, utang, target tabungan, tagihan, jatah harian, dan statistik.
// Tidak menyentuh layar maupun penyimpanan, jadi bisa dites sendiri (lihat folder tests).
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./uang.js') : root.MT.money);
  if (node) module.exports = api; else root.MT.core = api;
})(typeof self !== 'undefined' ? self : globalThis, function (M) {
  'use strict';

  const { tr } = M;

  /* ---------- tanggal: selalu teks 'YYYY-MM-DD' waktu setempat ---------- */

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const monthName = i => tr(MONTHS[i]), mon = i => monthName(i).slice(0, 3), dayName = i => tr(DAYS[i]);
  const pad = n => String(n).padStart(2, '0');
  const split = s => s.split('-').map(Number);
  const toN = s => { const [y, m, d] = split(s); return Date.UTC(y, m - 1, d) / 864e5; };
  const fromN = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const addDays = (s, n) => fromN(toN(s) + n);
  const diffDays = (a, b) => toN(b) - toN(a);
  const weekday = s => new Date(toN(s) * 864e5).getUTCDay();
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromN(toN(s)) === s;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  // Bulan boleh meluap (12 = Januari tahun depan); tanggal 31 mundur ke hari terakhir bulan itu.
  function dateOf(y, month0, d) {
    const t = new Date(Date.UTC(y, month0, 1)), yy = t.getUTCFullYear(), mm = t.getUTCMonth();
    return `${yy}-${pad(mm + 1)}-${pad(Math.min(d, new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate()))}`;
  }

  const shortDate = s => { const [, m, d] = split(s); return `${d} ${mon(m - 1)}`; };
  const longDate = s => { const [y, m, d] = split(s); return `${dayName(weekday(s))}, ${d} ${monthName(m - 1)} ${y}`; };
  function dayLabel(s, now = today()) {
    if (s === now) return tr`Today`;
    if (s === addDays(now, -1)) return tr`Yesterday`;
    return `${dayName(weekday(s))}, ${shortDate(s)}${s.slice(0, 4) === now.slice(0, 4) ? '' : ' ' + s.slice(0, 4)}`;
  }

  /* ---------- periode ---------- */

  function period(gran, anchor, start = 1) {
    const [y, m, d] = split(anchor);
    let from, to;
    if (gran === 'day') from = to = anchor;
    else if (gran === 'week') { from = addDays(anchor, -((weekday(anchor) + 6) % 7)); to = addDays(from, 6); }
    else if (gran === 'year') { from = `${y}-01-01`; to = `${y}-12-31`; }
    else { const k = d < start ? m - 2 : m - 1; from = dateOf(y, k, start); to = addDays(dateOf(y, k + 1, start), -1); }
    return { gran, from, to, days: diffDays(from, to) + 1 };
  }

  const range = (a, b) => { const [from, to] = a <= b ? [a, b] : [b, a]; return { gran: 'range', from, to, days: diffDays(from, to) + 1 }; };

  function shift(p, n, start = 1) {
    if (p.gran === 'range') return range(addDays(p.from, n * p.days), addDays(p.to, n * p.days));
    const [y, m, d] = split(p.from);
    const anchor = p.gran === 'day' ? addDays(p.from, n) : p.gran === 'week' ? addDays(p.from, 7 * n)
      : p.gran === 'year' ? `${y + n}-01-01` : dateOf(y, m - 1 + n, d);
    return period(p.gran, anchor, start);
  }

  function spanLabel(from, to) {
    const [y1, m1, d1] = split(from), [y2, m2] = split(to);
    if (from === to) return `${shortDate(from)} ${y1}`;
    if (y1 !== y2) return `${shortDate(from)} ${y1} – ${shortDate(to)} ${y2}`;
    return `${m1 === m2 ? d1 : shortDate(from)} – ${shortDate(to)} ${y2}`;
  }

  function periodLabel(p) {
    const [y, m] = split(p.from);
    if (p.gran === 'year') return String(y);
    if (p.gran === 'day') return `${dayName(weekday(p.from))}, ${shortDate(p.from)} ${y}`;
    if (p.gran === 'month' && p.from.endsWith('-01')) return `${monthName(m - 1)} ${y}`;
    return spanLabel(p.from, p.to);
  }

  // Periode berjalan dibandingkan dengan jumlah hari yang sama di periode lalu, supaya adil.
  function compareRange(p, start, now) {
    const prev = shift(p, -1, start), partial = now >= p.from && now < p.to;
    if (!partial) return { from: prev.from, to: prev.to, partial };
    const to = addDays(prev.from, diffDays(p.from, now));
    return { from: prev.from, to: to < prev.to ? to : prev.to, partial };
  }

  /* ---------- dompet ---------- */

  // Jenis dompet: [nama, dipakai sehari-hari?]. Yang tidak dipakai sehari-hari tidak ikut dalam jatah harian dan anggaran.
  const KINDS = { cash: ['Cash', true], bank: ['Bank account', true], ewallet: ['E-wallet', true], card: ['Credit card', true], saving: ['Savings', false], invest: ['Investment', false], business: ['Business', false] };
  const daily = w => !w.cur && (!KINDS[w.kind] || KINDS[w.kind][1]);

  // Dompet valas punya mata uang sendiri (cur). Catatannya membawa dua jumlah: a dalam mata uang utama dengan kurs saat itu,
  // dan o dalam mata uang dompetnya (o2 untuk dompet tujuan). Saldonya dijumlah dari o, nilainya ikut kurs terbaru.
  function ownAmount(t, w) {
    const x = t.t === 'move' && t.w2 === w.id && t.w !== w.id ? t.o2 : t.o;
    return x !== undefined ? x : M.exchange(t.a, M.cur().code, w.cur);
  }
  // Mengisi o dan o2: jumlah yang diketik kalau mata uangnya sama dengan dompetnya, selain itu dari kurs.
  function settle({ o, o2, ...t }, wallets) {
    const own = id => { const w = wallets.find(k => k.id === id); return !w || !w.cur ? undefined : t.x && t.x[0] === w.cur ? t.x[1] : M.exchange(t.a, M.cur().code, w.cur); };
    const from = own(t.w), to = t.t === 'move' ? own(t.w2) : undefined;
    return { ...t, ...(from !== undefined && { o: from }), ...(to !== undefined && { o2: to }) };
  }
  // Satu dompet valas dilihat dalam mata uangnya sendiri. Semua jumlahnya diganti, jadi hitungan lain tidak perlu tahu.
  function lens(txs, wallets, wallet) {
    const w = wallet && wallets.find(k => k.id === wallet);
    if (!w || !w.cur) return { txs, wallets, cur: M.cur() };
    return { cur: M.find(w.cur), wallets: wallets.map(k => k === w ? { ...w, open: +w.fo || 0 } : k), txs: txs.filter(t => t.w === wallet || t.w2 === wallet).map(t => ({ ...t, a: ownAmount(t, w) })) };
  }

  /* ---------- saldo dan mutasi ----------
     Jenis catatan: out = keluar, in = masuk, move = pindah antar dompet, adj = penyesuaian saldo (bertanda).
     Utang adalah tujuan pindah yang id-nya berawalan 'd-'. Jadi uang pinjaman menambah saldo tanpa dianggap pemasukan. */

  const order = (a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.at || 0) - (b.at || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const isDebt = id => typeof id === 'string' && id.startsWith('d-');

  function effect(t, wallet) {
    if (t.t === 'move') return wallet ? (t.w2 === wallet ? t.a : 0) - (t.w === wallet ? t.a : 0) : (isDebt(t.w) ? t.a : 0) - (isDebt(t.w2) ? t.a : 0);
    if (wallet && t.w !== wallet) return 0;
    return t.t === 'out' ? -t.a : t.a;
  }

  const opening = (wallets, wallet) => wallets.reduce((s, w) => s + (!wallet || w.id === wallet ? +w.open || 0 : 0), 0);

  // by = saldo tiap dompet dalam mata uang utama, own = saldo dompet valas dalam mata uangnya sendiri.
  function balances(txs, wallets, upto) {
    const by = {}, own = {}, abroad = {};
    for (const w of wallets) { by[w.id] = +w.open || 0; if (w.cur) { own[w.id] = +w.fo || 0; abroad[w.id] = w; } }
    let lost = 0; // catatan di dompet yang sudah tidak ada
    const count = (t, id) => {
      const e = effect(t, id);
      if (id in by) by[id] += e; else if (!isDebt(id)) lost += e;
      if (id in own && e) own[id] += Math.sign(e) * Math.abs(ownAmount(t, abroad[id]));
    };
    for (const t of txs) {
      if (upto && t.d > upto) continue;
      count(t, t.w);
      if (t.t === 'move' && t.w2 !== t.w) count(t, t.w2);
    }
    for (const id in own) by[id] = M.exchange(own[id], abroad[id].cur, M.cur().code);
    return { total: Object.values(by).reduce((s, x) => s + x, lost), by, own };
  }

  function statement(txs, wallets, { from, to, wallet }) {
    const s = { open: opening(wallets, wallet), in: 0, out: 0, move: 0, adj: 0, close: 0, rows: [] }, inside = [];
    for (const t of txs) {
      if (t.d > to || (wallet && t.w !== wallet && t.w2 !== wallet)) continue;
      if (t.d < from) s.open += effect(t, wallet); else inside.push(t);
    }
    let saldo = s.open;
    for (const t of inside.sort(order)) {
      const delta = effect(t, wallet);
      s[t.t] += t.t === 'out' ? t.a : delta;
      s.rows.push({ tx: t, delta, saldo: saldo += delta });
    }
    s.close = saldo;
    return s;
  }

  const nameOf = (list, id) => { const x = list.find(i => i.id === id); return x ? x.name : ''; };

  // Kategori, atau arah pindahnya kalau uang cuma berpindah dompet.
  function kind(t, cfg, wallet) {
    const w = id => nameOf(cfg.wallets, id) || tr`another wallet`;
    if (t.t === 'adj') return tr`Balance adjustment`;
    if (t.t !== 'move') return nameOf(cfg.cats, t.c) || tr`Uncategorized`;
    if (isDebt(t.w) || isDebt(t.w2)) {
      const got = isDebt(t.w), { who = tr`someone`, dir = got ? 'owe' : 'lent' } = (cfg.debts || []).find(x => x.id === (got ? t.w : t.w2)) || {};
      if (dir === 'owe') return got ? tr`Borrowed from ${who}` : tr`Paid back ${who}`;
      return got ? tr`Paid back by ${who}` : tr`Lent to ${who}`;
    }
    const goal = t.g && (nameOf(cfg.goals || [], t.g) || tr`a goal`);
    if (goal) return t.gt < 0 ? tr`Taken from ${goal}` : tr`Saved for ${goal}`;
    return wallet === t.w ? tr`Transfer to ${w(t.w2)}` : wallet && wallet === t.w2 ? tr`Transfer from ${w(t.w)}` : tr`${w(t.w)} to ${w(t.w2)}`;
  }
  const title = (t, cfg, wallet) => t.n || kind(t, cfg, wallet);

  // cat '-' = yang belum punya kategori, misalnya hasil impor mutasi bank.
  const inCat = (t, cat) => cat === '-' ? !t.c && (t.t === 'in' || t.t === 'out') : t.c === cat;

  // Mutasi yang disaring. Saldo tiap baris tetap saldo sebenarnya, bukan hasil hitung baris yang tampil.
  // fx = selisih kurs: dompet valas dicatat dengan kurs hari itu, sedangkan saldo sekarang memakai kurs terbaru.
  function mutasi(txs, cfg, { from, to, wallet, type, cat, q, now }) {
    const st = { ...statement(txs, cfg.wallets, { from, to, wallet }), fx: 0 }, key = String(q || '').trim().toLowerCase();
    if (!type && !cat && !key) return { ...st, filtered: false, fx: now && to >= now && !wallet ? balances(txs, cfg.wallets, now).total - st.close : 0 };
    const { pre, post, code } = M.cur(), bare = [pre, post, code].reduce((s, x) => x.trim() ? s.replace(x.trim().toLowerCase(), '') : s, key);
    const digits = /^[\d.,’\s]+$/.test(bare) ? bare.replace(/\D/g, '') : ''; // '18.000' atau '$4.50'
    const rows = st.rows.filter(({ tx: t }) => (!type || t.t === type) && (!cat || inCat(t, cat)) && (!key
      || `${t.n} ${kind(t, cfg, wallet)} ${nameOf(cfg.wallets, t.w)}`.toLowerCase().includes(key) || (digits && String(Math.abs(t.a)).includes(digits))));
    const s = { ...st, in: 0, out: 0, move: 0, adj: 0, rows, filtered: true };
    for (const { tx: t, delta } of rows) s[t.t] += t.t === 'out' ? t.a : delta;
    return s;
  }

  function totals(txs, from, to, wallet) {
    const r = { in: 0, out: 0, count: 0 };
    for (const t of txs) {
      if ((t.t !== 'in' && t.t !== 'out') || t.d < from || t.d > to || (wallet && t.w !== wallet)) continue;
      r[t.t] += t.a; r.count++;
    }
    return r;
  }

  /* ---------- analisis ---------- */

  function byCategory(txs, cats, { from, to, prevFrom, prevTo, by = 'total', type = 'out', wallet }) {
    const map = new Map(), row = id => map.get(id) || map.set(id, { id, cat: cats.find(c => c.id === id) || null, total: 0, count: 0, prev: 0 }).get(id);
    let sum = 0;
    for (const t of txs) {
      if (t.t !== type || (wallet && t.w !== wallet)) continue;
      if (t.d >= from && t.d <= to) { const r = row(t.c); r.total += t.a; r.count++; sum += t.a; }
      else if (prevFrom && t.d >= prevFrom && t.d <= prevTo) row(t.c).prev += t.a;
    }
    const key = { total: r => r.total, count: r => r.count, rise: r => r.total - r.prev }[by];
    return [...map.values()].filter(r => r.total > 0).map(r => ({ ...r, share: r.total / sum }))
      .sort((a, b) => key(b) - key(a) || b.total - a.total);
  }

  // Per hari untuk rentang pendek, per bulan untuk setahun atau rentang panjang.
  function series(txs, wallets, p, wallet) {
    const out = [];
    if (p.gran === 'year' || p.days > 62) {
      for (let c = p.from; c <= p.to;) { const m = period('month', c, 1), to = m.to < p.to ? m.to : p.to; out.push({ from: c, to, unit: 'month' }); c = addDays(m.to, 1); }
    } else for (let i = 0; i < p.days; i++) { const d = addDays(p.from, i); out.push({ from: d, to: d, unit: 'day' }); }
    const st = statement(txs, wallets, { from: p.from, to: p.to, wallet });
    let i = 0, saldo = st.open;
    for (const b of out) {
      b.in = b.out = b.count = 0;
      for (; i < st.rows.length && st.rows[i].tx.d <= b.to; i++) {
        const { tx: t } = st.rows[i];
        saldo = st.rows[i].saldo;
        if (t.t === 'in' || t.t === 'out') { b[t.t] += t.a; b.count++; }
      }
      b.saldo = saldo;
    }
    return out;
  }

  function history(txs, gran, start, now, wallet) {
    const list = [], at = {};
    let first = now;
    for (const t of txs) if (t.d < first && (t.t === 'in' || t.t === 'out')) first = t.d;
    for (let p = period(gran, now, start); p.to >= first; p = shift(p, -1, start)) { const r = { ...p, in: 0, out: 0, count: 0 }; list.push(r); at[p.from] = r; }
    for (const t of txs) {
      if ((t.t !== 'in' && t.t !== 'out') || (wallet && t.w !== wallet)) continue;
      const r = at[period(gran, t.d, start).from];
      if (r) { r[t.t] += t.a; r.count++; }
    }
    for (const r of list) r.net = r.in - r.out;
    return list;
  }

  /* ---------- utang dan piutang ----------
     dir 'owe' = aku yang berutang, 'lent' = orang lain yang berutang. open = jumlah saat mulai dicatat, kalau uangnya tidak lewat dompet.
     Cicilan yang dihitung sebagai belanja adalah pengeluaran biasa yang diberi tanda b. */

  function debtsOf(cfg, txs, upto) {
    return (cfg.debts || []).map(d => {
      let total = +d.open || 0, paid = 0;
      for (const t of txs) {
        if (upto && t.d > upto) continue;
        if (t.t === 'move' && (t.w === d.id || t.w2 === d.id)) { if ((d.dir === 'owe') === (t.w2 === d.id)) paid += t.a; else total += t.a; }
        else if (t.b === d.id && t.t === 'out') paid += t.a;
      }
      return { ...d, total, paid, left: Math.max(0, total - paid) };
    });
  }

  // Kekayaan bersih: isi semua dompet ditambah piutang, dikurangi utang. Dompet yang minus (kartu kredit) dihitung sebagai utang.
  function worth(cfg, txs, upto) {
    const b = balances(txs, cfg.wallets, upto), debts = debtsOf(cfg, txs, upto).filter(d => !d.off).filter(d => !upto || !d.d || d.d <= upto || d.total > (+d.open || 0));
    const sum = dir => debts.reduce((s, d) => s + (d.dir === dir ? d.left : 0), 0), minus = Object.values(b.by).reduce((s, x) => s + Math.min(0, x), 0);
    const have = b.total - minus, lent = sum('lent'), owe = sum('owe') - minus;
    return { have, lent, owe, net: have + lent - owe, by: b.by, own: b.own, debts };
  }

  /* ---------- target tabungan ----------
     Uang yang disisihkan adalah catatan pindah yang diberi tanda g. Boleh ke dompet yang sama: uangnya tidak bergerak, cuma ditandai. */

  const months = days => Math.max(1, Math.round(days / 30.44));
  const saves = t => t.g ? (t.gt < 0 ? -t.a : t.a) : 0;

  function goalsOf(cfg, txs, now) {
    const [y, m, d] = split(now);
    return (cfg.goals || []).map(g => {
      const mine = txs.filter(t => t.g === g.id), saved = mine.reduce((s, t) => s + saves(t), 0), left = Math.max(0, g.a - saved), since = addDays(now, -90);
      const first = mine.reduce((x, t) => t.d < x ? t.d : x, now), recent = mine.reduce((s, t) => s + (t.d > since ? saves(t) : 0), 0);
      const pace = Math.max(0, Math.round(recent / months(diffDays(first > since ? first : since, now)))), wait = pace ? Math.ceil(left / pace) : 0;
      return { ...g, saved, left, pace, need: g.by && left ? Math.ceil(left / months(diffDays(now, g.by))) : 0, eta: left && pace && wait <= 600 ? dateOf(y, m - 1 + wait, d) : null };
    });
  }

  // Yang sudah disisihkan di tiap dompet untuk target yang masih berjalan.
  function aside(cfg, txs) {
    const live = new Set((cfg.goals || []).filter(g => !g.off).map(g => g.id)), by = {};
    for (const t of txs) if (live.has(t.g)) { const id = t.gt < 0 ? t.w : t.w2; by[id] = (by[id] || 0) + saves(t); }
    return by;
  }

  /* ---------- jatah hari ini ----------
     Uang yang tersisa (anggaran kalau diatur, kalau tidak ya saldo dompet sehari-hari yang belum disisihkan untuk target),
     dikurangi tagihan rutin yang belum dibayar, dibagi hari yang tersisa di periode bulan ini. */

  const isBill = t => t.id.startsWith('r-');

  function allowance(cfg, txs, now) {
    const p = period('month', now, cfg.start), daysLeft = diffDays(now, p.to) + 1, apart = new Set(cfg.wallets.filter(w => !daily(w)).map(w => w.id));
    let before = 0, spent = 0;
    for (const t of txs) {
      if (t.t !== 'out' || t.d < p.from || t.d > now || apart.has(t.w)) continue;
      if (t.d < now || isBill(t)) before += t.a; else spent += t.a; // tagihan rutin tidak memotong jatah hari ini
    }
    const bills = (cfg.rules || []).reduce((s, r) => s + (r.t === 'out' && !apart.has(r.w) ? cost(r) * dueDates(r, p.to).filter(d => r.ask || d > now).length : 0), 0);
    const b = balances(txs, cfg.wallets, now), kept = aside(cfg, txs);
    let saldo = b.total, set = 0;
    for (const id of apart) saldo -= b.by[id];
    for (const id in kept) if (!apart.has(id)) set += Math.max(0, kept[id]);
    const basis = cfg.budget > 0 ? 'budget' : saldo + spent > 0 ? 'saldo' : null;
    const base = basis === 'budget' ? cfg.budget - before : saldo + spent - set;
    const pool = base - bills, { step } = M.cur(), perDay = Math.floor(Math.max(0, pool) / daysLeft / step) * step;
    return { basis, period: p, daysLeft, bills, before, aside: basis === 'budget' ? 0 : set, base, pool, perDay, spent, left: perDay - spent, saldo };
  }

  /* ---------- transaksi rutin ---------- */

  function dueAt(r, k) {
    const [y, m, d] = split(r.from);
    return r.every === 'week' ? addDays(r.from, 7 * k) : r.every === 'year' ? dateOf(y + k, m - 1, d) : dateOf(y, m - 1 + k, d);
  }
  function dueDates(r, until) {
    const out = [];
    for (let k = 0, d; k < 3000 && (d = dueAt(r, k)) <= until; k++) if (!r.last || d > r.last) out.push(d);
    return out;
  }
  function nextDue(r) {
    for (let k = 0; k < 3000; k++) { const d = dueAt(r, k); if (!r.last || d > r.last) return d; }
    return null;
  }

  // Yang ditagih dalam mata uang lain (x) nilainya ikut kurs terbaru.
  const cost = r => r.x ? M.exchange(r.x[1], r.x[0], M.cur().code) : r.a;

  // Id-nya tetap untuk tiap tanggal, jadi dua perangkat yang dibuka bersamaan tidak mencatat dobel.
  const fromRule = (r, d, stamp) => ({ id: `r-${r.id}-${d}`, d, t: r.t, a: cost(r), ...(r.x ? { x: r.x } : 'raw' in r && { raw: r.raw }), c: r.c, n: r.n || '', w: r.w, w2: r.w2 || null, at: toN(d) * 864e5, up: stamp });

  // Tagihan yang ditandai ask menunggu ditekan Paid, jadi tidak dicatat sendiri.
  function runRules(rules, now, stamp, wallets = []) {
    const txs = [];
    const next = rules.map(r => {
      const due = r.ask ? [] : dueDates(r, now);
      for (const d of due) txs.push(settle(fromRule(r, d, stamp), wallets));
      return due.length ? { ...r, last: due[due.length - 1] } : r;
    });
    return { txs, rules: next };
  }

  // Yang jatuh tempo dalam sekian hari ke depan, termasuk yang sudah lewat tapi belum dibayar.
  // d = tanggal yang paling dekat, more = berapa kali lagi yang juga sudah lewat.
  function bills(cfg, now, ahead) {
    return (cfg.rules || []).map(r => { const d = nextDue(r); return d && { r, d, days: diffDays(now, d), more: Math.max(0, dueDates(r, now).length - 1), a: cost(r) }; })
      .filter(b => b && b.days <= ahead).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  }
  // Jatuh temponya ada di id, tanggal catatannya adalah hari dibayar.
  function payBill(r, due, { d, stamp, ...more }) {
    return { tx: { ...fromRule(r, due, stamp), d, at: stamp, ...more }, rule: { ...r, last: due } };
  }

  /* ---------- bantuan saat mencatat ---------- */

  const WORDS = { // Inggris dulu, lalu Indonesia
    makan: 'food breakfast brunch lunch dinner meal rice noodles chicken burger pizza sandwich salad ramen sushi pasta curry groceries supermarket makan nasi ayam mie bakso soto padang warteg sate geprek sarapan seblak gorengan lauk ikan telur bubur nasgor restaurant resto restoran kantin gofood grabfood shopeefood kfc mcd mcdonald mcdonalds hokben solaria yoshinoya marugame richeese dominos',
    kopi: 'coffee latte cappuccino tea boba snack snacks bakery donut dessert juice beer kopi jajan teh susu roti martabak cemilan cafe kafe minum donat starbucks kenangan jiwa fore tomoro kulo excelso chatime mixue haus dunkin jco breadtalk warkop',
    transport: 'petrol fuel parking toll taxi uber lyft grab bus train metro subway fare bensin pertalite pertamax ojek ojol gojek angkot krl mrt lrt parkir tol kereta travel pertamina spbu shell bluebird maxim transjakarta damri kai etoll bengkel oli pesawat flight',
    kost: 'rent electricity water internet wifi utilities bill bills gas kost kos listrik air token sewa galon pln pdam indihome biznet elpiji',
    laundry: 'laundry ironing cuci setrika',
    kuliah: 'book books tuition course class stationery photocopy printing school buku print fotokopi ukt spp modul praktikum kuliah kertas pulpen gramedia atk kursus les',
    pulsa: 'data phone sim topup pulsa kuota paket telkomsel indosat im3 xl axis smartfren',
    belanja: 'shopping clothes shoes shirt soap shampoo toothpaste amazon ikea shopee tokopedia indomaret alfamart belanja sabun sampo odol baju celana sepatu alfamidi superindo hypermart transmart lottemart minimarket swalayan mart lawson familymart uniqlo miniso lazada blibli kaos jaket',
    hiburan: 'movie cinema concert game games karaoke netflix spotify steam film bioskop nonton konser main futsal xxi cgv cinepolis timezone youtube disney',
    sehat: 'medicine doctor dentist pharmacy clinic hospital vitamin vitamins gym obat dokter apotek klinik guardian watsons farma k24 rsud puskesmas halodoc',
    saku: 'allowance pocket mom dad parents kiriman saku ortu mama papa ayah ibu', gaji: 'salary payday paycheck wage gaji upah', beasiswa: 'scholarship stipend grant beasiswa',
    kerja: 'freelance project fee commission tips proyek honor', hadiah: 'gift birthday hadiah kado',
  };

  function guess(txs, type, text, cats) {
    const q = String(text || '').trim().toLowerCase();
    if (q.length < 2) return null;
    const recent = txs.filter(t => t.t === type && t.n && t.c).sort((a, b) => order(b, a));
    const hit = recent.find(t => t.n.toLowerCase() === q) || (q.length > 2 && recent.find(t => ` ${t.n.toLowerCase()}`.includes(` ${q}`)));
    if (hit) return hit.c;
    const words = q.split(/[^a-z0-9]+/);
    const c = (cats || []).find(k => k.t === type && WORDS[k.id] && WORDS[k.id].split(' ').some(w => words.includes(w)));
    return c ? c.id : null;
  }

  function frequent(txs, type, max = 6) {
    const map = new Map();
    for (const t of txs.filter(x => x.t === type).sort((a, b) => order(b, a)).slice(0, 400)) {
      const k = `${t.n.trim().toLowerCase()}|${t.c}|${t.a}`, e = map.get(k);
      if (e) e.count++; else map.set(k, { t, count: 1 });
    }
    return [...map.values()].filter(e => e.count > 1).sort((a, b) => b.count - a.count || order(b.t, a.t)).slice(0, max).map(e => e.t);
  }

  /* ---------- setelan awal ---------- */

  // Teks yang dipotong tidak boleh menyisakan separuh emoji. Separuhnya, dan karakter nol, ditolak server, lalu semua kiriman ikut tertahan.
  const cut = (x, max) => String(x ?? '').slice(0, max).replace(/[\p{Cs}\0]/gu, '');

  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  // cur = mata uang yang tampil. base dan rates diurus simpan.js: mata uang tempat semua jumlah disimpan, dan kurs ke mata uang lain.
  const defaults = () => ({
    v: 2, cur: 'IDR', base: 'IDR', rates: [], theme: 'leather', mode: 'auto', lang: 'en', budget: 0, start: 1, ready: false, rules: [], goals: [], debts: [],
    wallets: [
      { id: 'tunai', name: 'Cash', icon: 'banknote', open: 0, kind: 'cash' },
      { id: 'bank', name: 'Bank', icon: 'landmark', open: 0, kind: 'bank' },
      { id: 'ewallet', name: 'E-wallet', icon: 'smartphone', open: 0, kind: 'ewallet' },
    ],
    cats: [
      ['makan', 'Food', 'utensils'], ['kopi', 'Coffee & snacks', 'coffee'], ['transport', 'Transport', 'bike'], ['kost', 'Rent & bills', 'bed-double'],
      ['belanja', 'Shopping', 'shopping-bag'], ['kuliah', 'Education', 'book-open'], ['pulsa', 'Phone & data', 'signal'], ['laundry', 'Laundry', 'washing-machine'],
      ['hiburan', 'Entertainment', 'ticket'], ['sehat', 'Health', 'heart-pulse'], ['lain', 'Other', 'ellipsis'],
    ].map(([id, name, icon]) => ({ id, name, icon, t: 'out', lim: 0 })).concat([
      ['saku', 'Allowance', 'hand-coins'], ['gaji', 'Salary', 'briefcase'], ['beasiswa', 'Scholarship', 'graduation-cap'],
      ['kerja', 'Side job', 'wrench'], ['hadiah', 'Gift', 'gift'], ['lain-in', 'Other', 'ellipsis'],
    ].map(([id, name, icon]) => ({ id, name, icon, t: 'in', lim: 0 }))),
  });

  return {
    ...M, monthName, mon, dayName, addDays, diffDays, weekday, isDate, today, toN, dateOf, shortDate, longDate, dayLabel, spanLabel,
    period, range, shift, periodLabel, compareRange, KINDS, daily, settle, lens,
    order, isDebt, effect, balances, statement, nameOf, kind, title, mutasi, totals, byCategory, series, history,
    debtsOf, worth, goalsOf, aside, allowance, cost, dueDates, nextDue, runRules, bills, payBill, guess, frequent, cut, newId, defaults,
  };
});
