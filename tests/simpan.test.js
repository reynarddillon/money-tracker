const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/simpan.js');
const C = require('../js/inti.js');

const eq = assert.deepEqual;
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));
const until = async (ok, what = String(ok)) => { for (let i = 0; i < 400; i++) { if (ok()) return; await tick(2); } assert.fail('tidak kunjung terjadi: ' + what); };
const make = (id, d, a, up = 1) => ({ id, d, t: 'out', a, c: 'makan', n: '', w: 'tunai', w2: null, at: up, up });
const FAST = { retry: [5, 5], check: 8, hold: 200 };
const ids = store => store.txs().map(t => t.id).sort();

function fakeStorage(data = new Map(), full = false) {
  return {
    data, get length() { return data.size; }, key: i => [...data.keys()][i],
    getItem: k => data.has(k) ? data.get(k) : null, removeItem: k => data.delete(k),
    setItem(k, v) { if (full) throw Object.assign(new Error('penuh'), { name: 'QuotaExceededError' }); data.set(k, String(v)); },
  };
}

// Tiruan database artifact: gabung objek secara rekursif, update wajib ada dokumennya, bisa dibuat putus.
function fakeClaude(docs = {}, uid = 'u1') {
  const net = { down: false, writes: 0, listeners: [] };
  const deep = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? deep(a && a[k], b[k]) : b[k]; return o; };
  const snap = (id, d) => ({ id, exists: !!d, data: () => d && Object.freeze(structuredClone(d)) });
  const push = (fromCache = false) => net.listeners.forEach(f => f({ docs: Object.entries(docs).map(([id, d]) => snap(id, d)), size: Object.keys(docs).length, metadata: { fromCache } }));
  const guard = async () => { await tick(1); if (net.down) throw { code: 'unavailable' }; };
  const col = {
    doc: id => ({
      get: async () => { await guard(); return snap(id, docs[id]); },
      set: async d => { await guard(); net.writes++; docs[id] = structuredClone(d); push(); },
      update: async d => { await guard(); if (!docs[id]) throw { code: 'invalid_argument' }; net.writes++; docs[id] = deep(docs[id], d); push(); },
    }),
    onSnapshot(next) { net.listeners.push(next); if (!net.hold) setTimeout(() => push(), 1); return () => {}; },
  };
  const paths = [];
  const db = { collection: p => { paths.push(p); return col; } }, user = { id: async () => uid };
  return { use: async n => ({ db, user })[n] || null, docs, net, push, paths };
}

test('lokal: simpan, ubah tanggal ke bulan lain, hapus, lalu buka ulang', () => {
  const st = fakeStorage();
  let a = S.local(st);
  a.put([make('x', '2026-12-28', 25000), make('y', '2026-12-28', 5000)]);
  a.put([make('x', '2026-11-30', 26000, 2)]);
  eq(a.txs().map(t => [t.id, t.d, t.a]).sort(), [['x', '2026-11-30', 26000], ['y', '2026-12-28', 5000]]);
  a.remove('y');
  a = S.local(st);
  eq(ids(a), ['x']);
  a.setConfig({ budget: 1500000 });
  eq(S.local(st).config().budget, 1500000);
});

test('lokal: dua tab tidak saling menimpa', () => {
  const st = fakeStorage(), a = S.local(st), b = S.local(st);
  a.put([make('a', '2026-12-01', 1000)]);
  b.put([make('b', '2026-12-02', 2000)]);
  a.refresh();
  eq([ids(a), ids(b)], [['a', 'b'], ['a', 'b']]);
});

test('lokal: penyimpanan penuh memberi tahu, bukan diam-diam hilang', () => {
  const a = S.local(fakeStorage(new Map(), true));
  assert.throws(() => a.put([make('a', '2026-12-01', 1000)]), { code: 'full' });
  eq(ids(a), []);
});

test('lokal: data rusak disisihkan, bukan ditimpa', () => {
  const st = fakeStorage(new Map([['money-tracker:m-2026-12', '{"items":']]));
  const a = S.local(st);
  a.put([make('a', '2026-12-01', 1000)]);
  eq(ids(a), ['a']);
  assert.ok([...st.data.entries()].some(([k, v]) => k.includes('rusak') && v === '{"items":'));
});

