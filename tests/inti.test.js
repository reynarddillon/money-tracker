// Jalankan dari folder proyek: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/inti.js');

const eq = assert.deepEqual;
const tx = (id, d, t, a, w = 'tunai', more = {}) =>
  ({ id, d, t, a, w, w2: null, c: t === 'out' ? 'makan' : t === 'in' ? 'saku' : null, n: '', at: 0, up: 0, ...more });

test('tanggal', () => {
  eq(C.addDays('2026-12-31', 1), '2027-01-01');
  eq(C.addDays('2028-03-01', -1), '2028-02-29');
  eq(C.diffDays('2026-12-28', '2027-01-03'), 6);
  eq([C.isDate('2026-02-29'), C.isDate('2028-02-29'), C.isDate('28/12/2026')], [false, true, false]);
});

test('periode bulan mengikuti tanggal mulai', () => {
  const p = C.period('month', '2026-12-28', 1);
  eq([p.from, p.to, p.days, C.periodLabel(p)], ['2026-12-01', '2026-12-31', 31, 'December 2026']);
  const g = C.period('month', '2026-12-28', 25);
  eq([g.from, g.to, C.periodLabel(g)], ['2026-12-25', '2027-01-24', '25 Dec 2026 – 24 Jan 2027']);
  const h = C.period('month', '2026-12-10', 25);
  eq([h.from, h.to, C.periodLabel(h)], ['2026-11-25', '2026-12-24', '25 Nov – 24 Dec 2026']);
});

test('periode lain dan geser maju mundur', () => {
  const w = C.period('week', '2026-12-27', 1); // Minggu, jadi masuk pekan yang mulai Senin 21
  eq([w.from, w.to], ['2026-12-21', '2026-12-27']);
  eq(C.period('week', '2026-12-28', 1).from, '2026-12-28');
  eq([C.period('year', '2026-05-05', 1).from, C.period('year', '2026-05-05', 1).to], ['2026-01-01', '2026-12-31']);
  eq(C.shift(C.period('month', '2027-01-15', 1), -1, 1).from, '2026-12-01');
  eq(C.shift(C.period('month', '2026-12-28', 25), -1, 25).from, '2026-11-25');
  eq(C.shift(C.period('week', '2026-12-28', 1), -1, 1).from, '2026-12-21');
  const r = C.range('2026-12-01', '2026-12-10');
  eq([r.days, C.shift(r, -1, 1).from, C.shift(r, -1, 1).to], [10, '2026-11-21', '2026-11-30']);
});

const wallets = [{ id: 'tunai', name: 'Tunai', open: 100000 }, { id: 'bank', name: 'Bank', open: 1000000 }];
const ledger = [
  tx('e', '2026-12-04', 'adj', -5000),
  tx('a', '2026-11-30', 'out', 20000),
  tx('b', '2026-12-01', 'in', 1500000, 'bank'),
  tx('c', '2026-12-02', 'move', 200000, 'bank', { w2: 'tunai' }),
  tx('d', '2026-12-03', 'out', 25000),
];

test('mutasi semua dompet: saldo awal + masuk - keluar = saldo akhir', () => {
  const s = C.statement(ledger, wallets, { from: '2026-12-01', to: '2026-12-31' });
  eq([s.open, s.in, s.out, s.move, s.adj, s.close], [1080000, 1500000, 25000, 0, -5000, 2550000]);
  eq(s.rows.map(r => [r.tx.id, r.delta, r.saldo]),
    [['b', 1500000, 2580000], ['c', 0, 2580000], ['d', -25000, 2555000], ['e', -5000, 2550000]]);
});

test('mutasi satu dompet menghitung uang pindahan', () => {
  const s = C.statement(ledger, wallets, { from: '2026-12-01', to: '2026-12-31', wallet: 'tunai' });
  eq([s.open, s.in, s.out, s.move, s.adj, s.close], [80000, 0, 25000, 200000, -5000, 250000]);
  eq(s.rows.map(r => r.saldo), [280000, 255000, 250000]);
});

