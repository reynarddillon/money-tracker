// Laporan arus kas, kekayaan bersih dari waktu ke waktu, tren, dan ramalan.
// Tidak menyentuh layar maupun penyimpanan, jadi bisa dites sendiri.
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./inti.js') : root.MT.core);
  if (node) module.exports = api; else root.MT.outlook = api;
})(typeof self !== 'undefined' ? self : globalThis, function (C) {
  'use strict';

  const sum = (list, f = x => x) => list.reduce((s, x) => s + f(x), 0);
  const fixed = t => t.id.startsWith('r-'); // dicatat dari tagihan atau transaksi rutin

  /* ---------- arus kas ---------- */

  function flow(cfg, txs, p, now) {
    const s = C.statement(txs, cfg.wallets, { from: p.from, to: p.to }), dir = new Map((cfg.debts || []).map(d => [d.id, d.dir]));
    const r = { open: s.open, in: s.in, out: s.out, net: s.in - s.out, borrowed: 0, repaid: 0, lent: 0, returned: 0, adj: s.adj, fx: 0, close: s.close };
    for (const { tx: t } of s.rows) if (t.t === 'move' && (C.isDebt(t.w) || C.isDebt(t.w2))) {
      const got = C.isDebt(t.w), owe = dir.get(got ? t.w : t.w2) === 'owe';
      r[owe ? (got ? 'borrowed' : 'repaid') : got ? 'returned' : 'lent'] += t.a;
    }
    // Saldo dompet valas dicatat dengan kurs hari itu. Di periode berjalan nilainya disamakan dengan kurs sekarang.
    if (p.to >= now) { const total = C.balances(txs, cfg.wallets, now).total; r.fx = total - C.statement(txs, cfg.wallets, { from: p.from, to: now }).close; r.close += r.fx; }
    for (const [k, type] of [['ins', 'in'], ['outs', 'out']]) r[k] = C.byCategory(txs, cfg.cats, { from: p.from, to: p.to, type });
    return r;
  }

  /* ---------- kekayaan bersih ----------
     Satu titik tiap akhir periode bulanan dan satu untuk hari ini. Dompet valas dinilai dengan kurs sekarang di semua titik,
     jadi garisnya naik turun karena uangnya, bukan karena kursnya. */

  function path(cfg, txs, now, max = 24) {
    const start = cfg.start || 1, list = [...txs].sort(C.order), ends = [];
    let p = C.period('month', now, start);
    for (const first = list.length ? list[0].d : now; ends.length < max && (!ends.length || p.to >= first); p = C.shift(p, -1, start)) ends.unshift(p.to > now ? now : p.to);

    const code = C.cur().code, by = {}, own = {}, abroad = {}, debt = {};
    for (const w of cfg.wallets) { by[w.id] = +w.open || 0; if (w.cur) { own[w.id] = +w.fo || 0; abroad[w.id] = w.cur; } }
    for (const d of cfg.debts || []) if (!d.off) debt[d.id] = { dir: d.dir, d: d.d, open: +d.open || 0, total: +d.open || 0, paid: 0 };
    let lost = 0, i = 0;
    const add = (id, sign, a, o) => {
      if (id in debt) { if ((debt[id].dir === 'owe') === (sign > 0)) debt[id].paid += a; else debt[id].total += a; } else if (id in by) {
        by[id] += sign * a;
        if (id in own) own[id] += sign * (o !== undefined ? o : C.exchange(a, code, abroad[id]));
      } else if (!C.isDebt(id)) lost += sign * a;
    };
    return ends.map(d => {
      for (; i < list.length && list[i].d <= d; i++) {
        const t = list[i];
        if (t.t === 'move') { if (t.w !== t.w2) { add(t.w, -1, t.a, t.o); add(t.w2, 1, t.a, t.o2); } } else {
          add(t.w, t.t === 'out' ? -1 : 1, t.a, t.o);
          if (t.b in debt && t.t === 'out') debt[t.b].paid += t.a;
        }
      }
      let plus = Math.max(0, lost), minus = Math.min(0, lost);
      for (const id in by) { const x = id in own ? C.exchange(own[id], abroad[id], code) : by[id]; if (x > 0) plus += x; else minus += x; }
      const left = dir => sum(Object.values(debt), x => x.dir === dir && (!x.d || x.d <= d || x.total > x.open) ? Math.max(0, x.total - x.paid) : 0);
      const lent = left('lent'), owe = left('owe') - minus;
      return { d, have: plus, lent, owe, net: plus + lent - owe };
    });
  }

  /* ---------- ramalan ----------
     Belanja harian diramal dari rata-rata 120 hari terakhir (yang baru lebih berbobot), di luar tagihan rutin yang tanggal dan
     jumlahnya sudah pasti. Pembelian sangat besar yang cuma sekali tidak dianggap kebiasaan. */

  const NEED = 15; // hari catatan sebelum berani meramal
  // Lebar rentangnya. Sisi borosnya lebih lebar, karena belanja mendadak lebih sering menambah daripada mengurangi (diuji balik dengan data acak).
  const LESS = 1.28, MORE = 2.2;
  const mean = l => l.length ? sum(l) / l.length : 0;
  const spread = l => { const m = mean(l); return l.length > 1 ? Math.sqrt(sum(l, x => (x - m) ** 2) / (l.length - 1)) : 0; };
  const middle = l => { const s = [...l].sort((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

  function habit(txs, now, age) {
    const n = Math.min(age, 120), day = new Array(n).fill(0); // day[0] = kemarin
    for (const t of txs) { const i = C.diffDays(t.d, now) - 1; if (t.t === 'out' && !fixed(t) && i >= 0 && i < n) day[i] += t.a; }
    const cap = [...day].sort((a, b) => b - a)[Math.max(1, Math.floor(n * .025))], calm = day.map(x => Math.min(x, cap));
    const w = calm.map((_, i) => .5 ** (i / 45));
    return { mean: Math.round(sum(calm.map((x, i) => x * w[i])) / sum(w)), sd: spread(calm) };
  }

  function forecast(cfg, txs, now, ahead = 3) {
    const flows = txs.filter(t => (t.t === 'out' || t.t === 'in') && t.d <= now), first = flows.reduce((d, t) => t.d < d ? t.d : d, now), age = C.diffDays(first, now);
    if (age < NEED) return { enough: false, days: Math.max(1, NEED - age - 1) };
    const start = cfg.start || 1, p = C.period('month', now, start), { mean: daily, sd } = habit(flows, now, age), rules = cfg.rules || [];
    const between = (t, from, to, more = () => true) => sum(flows, x => x.t === t && x.d >= from && x.d <= to && more(x) ? x.a : 0), free = x => !fixed(x);
    const due = (t, from, to) => sum(rules, r => r.t === t ? C.cost(r) * C.dueDates(r, to).filter(d => d >= from).length : 0);

    // Bulan-bulan lalu yang tercatat utuh
    const full = [];
    for (let q = C.shift(p, -1, start); full.length < 6 && C.diffDays(q.from, first) <= 5 && q.to >= first; q = C.shift(q, -1, start)) full.push(q);
    const pay = full.map(q => between('in', q.from, q.to, free)), usualPay = pay.length > 2 ? middle(pay) : pay.length ? mean(pay) : between('in', p.from, now, free), paySd = pay.length > 2 ? spread(pay) : 0;

    const left = C.diffDays(now, p.to), soFar = between('out', p.from, now), today = between('out', now, now, free), next = C.addDays(now, 1);
    const bills = due('out', '0000', p.to), rest = Math.max(0, daily - today) + daily * left, doubt = sd * Math.sqrt(left + 1), expected = soFar + rest + bills;
    const income = between('in', p.from, now), more = Math.max(0, usualPay - between('in', p.from, now, free)) + due('in', next, p.to);
    let saldo = C.balances(txs, cfg.wallets, now).total + more - rest - bills, vary = sd ** 2 * (left + 1);
    const month = { from: p.from, to: p.to, left, soFar, expected, low: Math.max(soFar + bills, Math.round(expected - LESS * doubt)), high: Math.round(expected + MORE * doubt), income, more, saldo };
    const months = [];
    for (let i = 1, q = p; i <= ahead; i++) {
      q = C.shift(q, 1, start);
      const out = daily * q.days + due('out', q.from, q.to), inn = Math.round(usualPay) + due('in', q.from, q.to);
      saldo += inn - out; vary += sd ** 2 * q.days + paySd ** 2;
      months.push({ from: q.from, to: q.to, in: inn, out, net: inn - out, saldo, bottom: Math.round(saldo - MORE * Math.sqrt(vary)), top: Math.round(saldo + LESS * Math.sqrt(vary)) });
    }
    // Kalau tiap bulan lebih banyak keluar daripada masuk: kira-kira kapan uangnya habis
    const have = C.balances(txs, cfg.wallets, now).total, lose = -sum(months, m => m.net) / (sum(months, m => C.diffDays(m.from, m.to) + 1) || 1), days = lose > 0 && have > 0 ? Math.floor(have / lose) : Infinity;
    return { enough: true, daily, since: C.addDays(now, -Math.min(age, 120)), month, months, usual: full.length ? Math.round(mean(full.slice(0, 3).map(q => between('out', q.from, q.to)))) : 0, empty: days <= 365 ? C.addDays(now, days) : null };
  }

  /* ---------- tren ----------
     30 hari terakhir dibandingkan dengan rata-rata 30 hari dari tiga bulan sebelumnya. Tagihan rutin tidak ikut, jumlahnya memang tetap. */

  function trends(cfg, txs, now) {
    const flows = txs.filter(t => t.t === 'out' && !fixed(t) && t.d <= now), first = flows.reduce((d, t) => t.d < d ? t.d : d, now), base = Math.min(90, C.diffDays(first, now) + 1 - 30);
    if (base < 15) return [];
    const cut = C.addDays(now, -30), start = C.addDays(cut, -base), map = new Map();
    for (const t of flows) if (t.d > start) { const r = map.get(t.c) || map.set(t.c, { id: t.c, cat: cfg.cats.find(k => k.id === t.c) || null, recent: 0, usual: 0, count: 0 }).get(t.c); r[t.d > cut ? 'recent' : 'usual'] += t.a; r.count++; }
    const all = [...map.values()].map(r => { const usual = Math.round(r.usual * 30 / base); return { ...r, usual, diff: r.recent - usual }; }), total = sum(all, r => r.recent);
    return all.filter(r => r.count > 2 && Math.abs(r.diff) >= Math.max(total * .04, 4 * C.cur().step) && Math.abs(r.diff) >= r.usual * .1).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || b.diff - a.diff);
  }

  return { flow, path, forecast, trends, NEED };
});