test('catatan yang tidak masuk akal dibuang saat dibaca', () => {
  const st = fakeStorage(new Map([['money-tracker:m-2026-12', JSON.stringify({ items: {
    ok: { d: '2026-12-01', t: 'out', a: 1000, w: 'tunai' }, tgl: { d: '2026-13-01', t: 'out', a: 1 }, neg: { d: '2026-12-01', t: 'in', a: -5 }, nol: { d: '2026-12-01', t: 'out', a: 0 }, hapus: null,
  } })]]));
  eq(ids(S.local(st)), ['ok']);
});

test('teks yang kepanjangan dipotong tanpa menyisakan separuh emoji', () => {
  const t = S.clean('a', { d: '2026-12-01', t: 'out', a: 1, n: 'x'.repeat(119) + '😀' }), c = S.cleanConfig({ v: 2, wallets: [{ id: 'w', name: 'y'.repeat(39) + '😀' }] });
  eq([t.n, c.wallets[0].name], ['x'.repeat(119), 'y'.repeat(39)]);
  eq([C.cut('Ani 👩‍👩‍👧 \0ok\ud83d', 40), C.cut(null, 5)], ['Ani 👩‍👩‍👧 ok', '']);
});

test('akun: tersimpan di ruang pribadi pengguna dan sinkron ke perangkat lain', async () => {
  const c = fakeClaude(), hp = await S.cloud(c, fakeStorage(), FAST), laptop = await S.cloud(c, fakeStorage(), FAST);
  await tick();
  eq(c.paths[0], 'data/users/u1');
  eq([hp.loaded, hp.config().ready], [true, false]);
  hp.put([make('a', '2026-12-28', 25000)]);
  eq(ids(hp), ['a']); // langsung terlihat, tidak menunggu server
  laptop.put([make('b', '2026-12-28', 9000)]);
  await tick(60);
  eq([ids(hp), ids(laptop)], [['a', 'b'], ['a', 'b']]);
  laptop.remove('a');
  await tick(20);
  eq([ids(hp), hp.status], [['b'], 'ok']);
});

test('akun: tidak menulis apa pun sebelum server menjawab', async () => {
  const c = fakeClaude({ 'm-2026-12': { items: { lama: { d: '2026-12-01', t: 'out', a: 7000, w: 'tunai', up: 1 } } } });
  c.net.hold = true;
  const hp = await S.cloud(c, fakeStorage(), FAST);
  eq(hp.blind(), true); // perangkat ini belum tahu mata uang akunnya
  hp.put([make('baru', '2026-12-28', 25000)]);
  await tick(20);
  eq([c.net.writes, hp.loaded, ids(hp)], [0, false, ['baru']]);
  c.push();
  await tick(20);
  eq([c.net.writes, ids(hp), hp.blind()], [1, ['baru', 'lama'], false]);
});

test('akun: koneksi putus, catatan aman dan terkirim setelah tersambung', async () => {
  const c = fakeClaude(), st = fakeStorage(), hp = await S.cloud(c, st, FAST);
  await tick();
  c.net.down = true;
  hp.put([make('a', '2026-12-28', 25000)]);
  await tick(40);
  eq([hp.status, ids(hp), c.docs], ['offline', ['a'], {}]);
  // aplikasi ditutup saat masih putus, lalu dibuka lagi setelah online
  hp.close();
  c.net.down = false;
  const lagi = await S.cloud(c, st, FAST);
  await tick(20);
  eq([ids(lagi), Object.keys(c.docs), lagi.status], [['a'], ['config', 'm-2026-12'], 'ok']);
});

test('akun: antrean lama tidak menimpa perubahan yang lebih baru', async () => {
  const c = fakeClaude({ 'm-2026-12': { items: { a: { d: '2026-12-28', t: 'out', a: 99000, c: 'makan', n: '', w: 'tunai', w2: null, at: 1, up: 50 } } } });
  const st = fakeStorage(new Map([['money-tracker-antrean:u1', JSON.stringify([{ id: 'm-2026-12', patch: { items: { a: { d: '2026-12-28', t: 'out', a: 1000, w: 'tunai', up: 10 } } } }])]]));
  const hp = await S.cloud(c, st, FAST);
  await tick(20);
  eq(hp.txs()[0].a, 99000);
});

test('akun: dihapus di perangkat lain tidak dihidupkan lagi oleh pengecekan ulang', async () => {
  const c = fakeClaude(), hp = await S.cloud(c, fakeStorage(), FAST), laptop = await S.cloud(c, fakeStorage(), FAST);
  await tick();
  hp.put([make('a', '2026-12-28', 25000)]);
  await until(() => ids(laptop).length);
  laptop.remove('a');
  await tick(60);
  eq([ids(hp), ids(laptop)], [[], []]);
  laptop.put([make('a', '2026-12-28', 25000, 2)]); // diurungkan
  await tick(40);
  eq([ids(hp), ids(laptop)], [['a'], ['a']]);
});