test('urutan dalam satu hari memakai jam catat', () => {
  const s = C.statement([tx('z', '2026-12-05', 'out', 1000, 'tunai', { at: 20 }), tx('y', '2026-12-05', 'out', 2000, 'tunai', { at: 10 })],
    wallets, { from: '2026-12-05', to: '2026-12-05' });
  eq(s.rows.map(r => r.tx.id), ['y', 'z']);
});

test('saldo sekarang tidak menghitung catatan bertanggal besok', () => {
  const b = C.balances([...ledger, tx('f', '2026-12-29', 'out', 9000)], wallets, '2026-12-28');
  eq([b.total, b.by.tunai, b.by.bank], [2550000, 250000, 2300000]);
});

test('pindah dompet dan penyesuaian bukan pengeluaran', () => {
  eq(C.totals(ledger, '2026-12-01', '2026-12-31'), { in: 1500000, out: 25000, count: 2 });
});

test('kategori paling boros', () => {
  const cats = [{ id: 'makan', name: 'Makan', t: 'out' }, { id: 'kopi', name: 'Jajan & kopi', t: 'out' }, { id: 'ojol', name: 'Transport', t: 'out' }];
  const list = [
    tx('1', '2026-12-01', 'out', 50000, 'tunai', { c: 'makan' }),
    tx('2', '2026-12-02', 'out', 20000, 'tunai', { c: 'kopi' }), tx('3', '2026-12-03', 'out', 15000, 'tunai', { c: 'kopi' }), tx('4', '2026-12-04', 'out', 10000, 'tunai', { c: 'kopi' }),
    tx('5', '2026-12-04', 'out', 30000, 'tunai', { c: 'ojol' }),
    tx('6', '2026-11-04', 'out', 60000, 'tunai', { c: 'makan' }), tx('7', '2026-11-04', 'out', 5000, 'tunai', { c: 'ojol' }),
  ];
  const q = by => C.byCategory(list, cats, { from: '2026-12-01', to: '2026-12-31', prevFrom: '2026-11-01', prevTo: '2026-11-30', by });
  eq(q('total').map(r => [r.id, r.total, r.count, r.prev, Math.round(r.share * 100)]),
    [['makan', 50000, 1, 60000, 40], ['kopi', 45000, 3, 0, 36], ['ojol', 30000, 1, 5000, 24]]);
  eq(q('count').map(r => r.id), ['kopi', 'makan', 'ojol']);
  eq(q('rise').map(r => r.id), ['kopi', 'ojol', 'makan']); // naik 45rb, naik 25rb, turun 10rb
});

test('jatah harian dari anggaran', () => {
  const s = { budget: 2000000, start: 1, wallets, rules: [] };
  const list = [tx('1', '2026-12-05', 'out', 1400000), tx('2', '2026-12-28', 'out', 35000), tx('3', '2026-11-05', 'out', 999999)];
  const j = C.allowance(s, list, '2026-12-28');
  eq([j.basis, j.daysLeft, j.perDay, j.spent, j.left], ['budget', 4, 150000, 35000, 115000]);
});

test('jatah harian dari saldo, dikurangi tagihan rutin yang akan datang', () => {
  const s = { budget: 0, start: 1, wallets: [{ id: 'tunai', name: 'Tunai', open: 435000 }], rules: [] };
  const list = [tx('1', '2026-12-28', 'out', 35000)];
  const j = C.allowance(s, list, '2026-12-28');
  eq([j.basis, j.perDay, j.left], ['saldo', 108500, 73500]); // 435.000 / 4 = 108.750, dibulatkan ke bawah
  const rule = { id: 'r', t: 'out', a: 100000, c: 'kost', n: '', w: 'tunai', w2: null, every: 'month', from: '2026-11-30', last: '2026-11-30' };
  const k = C.allowance({ ...s, rules: [rule] }, list, '2026-12-28');
  eq([k.bills, k.perDay], [100000, 83500]);
});

test('tagihan rutin yang jatuh hari ini tidak dianggap boros hari ini', () => {
  const s = { budget: 0, start: 1, wallets: [{ id: 'bank', name: 'Bank', open: 1200000 }], rules: [] };
  const list = [tx('r-k-2026-12-28', '2026-12-28', 'out', 800000, 'bank'), tx('1', '2026-12-28', 'out', 10000, 'bank')];
  const j = C.allowance(s, list, '2026-12-28');
  eq([j.spent, j.perDay, j.left], [10000, 100000, 90000]); // sisa 400.000 dibagi 4 hari
});

