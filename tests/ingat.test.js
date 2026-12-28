const test = require('node:test'), assert = require('node:assert');
const C = require('../js/inti.js'), R = require('../js/ingat.js');

const NOW = '2026-12-28';
const book = (rules = [], debts = [], txs = [], cur = 'IDR') => ({ cfg: { ...C.defaults(), cur, base: cur, rules, debts }, txs });
const rule = (id, n, a, from, more = {}) => ({ id, t: 'out', a, c: 'kost', n, w: 'bank', w2: null, every: 'month', from, last: null, ask: true, ...more });
const tx = (d, id = 'x1') => ({ id, d, t: 'out', a: 1000, c: 'makan', n: '', w: 'tunai', w2: null, at: 1, up: 1 });
test.beforeEach(() => C.use('IDR'));

test('tagihan diingatkan sehari sebelumnya dan pada harinya', () => {
  const list = R.plan([book([rule('a', 'Rent', 850000, '2026-12-30')])], { now: NOW });
  assert.deepEqual(list.map(x => [x.d, x.at, x.title, x.body, x.go]), [
    ['2026-12-29', '09:00', 'Rent is due tomorrow', 'Rp850.000', 'rencana'],
    ['2026-12-30', '09:00', 'Rent is due today', 'Rp850.000', 'rencana'],
    ['2027-01-29', '09:00', 'Rent is due tomorrow', 'Rp850.000', 'rencana'],
    ['2027-01-30', '09:00', 'Rent is due today', 'Rp850.000', 'rencana'],
  ]);
  assert.equal(new Set(list.map(x => x.id)).size, 4);
  assert.ok(list.every(x => Number.isInteger(x.id) && x.id > 0 && x.id < 2 ** 31));
});

test('yang mencatat dirinya sendiri, sudah dibayar, atau sudah lewat tidak diingatkan', () => {
  const auto = rule('a', 'Netflix', 65000, '2026-12-30'); delete auto.ask;
  assert.deepEqual(R.plan([book([auto])], { now: NOW }), []);
  const paid = R.plan([book([rule('b', 'Rent', 850000, '2026-12-30', { last: '2026-12-30' })])], { now: NOW });
  assert.deepEqual(paid.map(x => x.d), ['2027-01-29', '2027-01-30']);
  const late = R.plan([book([rule('c', 'Rent', 850000, '2026-12-20')])], { now: NOW });
  assert.deepEqual(late.map(x => x.d), ['2027-01-19', '2027-01-20']);
});

test('yang jatuh di hari yang sama digabung, dan jam yang sudah lewat dilewati', () => {
  const b = book([rule('a', 'Rent', 850000, NOW), rule('b', 'Internet', 300000, NOW)]);
  const [one] = R.plan([b], { now: NOW, clock: '07:30' });
  assert.deepEqual([one.d, one.title, one.body], [NOW, '2 payments are due today', 'Rent Rp850.000, Internet Rp300.000']);
  assert.ok(R.plan([b], { now: NOW, clock: '09:00' }).every(x => x.d > NOW));
});

test('utang dan piutang yang punya tanggal ikut diingatkan', () => {
  const debts = [
    { id: 'd-1', who: 'Budi', dir: 'owe', open: 200000, d: '2026-12-01', due: '2026-12-29', n: '' },
    { id: 'd-2', who: 'Sari', dir: 'lent', open: 50000, d: '2026-12-01', due: '2027-01-05', n: '' },
    { id: 'd-3', who: 'Lunas', dir: 'owe', open: 0, d: '2026-12-01', due: '2027-01-05', n: '' },
    { id: 'd-4', who: 'Ditutup', dir: 'owe', open: 9000, d: '2026-12-01', due: '2027-01-05', n: '', off: true },
    { id: 'd-5', who: 'Tanpa tanggal', dir: 'owe', open: 9000, d: '2026-12-01', due: null, n: '' },
  ];
  const list = R.plan([book([], debts)], { now: NOW });
  assert.deepEqual(list.map(x => x.title), ['Your debt to Budi is due tomorrow', 'Your debt to Budi is due today', 'Sari’s debt to you is due tomorrow', 'Sari’s debt to you is due today']);
  assert.equal(list[0].body, 'Rp200.000');
});

