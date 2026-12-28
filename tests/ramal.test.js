const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/ramal.js');
const C = require('../js/inti.js');
const M = require('../js/uang.js');

const eq = assert.deepEqual;
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what || ''} ${a} seharusnya sekitar ${b} (±${tol})`);
let n = 0;
const tx = (d, t, a, more = {}) => ({ id: `t${n++}`, d, t, a, w: 'bank', w2: null, c: t === 'out' ? 'makan' : t === 'in' ? 'gaji' : null, n: '', at: n, up: 1, ...more });
const cfgOf = (more = {}) => ({ ...C.defaults(), wallets: [{ id: 'bank', name: 'Bank', open: 1000000, kind: 'bank' }, { id: 'tunai', name: 'Cash', open: 0, kind: 'cash' }], ...more });

// Hidup yang teratur: gaji tiap tanggal 1, belanja harian yang sama, kost otomatis tiap tanggal 3.
function steady(from, now, { day = 50000, pay = 4000000, rent = 750000 } = {}) {
  const out = [];
  for (let d = from; d <= now; d = C.addDays(d, 1)) {
    if (d.endsWith('-01')) out.push(tx(d, 'in', pay));
    if (d.endsWith('-03')) out.push(tx(d, 'out', rent, { id: `r-kost-${d}`, c: 'kost' }));
    out.push(tx(d, 'out', day));
  }
  return out;
}
const kost = { id: 'kost', t: 'out', a: 750000, c: 'kost', n: 'Rent', w: 'bank', w2: null, every: 'month', from: '2026-01-03', last: '2026-12-03' };

test('arus kas: saldo awal + semua yang masuk - semua yang keluar = saldo akhir', () => {
  const cfg = cfgOf({ debts: [{ id: 'd-1', who: 'Budi', dir: 'owe', open: 0, d: '2026-12-02' }, { id: 'd-2', who: 'Ani', dir: 'lent', open: 0, d: '2026-12-02' }] });
  const txs = [tx('2026-11-30', 'out', 100000), tx('2026-12-01', 'in', 4000000), tx('2026-12-02', 'move', 500000, { w: 'd-1', w2: 'bank' }), tx('2026-12-03', 'move', 200000, { w2: 'd-1' }), tx('2026-12-04', 'move', 70000, { w2: 'd-2' }),
    tx('2026-12-05', 'move', 30000, { w: 'd-2', w2: 'bank' }), tx('2026-12-06', 'out', 250000), tx('2026-12-07', 'out', 40000, { c: 'kopi' }), tx('2026-12-08', 'adj', -9000), tx('2026-12-09', 'move', 100000, { w2: 'tunai' })];
  const f = R.flow(cfg, txs, C.period('month', '2026-12-28'), '2026-12-28');
  eq([f.open, f.in, f.out, f.net, f.borrowed, f.repaid, f.lent, f.returned, f.adj, f.fx, f.close], [900000, 4000000, 290000, 3710000, 500000, 200000, 70000, 30000, -9000, 0, 4861000]);
  eq(f.open + f.in - f.out + f.borrowed - f.repaid - f.lent + f.returned + f.adj + f.fx, f.close);
  eq(f.outs.map(k => [k.id, k.total]), [['makan', 250000], ['kopi', 40000]]);
  eq(f.close, C.balances(txs, cfg.wallets).total);
});

test('arus kas: selisih kurs dompet valas muncul sebagai barisnya sendiri, dan hanya di periode berjalan', () => {
  M.feed({ ...Object.fromEntries(M.LIST.map(c => [c.code, c.rate])), USD: 1, IDR: 19000 }, 1, 'tes');
  const cfg = cfgOf({ wallets: [{ id: 'usd', name: 'Dollars', open: 1800000, fo: 10000, cur: 'USD' }] });
  const now = R.flow(cfg, [], C.period('month', '2026-12-28'), '2026-12-28'), old = R.flow(cfg, [], C.period('month', '2026-11-28'), '2026-12-28');
  eq([now.open, now.fx, now.close, old.fx, old.close], [1800000, 100000, 1900000, 0, 1800000]);
  M.feed(null);
});

test('kekayaan bersih tiap akhir bulan sama dengan yang dihitung satu per satu', () => {
  let seed = 7;
  const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647, cfg = cfgOf({
    wallets: [{ id: 'bank', name: 'Bank', open: 900000 }, { id: 'tunai', name: 'Cash', open: 50000 }, { id: 'usd', name: 'USD', open: 0, fo: 5000, cur: 'USD' }],
    debts: [{ id: 'd-1', who: 'Budi', dir: 'owe', open: 250000, d: '2026-06-10' }, { id: 'd-2', who: 'Ani', dir: 'lent', open: 0, d: '2026-08-01' }],
  });
  const txs = [], pick = l => l[Math.floor(rnd() * l.length)];
  for (let d = '2026-05-04'; d <= '2026-12-28'; d = C.addDays(d, 1)) {
    const a = 1000 + Math.floor(rnd() * 90000), w = pick(['bank', 'tunai', 'usd']);
    if (rnd() < .7) txs.push(tx(d, pick(['out', 'out', 'in']), a, { w, ...(w === 'usd' && { o: Math.ceil(a / 180) }), ...(rnd() < .1 && { b: 'd-1' }) }));
    if (rnd() < .1) { const [x, y] = pick([['bank', 'tunai'], ['bank', 'd-1'], ['d-1', 'tunai'], ['tunai', 'd-2'], ['d-2', 'bank'], ['bank', 'usd']]); txs.push(tx(d, 'move', a, { w: x, w2: y, ...(y === 'usd' && { o2: 40 }) })); }
  }
  const path = R.path(cfg, txs, '2026-12-28');
  eq([path.length, path[0].d, path[path.length - 1].d], [8, '2026-05-31', '2026-12-28']);
  for (const p of path) { const w = C.worth(cfg, txs, p.d); eq([p.have, p.lent, p.owe, p.net], [w.have, w.lent, w.owe, w.net], p.d); }
  eq(R.path(cfgOf(), [], '2026-12-28').map(p => p.net), [1000000]); // belum ada catatan: cuma titik hari ini
});

test('ramalan: kebiasaan yang teratur diramal tepat', () => {
  const now = '2026-12-10', cfg = cfgOf({ rules: [kost] }), txs = steady('2026-08-01', now), f = R.forecast(cfg, txs, now, 3);
  eq(f.enough, true);
  eq(f.daily, 50000);
  eq([f.month.soFar, f.month.expected, f.month.low, f.month.high], [1250000, 750000 + 31 * 50000, 750000 + 31 * 50000, 750000 + 31 * 50000]);
  eq(f.usual, 750000 + Math.round(50000 * (30 + 31 + 30) / 3)); // rata-rata September, Oktober, November
  eq(f.months.map(m => [m.from, m.in, m.out]), [['2027-01-01', 4000000, 750000 + 31 * 50000], ['2027-02-01', 4000000, 750000 + 28 * 50000], ['2027-03-01', 4000000, 750000 + 31 * 50000]]);
  const saldo = C.balances(txs, cfg.wallets).total - 21 * 50000;
  eq([f.month.saldo, f.months[0].saldo], [saldo, saldo + 4000000 - 750000 - 31 * 50000]);
  eq(f.empty, null);
});

test('ramalan: satu pembelian besar tidak dianggap kebiasaan, tapi belanja bulanan iya', () => {
  const now = '2026-12-10', base = steady('2026-08-01', now);
  near(R.forecast(cfgOf(), [...base, tx('2026-11-20', 'out', 12000000, { c: 'belanja' })].sort(C.order), now).daily, 50000, 2500, 'laptop');
  const shops = ['2026-08-15', '2026-09-15', '2026-10-15', '2026-11-15'].map(d => tx(d, 'out', 600000));
  near(R.forecast(cfgOf(), [...base, ...shops].sort(C.order), now).daily, 50000 + 600000 * 4 / 131, 3500, 'belanja bulanan');
});

test('ramalan: rentangnya melebar, dan memperingatkan kapan uangnya habis', () => {
  let seed = 3;
  const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647, now = '2026-12-10';
  const txs = steady('2026-08-01', now, { day: 0, pay: 0, rent: 0 }).filter(t => t.a).concat([]);
  for (let d = '2026-08-01'; d <= now; d = C.addDays(d, 1)) txs.push(tx(d, 'out', 20000 + Math.round(rnd() * 60000)));
  const f = R.forecast(cfgOf({ wallets: [{ id: 'bank', name: 'Bank', open: 12000000 }] }), txs, now, 3), wide = [f.month, ...f.months].map(m => m.high - m.low);
  assert.ok(f.month.low < f.month.expected && f.month.expected < f.month.high);
  assert.ok(f.months.every((m, i) => m.top - m.bottom > (i ? f.months[i - 1].top - f.months[i - 1].bottom : 0)), String(wide));
  const left = C.balances(txs, [{ id: 'bank', open: 12000000 }]).total;
  near(C.diffDays(now, f.empty), left / f.daily, 8, 'hari sampai habis');
  assert.ok(f.months.every(m => m.saldo >= m.bottom && m.saldo <= m.top));
});

test('ramalan: tagihan yang belum dibayar ikut dihitung sekali', () => {
  const now = '2026-12-10', late = { ...kost, last: '2026-11-03', ask: true }, txs = steady('2026-08-01', now).filter(t => t.id !== 'r-kost-2026-12-03');
  eq(R.forecast(cfgOf({ rules: [late] }), txs, now).month.expected, 750000 + 31 * 50000);
});

test('ramalan: data yang baru sebentar tidak dipaksakan', () => {
  eq(R.forecast(cfgOf(), [], '2026-12-10').enough, false);
  const f = R.forecast(cfgOf(), steady('2026-12-01', '2026-12-10'), '2026-12-10');
  eq([f.enough, f.days], [false, 5]); // lima hari lagi
  eq(R.forecast(cfgOf(), steady('2026-11-20', '2026-12-10'), '2026-12-10').enough, true);
});

test('tren: kategori yang naik dan turun dibanding biasanya', () => {
  const now = '2026-12-28', txs = [];
  for (let i = 0; i < 120; i++) {
    const d = C.addDays(now, -i), late = i < 30;
    txs.push(tx(d, 'out', 40000));
    if (i % 5 === 0) txs.push(tx(d, 'out', late ? 60000 : 30000, { c: 'kopi' }), tx(d, 'out', late ? 10000 : 40000, { c: 'hiburan' }));
    if (i % 30 === 2) txs.push(tx(d, 'out', 900000, { id: `r-kost-${d}`, c: 'kost' }));
  }
  const list = R.trends(cfgOf(), txs.sort(C.order), now);
  eq(list.map(k => [k.id, k.recent, k.usual, k.diff]), [['kopi', 360000, 180000, 180000], ['hiburan', 60000, 240000, -180000]]); // makan sama saja, kost tagihan tetap
  eq(R.trends(cfgOf(), txs.filter(t => t.d > '2026-12-01'), now), []);
});