test('jatah belum bisa dihitung tanpa anggaran dan tanpa saldo', () => {
  eq(C.allowance({ budget: 0, start: 1, wallets: [{ id: 'tunai', open: 0 }], rules: [] }, [tx('1', '2026-12-28', 'out', 5000)], '2026-12-28').basis, null);
});

test('transaksi rutin: tanggal 31 mundur ke akhir bulan', () => {
  const r = { id: 'k', every: 'month', from: '2026-10-31', last: null };
  eq(C.dueDates(r, '2026-12-28'), ['2026-10-31', '2026-11-30']);
  eq(C.dueDates({ ...r, last: '2026-11-30' }, '2027-01-31'), ['2026-12-31', '2027-01-31']);
  eq(C.dueDates({ id: 'w', every: 'week', from: '2026-12-14', last: '2026-12-14' }, '2026-12-28'), ['2026-12-21', '2026-12-28']);
  eq(C.dueDates({ id: 'y', every: 'year', from: '2024-02-29', last: '2024-02-29' }, '2026-03-01'), ['2025-02-28', '2026-02-28']);
  eq(C.nextDue({ ...r, last: '2026-11-30' }), '2026-12-31');
});

test('transaksi rutin dicatat sekali saja walau dibuka di dua perangkat', () => {
  const rule = { id: 'k', t: 'out', a: 800000, c: 'kost', n: 'Kost', w: 'bank', w2: null, every: 'month', from: '2026-11-01', last: '2026-11-01' };
  const one = C.runRules([rule], '2026-12-28', 111), two = C.runRules([rule], '2026-12-28', 222);
  eq(one.txs.map(t => [t.id, t.d, t.a]), [['r-k-2026-12-01', '2026-12-01', 800000]]);
  eq(two.txs[0].id, one.txs[0].id);
  eq(one.rules[0].last, '2026-12-01');
  eq(C.runRules(one.rules, '2026-12-28', 333).txs, []);
});

test('tebak kategori dan catatan yang sering dipakai', () => {
  const list = [
    tx('1', '2026-12-01', 'out', 18000, 'tunai', { c: 'kopi', n: 'Kopi susu', at: 1 }),
    tx('2', '2026-12-02', 'out', 18000, 'tunai', { c: 'kopi', n: 'kopi susu', at: 2 }),
    tx('3', '2026-12-03', 'out', 25000, 'tunai', { c: 'makan', n: 'Warteg', at: 3 }),
  ];
  eq(C.guess(list, 'out', 'kopi susu'), 'kopi');
  eq(C.guess(list, 'out', 'KOPI'), 'kopi');
  eq(C.guess(list, 'out', 'sepatu'), null);
  eq(['petrol', 'bensin', 'GoFood dinner', 'warteg pak budi'].map(n => C.guess([], 'out', n, C.defaults().cats)), ['transport', 'transport', 'makan', 'makan']);
  eq(C.guess([], 'in', 'salary december', C.defaults().cats), 'gaji');
  // Nama toko dari struk yang dipindai
  eq(['Kimia Farma', 'Starbucks Dago', 'SPBU Pertamina', 'PLN', 'Telkomsel', 'Cinema XXI', 'Superindo', 'HokBen', 'warung kopi', 'Bu Tini'].map(n => C.guess([], 'out', n, C.defaults().cats)), ['sehat', 'kopi', 'transport', 'kost', 'pulsa', 'hiburan', 'belanja', 'makan', 'kopi', null]);
  eq(C.frequent(list, 'out').map(x => [x.n, x.a]), [['kopi susu', 18000]]); // hanya yang berulang
});

test('deret grafik per hari dan per bulan', () => {
  const m = C.series(ledger, wallets, C.period('month', '2026-12-10', 1));
  eq([m.length, m[2].out, m[0].in, m[0].saldo, m[30].saldo], [31, 25000, 1500000, 2580000, 2550000]);
  const y = C.series(ledger, wallets, C.period('year', '2026-12-10', 1));
  eq([y.length, y[10].out, y[11].out, y[11].in], [12, 20000, 25000, 1500000]);
});