test('akun: dua perangkat mengubah setelan berbeda, dua-duanya tersimpan', async () => {
  const c = fakeClaude({ config: { budget: 1, start: 1, up: 1 } }), hp = await S.cloud(c, fakeStorage(), FAST), laptop = await S.cloud(c, fakeStorage(), FAST);
  await tick();
  hp.setConfig({ budget: 2000000 });
  laptop.setConfig({ start: 25 });
  await tick(60);
  eq([hp, laptop].map(s => [s.config().budget, s.config().start]), [[2000000, 25], [2000000, 25]]);
});

test('akun: belum masuk akun ditolak dengan alasan yang jelas', async () => {
  await assert.rejects(S.cloud(fakeClaude({}, null), fakeStorage()), { code: 'no-account' });
  await assert.rejects(S.cloud({ use: async () => null }, fakeStorage()), { code: 'no-account' });
});

test('gabung cadangan: yang lebih baru menang, yang ada tidak hilang', () => {
  const a = S.local(fakeStorage());
  a.put([make('a', '2026-12-01', 1000, 5), make('b', '2026-12-01', 2000, 5)]);
  eq(S.mergeTxs(a.txs(), [make('a', '2026-12-01', 9, 1), make('b', '2026-12-01', 3000, 9), make('c', '2026-12-01', 4000, 1)]).map(t => [t.id, t.a]),
    [['b', 3000], ['c', 4000]]);
});

test('id dari file atau server hanya boleh huruf, angka, dan garis, karena dipakai di halaman', () => {
  const t = S.clean('x"><img src=y>', { ...make('', '2026-12-28', 1000), w: 'tunai" onclick="z', c: 'ma kan' });
  for (const v of [t.id, t.w, t.c]) assert.match(v, /^[\w-]{1,60}$/);
  const g = S.cleanConfig({ wallets: [{ id: 'a"b', name: '<b>Tunai</b>', icon: 'banknote', open: 5 }], cats: [], rules: [] });
  assert.match(g.wallets[0].id, /^[\w-]{1,60}$/);
});

test('setelan dari file dirapikan: yang rusak diganti, yang tidak dikenal dibuang', () => {
  eq(S.cleanConfig(null), { ...C.defaults(), up: 0 });
  const c = S.cleanConfig({ budget: '1500000', start: 99, ready: 1, up: 7, aneh: true, wallets: [{ id: 'x', name: 'Dana', open: '5000' }, null, {}],
    cats: [{ id: 'k', name: 'Kucing', t: 'out', lim: 1e5, off: true }, { id: 'z', t: 'apa' }], rules: [{ id: 'r', t: 'out', a: 850000, c: 'kost', w: 'x', every: 'month', from: '2026-12-01' }, { id: 'q', a: 1 }] });
  eq([c.budget, c.start, c.ready, c.up, 'aneh' in c], [1500000, 1, true, 7, false]);
  eq(c.wallets, [{ id: 'x', name: 'Dana', icon: 'wallet', open: 5000 }]);
  eq(c.cats, [{ id: 'k', name: 'Kucing', icon: 'tag', t: 'out', lim: 100000, off: true }]);
  eq(c.rules, [{ id: 'r', t: 'out', a: 850000, c: 'kost', n: '', w: 'x', w2: null, every: 'month', from: '2026-12-01', last: null }]);
});

test('gabung setelan: perangkat baru ikut cadangan, perangkat lama tidak kehilangan apa pun', () => {
  const d = S.cleanConfig(null), w = (id, name) => ({ id, name, icon: 'wallet', open: 0 });
  const file = { ...d, ready: true, up: 5, budget: 9, wallets: [w('a', 'A lama'), w('b', 'B')] };
  eq(S.mergeConfig(d, file), file);
  const m = S.mergeConfig({ ...d, ready: true, up: 8, budget: 3, wallets: [w('a', 'A baru'), w('c', 'C')] }, file);
  eq([m.budget, m.wallets.map(x => x.name)], [3, ['A baru', 'C', 'B']]);
});

/* ---------- mata uang ---------- */

const stored = (st, doc) => JSON.parse(st.getItem('money-tracker:' + doc));
const amounts = s => Object.fromEntries(s.txs().map(t => [t.id, t.a]));

