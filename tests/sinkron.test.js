// Mesin sinkron diuji dengan beberapa perangkat dan server tiruan yang aturannya sama dengan server/skema.sql.
// Untuk menguji ke server sungguhan (Auth + PostgREST + Postgres): MT_SERVER=http://alamat MT_KEY=kunci node --test tests/sinkron.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const C = require('../js/inti.js');
const S = require('../js/simpan.js');
const Sync = require('../js/sinkron.js');

const eq = assert.deepEqual, REAL = process.env.MT_SERVER, KEY = process.env.MT_KEY || 'kunci';
const tx = (id, d, a, more = {}) => ({ id, d, t: 'out', a, c: 'makan', n: '', w: 'tunai', w2: null, at: 1, up: Date.now(), ...more });
const memory = () => { const m = new Map(); return { get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

/* ---------- server tiruan ---------- */

function fake() {
  const users = [], live = new Map(), refresh = new Map(), spaces = new Map(), members = [], items = new Map(), invites = new Map();
  const srv = { mode: 'ok', calls: [], live, refresh, reset() { spaces.clear(); members.length = 0; items.clear(); } };
  const stop = (message, status = 400, code = 'P0001') => { throw { status, body: { code, message } }; };
  const active = s => members.filter(m => m.space === s && !m.gone);
  const enter = (u, s, boss) => { if (!spaces.has(s) || spaces.get(s).dead || !active(s).some(m => m.person === u)) stop('not-member'); if (boss && active(s)[0].person !== u) stop('not-owner'); };
  const session = u => { const token = randomUUID(), r = randomUUID(); live.set(token, u.id); refresh.set(r, u.id); return { access_token: token, refresh_token: r, expires_in: 3600, user: { id: u.id, email: u.email } }; };
  const clean = x => { if (/\\u0000|\\ud[89ab]..(?!\\ud[c-f])/i.test(x)) stop('Empty or invalid json', 400, 'PGRST102'); return JSON.parse(x); }; // Postgres menolak separuh emoji dan karakter nol
  const auth = {
    signup: b => { if (users.some(u => u.email === b.email)) stop('', 422, 'user_already_exists'); const u = { id: randomUUID(), ...b }; users.push(u); return session(u); },
    password: b => { const u = users.find(x => x.email === b.email && x.password === b.password); return u ? session(u) : stop('', 400, 'invalid_credentials'); },
    refresh_token: b => { const id = refresh.get(b.refresh_token); if (!id) stop('', 400, 'refresh_token_not_found'); refresh.delete(b.refresh_token); return session(users.find(u => u.id === id)); },
  };
  const rpc = {
    mt_books: u => ({ now: Date.now(), books: members.filter(m => m.person === u).map(m => { const s = spaces.get(m.space); return m.gone || s.dead ? { id: m.space, gone: true } : { id: m.space, name: s.name, base: s.base, rev: s.rev, main: m.main, people: active(m.space).map(p => [p.person, p.name]) }; }) }),
    mt_open(u, { p_id, p_name, p_base, p_main }) {
      const have = p_main && members.find(m => m.person === u && m.main);
      if (have) return have.space;
      if (spaces.has(p_id)) { enter(u, p_id); return p_id; }
      spaces.set(p_id, { name: p_name, base: p_base, rev: 0 }); members.push({ space: p_id, person: u, name: '', main: p_main });
      return p_id;
    },
    mt_sync(u, { p_space, p_since, p_after, p_rows }) {
      enter(u, p_space);
      const s = spaces.get(p_space), now = Date.now(), key = id => `${p_space}|${id}`, lost = [];
      let n = null;
      if (p_rows.length > 500) stop('too-many-rows');
      if (p_rows.length) {
        n = ++s.rev;
        for (const { id, v, up } of p_rows) { const was = items.get(key(id)); if (!was || was.up < up) items.set(key(id), { space: p_space, id, v: structuredClone(v), up: Math.min(up, now + 60000), rev: n }); else lost.push([id, was.v, was.up]); }
      }
      const page = [...items.values()].filter(i => i.space === p_space && i.rev !== n && (i.rev > p_since || (i.rev === p_since && i.id > p_after))).sort((a, b) => a.rev - b.rev || (a.id < b.id ? -1 : 1)).slice(0, 1000), more = page.length === 1000, last = page[page.length - 1];
      return { rows: page.map(i => [i.id, i.v, i.up]), lost, now, more, rev: more ? last.rev : s.rev, after: more ? last.id : '~' };
    },
    mt_rename(u, { p_space, p_name, p_me }) { enter(u, p_space, p_name !== null); if (p_name !== null) spaces.get(p_space).name = p_name; if (p_me !== null) members.find(m => m.space === p_space && m.person === u).name = p_me; return null; },
    mt_invite(u, { p_space }) { enter(u, p_space, true); invites.set('KODEKODEKO', p_space); return { code: 'KODEKODEKO', until: Date.now() + 1e8 }; },
    mt_join(u, { p_code, p_name }) { const s = invites.get(p_code.toUpperCase().replace(/[^A-Z0-9]/g, '')); if (!s) stop('bad-code'); const m = members.find(x => x.space === s && x.person === u); if (m) Object.assign(m, { gone: false, name: p_name }); else members.push({ space: s, person: u, name: p_name, main: false }); return s; },
    mt_leave(u, { p_space, p_person }) { enter(u, p_space, p_person !== u); members.find(m => m.space === p_space && m.person === p_person).gone = true; return null; },
    mt_erase(u) {
      for (const m of members.filter(x => x.person === u && !x.gone)) if (active(m.space).length === 1) spaces.get(m.space).dead = true;
      for (let i = members.length; i--;) if (members[i].person === u) members.splice(i, 1);
      users.splice(users.findIndex(x => x.id === u), 1); for (const map of [live, refresh]) for (const [k, id] of map) if (id === u) map.delete(k);
      return null;
    },
    mt_close(u, { p_space }) { enter(u, p_space, true); spaces.get(p_space).dead = true; return null; },
  };
  srv.send = async (url, { headers, body }) => {
    await null;
    if (srv.mode === 'down') throw new TypeError('fetch failed');
    if (srv.mode === 'paused') return { ok: false, status: 540, text: async () => '<html>paused' };
    const at = new URL(url), name = at.pathname.split('/').pop();
    srv.calls.push(name);
    let status = 200, out;
    try {
      const b = clean(body);
      if (at.pathname.startsWith('/auth/')) out = name === 'logout' ? null : auth[name === 'signup' ? 'signup' : at.searchParams.get('grant_type')](b);
      else { const u = live.get((headers.Authorization || '').slice(7)); if (!u) stop('JWT expired', 401, 'PGRST303'); out = rpc[name](u, structuredClone(b)); }
    } catch (e) { if (!e.status) throw e; ({ status, body: out } = e); }
    if (srv.mode === 'lost') throw new TypeError('putus sebelum jawabannya sampai');
    if (srv.after) srv.after(name);
    return { ok: status < 400, status, text: async () => out === null ? '' : JSON.stringify(out) };
  };
  return srv;
}
function real() {
  const srv = { calls: [], send: async (url, o) => { srv.calls.push(url.split('/').pop().split('?')[0]); const r = await fetch(url, o); if (srv.after) srv.after(srv.calls.at(-1)); return r; } };
  let mode = 'ok';
  Object.defineProperty(srv, 'mode', { get: () => mode, set(m) { mode = m; } });
  const send = srv.send;
  srv.send = async (...a) => { if (mode === 'down') throw new TypeError('fetch failed'); const r = await send(...a); if (mode === 'lost') throw new TypeError('putus'); return mode === 'paused' ? { ok: false, status: 540, text: async () => '' } : r; };
  return srv;
}
const server = () => REAL ? real() : fake();

/* ---------- perangkat ---------- */

let nth = 0;
function device(srv, { late = 0, first = 'IDR', storage = memory() } = {}) {
  const e = Sync.create({ storage, server: () => ({ url: REAL || 'http://server', key: KEY }), send: srv.send, uuid: randomUUID, first, now: () => Date.now() - late, hold: 1e7 });
  e.storage = storage;
  Object.defineProperty(e, 'main', { get: () => e.store('') });
  return e;
}
const mail = () => `orang${++nth}-${randomUUID().slice(0, 8)}@contoh.id`, PASS = 'kata-sandi-1';
const content = (e, id = '') => Object.fromEntries([...Sync.rowsOf(e.store(id))].filter(([k]) => id === '' || k !== 'ui').sort((a, b) => a[0] < b[0] ? -1 : 1));
const family = e => e.books().find(b => b.name === 'Family');
const alike = (a, b, x = '', y = '') => eq(content(a, x), content(b, y));
// Dua perangkat dengan akun yang sama, sudah sama isinya
async function pair(srv, opt = {}) {
  const email = mail(), a = device(srv), b = device(srv, opt);
  a.main.setConfig({ ready: true }); a.main.put([tx('awal', '2026-12-01', 5000)]);
  await a.sign(email, PASS, true); await b.sign(email, PASS);
  return { a, b, email };
}

test('akun baru: isi perangkat naik ke akun, perangkat kedua yang masih kosong menerimanya utuh', async () => {
  const srv = server(), email = mail(), a = device(srv), b = device(srv, { first: 'USD' });
  a.main.setConfig({ ready: true, budget: 2000000, theme: 'denim', wallets: a.main.config().wallets.map(w => w.id === 'bank' ? { ...w, open: 750000, name: 'BCA' } : w) });
  a.main.put([tx('a1', '2026-12-01', 18000, { n: 'kopi' }), tx('a2', '2026-11-30', 921000, { x: ['USD', 5000] })]);
  eq([await a.sign(email, PASS, true), a.state, a.waiting()], [true, 'ok', 0]);
  await b.sign(` ${email.toUpperCase()} `, PASS);
  alike(a, b);
  eq([b.main.config().cur, b.main.config().ready, b.main.config().theme, b.main.txs().length], ['IDR', true, 'denim', 2]);
  eq(b.main.txs().find(t => t.id === 'a2').x, ['USD', 5000]);
});

test('ubahan, pindah bulan, dan hapus sampai ke perangkat lain', async () => {
  const srv = server(), { a, b } = await pair(srv);
  a.main.put([tx('baru', '2026-12-02', 7000)]); b.main.put([{ ...b.main.txs()[0], d: '2026-11-15', a: 6000 }]);
  eq([a.waiting(), b.waiting()], [1, 1]);
  await a.run(); await b.run(); await a.run();
  alike(a, b);
  eq(a.main.txs().map(t => [t.id, t.d, t.a]), [['awal', '2026-11-15', 6000], ['baru', '2026-12-02', 7000]]);
  b.main.remove('baru'); await b.run(); await a.run();
  eq(a.main.txs().map(t => t.id), ['awal']); alike(a, b);
});

test('tidak ada yang berubah: satu putaran cuma satu permintaan kecil', async () => {
  const srv = server(), { a } = await pair(srv);
  await a.run(); srv.calls.length = 0;
  await a.run(); await a.run();
  eq(srv.calls, ['mt_books', 'mt_books']);
});

test('tanpa sinyal tetap bisa mencatat, dan antreannya selamat walau aplikasinya ditutup', async () => {
  const srv = server(), { a, b } = await pair(srv);
  srv.mode = 'down'; a.main.put([tx('luring', '2026-12-03', 9000)]);
  eq([await a.run(), a.state, a.waiting()], [false, 'offline', 1]);
  srv.mode = 'paused'; await a.run(); eq(a.state, 'paused');
  srv.mode = 'ok';
  const again = device(srv, { storage: a.storage }); // dibuka lagi
  eq([again.waiting(), again.main.txs().length], [1, 2]);
  await again.run(); await b.run();
  eq(b.main.txs().map(t => t.id), ['awal', 'luring']);
});

test('jawaban server hilang di jalan: dikirim ulang tanpa dobel', async () => {
  const srv = server(), { a, b } = await pair(srv);
  a.main.put([tx('x1', '2026-12-04', 1000)]);
  srv.mode = 'lost'; await a.run(); eq(a.waiting(), 1);
  srv.mode = 'ok'; await a.run(); await b.run();
  eq(a.waiting(), 0); alike(a, b); eq(b.main.txs().length, 2);
});

test('dua perangkat mengubah catatan yang sama: yang diubah terakhir yang dipakai', async () => {
  const srv = server(), { a, b } = await pair(srv), edit = (e, a) => e.main.put([{ ...e.main.txs()[0], a }]);
  edit(a, 111); await new Promise(r => setTimeout(r, 3)); edit(b, 222);
  await b.run(); await a.run(); await b.run(); // yang lebih lama malah sampai belakangan
  eq([a.main.txs()[0].a, b.main.txs()[0].a], [222, 222]);
});

test('jam perangkat ketinggalan tiga jam: ubahan yang dibuat belakangan tetap menang', async () => {
  const srv = server(), { a, b } = await pair(srv, { late: 3 * 3600e3 });
  a.main.put([{ ...a.main.txs()[0], a: 100 }]); await a.run(); await b.run();
  b.main.put([{ ...b.main.txs()[0], a: 200 }]); await b.run(); await a.run();
  eq([a.main.txs()[0].a, b.main.txs()[0].a], [200, 200]);
});

test('dompet dan kategori baru dari dua perangkat sama-sama masuk, urutannya juga sama', async () => {
  const srv = server(), { a, b } = await pair(srv), add = (e, list, x) => e.main.setConfig({ [list]: [...e.main.config()[list], x] });
  add(a, 'wallets', { id: 'w1', name: 'BCA', icon: 'landmark', open: 10, kind: 'bank' }); add(b, 'cats', { id: 'k1', name: 'Skincare', icon: 'tag', t: 'out', lim: 5 });
  await a.run(); await b.run(); await a.run();
  alike(a, b); eq([a.main.config().cats.some(k => k.id === 'k1'), b.main.config().wallets.some(w => w.id === 'w1')], [true, true]);
  const cats = b.main.config().cats; b.main.setConfig({ cats: [cats[1], cats[0], ...cats.slice(2)] }); // kategori digeser naik
  await b.run(); await a.run();
  eq(a.main.config().cats.map(k => k.id).slice(0, 2), ['kopi', 'makan']); alike(a, b);
  a.main.setConfig({ wallets: a.main.config().wallets.filter(w => w.id !== 'w1') }); await a.run(); await b.run();
  eq(b.main.config().wallets.map(w => w.id), ['tunai', 'bank', 'ewallet']);
});

test('transaksi rutin tidak dobel, dan yang sudah dihapus tidak dihidupkan lagi oleh perangkat yang telat dibuka', async () => {
  const srv = server(), { a, b } = await pair(srv), rule = { id: 'sewa', t: 'out', a: 900, c: 'kost', n: 'Rent', w: 'tunai', w2: null, every: 'month', from: '2026-12-05', last: null };
  const tickAt = (e, now) => { const s = e.main, run = C.runRules(s.config().rules, now, Date.now(), s.config().wallets), have = new Set(s.txs().map(t => t.id)); if (run.txs.length) { s.put(run.txs.filter(t => !have.has(t.id))); s.setConfig({ rules: run.rules }); } };
  a.main.setConfig({ rules: [rule] }); await a.run(); await b.run();
  tickAt(a, '2026-12-06'); a.main.remove('r-sewa-2026-12-05'); a.main.setConfig({ rules: a.main.config().rules.map(r => ({ ...r, a: 950 })) }); await a.run();
  await new Promise(r => setTimeout(r, 3)); tickAt(b, '2026-12-07'); // b belum tahu apa-apa
  eq(b.main.txs().length, 2);
  await b.run(); await a.run(); await b.run();
  alike(a, b); eq(b.main.txs().map(t => t.id), ['awal']); eq(b.main.config().rules[0].a, 950);
});

test('yang disimpan saat kiriman sedang berjalan tidak hilang', async () => {
  const srv = server(), { a, b } = await pair(srv);
  a.main.put([{ ...a.main.txs()[0], a: 1 }]);
  srv.after = name => { if (name === 'mt_sync') { srv.after = null; a.main.put([{ ...a.main.txs()[0], a: 2 }, tx('sela', '2026-12-08', 3)]); } };
  await a.run(); await a.run(); await b.run();
  eq(a.waiting(), 0); alike(a, b); eq(b.main.txs().map(t => t.a), [2, 3]);
});

test('perangkat sudah berisi dan akunnya juga: digabung dengan kurs, atau dipisah jadi buku sendiri', async () => {
  const srv = server(), email = mail(), a = device(srv);
  a.main.setConfig({ ready: true }); a.main.put([tx('lama', '2026-12-01', 50000)]); await a.sign(email, PASS, true);
  const isi = () => { const e = device(srv, { first: 'USD' }); e.main.setConfig({ ready: true }); e.main.put([tx('usd', '2026-12-02', 1000)]); return e; };
  const b = isi(); await b.sign(email, PASS);
  eq([b.state, b.ask.here, b.ask.from, b.ask.to, b.main.txs().map(t => t.id)], ['choose', 1, 'USD', 'IDR', ['usd']]);
  await b.choose(true, 18000);
  eq([b.state, b.ask, b.books().length, b.main.config().cur], ['ok', null, 1, 'IDR']);
  eq(b.main.txs().map(t => [t.id, t.a]), [['lama', 50000], ['usd', 180000]]);
  await a.run(); alike(a, b);
  const c = isi(); await c.sign(email, PASS); await c.choose(false); await a.run();
  eq(c.books().map(k => k.name), ['Personal', 'This device']); alike(a, c);
  eq(a.books().map(k => k.name), ['Personal', 'This device']); alike(a, c, a.books()[1].id, c.books()[1].id);
  eq(a.store(a.books()[1].id).txs().map(t => t.a), [1000]);
});

test('akun belum tersambung saat ditanya: isi perangkat tidak berubah', async () => {
  const srv = server(), email = mail(), a = device(srv), b = device(srv);
  a.main.put([tx('a', '2026-12-01', 1)]); await a.sign(email, PASS, true);
  b.main.put([tx('b', '2026-12-01', 2)]); await b.sign(email, PASS);
  srv.mode = 'down'; await assert.rejects(b.choose(true, 1), { code: 'offline' });
  eq([b.main.txs().map(t => t.id), b.books().length], [['b'], 1]);
  srv.mode = 'ok'; await b.run(); await b.choose(true, 1); eq(b.main.txs().map(t => t.id).sort(), ['a', 'b']);
});

test('buku keluarga: diundang, mencatat bersama, tahu siapa yang mencatat, tema masing-masing', async () => {
  const srv = server(), a = device(srv), b = device(srv);
  a.main.put([tx('rahasia', '2026-12-01', 1)]); b.main.setConfig({ theme: 'lilac', ready: true });
  await a.sign(mail(), PASS, true); await b.sign(mail(), PASS, true);
  const id = a.add('Family', 'IDR'); a.store(id).setConfig({ theme: 'denim' }); a.store(id).put([tx('beras', '2026-12-02', 70000, { by: a.self() })]);
  await a.rename(id, 'Family', 'Ani').catch(e => eq(e.code, undefined)); await a.run(); await a.rename(id, 'Family', 'Ani');
  const { code } = await a.invite(id), there = await b.join(code.toLowerCase(), 'Budi');
  eq(b.books().map(k => k.name), ['Personal', 'Family']); alike(a, b, id, there);
  eq(b.main.txs(), []); eq(b.store(there).own().theme, 'leather');
  b.store(there).put([tx('sayur', '2026-12-03', 20000, { by: b.self() })]); await b.run(); await a.run();
  eq(a.store(id).txs().map(t => [t.id, a.who(family(a), t.by)]), [['beras', 'Ani'], ['sayur', 'Budi']]);
  eq([a.mine(family(a)), b.mine(family(b)), a.shared(family(a))], [true, false, true]);
  await assert.rejects(b.invite(there), { code: 'not-owner' });
  let lost = null; b.onGone = k => { lost = k.name; };
  await a.kick(id, family(a).people[1][0]); await b.run();
  eq([lost, b.books().length, family(a).people.length], ['Family', 1, 1]);
  await assert.rejects(b.join('AAAAAAAAAA', 'x'), { code: 'bad-code' });
});

test('buku dihapus pemiliknya hilang di semua perangkat, anggota yang keluar tidak menghapus apa-apa', async () => {
  const srv = server(), { a, b } = await pair(srv), c = device(srv); await c.sign(mail(), PASS, true);
  const id = a.add('Family', 'USD'); await a.run(); await b.run();
  eq([family(b).name, b.store(family(b).id).own().base], ['Family', 'USD']);
  const there = await c.join((await a.invite(id)).code, 'Cici'); await c.remove(there); await a.run();
  eq([c.books().length, family(a).people.length], [1, 1]);
  await a.remove(id); await b.run();
  eq([a.books().length, b.books().length], [1, 1]); eq([...Array(b.storage.length)].map((_, i) => b.storage.key(i)).filter(k => k.includes('@')), []);
});

test('mata uang simpan buku yang disinkronkan tidak pernah berubah, juga saat kosong', async () => {
  const srv = server(), email = mail(), a = device(srv), b = device(srv);
  a.main.setConfig({ ready: true }); await a.sign(email, PASS, true); await b.sign(email, PASS);
  a.main.setCurrency('USD'); eq([a.main.own().base, a.main.config().cur], ['IDR', 'USD']);
  a.main.put([tx('u', '2026-12-01', 500)]); // lima dolar
  await a.run(); await b.run();
  eq([b.main.config().cur, b.main.own().base, b.main.txs()[0].a], ['USD', 'IDR', 500]);
  a.main.wipe(); await a.run(); await b.run();
  eq([a.main.own().base, b.main.own().base, b.main.txs().length, b.main.config().ready], ['IDR', 'IDR', 0, false]); alike(a, b);
});

test('sesi habis: diperpanjang sendiri; kalau tidak bisa, data tetap utuh sampai masuk lagi', { skip: !!REAL }, async () => {
  const srv = server(), { a, b, email } = await pair(srv);
  srv.live.clear(); a.main.put([tx('s1', '2026-12-05', 1)]); eq([await a.run(), a.waiting()], [true, 0]);
  srv.live.clear(); srv.refresh.clear(); a.main.put([tx('s2', '2026-12-05', 2)]);
  eq([await a.run(), a.state, a.waiting(), a.main.txs().length], [false, 'expired', 1, 3]);
  await assert.rejects(a.sign(email, 'salah'), { code: 'invalid_credentials' });
  await a.sign(email, PASS); eq([a.state, a.waiting()], ['ok', 0]);
  await b.sign(email, PASS); alike(a, b); eq(b.main.txs().length, 3);
});

test('keluar lalu masuk lagi dengan akun yang sama dilanjutkan, dengan akun lain jadi terpisah', async () => {
  const srv = server(), { a, b, email } = await pair(srv);
  await a.leave(); eq([a.account(), a.state, a.main.txs().length], [null, 'out', 1]);
  a.main.put([tx('p1', '2026-12-05', 1)]); b.main.remove('awal'); await b.run();
  await a.sign(email, PASS); await b.run();
  alike(a, b); eq(a.main.txs().map(t => t.id), ['p1']);
  await a.leave(); const other = mail(); await a.sign(other, PASS, true); a.main.put([tx('p2', '2026-12-05', 1)]); await a.run(); await b.run();
  eq(b.main.txs().map(t => t.id), ['p1']);
  await a.leave({ wipe: true }); eq([a.main.txs(), a.storage.getItem('money-tracker-account')], [[], null]);
});

test('server dikosongkan: perangkat mengunggah ulang isinya', { skip: !!REAL }, async () => {
  const srv = server(), { a, b } = await pair(srv);
  srv.reset(); await a.run(); await b.run();
  eq([a.main.txs().length, b.main.txs().length], [1, 1]);
  if (b.state === 'choose') await b.choose(true, 1);
  await a.run(); alike(a, b); eq(a.main.txs().length, 1);
});

test('unggahan besar yang putus di tengah jalan dilanjutkan', async () => {
  const srv = server(), email = mail(), a = device(srv), b = device(srv);
  a.main.put(Array.from({ length: 2300 }, (_, i) => tx(`n${i}`, C.addDays('2025-01-01', i % 700), i + 1)));
  let n = 0; srv.after = name => { if (name === 'mt_sync' && ++n === 3) srv.mode = 'down'; };
  await a.sign(email, PASS, true); eq([a.state, a.waiting() > 900 && a.waiting() < 1700], ['offline', true]);
  srv.after = null; srv.mode = 'ok'; await a.run(); eq(a.waiting(), 0);
  await b.sign(email, PASS); eq(b.main.txs().length, 2300); alike(a, b);
});

test('acak: empat perangkat, dua akun, satu buku bersama, sinyal putus-putus, akhirnya semua sama', async () => {
  for (let seed = 1; seed <= (REAL ? 4 : 25); seed++) {
    let x = seed * 7919; const rnd = n => (x = (x * 1103515245 + 12345) % 2147483648) % n;
    const srv = server(), one = mail(), two = mail(), dev = [device(srv), device(srv, { late: 7200e3 }), device(srv, { late: -5400e3 }), device(srv)];
    await dev[0].sign(one, PASS, true); await dev[1].sign(one, PASS); await dev[2].sign(two, PASS, true); await dev[3].sign(two, PASS);
    dev[0].add('Family', 'IDR'); await dev[0].run(); await dev[1].run();
    await dev[2].join((await dev[0].invite(family(dev[0]).id)).code, 'Dua'); await dev[3].run();
    for (let k = 0; k < 60; k++) {
      const e = dev[rnd(4)], s = e.store(family(e).id), all = s.txs(), pickOne = all[rnd(all.length || 1)], cfg = s.config();
      const act = rnd(9);
      if (act < 3) s.put([tx(`${seed}-${k}`, C.addDays('2026-10-01', rnd(90)), rnd(1e6) + 1)]);
      else if (act === 3 && pickOne) s.put([{ ...pickOne, a: rnd(1e6) + 1, d: C.addDays('2026-10-01', rnd(90)) }]);
      else if (act === 4 && pickOne) s.remove(pickOne.id);
      else if (act === 5) s.setConfig({ wallets: cfg.wallets.length > 3 && rnd(2) ? cfg.wallets.slice(0, -1) : [...cfg.wallets, { id: `w${seed}${k}`, name: `W${k}`, icon: 'wallet', open: rnd(1000) }] });
      else if (act === 6) s.setConfig(rnd(2) ? { budget: rnd(1e6) } : { cats: cfg.cats.map((c, i) => i === rnd(5) ? { ...c, lim: rnd(1e5) } : c) });
      else { srv.mode = ['ok', 'ok', 'down', 'lost'][rnd(4)]; await e.run(); srv.mode = 'ok'; }
    }
    for (let k = 0; k < 2; k++) for (const e of dev) await e.run();
    const id = e => family(e).id;
    for (const e of dev.slice(1)) eq(content(e, id(e)), content(dev[0], id(dev[0])), `benih ${seed}`);
    eq(dev.map(e => e.waiting()), [0, 0, 0, 0]);
  }
});

test('isi dari server dirapikan dulu, jadi baris yang rusak tidak merusak buku', async () => {
  const e = device(server()), s = e.main;
  Sync.apply(s, [['t:x', { d: 'kapan-kapan', t: 'out', a: 5 }, 9], ['t:ok', { d: '2026-12-01', t: 'out', a: 5, c: '<b>', w: 'tunai', n: 'a'.repeat(999) }, 9], ['w:jahat', { name: '', open: 'banyak' }, 9], ['c:aneh', { t: 'apa' }, 9], ['entah', { a: 1 }, 9], ['q:1', null, 9], ['cfg', { cur: 'XXX', budget: -5, base: 'USD', theme: 'x' }, 9], ['z:cats', { ids: 'bukan daftar' }, 9]], true);
  eq(s.txs().map(t => [t.id, t.a, t.n.length, t.up]), [['ok', 5, 120, 9]]);
  const c = s.config(); eq([c.cur, c.base, c.budget, c.wallets.find(w => w.id === 'jahat').open, c.cats.length], ['IDR', 'IDR', 0, 0, 17]);
});

test('dua tab di perangkat yang sama: tab yang belum melihat catatan baru tidak mengirimnya sebagai dihapus', async () => {
  const srv = server(), { a, b } = await pair(srv), tab = device(srv, { storage: a.storage });
  tab.store(''); // sudah terbuka, isinya diingat
  a.main.put([tx('dari-tab-lain', '2026-12-09', 4000)]); a.main.setConfig({ wallets: [...a.main.config().wallets, { id: 'w9', name: 'Tab lain', icon: 'wallet', open: 5 }] });
  await tab.run(); await b.run();
  eq(b.main.txs().map(t => t.id), ['awal', 'dari-tab-lain']); eq(b.main.config().wallets.some(w => w.id === 'w9'), true);
  b.main.put([tx('dari-hp', '2026-12-10', 1)]); await b.run(); a.main.put([tx('lagi', '2026-12-11', 2)]); await tab.run(); a.main.refresh();
  eq(a.main.txs().map(t => t.id), ['awal', 'dari-tab-lain', 'dari-hp', 'lagi']); await b.run(); alike(a, b);
});

test('tanda ubahan yang isinya tidak pernah tersimpan tidak menghapus apa-apa dan akhirnya dilepas', async () => {
  const srv = server(), { a, b } = await pair(srv), KEY = 'money-tracker-sync:', plant = up => { const st = JSON.parse(a.storage.getItem(KEY)); st.dirty = { 't:awal-lagi': up, 'w:bank-lain': up }; a.storage.setItem(KEY, JSON.stringify(st)); };
  plant(Date.now()); await a.run(); eq([a.state, a.waiting()], ['ok', 2]);
  plant(Date.now() - 120e3); await a.run(); eq(a.waiting(), 0);
  await b.run(); alike(a, b); eq(b.main.txs().length, 1);
});

test('memindah tanggal ke bulan lain lalu menghapusnya sebelum terkirim', async () => {
  const srv = server(), { a, b } = await pair(srv);
  a.main.put([{ ...a.main.txs()[0], d: '2026-10-02' }]); await a.run(); await b.run(); eq(b.main.txs()[0].d, '2026-10-02');
  a.main.put([{ ...a.main.txs()[0], d: '2026-09-02' }]); a.main.remove('awal'); await a.run(); await b.run(); eq(b.main.txs(), []);
});

test('mengundang tepat saat sinkron lain sedang berjalan', async () => {
  const srv = server(), { a } = await pair(srv);
  let id; srv.after = name => { if (name === 'mt_sync' || name === 'mt_books') { srv.after = null; id = a.add('Family', 'IDR'); } };
  const first = a.run(); while (!id) await new Promise(r => setImmediate(r));
  assert.ok((await a.invite(id)).code); await first; eq(a.books().map(k => !!k.space), [true, true]);
});

test('emoji yang terpotong dan karakter nol tidak menahan kiriman lain', async () => {
  const srv = server(), { a, b } = await pair(srv);
  a.main.put([tx('utuh', '2026-12-02', 1000, { n: '👩‍👩‍👧‍👦 makan' }), tx('separuh', '2026-12-02', 2000, { n: 'x'.repeat(119) + '😀' }), tx('nol', '2026-12-02', 3000, { n: 'a\0b' })]);
  a.main.setConfig({ wallets: a.main.config().wallets.map(w => w.id === 'bank' ? { ...w, name: 'BCA \ud83d' } : w) });
  await a.run(); await b.run();
  eq([a.state, a.waiting()], ['ok', 0]);
  eq(b.main.txs().map(t => t.n), ['', 'ab', 'x'.repeat(119), '👩‍👩‍👧‍👦 makan']);
});

test('akun dihapus: kata sandi harus cocok, buku bersama tetap ada untuk yang lain, dan emailnya bisa dipakai lagi', async () => {
  const srv = server(), { a, b, email } = await pair(srv), c = device(srv);
  c.main.setConfig({ ready: true }); await c.sign(mail(), PASS, true);
  const id = a.add('Family', 'IDR'); await a.run(); a.store(id).put([tx('beras', '2026-12-03', 70000)]);
  const { code } = await a.invite(id); await c.join(code, 'Budi'); await a.run(); await c.run();
  await assert.rejects(a.erase('salah-sekali'), { code: 'invalid_credentials' });
  eq(!!a.account(), true);
  await a.erase(PASS);
  eq([a.account(), a.state, a.main.txs().length], [null, 'out', 1]); // isi perangkat ini tetap ada
  await c.run();
  eq([c.state, family(c).people.length, c.mine(family(c)), c.store(family(c).id).txs().map(t => t.id)], ['ok', 1, true, ['beras']]);
  await assert.rejects(device(srv).sign(email, PASS), { code: 'invalid_credentials' });
  eq(await a.sign(email, PASS, true), true);
  eq([a.state, a.waiting(), a.main.txs().length], ['ok', 0, 1]);
});

test('alamat dan kunci server yang diketik sendiri', () => {
  for (const [text, want] of [['https://abcdefghijklmnopqrst.supabase.co', 'https://abcdefghijklmnopqrst.supabase.co'], [' abcdefghijklmnopqrst.supabase.co/rest/v1/ ', 'https://abcdefghijklmnopqrst.supabase.co'], ['abcdefghijklmnopqrst', 'https://abcdefghijklmnopqrst.supabase.co'], ['http://abcdefghijklmnopqrst.supabase.co', 'https://abcdefghijklmnopqrst.supabase.co'], ['http://127.0.0.1:8790/', 'http://127.0.0.1:8790'], ['ftp://a.b', ''], ['abc', ''], ['', ''], ['bukan alamat', '']]) eq(Sync.address(text), want, text);
  const jwt = role => `a.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.b`;
  eq(['sb_secret_x', jwt('service_role'), jwt('anon'), 'sb_publishable_x', ''].map(Sync.secretKey), [true, true, false, false, false]);
});

test('bahasa ikut akun seperti tema, dan perangkat dengan versi lama tidak mengembalikannya ke Inggris', async () => {
  const srv = server(), { a, b } = await pair(srv);
  a.main.setConfig({ lang: 'id' }); await a.run(); await b.run();
  eq(b.main.config().lang, 'id');
  Sync.apply(b.main, [['ui', { theme: 'denim', mode: 'dark' }, Date.now()]], true); // baris dari versi yang belum mengenal bahasa
  eq([b.main.config().theme, b.main.config().lang], ['denim', 'id']);
});

test('bahasa: nama buku bawaan diterjemahkan saat tampil saja', async t => {
  t.after(() => C.tr.use('en'));
  const srv = server(), { a, b } = await pair(srv);
  C.tr.use('id');
  eq([a.books()[0].name, a.find('').name], ['Pribadi', 'Pribadi']);
  await a.rename('', 'Pribadi'); await a.run(); await b.run(); // disimpan tanpa diganti
  C.tr.use('en');
  eq([a.books()[0].name, b.books()[0].name], ['Personal', 'Personal']);
  await a.rename('', 'Harian'); await a.run(); await b.run();
  C.tr.use('id');
  eq([a.books()[0].name, b.books()[0].name], ['Harian', 'Harian']);
});