test('jumlah yang disembunyikan tidak bocor ke layar kunci', () => {
  const b = book([rule('a', 'Rent', 850000, '2026-12-30'), rule('b', 'Internet', 300000, '2026-12-30')], [{ id: 'd-1', who: 'Budi', dir: 'owe', open: 200000, d: '2026-12-01', due: '2027-01-04', n: '' }]);
  const text = JSON.stringify(R.plan([b], { now: NOW, hide: true }));
  assert.ok(!/\d{3}\.\d{3}|Rp/.test(text), text);
  assert.ok(text.includes('Rent, Internet'));
});

test('tiap buku memakai mata uangnya sendiri, dan mata uang yang sedang dibuka tidak berubah', () => {
  const list = R.plan([book([rule('a', 'Rent', 850000, '2026-12-30')]), book([rule('b', 'Hosting', 1250, '2026-12-31')], [], [], 'USD')], { now: NOW });
  assert.equal(list.find(x => x.title === 'Hosting is due today').body, '$12.50');
  assert.equal(list.find(x => x.title === 'Rent is due today').body, 'Rp850.000');
  assert.equal(C.cur().code, 'IDR');
});

test('ajakan malam: dua minggu ke depan, dilewati di hari yang sudah ada catatannya', () => {
  const none = R.plan([book()], { now: NOW, clock: '12:00', bills: false, night: '20:00' });
  assert.equal(none.length, 14);
  assert.deepEqual([none[0].d, none[0].at, none[0].go, none[13].d], [NOW, '20:00', 'catat', '2027-01-10']);
  assert.equal(R.plan([book([], [], [tx(NOW)])], { now: NOW, clock: '12:00', night: '20:00' })[0].d, '2026-12-29');
  assert.equal(R.plan([book([], [], [tx(NOW, 'r-a-2026-12-28')])], { now: NOW, clock: '12:00', night: '20:00' })[0].d, NOW, 'yang tercatat sendiri tidak dihitung');
  assert.equal(R.plan([book()], { now: NOW, clock: '21:00', night: '20:00' })[0].d, '2026-12-29');
  assert.deepEqual(R.plan([book()], { now: NOW }), []);
});

test('angka untuk widget: sama dengan yang nanti tampil di Home, tanpa mengubah datanya', () => {
  const rules = [rule('a', 'Rent', 850000, '2026-12-30'), { ...rule('b', 'Netflix', 65000, '2026-12-31'), ask: undefined }], txs = [{ ...tx('2026-12-01', 'g'), t: 'in', a: 3000000, w: 'bank' }];
  const { cfg } = book(rules), before = JSON.stringify([cfg, txs]), list = R.ahead(cfg, txs, NOW, C.allowance);
  assert.deepEqual([list.length, list[0][0], list[34][0]], [35, NOW, '2027-01-31']);
  // Hari ini: dua tagihan disisihkan, sisanya dibagi empat hari. Lusanya sama saja, karena memang sudah disisihkan.
  assert.deepEqual(list.slice(0, 4).map(([, a]) => [a.daysLeft, a.bills]), [[4, 915000], [3, 915000], [2, 915000], [1, 850000]]);
  assert.equal(list[3][1].left, 3000000 - 915000); // Netflix sudah tercatat sendiri, kosnya masih menunggu dibayar
  // Bulan baru: yang kemarin sudah dibayar otomatis tidak dihitung lagi, yang bulan ini disisihkan
  const [, jan] = list[4]; assert.deepEqual([list[4][0], jan.saldo, jan.bills], ['2027-01-01', 2935000, 850000 * 2 + 65000]);
  assert.equal(JSON.stringify([cfg, txs]), before);
});