test('ganti mata uang: jumlah aslinya tidak ditulis ulang, jadi kembali lagi persis sama', () => {
  const st = fakeStorage(), a = S.local(st), list = [make('a', '2026-12-01', 18000), make('b', '2026-12-02', 33), make('c', '2026-12-03', 1250500)];
  a.put(list);
  a.setConfig({ budget: 1500000, cats: C.defaults().cats.map(k => k.id === 'kopi' ? { ...k, lim: 200000 } : k) });
  const before = st.getItem('money-tracker:m-2026-12');
  a.setCurrency('USD', 18420);
  eq([a.config().cur, a.config().budget, a.config().cats.find(k => k.id === 'kopi').lim, amounts(a)], ['USD', 8143, 1086, { a: 98, b: 0, c: 6789 }]);
  eq(st.getItem('money-tracker:m-2026-12'), before);
  // dibuka dan disimpan lagi tanpa mengubah jumlahnya, lalu setelan lain diubah
  a.put(a.txs().map(t => ({ ...t, n: 'catatan', up: 5 })));
  a.setConfig({ budget: a.config().budget, start: 25, cats: a.config().cats });
  a.setCurrency('EUR', 1.0678); // 1 EUR = 1,0678 USD, dari yang sedang tampil
  eq(amounts(a), { a: 92, b: 0, c: 6358 });
  a.setCurrency('IDR');
  eq([amounts(a), a.config().budget, a.config().cats.find(k => k.id === 'kopi').lim, a.config().start], [{ a: 18000, b: 33, c: 1250500 }, 1500000, 200000, 25]);
  eq([a.rate('USD'), Math.round(a.rate('EUR')), a.rate('JPY')], [18420, 19669, 0]); // kursnya diingat
});

test('mencatat dalam mata uang lain: yang ditulis itu yang tampil, juga setelah dibuka ulang', () => {
  const st = fakeStorage(), a = S.local(st);
  a.put([make('a', '2026-12-01', 18000)]);
  a.setCurrency('USD', 18420);
  a.put([make('b', '2026-12-02', 450)]);
  a.setConfig({ budget: 60000, rules: [{ id: 'r', t: 'out', a: 1250, c: 'kost', n: '', w: 'bank', w2: null, every: 'month', from: '2026-12-30', last: null }] });
  const b = S.local(st);
  eq([amounts(b), b.config().budget, b.config().rules[0].a], [{ a: 98, b: 450 }, 60000, 1250]);
  b.put([{ ...b.txs()[1], a: 500 }]); // jumlahnya diubah, jadi yang asli tidak dipakai lagi
  eq(amounts(S.local(st)), { a: 98, b: 500 });
  const run = C.runRules(b.config().rules, '2026-12-30', 9);
  b.put(run.txs);
  b.setCurrency('IDR');
  eq(amounts(b), { a: 18000, b: 92100, 'r-r-2026-12-30': 230250 });
});

test('angka tetap, hanya mata uangnya yang diganti', () => {
  const a = S.local(fakeStorage());
  a.put([make('a', '2026-12-01', 18000)]);
  a.setCurrency('USD', 1);
  eq(amounts(a), { a: 1800000 }); // $18,000.00
  a.setCurrency('VND', 1);
  eq(amounts(a), { a: 18000 });
});

test('selama belum ada jumlah apa pun, mata uang diganti begitu saja', () => {
  const st = fakeStorage(), a = S.local(st, { first: 'SGD' });
  eq([a.config().cur, st.length], ['SGD', 0]); // hanya tebakan, belum ditulis
  a.setCurrency('EUR');
  a.setConfig({ ready: true });
  eq([stored(st, 'config').base, a.config().rates, a.empty()], ['EUR', [], true]);
  a.setConfig({ wallets: a.config().wallets.map(w => ({ ...w, open: w.id === 'tunai' ? 5000 : 0 })) });
  eq(a.empty(), false);
});

test('tebakan mata uang dicatat bersama tulisan pertama, jadi tidak berubah saat pindah zona waktu', () => {
  const st = fakeStorage();
  S.local(st, { first: 'SGD' }).put([make('a', '2026-12-01', 450)]);
  eq([S.local(st, { first: 'JPY' }).config().cur, amounts(S.local(st, { first: 'JPY' }))], ['SGD', { a: 450 }]);
});

test('hapus semua data mempertahankan mata uang dan tampilan', () => {
  const a = S.local(fakeStorage());
  a.put([make('a', '2026-12-01', 18000)]);
  a.setCurrency('USD', 18420);
  a.setConfig({ theme: 'denim', mode: 'dark', ready: true });
  a.wipe();
  const c = a.config();
  eq([c.cur, c.base, c.rates, c.theme, c.mode, c.ready, a.txs()], ['USD', 'USD', [], 'denim', 'dark', false, []]);
});