test('riwayat per periode, terbaru dulu', () => {
  const h = C.history(ledger, 'month', 1, '2026-12-28');
  eq(h.map(p => [p.from, p.in, p.out, p.net]), [['2026-12-01', 1500000, 25000, 1475000], ['2026-11-01', 0, 20000, -20000]]);
  eq(C.history([], 'month', 1, '2026-12-28').length, 1);
});

test('pembanding periode lalu memakai jumlah hari yang sama', () => {
  eq(C.compareRange(C.period('month', '2026-12-28', 1), 1, '2026-12-28'), { from: '2026-11-01', to: '2026-11-28', partial: true });
  eq(C.compareRange(C.period('month', '2026-11-28', 1), 1, '2026-12-28'), { from: '2026-10-01', to: '2026-10-31', partial: false });
});

test('nama transaksi: catatan dulu, lalu kategori atau arah pindahnya', () => {
  const cfg = C.defaults(), move = tx('m', '2026-12-01', 'move', 5000, 'tunai', { w2: 'bank' });
  eq(C.title(tx('a', '2026-12-01', 'out', 1), cfg), 'Food');
  eq(C.title(tx('a', '2026-12-01', 'out', 1, 'tunai', { n: 'warteg' }), cfg), 'warteg');
  eq([null, 'tunai', 'bank'].map(w => C.title(move, cfg, w)), ['Cash to Bank', 'Transfer to Bank', 'Transfer from Cash']);
  eq(C.title(tx('a', '2026-12-01', 'adj', -5), cfg), 'Balance adjustment');
  eq(C.title(tx('a', '2026-12-01', 'out', 1, 'tunai', { c: 'hilang' }), cfg), 'Uncategorized');
});

test('saringan mutasi: jenis, kategori, dan kata kunci, saldo tetap saldo yang sebenarnya', () => {
  const cfg = { ...C.defaults(), wallets };
  const all = C.mutasi(ledger, cfg, { from: '2026-12-01', to: '2026-12-31' });
  eq([all.filtered, all.rows.length], [false, C.statement(ledger, wallets, { from: '2026-12-01', to: '2026-12-31' }).rows.length]);
  const out = C.mutasi(ledger, cfg, { from: '2026-12-01', to: '2026-12-31', type: 'out' });
  eq([out.filtered, out.in, out.out], [true, 0, 25000]);
  eq(out.rows[0].saldo, all.rows.find(r => r.tx.t === 'out').saldo);
  const by = q => C.mutasi(ledger, cfg, { from: '2026-01-01', to: '2026-12-31', q }).rows.map(r => r.tx.t);
  eq(by('FOOD'), ['out', 'out']);
  for (const q of ['25.000', '25000', 'Rp25.000', 'idr 25.000']) eq(by(q), ['out'], q);
  eq(by('tidak ada'), []);
});

test('saringan tanpa kategori: hanya pemasukan dan pengeluaran yang belum diberi kategori', () => {
  const cfg = { ...C.defaults() }, list = [
    tx('a', '2026-12-01', 'out', 10000, 'tunai', { c: null }), tx('b', '2026-12-02', 'out', 5000),
    tx('c', '2026-12-03', 'move', 20000, 'bank', { w2: 'tunai' }), tx('d', '2026-12-04', 'adj', -500), tx('e', '2026-12-05', 'in', 7000, 'tunai', { c: null }),
  ];
  eq(C.mutasi(list, cfg, { from: '2026-12-01', to: '2026-12-31', cat: '-' }).rows.map(r => r.tx.id), ['a', 'e']);
});

test('tanggal ditulis dalam bahasa Inggris', () => {
  eq(['2026-12-28', '2026-12-27', '2026-12-25', '2025-12-25'].map(d => C.dayLabel(d, '2026-12-28')), ['Today', 'Yesterday', 'Friday, 25 Dec', 'Thursday, 25 Dec 2025']);
  eq(C.longDate('2026-12-28'), 'Monday, 28 December 2026');
});

