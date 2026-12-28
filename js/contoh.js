// Data contoh untuk melihat-lihat: tiga bulan catatan seorang mahasiswa, dalam mata uang yang sedang dipakai. Tidak pernah disimpan.
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./inti.js') : root.MT.core);
  if (node) module.exports = api; else root.MT.sample = api;
})(typeof self !== 'undefined' ? self : globalThis, function (C) {
  'use strict';

  // Catatan dan namanya memakai bahasa yang sedang dipilih. Kalau bahasanya diganti sesudah itu, isinya tetap, sama seperti catatan sungguhan.
  return function sample(now) {
    const { tr } = C;
    // Harga ditulis dalam satuan yang nilainya mirip di semua negara: Rp1.000, $1, ¥100.
    const { code, step } = C.cur(), unit = 2 * step, cafe = code === 'IDR' ? { lo: 8, hi: 22, cup: 18, lim: 200 } : { lo: 3, hi: 8, cup: 5, lim: 65 };
    // [kategori, catatan, harga terendah, harga tertinggi, peluang per hari, dompet yang dipakai]
    const HABITS = [
      ['makan', ['Lunch', 'Fried rice', 'Chicken bowl', 'Noodle soup', 'Sandwich'], 14, 24, .95, 'tunai'],
      ['makan', ['Dinner', 'Ramen', 'Burger', 'Curry rice'], 15, 26, .6, 'tunai'],
      ['kopi', ['Iced latte', 'Iced latte', 'Toast', 'Iced tea'], cafe.lo, cafe.hi, .45, 'ewallet'],
      ['transport', ['Petrol', 'Parking', 'Taxi'], 5, 30, .3, 'ewallet'],
      ['belanja', ['Supermarket', 'Soap and shampoo', 'T-shirt'], 18, 95, .12, 'bank'],
      ['laundry', ['Wash and fold'], 20, 28, .14, 'tunai'],
      ['kuliah', ['Printing', 'Notebooks'], 6, 25, .12, 'tunai'],
      ['hiburan', ['Cinema', 'Bowling', 'Karaoke'], 25, 60, .07, 'ewallet'],
      ['sehat', ['Vitamins', 'Cold medicine'], 12, 40, .03, 'tunai'],
    ];
    let seed = 20;
    const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647, pick = list => list[Math.floor(rnd() * list.length)];
    const first = C.shift(C.shift(C.period('month', now, 1), -1), -1).from;
    const day = (month, d) => `${month.slice(0, 8)}${String(d).padStart(2, '0')}`;
    // Tagihan yang sebentar lagi jatuh tempo, tanggalnya ada di semua bulan
    const soon = n => { let d = C.addDays(now, n); while (+d.slice(8) > 28) d = C.addDays(d, 1); return d; }, monthly = d => C.shift(C.period('month', d, +d.slice(8)), -3, +d.slice(8)).from;
    const bill = soon(3), net = soon(2), abroad = code === 'USD' ? 'EUR' : 'USD'; // mata uang untuk contoh dompet valas dan belanja di luar negeri
    const cfg = {
      ...C.defaults(), cur: code, base: code, ready: true, up: 1,
      rules: [
        { id: 'kost', t: 'out', a: 750 * unit, c: 'kost', n: tr`Room rent`, w: 'bank', w2: null, every: 'month', from: day(first, 3), last: null },
        { id: 'data', t: 'out', a: 50 * unit, c: 'pulsa', n: tr`Phone plan`, w: 'ewallet', w2: null, every: 'month', from: monthly(bill), last: null },
        { id: 'net', t: 'out', a: 60 * unit, c: 'kost', n: tr`Internet`, w: 'bank', w2: null, every: 'month', from: monthly(net), last: C.shift(C.period('month', net, +net.slice(8)), -1, +net.slice(8)).from, ask: true },
      ],
      goals: [
        { id: 'trip', name: tr`Beach trip`, icon: 'plane-takeoff', a: 2000 * unit, by: C.shift(C.period('month', now, 1), 5).to, w: 'simpan' },
        { id: 'hp', name: tr`New phone`, icon: 'smartphone', a: 3500 * unit, by: null, w: 'simpan' },
      ],
      debts: [
        { id: 'd-sam', who: 'Sam', dir: 'owe', open: 0, d: C.addDays(now, -24), due: C.addDays(now, 6), n: tr`Bike repair` },
        { id: 'd-alex', who: 'Alex', dir: 'lent', open: 0, d: C.addDays(now, -11), due: null, n: tr`Concert ticket` },
      ],
    };
    cfg.wallets = cfg.wallets.map(w => ({ ...w, open: { tunai: 180, bank: 1900, ewallet: 145 }[w.id] * unit })).concat([
      { id: 'simpan', name: tr`Savings`, icon: 'piggy-bank', kind: 'saving', open: 600 * unit },
      { id: 'jalan', name: tr`Travel`, icon: 'plane-takeoff', kind: 'bank', cur: abroad, fo: 24000, open: C.exchange(24000, abroad, code) },
    ]);
    cfg.cats = cfg.cats.map(k => k.id === 'kopi' ? { ...k, lim: cafe.lim * unit } : k);

    const run = C.runRules(cfg.rules, now, 1), saldo = Object.fromEntries(cfg.wallets.map(w => [w.id, w.open])), txs = [];
    cfg.rules = run.rules;
    const add = t => {
      txs.push({ ...C.settle({ c: null, n: '', w2: null, up: 1, ...t }, cfg.wallets), id: t.id || `c${txs.length}`, at: t.at || C.toN(t.d) * 864e5 + txs.length % 100 });
      saldo[t.w] += t.t === 'in' ? t.a : -t.a; // utang ikut terhitung di sini tapi tidak dipakai
      if (t.w2) saldo[t.w2] += t.a;
    };
    for (let d = first; d <= now; d = C.addDays(d, 1)) {
      const date = +d.slice(8), weekend = [0, 6].includes(C.weekday(d));
      if (date === 1) add({ d, t: 'in', a: 2700 * unit, c: 'saku', n: tr`Monthly allowance`, w: 'bank' });
      if (date === 18) add({ d, t: 'in', a: pick([250, 300, 400]) * unit, c: 'kerja', n: tr`Poster design`, w: 'bank' });
      for (const t of run.txs.filter(x => x.d === d)) add(t);
      if (date === 2) { add({ d, t: 'move', a: 250 * unit, w: 'bank', w2: 'simpan', g: 'trip' }); add({ d, t: 'move', a: 150 * unit, w: 'bank', w2: 'simpan', g: 'hp' }); }
      if (date === 12) add({ d, t: 'out', a: C.exchange(1200, abroad, code), x: [abroad, 1200], c: 'kuliah', n: tr`Online course`, w: 'bank' });
      if (d === cfg.debts[0].d) add({ d, t: 'move', a: 120 * unit, w: 'd-sam', w2: 'bank' });
      if (d === cfg.debts[1].d) add({ d, t: 'move', a: 75 * unit, w: 'bank', w2: 'd-alex' });
      if (saldo.tunai < 90 * unit) add({ d, t: 'move', a: 300 * unit, w: 'bank', w2: 'tunai' });
      if (saldo.ewallet < 130 * unit) add({ d, t: 'move', a: 200 * unit, w: 'bank', w2: 'ewallet' });
      for (const [c, names, lo, hi, chance, w] of HABITS) {
        if (rnd() > chance * (weekend && c !== 'kuliah' ? 1.25 : 1) || (d === now && c !== 'makan' && c !== 'kopi')) continue;
        const n = pick(names), a = { 'Iced latte': cafe.cup, Parking: 2, Lunch: 15 }[n] || Math.round(2 * (lo + rnd() * (hi - lo))) / 2;
        add({ d, t: 'out', a: a * unit, c, n: tr(n), w });
      }
    }
    // Anggaran contoh dibuat pas supaya jatah hari ini terlihat wajar, tanggal berapa pun dibuka.
    const a = C.allowance({ ...cfg, budget: 1 }, txs, now);
    cfg.budget = Math.round((a.before + a.bills + 118 * unit * a.daysLeft) / (50 * unit)) * 50 * unit;

    const docs = { config: cfg };
    for (const { id, ...t } of txs) { const m = 'm-' + t.d.slice(0, 7); (docs[m] = docs[m] || { items: {} }).items[id] = t; }
    return docs;
  };
});