test('kurs yang hilang atau kode yang tidak dikenal tidak membuat macet', () => {
  const st = fakeStorage(new Map([['money-tracker:config', JSON.stringify({ v: 2, cur: 'USD', base: 'IDR', rates: [['USD', 0], ['<b>', 3], null] })], ['money-tracker:m-2026-12', JSON.stringify({ items: { a: make('', '2026-12-01', 18000) } })]]));
  const a = S.local(st);
  eq([a.config().cur, a.config().rates, amounts(a)], ['IDR', [], { a: 18000 }]);
  eq(S.cleanConfig({ v: 2, cur: 'XXX', base: '<img>' }).cur, 'IDR');
});

/* ---------- data versi 1 ---------- */

const lama = () => ({
  config: { v: 1, ready: true, budget: 1500000, start: 25, up: 5, rules: [], wallets: [{ id: 'tunai', name: 'Tunai', icon: 'banknote', open: 50000 }, { id: 'bank', name: 'BCA', icon: 'landmark', open: 0 }],
    cats: [{ id: 'makan', name: 'Makan', icon: 'utensils', t: 'out', lim: 0 }, { id: 'kopi', name: 'Ngopi', icon: 'coffee', t: 'out', lim: 0 }, { id: 'lain-in', name: 'Lainnya', icon: 'ellipsis', t: 'in', lim: 0 }] },
  'm-2026-12': { items: { a: make('', '2026-12-01', 18000) } },
});
const names = s => [s.config().wallets, s.config().cats].map(l => l.map(x => x.name));

test('data versi 1 tetap rupiah, nama bawaannya jadi Inggris, nama buatan sendiri tidak disentuh', () => {
  const st = fakeStorage(new Map(Object.entries(lama()).map(([k, v]) => ['money-tracker:' + k, JSON.stringify(v)])));
  const a = S.local(st, { first: 'SGD' }), before = new Map(st.data);
  eq([a.config().cur, a.config().budget, a.config().start, amounts(a)], ['IDR', 1500000, 25, { a: 18000 }]);
  eq(names(a), [['Cash', 'BCA'], ['Food', 'Ngopi', 'Other']]);
  eq(st.data, before); // membuka saja tidak menulis
  a.put([make('b', '2026-12-02', 5000)]);
  eq([stored(st, 'config').v, stored(st, 'config').base, names(S.local(st))], [2, 'IDR', [['Cash', 'BCA'], ['Food', 'Ngopi', 'Other']]]);
  a.setConfig({ wallets: a.config().wallets.map(w => w.id === 'tunai' ? { ...w, name: 'Tunai' } : w) }); // sengaja dinamai begitu
  eq(names(S.local(st))[0], ['Tunai', 'BCA']);
});

test('data versi 1 tanpa setelan pun tetap rupiah', () => {
  const st = fakeStorage(new Map([['money-tracker:m-2026-12', JSON.stringify(lama()['m-2026-12'])]]));
  eq([S.local(st, { first: 'USD' }).config().cur, amounts(S.local(st, { first: 'USD' }))], ['IDR', { a: 18000 }]);
});

test('akun: data versi 1 dinaikkan sekali, dan perangkat lain ikut', async () => {
  const c = fakeClaude(lama()), hp = await S.cloud(c, fakeStorage(), { ...FAST, first: 'SGD' }), laptop = await S.cloud(c, fakeStorage(), { ...FAST, first: 'USD' });
  await until(() => hp.loaded && laptop.loaded);
  eq([c.net.writes, hp.config().cur, names(hp)[0]], [0, 'IDR', ['Cash', 'BCA']]);
  hp.put([make('b', '2026-12-02', 5000)]);
  await until(() => ids(laptop).length === 2);
  eq([c.docs.config.v, c.docs.config.base, c.docs.config.ready, laptop.config().cur, amounts(laptop)], [2, 'IDR', true, 'IDR', { a: 18000, b: 5000 }]);
});