test('jatah harian mengikuti kelipatan mata uangnya', () => {
  const s = { budget: 60000, start: 1, wallets: [], rules: [] }; // 600.00
  try {
    C.use('USD');
    eq(C.allowance(s, [tx('1', '2026-12-05', 'out', 11150)], '2026-12-28').perDay, 12200); // 488.50 / 4 = 122.125 -> 122.00
    eq(C.mutasi([tx('a', '2026-12-01', 'out', 450)], { ...C.defaults() }, { from: '2026-12-01', to: '2026-12-31', q: '$4.50' }).rows.length, 1);
  } finally { C.use('IDR'); }
});

/* ---------- dompet valas, utang, target, dan tagihan ---------- */

const M = require('../js/uang.js');
const rate = (idr = 18000) => M.feed({ ...Object.fromEntries(M.LIST.map(c => [c.code, c.rate])), USD: 1, IDR: idr }, 1, 'tes');
const cfgOf = (more = {}) => ({ ...C.defaults(), wallets: [{ id: 'tunai', name: 'Cash', icon: 'banknote', open: 100000, kind: 'cash' }, { id: 'bank', name: 'Bank', icon: 'landmark', open: 1000000, kind: 'bank' }], ...more });

test('dompet valas: saldonya dalam mata uangnya sendiri, nilainya ikut kurs terbaru', () => {
  rate(18000);
  const usd = { id: 'usd', name: 'Dollars', open: 1700000, fo: 10000, cur: 'USD' }, ws = [...wallets, usd]; // $100 dulu dibeli seharga Rp1,7 juta
  const txs = [tx('a', '2026-12-01', 'move', 900000, 'bank', { w2: 'usd', o2: 5000 }), tx('b', '2026-12-02', 'out', 180000, 'usd', { o: 1000 }), tx('c', '2026-12-03', 'in', 36000, 'usd')]; // c dari versi lama, tanpa jumlah aslinya
  const b = C.balances(txs, ws);
  eq(b.own, { usd: 10000 + 5000 - 1000 + 200 });
  eq([b.by.bank, b.by.usd, b.total], [100000, 142 * 18000, 100000 + 100000 + 142 * 18000]);
  rate(19000);
  eq(C.balances([txs[0], txs[1]], ws).by.usd, 140 * 19000);
  // Mutasinya dibaca dalam dolar
  const see = C.lens(txs, ws, 'usd'), s = C.statement(see.txs, see.wallets, { from: '2026-12-01', to: '2026-12-31', wallet: 'usd' });
  eq([see.cur.code, s.open, s.move, s.out, s.in, s.close], ['USD', 10000, 5000, 1000, Math.round(3600000 / 19000), 14000 + Math.round(3600000 / 19000)]);
  eq(C.lens(txs, ws, 'bank').cur.code, 'IDR');
  eq(C.lens(txs, ws, 'bank').txs, txs);
  M.feed(null);
});

test('jumlah di dompet valas diisi dari yang diketik atau dari kurs', () => {
  rate(18000);
  const ws = [...wallets, { id: 'usd', name: 'Dollars', open: 0, fo: 0, cur: 'USD' }, { id: 'thb', name: 'Baht', open: 0, fo: 0, cur: 'THB' }];
  const at = more => { const t = C.settle(tx('a', '2026-12-01', 'out', 180000, 'tunai', more), ws); return [t.o, t.o2]; };
  eq(at({}), [undefined, undefined]);
  eq(at({ w: 'usd', x: ['USD', 999] }), [999, undefined]); // yang diketik, bukan hasil hitung balik
  eq(at({ w: 'usd' }), [1000, undefined]);
  eq(at({ t: 'move', w: 'bank', w2: 'usd' }), [undefined, 1000]);
  eq(at({ t: 'move', w: 'usd', w2: 'thb', x: ['USD', 1000] }), [1000, M.exchange(180000, 'IDR', 'THB')]);
  eq(at({ o: 5, o2: 6 }), [undefined, undefined]); // pindah ke dompet biasa, sisa isian lama dibuang
  M.feed(null);
});