test('akun: ganti mata uang sampai ke perangkat lain, dan perangkat ini ingat saat dibuka tanpa koneksi', async () => {
  const c = fakeClaude(), st = fakeStorage(), hp = await S.cloud(c, st, FAST), laptop = await S.cloud(c, fakeStorage(), FAST);
  await until(() => hp.loaded && laptop.loaded);
  hp.put([make('a', '2026-12-28', 18000)]);
  hp.setCurrency('USD', 18420);
  await until(() => laptop.config().cur === 'USD');
  eq(amounts(laptop), { a: 98 });
  await until(() => hp.status === 'ok');
  hp.close();
  c.net.hold = true; // server belum menjawab
  const lagi = await S.cloud(c, st, FAST);
  eq([lagi.loaded, lagi.blind(), lagi.config().cur], [false, false, 'USD']);
  lagi.put([make('b', '2026-12-28', 450)]);
  lagi.setConfig({ budget: 60000 });
  eq([amounts(lagi).b, lagi.config().budget, lagi.config().cur], [450, 60000, 'USD']);
  c.push();
  await until(() => ids(laptop).length === 2 && laptop.config().budget);
  eq([amounts(laptop), laptop.config().budget], [{ a: 98, b: 450 }, 60000]);
});

test('akun baru: tema yang dipilih sebelum tersambung tidak dikira data versi 1', async () => {
  const c = fakeClaude();
  c.net.hold = true;
  const hp = await S.cloud(c, fakeStorage(), { ...FAST, first: 'SGD' });
  hp.setConfig({ theme: 'denim', mode: 'dark' });
  c.push();
  await until(() => hp.loaded && hp.status === 'ok' && c.docs.config);
  eq([hp.config().cur, hp.config().theme], ['SGD', 'denim']);
  hp.put([make('a', '2026-12-28', 450)]);
  await until(() => c.docs['m-2026-12']);
  eq([c.docs.config.base, c.docs.config.theme, c.docs.config.mode], ['SGD', 'denim', 'dark']);
});

/* ---------- membawa masuk data lain ---------- */

test('cadangan ke aplikasi yang masih kosong: mata uangnya ikut cadangan', () => {
  const a = S.local(fakeStorage(), { first: 'USD' }), file = { config: S.cleanConfig(lama().config), txs: [make('a', '2026-12-01', 18000)] };
  a.setConfig({ ready: true });
  eq(a.foreign(file), false);
  eq(a.bring(file), 1);
  eq([a.config().cur, a.config().base, amounts(a), a.config().ready], ['IDR', 'IDR', { a: 18000 }, true]);
});

test('cadangan beda mata uang digabung memakai kurs', () => {
  const a = S.local(fakeStorage(), { first: 'USD' }), file = { config: { ...S.cleanConfig(lama().config), up: 9e15 }, txs: [make('b', '2026-12-01', 1842000), make('a', '2026-12-01', 9, 0)] };
  a.put([make('a', '2026-12-01', 450)]);
  a.setConfig({ ready: true });
  eq(a.foreign(file), true);
  eq(a.bring(file, 1 / 18420), 1); // 'a' sudah ada dan lebih baru
  eq([a.config().cur, a.config().base, amounts(a), a.config().budget, a.config().wallets.find(w => w.id === 'tunai').open], ['USD', 'USD', { a: 450, b: 10000 }, 8143, 271]);
});

test('cadangan semata uang digabung apa adanya, walau yang tampil sedang mata uang lain', () => {
  const a = S.local(fakeStorage()), file = { config: S.cleanConfig(lama().config), txs: [make('b', '2026-12-01', 7000)] };
  a.put([make('a', '2026-12-01', 18000)]);
  a.setConfig({ ready: true });
  a.setCurrency('USD', 18420);
  eq([a.foreign(file), a.bring(file), a.config().cur], [false, 1, 'USD']);
  a.setCurrency('IDR');
  eq(amounts(a), { a: 18000, b: 7000 });
});

/* ---------- dompet valas, utang, target, tagihan, dan buku terpisah ---------- */

test('catatan membawa jumlah aslinya, tanda target, tanda utang, dan siapa yang mencatat', () => {
  const t = { ...make('a', '2026-12-28', 180000), x: ['USD', 999.6], o: 1000, b: 'd-hp', by: 'u1' };
  eq(S.clean('a', t), { ...make('a', '2026-12-28', 180000), x: ['USD', 1000], o: 1000, b: 'd-hp', by: 'u1' });
  const m = { ...make('b', '2026-12-28', 5), t: 'move', c: null, w2: 'bank', o2: 7, g: 'g1', gt: -1 };
  eq(S.clean('b', m), m);
  // Isian yang rusak atau salah tempat dibuang, catatannya tetap dipakai
  eq(S.clean('c', { ...make('c', '2026-12-28', 5), x: ['ZZZ', 1], o: 'abc', o2: 9, g: 'g1', gt: 5, b: '', by: null }), make('c', '2026-12-28', 5));
  eq(S.clean('d', { ...make('d', '2026-12-28', -5), t: 'adj', c: null, o: -20 }).o, -20);
});

test('setelan baru ikut dirapikan', () => {
  const c = S.cleanConfig({
    ready: true, wallets: [{ id: 'usd', name: 'Dollars', open: 5, kind: 'saving', cur: 'USD', fo: 1250 }, { id: 'x', name: 'X', kind: 'apa', cur: '???', fo: 9 }],
    rules: [{ id: 'r', t: 'out', a: 100, x: ['USD', 999], ask: 1, c: 'kost', w: 'x', every: 'month', from: '2026-12-01' }],
    goals: [{ id: 'g', name: ' Laptop ', icon: 'gift', a: 6e6, by: '2027-06-28', w: 'usd', off: 1 }, { id: 'h', name: '', a: 5, by: 'besok' }, { id: 'i', a: 0 }],
    debts: [{ id: 'd-1', who: 'Budi', dir: 'owe', open: 5e5, d: '2026-12-01', due: '2027-01-01', n: 'x' }, { id: 'd-2', who: '', dir: 'lent', open: -4, d: 'x' }, { id: 'salah', who: 'Z', dir: 'owe' }, { id: 'd-3', dir: 'pinjam' }],
  });
  eq(c.wallets, [{ id: 'usd', name: 'Dollars', icon: 'wallet', open: 5, kind: 'saving', cur: 'USD', fo: 1250 }, { id: 'x', name: 'X', icon: 'wallet', open: 0 }]);
  eq([c.rules[0].ask, c.rules[0].x], [true, ['USD', 999]]);
  eq(c.goals, [{ id: 'g', name: 'Laptop', icon: 'gift', a: 6e6, by: '2027-06-28', w: 'usd', off: true }, { id: 'h', name: 'Goal', icon: 'piggy-bank', a: 5, by: null, w: null }]);
  eq(c.debts.map(d => [d.id, d.who, d.dir, d.open, d.due]), [['d-1', 'Budi', 'owe', 5e5, '2027-01-01'], ['d-2', 'Someone', 'lent', 0, null]]);
});

test('target dan utang ikut dikonversi saat mata uang tampilan diganti', () => {
  const a = S.local(fakeStorage());
  a.setConfig({ goals: [{ id: 'g', name: 'Laptop', a: 1000000 }], debts: [{ id: 'd-1', who: 'Budi', dir: 'owe', open: 333333, d: '2026-12-01' }], wallets: [{ id: 'usd', name: 'USD', open: 0, cur: 'USD', fo: 5000 }] });
  eq(a.empty(), false);
  a.put([{ ...make('a', '2026-12-28', 180000), x: ['EUR', 900], w: 'usd', o: 1000 }]);
  a.setCurrency('USD', 18000);
  const c = a.config();
  eq([c.goals[0].a, c.debts[0].open, c.wallets[0].fo, a.txs()[0].a, a.txs()[0].o, a.txs()[0].x], [5556, 1852, 5000, 1000, 1000, ['EUR', 900]]);
  a.setConfig({ goals: c.goals, debts: c.debts }); // disimpan lagi tanpa diubah: angkanya tidak boleh bergeser
  a.setCurrency('IDR');
  eq([a.config().goals[0].a, a.config().debts[0].open], [1000000, 333333]);
});

test('gabung setelan ikut menggabungkan target dan utang', () => {
  const d = S.cleanConfig(null), one = { ...d, ready: true, up: 5, goals: [{ id: 'g1', name: 'A', icon: 'gift', a: 1, by: null, w: null }] };
  const two = { ...d, ready: true, up: 9, goals: [{ id: 'g2', name: 'B', icon: 'gift', a: 1, by: null, w: null }], debts: [{ id: 'd-1', who: 'X', dir: 'owe', open: 1, d: '2026-12-01', due: null, n: '' }] };
  eq([S.mergeConfig(one, two).goals.map(g => g.id).sort(), S.mergeConfig(one, two).debts.length], [['g1', 'g2'], 1]);
});