test('utang: uangnya masuk dompet tapi bukan pemasukan, dan tidak menambah kekayaan', () => {
  const cfg = cfgOf({ debts: [{ id: 'd-budi', who: 'Budi', dir: 'owe', open: 0, d: '2026-12-01' }, { id: 'd-ani', who: 'Ani', dir: 'lent', open: 50000, d: '2026-11-01' }] });
  const txs = [
    tx('a', '2026-12-01', 'move', 500000, 'd-budi', { w2: 'bank' }), // pinjam dari Budi
    tx('b', '2026-12-05', 'move', 200000, 'bank', { w2: 'd-budi' }), // dibayar sebagian
    tx('c', '2026-12-06', 'move', 30000, 'tunai', { w2: 'd-ani' }), // meminjamkan lagi ke Ani
    tx('d', '2026-12-07', 'move', 60000, 'd-ani', { w2: 'tunai' }),
  ];
  const b = C.balances(txs, cfg.wallets);
  eq([b.by.bank, b.by.tunai, b.total], [1300000, 130000, 1430000]);
  const s = C.statement(txs, cfg.wallets, { from: '2026-12-01', to: '2026-12-31' });
  eq([s.open, s.in, s.out, s.move, s.close], [1100000, 0, 0, 330000, 1430000]);
  eq(C.totals(txs, '2026-12-01', '2026-12-31'), { in: 0, out: 0, count: 0 });
  const [budi, ani] = C.debtsOf(cfg, txs);
  eq([budi.total, budi.paid, budi.left], [500000, 200000, 300000]);
  eq([ani.total, ani.paid, ani.left], [80000, 60000, 20000]);
  eq(C.debtsOf(cfg, txs, '2026-12-04')[0].left, 500000);
  eq(txs.map(t => C.kind(t, cfg)), ['Borrowed from Budi', 'Paid back Budi', 'Lent to Ani', 'Paid back by Ani']);
  const w = C.worth(cfg, txs, '2026-12-31');
  eq([w.have, w.lent, w.owe, w.net], [1430000, 20000, 300000, 1150000]);
  eq(C.worth(cfg, [], '2026-12-31').net, 1100000 + 50000); // sebelum dan sesudah pinjam meminjam kekayaannya sama
});

test('cicilan yang dihitung sebagai belanja tetap mengurangi utangnya', () => {
  const cfg = cfgOf({ debts: [{ id: 'd-hp', who: 'Phone instalments', dir: 'owe', open: 6000000, d: '2026-10-01' }] });
  const txs = [tx('a', '2026-12-05', 'out', 500000, 'bank', { b: 'd-hp' })];
  eq(C.debtsOf(cfg, txs)[0].left, 5500000);
  eq(C.totals(txs, '2026-12-01', '2026-12-31').out, 500000);
  eq(C.worth(cfg, txs, '2026-12-31').net, 500000 - 5500000 + 100000);
  eq(C.debtsOf(cfg, [tx('a', '2026-12-05', 'move', 7000000, 'bank', { w2: 'd-hp' })])[0].left, 0); // lebih bayar tidak jadi minus
});

test('target tabungan: yang disisihkan, sisa per bulan, dan perkiraan selesai', () => {
  const cfg = cfgOf({ goals: [{ id: 'g1', name: 'Laptop', a: 6000000, by: '2027-06-28', w: 'bank' }, { id: 'g2', name: 'Trip', a: 1000000, by: null, w: 'tunai' }] });
  const txs = [
    tx('a', '2026-10-28', 'move', 500000, 'tunai', { w2: 'bank', g: 'g1' }),
    tx('b', '2026-12-10', 'move', 1000000, 'bank', { w2: 'bank', g: 'g1' }), // disisihkan di dompet yang sama
    tx('c', '2026-12-20', 'move', 300000, 'bank', { w2: 'tunai', g: 'g1', gt: -1 }),
  ];
  const [a, b] = C.goalsOf(cfg, txs, '2026-12-28');
  eq([a.saved, a.left, a.need], [1200000, 4800000, 800000]);
  eq(a.pace, 600000); // 1,2 juta dalam dua bulan
  eq(a.eta, '2027-08-28');
  eq([b.saved, b.need, b.pace, b.eta], [0, 0, 0, null]);
  const s = C.statement(txs, cfg.wallets, { from: '2026-12-01', to: '2026-12-31', wallet: 'bank' });
  eq(s.rows.map(r => r.delta), [0, -300000]);
  eq(txs.map(t => C.kind(t, cfg)), ['Saved for Laptop', 'Saved for Laptop', 'Taken from Laptop']);
  eq(C.aside(cfg, txs), { bank: 1200000 });
});

test('tagihan yang menunggu dibayar tidak dicatat sendiri, tapi tetap disisihkan', () => {
  const kost = { id: 'kost', t: 'out', a: 750000, c: 'kost', n: 'Rent', w: 'bank', w2: null, every: 'month', from: '2026-10-05', last: '2026-10-05', ask: true };
  const cfg = cfgOf({ rules: [kost, { ...kost, id: 'wifi', a: 100000, n: 'Wifi', from: '2026-12-30', last: null, ask: false }] });
  eq(C.runRules(cfg.rules, '2026-12-28', 9).txs, []);
  const list = C.bills(cfg, '2026-12-28', 7);
  eq(list.map(b => [b.r.id, b.d, b.days, b.more, b.a]), [['kost', '2026-11-05', -53, 1, 750000], ['wifi', '2026-12-30', 2, 0, 100000]]);
  const paid = C.payBill(kost, '2026-11-05', { d: '2026-12-28', a: 760000, w: 'tunai', stamp: 9 });
  eq([paid.tx.id, paid.tx.d, paid.tx.a, paid.tx.w, paid.rule.last], ['r-kost-2026-11-05', '2026-12-28', 760000, 'tunai', '2026-11-05']);
  eq(C.bills({ ...cfg, rules: [paid.rule] }, '2026-12-28', 7).map(b => b.d), ['2026-12-05']);
  // Dua bulan yang belum dibayar plus wifi ikut dipotong dari jatah
  eq(C.allowance(cfg, [], '2026-12-28').bills, 2 * 750000 + 100000);
});

test('langganan dalam dolar mengikuti kurs saat jatuh tempo', () => {
  rate(18000);
  const r = { id: 'n', t: 'out', a: 1, x: ['USD', 999], c: 'hiburan', n: 'Streaming', w: 'bank', w2: null, every: 'month', from: '2026-12-01', last: null };
  const run = C.runRules([r], '2026-12-28', 9, wallets);
  eq([run.txs[0].a, run.txs[0].x, run.txs[0].raw], [179820, ['USD', 999], undefined]);
  eq(C.runRules([{ ...r, w: 'usd' }], '2026-12-28', 9, [{ id: 'usd', cur: 'USD' }]).txs[0].o, 999);
  eq(C.bills(cfgOf({ rules: [{ ...r, last: '2026-12-01' }] }), '2026-12-28', 7).map(b => b.a), [179820]);
  M.feed(null);
});

test('jatah harian hanya dari dompet sehari-hari, dikurangi yang disisihkan', () => {
  const cfg = cfgOf({ goals: [{ id: 'g', name: 'Laptop', a: 1e6, by: null, w: 'bank' }] });
  cfg.wallets.push({ id: 'tab', name: 'Savings', open: 9000000, kind: 'saving' }, { id: 'usaha', name: 'Shop', open: 5000000, kind: 'business' }, { id: 'usd', name: 'Dollars', open: 100000, fo: 500, cur: 'USD' });
  const txs = [tx('a', '2026-12-20', 'move', 300000, 'bank', { w2: 'bank', g: 'g' }), tx('b', '2026-12-28', 'out', 40000, 'usaha'), tx('c', '2026-12-28', 'out', 10000, 'tunai')];
  const a = C.allowance(cfg, txs, '2026-12-28');
  eq([a.basis, a.spent, a.aside, a.base, a.daysLeft], ['saldo', 10000, 300000, 100000 + 1000000 - 300000, 4]);
  // Belanja usaha tidak memakan anggaran pribadi
  eq(C.allowance({ ...cfg, budget: 1000000 }, txs, '2026-12-28').spent, 10000);
  eq([{ kind: 'saving' }, { kind: 'bank' }, {}, { kind: 'cash', cur: 'USD' }].map(C.daily), [false, true, true, false]);
});