test('buku terpisah tidak saling melihat', () => {
  const st = fakeStorage(), home = S.local(st), shop = S.local(st, { book: 'b1' });
  home.put([make('a', '2026-12-28', 1000)]);
  shop.put([make('b', '2026-12-28', 2000)]);
  home.refresh(); shop.refresh();
  eq([ids(home), ids(shop), ids(S.local(st, { book: 'b1' }))], [['a'], ['b'], ['b']]);
  shop.destroy();
  eq([ids(S.local(st)), ids(S.local(st, { book: 'b1' })), [...st.data.keys()].some(k => k.includes('b1'))], [['a'], [], false]);
});

test('perubahan dari perangkat lain ditulis sekali jalan', () => {
  const a = S.local(fakeStorage());
  a.put([make('a', '2026-12-28', 1), make('b', '2026-12-28', 2), make('c', '2026-11-28', 3)]);
  let drawn = 0;
  a.onChange = () => drawn++;
  a.swap({ config: { budget: 77 }, put: [make('a', '2026-10-01', 9, 5), make('d', '2026-12-01', 4, 5)], drop: ['b', 'tidak-ada'] });
  eq([a.txs().map(t => [t.id, t.d, t.a]), a.own().budget, drawn], [[['a', '2026-10-01', 9], ['c', '2026-11-28', 3], ['d', '2026-12-01', 4]], 77, 1]);
});

test('awan: tanda yang dilepas dari catatan tidak muncul lagi karena objeknya digabung', async () => {
  const c = fakeClaude(), a = await S.cloud(c, fakeStorage(), FAST);
  await until(() => a.loaded);
  a.put([{ ...make('a', '2026-12-28', 180000), x: ['USD', 1000], o: 1000, w: 'usd' }]);
  await until(() => !a.pending());
  a.put([{ ...make('a', '2026-12-28', 180000, 2) }]);
  await until(() => !a.pending() && c.docs['m-2026-12'].items.a.up === 2);
  eq(a.txs()[0], make('a', '2026-12-28', 180000, 2));
  a.close();
});

test('bahasa: data dari sebelum ada pilihannya tetap Inggris, yang baru ikut perangkatnya', t => {
  const { device } = C.tr;
  t.after(() => { C.tr.device = device; });
  C.tr.device = () => 'id';
  const lama = S.local(fakeStorage(new Map([['money-tracker:config', JSON.stringify({ v: 2, cur: 'IDR', base: 'IDR', ready: true, up: 1 })]])));
  eq(lama.config().lang, 'en');
  const baru = S.local(fakeStorage());
  eq(baru.config().lang, 'id');
  baru.put([make('a', '2026-12-01', 5000)]); // ikut dicatat, jadi tidak berubah kalau bahasa perangkatnya diganti
  eq([baru.docs.config.lang, S.cleanConfig({ v: 2, lang: 'xx' }).lang, S.cleanConfig({ v: 2, lang: 'id' }).lang], ['id', 'en', 'id']);
  baru.setConfig({ budget: 100000 }); baru.wipe();
  eq([baru.config().lang, baru.config().budget, baru.txs().length], ['id', 0, 0]);
  eq(S.mergeConfig(S.cleanConfig({ v: 2, lang: 'id', up: 1 }), S.cleanConfig({ v: 2, lang: 'en', up: 9, ready: true })).lang, 'id'); // cadangan tidak mengganti bahasa yang sedang dipakai
});

test('bahasa: nama bawaan diterjemahkan saat tampil saja, nama buatan sendiri tidak disentuh', t => {
  t.after(() => C.tr.use('en'));
  const s = S.local(fakeStorage()), name = id => C.nameOf([...s.config().wallets, ...s.config().cats], id), kept = id => C.nameOf([...s.own().wallets, ...s.own().cats], id);
  s.setConfig({ wallets: s.config().wallets.map(w => w.id === 'bank' ? { ...w, name: 'BCA' } : w) });
  eq([name('tunai'), name('makan'), name('bank')], ['Cash', 'Food', 'BCA']);
  C.tr.use('id');
  eq([name('tunai'), name('makan'), name('bank')], ['Tunai', 'Makan', 'BCA']);
  s.setConfig({ wallets: s.config().wallets.map(w => ({ ...w, open: 1000 })), cats: s.config().cats.map(k => k.id === 'kopi' ? { ...k, name: 'Ngopi' } : k) }); // menyimpan daftar yang sedang tampil dalam bahasa Indonesia
  eq([kept('tunai'), kept('makan'), kept('bank'), kept('kopi')], ['Cash', 'Food', 'BCA', 'Ngopi']);
  C.tr.use('en');
  eq([name('tunai'), name('makan'), name('bank'), name('kopi')], ['Cash', 'Food', 'BCA', 'Ngopi']);
});
