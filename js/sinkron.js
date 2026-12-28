// Buku di perangkat ini, dan sinkronnya dengan akun di server (server/skema.sql).
// Tanpa akun atau tanpa sinyal semuanya tetap jalan: tiap ubahan ditandai dulu (note), lalu dikirim begitu tersambung.
// Satu buku dikirim sebagai baris-baris kecil. Kalau dua perangkat mengubah baris yang sama, yang diubah terakhir yang dipakai.
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./inti.js') : root.MT.core, node ? require('./simpan.js') : root.MT.store);
  if (node) module.exports = api; else root.MT.sync = api;
})(typeof self !== 'undefined' ? self : globalThis, function (C, S) {
  'use strict';

  const BOOKS = 'money-tracker-books', ACCOUNT = 'money-tracker-account', STATE = 'money-tracker-sync:', CHUNK = 400;
  const fail = (code, more) => Object.assign(new Error(code), { code }, more);
  const pick = (o, keys) => Object.fromEntries(keys.filter(k => o && k in o).map(k => [k, o[k]]));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  /* ---------- isi buku sebagai baris ----------
     cfg = setelan, ui = tema dan bahasa (hanya di buku utama), t: catatan, w: dompet, c: kategori, r: rutin, g: target, d: utang, z: urutan.
     z sengaja di urutan abjad terakhir, supaya datang setelah isinya. */

  const CFG = ['cur', 'rates', 'budget', 'start', 'ready'], LOOK = ['theme', 'mode', 'lang'], SORTED = ['wallets', 'cats'];
  const KEYS = { wallets: 'w', cats: 'c', rules: 'r', goals: 'g', debts: 'd' }, LIST = Object.fromEntries(Object.entries(KEYS).map(([list, k]) => [k, list]));
  const byId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

  function rowsOf(s) {
    const o = s.own(), out = new Map([['cfg', pick(o, CFG)], ['ui', pick(o, LOOK)]]);
    for (const list in KEYS) for (const { id, ...x } of o[list]) out.set(`${KEYS[list]}:${id}`, x);
    for (const list of SORTED) out.set(`z:${list}`, { ids: o[list].map(x => x.id).slice(0, 200) });
    for (const { id, up, ...t } of s.ownTxs()) out.set(`t:${id}`, Object.fromEntries(Object.entries(t).filter(([, v]) => v !== null && v !== '')));
    return out;
  }

  // Baris dari server ditulis ke buku ini sekali jalan. Bisa dari versi aplikasi lain atau anggota lain, jadi selalu dirapikan dulu.
  function apply(s, rows, main) {
    const own = s.own(), put = [], drop = [], seen = {}, order = {}, conf = {};
    for (const [id, v, up] of rows) {
      const at = id.indexOf(':'), kind = at < 0 ? id : id.slice(0, at), key = id.slice(at + 1);
      if (kind === 't') { const t = v && S.clean(key, { ...v, up }); if (t) put.push(t); else drop.push(key); }
      else if (kind === 'cfg') Object.assign(conf, pick(v, CFG));
      else if (kind === 'ui') Object.assign(conf, main && pick(v, LOOK));
      else if (kind === 'z') { if (v && Array.isArray(v.ids)) order[key] = v.ids; }
      else if (LIST[kind]) (seen[LIST[kind]] = seen[LIST[kind]] || new Map()).set(key, v && { ...v, id: key });
    }
    for (const list in KEYS) {
      const got = seen[list], ids = order[list], have = own[list];
      if (!got && !ids) continue;
      const next = got ? [...have.map(x => got.has(x.id) ? got.get(x.id) : x), ...[...got].filter(([id]) => !have.some(x => x.id === id)).map(([, x]) => x)].filter(Boolean) : [...have];
      const at = x => { const i = ids.indexOf(x.id); return i < 0 ? 1e6 : i; };
      conf[list] = ids ? next.sort((a, b) => at(a) - at(b) || byId(a, b)) : SORTED.includes(list) ? next : next.sort(byId); // id berawalan waktu, jadi urut id = urut dibuat
    }
    const keys = Object.keys(conf);
    if (keys.length || put.length || drop.length) s.swap({ config: keys.length ? pick(S.cleanConfig({ ...own, ...conf }), keys) : null, put, drop });
  }

  /* ---------- alamat server yang diketik sendiri ---------- */

  // Yang ditempel bisa berupa alamat lengkap, tanpa https, atau cuma nama proyeknya.
  function address(text) {
    let t = String(text || '').trim();
    if (/^[a-z0-9]{20}$/.test(t)) t += '.supabase.co';
    if (!/^https?:\/\//i.test(t)) t = 'https://' + t;
    try {
      const u = new URL(t), here = ['localhost', '127.0.0.1'].includes(u.hostname);
      if (!here) u.protocol = 'https:'; // kata sandi tidak boleh lewat tanpa enkripsi
      return here || u.hostname.includes('.') ? u.origin : '';
    } catch (e) { return ''; }
  }
  // Kunci rahasia membuka semua data semua orang, jadi tidak boleh sampai tersimpan di aplikasi.
  function secretKey(text) {
    if (/^sb_secret_/.test(text)) return true;
    try { return JSON.parse(atob(text.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'service_role'; } catch (e) { return false; }
  }

  /* ---------- mesinnya ----------
     storage = localStorage, send = fetch, lock = supaya cuma satu tab yang menyinkronkan. Semua bisa diganti saat dites. */

  function create({ storage, server, send, now = () => Date.now(), uuid, lock = fn => fn(), first = 'IDR', hold = 1500 }) {
    const me = { state: 'out', last: 0, ask: null, settled: false, onState: null, onBooks: null, onGone: null };
    const get = k => { try { return JSON.parse(storage.getItem(k)); } catch (e) { return null; } };
    const set = (k, v) => { try { if (v) storage.setItem(k, JSON.stringify(v)); else storage.removeItem(k); } catch (e) { throw fail('full'); } };
    const stores = new Map();
    let quiet = false, skew = 0, running = null, again = false, timer = 0;

    /* ---------- daftar buku ---------- */

    const books = () => { const list = (get(BOOKS) || []).filter(b => b && typeof b.id === 'string'); return list[0] && list[0].id === '' ? list : [{ id: '', name: 'Personal' }, ...list.filter(b => b.id)]; };
    const find = id => books().find(b => b.id === id);
    // Nama bawaan diterjemahkan saat tampil saja. Yang tersimpan dan terkirim tetap aslinya.
    const named = b => b && (b.name === 'Personal' || b.name === 'This device') ? { ...b, name: C.tr(b.name) } : b;
    me.books = () => books().map(named);
    me.find = id => named(find(id));
    const keepBooks = list => { if (!same(list, books())) { set(BOOKS, list); if (me.onBooks) me.onBooks(); } };
    const patchBook = (id, patch) => keepBooks(books().map(b => b.id === id ? { ...b, ...patch } : b));
    const load = id => get(STATE + id), keep = (id, st) => set(STATE + id, st);

    const store = me.store = id => {
      if (!stores.has(id)) {
        const s = S.local(storage, { first, book: id });
        Object.defineProperty(s, 'fixed', { get: () => !!storage.getItem(STATE + id) });
        s.note = (doc, patch) => note(id, s, doc, patch);
        stores.set(id, s);
      }
      return stores.get(id);
    };
    const silent = fn => { quiet = true; try { return fn(); } finally { quiet = false; } };
    const blank = (s, base) => silent(() => { const { lang } = s.own(); s.destroy(); s.write('config', { v: 2, lang, cur: base, base, rates: [], ready: true, up: now() }); s.emit(); });

    // Dipanggil tepat sebelum buku ditulis: menandai baris yang berubah dengan waktunya, dan minus kalau dihapus. Waktunya selalu
    // lebih besar dari versi yang sudah ada, jadi ubahan terakhir tetap menang walau jam perangkatnya meleset.
    function note(id, s, doc, patch) {
      const st = !quiet && load(id);
      if (!st) return;
      const t = now() + skew, mark = (row, gone, was = 0, up = t) => { st.dirty[row] = Math.max(up, (Math.abs(st.dirty[row] || 0) || st.ups[row] || was) + 1) * (gone ? -1 : 1); };
      if (doc === 'config') {
        const old = s.own();
        for (const list in KEYS) if (patch[list]) {
          const a = new Map(old[list].map(x => [x.id, x])), b = new Map(patch[list].map(x => [x.id, x])), k = KEYS[list];
          for (const x of new Set([...a.keys(), ...b.keys()])) {
            const was = a.get(x), is = b.get(x);
            if (same(was, is)) continue;
            // Tanggal terakhir transaksi rutin maju sendiri. Itu tidak boleh menimpa ubahan yang dibuat orang di perangkat lain.
            const auto = list === 'rules' && was && is && same({ ...was, last: 0 }, { ...is, last: 0 });
            mark(`${k}:${x}`, !is, 0, auto ? 0 : t);
          }
          if (SORTED.includes(list) && !same([...a.keys()], [...b.keys()])) mark(`z:${list}`);
        }
        if (CFG.some(k => k in patch && !same(patch[k], old[k]))) mark('cfg');
        if (!id && LOOK.some(k => k in patch && !same(patch[k], old[k]))) mark('ui');
      } else for (const x in patch.items || {}) {
        const v = patch.items[x], at = Object.keys(s.docs).filter(d => ((s.docs[d] || {}).items || {})[x]), was = at.length ? s.docs[at[0]].items[x] : null;
        // Dilepas dari satu bulan tapi sudah ada di bulan lain = dipindah tanggalnya, bukan dihapus. Yang tercatat sendiri memakai waktu jatuh temponya, jadi tidak menghidupkan lagi catatan yang sudah dihapus di perangkat lain.
        mark(`t:${x}`, !v && !at.some(d => d !== doc), was ? was.up : 0, v && !was && x.startsWith('r-') ? v.at : t);
      }
      keep(id, st);
      soon();
    }

    me.waiting = () => books().reduce((n, b) => n + Object.keys((load(b.id) || {}).dirty || {}).length, 0);

    /* ---------- bicara dengan server ---------- */

    const account = me.account = () => { const a = get(ACCOUNT); return a && !a.out ? a : null; };
    const tell = state => { if (state) me.state = state; if (me.onState) me.onState(me); };

    async function post(path, body, token, method = 'POST') {
      const { url, key } = server(), stop = new AbortController(), late = setTimeout(() => stop.abort(), 30000);
      let r, j = null;
      try {
        r = await send(url + path, { method, signal: stop.signal, credentials: 'omit', headers: { 'Content-Type': 'application/json', apikey: key, ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body, (k, v) => typeof v === 'string' ? C.cut(v) : v) });
        const text = await r.text();
        try { j = text ? JSON.parse(text) : null; } catch (e) { /* bukan JSON, misalnya halaman galat */ }
      } catch (e) { throw fail('offline'); } finally { clearTimeout(late); }
      if (r.ok) return j;
      if (r.status === 540) throw fail('paused');
      if (r.status === 429 || r.status >= 500) throw fail('offline');
      const why = !j ? '' : j.code === 'P0001' ? j.message : j.error_code || (typeof j.code === 'string' && j.code) || '';
      throw fail(why === 'PGRST202' ? 'no-tables' : why || (r.status === 404 ? 'no-server' : 'refused'), { status: r.status });
    }

    function enter(j) {
      set(ACCOUNT, { id: j.user.id, email: j.user.email, token: j.access_token, refresh: j.refresh_token, exp: now() + j.expires_in * 1000 });
      return j.access_token;
    }
    async function token(force) {
      const a = account();
      if (!a || !a.refresh) throw fail('expired');
      if (!force && a.exp > now() + 60e3) return a.token;
      try { return enter(await post('/auth/v1/token?grant_type=refresh_token', { refresh_token: a.refresh })); } catch (e) {
        if (['offline', 'paused', 'full'].includes(e.code)) throw e;
        const later = account();
        if (later && later.refresh !== a.refresh) return later.token; // sudah diperpanjang tab lain
        set(ACCOUNT, { id: a.id, email: a.email });
        throw fail('expired');
      }
    }
    async function call(fn, args = {}) {
      const go = t => post(`/rest/v1/rpc/${fn}`, args, t);
      try { return await go(await token()); } catch (e) { if (e.status !== 401) throw e; return go(await token(true)); }
    }
    const clock = t => { const d = t - now(); skew = Math.abs(d) > 2000 ? d : 0; };

    /* ---------- menyinkronkan ---------- */

    async function syncBook(b) {
      const s = store(b.id);
      for (let more = true; more;) {
        let st = load(b.id);
        const marked = Object.keys(st.dirty).slice(0, CHUNK);
        if (marked.length) s.refresh(); // tab lain bisa saja baru menulis
        // Yang ditandai berubah tapi isinya belum terlihat ditunggu dulu, jangan sampai terkirim sebagai dihapus.
        const all = marked.length ? rowsOf(s) : null, ids = marked.filter(id => st.dirty[id] < 0 || all.has(id)), sent = pick(st.dirty, ids);
        const r = await call('mt_sync', { p_space: b.space, p_since: st.rev, p_after: st.after, p_rows: ids.map(id => ({ id, v: sent[id] < 0 ? null : all.get(id), up: Math.abs(sent[id]) })) });
        clock(r.now);
        st = load(b.id); // selama menunggu jawaban bisa ada ubahan baru
        if (!st) return;
        const settle = (id, up) => { delete st.dirty[id]; if (!id.startsWith('t:')) st.ups[id] = up; };
        for (const id of ids) if (st.dirty[id] === sent[id]) settle(id, Math.abs(sent[id]));
        for (const id of marked) if (!(id in sent) && st.dirty[id] < now() + skew - 60e3) delete st.dirty[id]; // semenit lebih tetap tidak ada: memang tidak jadi tersimpan
        const fresh = [...r.lost, ...r.rows].filter(([id, , up]) => !(Math.abs(st.dirty[id]) >= up));
        if (fresh.length) s.refresh();
        silent(() => apply(s, fresh, !b.id));
        for (const [id, , up] of fresh) settle(id, up);
        Object.assign(st, { rev: r.rev, after: r.after });
        keep(b.id, st);
        more = r.more || (ids.length > 0 && Object.keys(st.dirty).length > 0);
      }
    }

    // Semua isi sebuah ruang, dikumpulkan sampai lengkap dulu. Kalau putus di tengah jalan, perangkat ini belum berubah apa-apa.
    async function whole(space) {
      const rows = [];
      let rev = 0, after = '~';
      for (let more = true; more;) { const r = await call('mt_sync', { p_space: space, p_since: rev, p_after: after, p_rows: [] }); rows.push(...r.rows); ({ rev, after, more } = r); }
      return { rows, rev, after };
    }
    async function take(id, r) {
      const { rows, rev, after } = await whole(r.id), s = store(id), ups = {};
      blank(s, r.base);
      silent(() => apply(s, rows, !id));
      for (const [row, , up] of rows) if (!row.startsWith('t:')) ups[row] = up;
      keep(id, { rev, after, dirty: {}, ups });
      if (!find(id)) keepBooks([...books(), { id, name: r.name }]);
      patchBook(id, { space: r.id, name: r.name, people: r.people });
    }

    // Buku yang baru ada di sini dibuatkan ruang di akun, lalu semua barisnya antre untuk dikirim.
    async function upload(b) {
      const s = store(b.id), o = s.own(), dirty = {}, id = uuid();
      const space = await call('mt_open', { p_id: id, p_name: b.name, p_base: o.base, p_main: !b.id });
      if (space !== id) { again = true; return; } // perangkat lain lebih dulu membuat buku utamanya; ditangani di putaran berikutnya
      if (!find(b.id)) return void await call('mt_close', { p_space: space }); // sementara itu bukunya sudah dihapus di sini
      for (const row of rowsOf(s).keys()) dirty[row] = o.up || 1;
      for (const t of s.ownTxs()) dirty[`t:${t.id}`] = t.up || 1;
      if (b.id) delete dirty.ui;
      keep(b.id, { rev: 0, after: '~', dirty, ups: {} });
      patchBook(b.id, { space, people: [[account().id, '']] });
    }

    const unlink = b => { keep(b.id, null); const { space, people, ...rest } = b; return rest; };
    function forget(b) {
      keep(b.id, null); store(b.id).destroy(); stores.delete(b.id);
      keepBooks(books().filter(x => x.id !== b.id));
    }

    async function cycle() {
      const { books: list, now: t } = await call('mt_books');
      clock(t);
      // Ruang yang sama sekali tidak dikenal server (misalnya proyeknya dibuat ulang) dilepas, lalu diunggah lagi di bawah.
      keepBooks(books().map(b => b.space && !list.some(r => r.id === b.space) ? unlink(b) : b));
      for (const r of list) {
        const b = books().find(x => x.space === r.id);
        if (r.gone) { if (b) { forget(b); if (me.onGone) me.onGone(named(b)); } continue; }
        if (b) { if (b.name !== r.name || !same(b.people, r.people)) patchBook(b.id, { name: r.name, people: r.people }); continue; }
        if (!r.main) { await take(C.newId(), r); continue; }
        const s = store('');
        if (s.empty()) await take('', r); else me.ask = { here: s.ownTxs().length, from: s.own().base, to: r.base, room: r }; // yang di perangkat ini mau diapakan? pengguna yang memilih
      }
      for (const b of books()) if (!b.space && !(me.ask && !b.id)) await upload(b);
      for (const b of books()) {
        const st = b.space && load(b.id), r = list.find(x => x.id === b.space);
        if (st && (!r || r.rev !== st.rev || st.after !== '~' || Object.keys(st.dirty).length)) await syncBook(b);
      }
      return true;
    }

    // Satu putaran sinkron. Yang dipanggil saat putaran lain masih jalan ikut menunggu, lalu jalan sekali lagi.
    const run = me.run = () => {
      if (!account() || !server().url) return Promise.resolve(false);
      if (running) { again = true; return running; }
      clearTimeout(timer);
      const busy = setTimeout(() => tell('busy'), 400); // yang cepat tidak perlu membuat tulisannya berkedip
      running = (async () => {
        let ok = false, state = 'ok';
        try { ok = !!await lock(cycle); if (ok) me.last = now(); } catch (e) { state = e.code || 'refused'; if (!e.code) console.error(e); }
        clearTimeout(busy);
        running = null; me.settled = true;
        tell(account() ? me.ask && state === 'ok' ? 'choose' : state : 'out');
        if (again) { again = false; if (state === 'ok') soon(); }
        return ok;
      })();
      return running;
    };
    const soon = me.soon = (wait = hold) => { if (!account()) return; clearTimeout(timer); timer = setTimeout(run, wait); if (timer.unref) timer.unref(); };

    /* ---------- akun ---------- */

    // Servernya ada, kuncinya cocok, dan skema.sql sudah dijalankan? Tanpa akun, jawaban yang benar adalah 'tidak boleh' dari fungsinya.
    me.check = async () => { try { await post('/rest/v1/rpc/mt_books', {}); } catch (e) { if (e.code !== '42501') throw e; } };

    me.sign = async (email, password, fresh) => {
      const j = await post(fresh ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', { email: email.trim().toLowerCase(), password });
      if (!j || !j.access_token) throw fail('email_not_confirmed'); // server ini masih meminta konfirmasi lewat email
      const old = get(ACCOUNT);
      if (!old || old.id !== j.user.id) keepBooks(books().map(b => b.space ? unlink(b) : b)); // akun lain: tautan lamanya tidak berlaku
      me.ask = null; me.settled = false;
      enter(j);
      return run();
    };
    me.password = async password => { await post('/auth/v1/user', { password }, await token(), 'PUT'); };
    // Isi perangkat ini tetap ada dan berhenti disinkronkan. Kalau masuk lagi dengan akun yang sama, dilanjutkan dari sini.
    me.leave = async ({ wipe, forget: gone } = {}) => { // gone = servernya diganti, jadi akunnya tidak perlu diingat
      const a = account();
      if (a && a.token) await post('/auth/v1/logout?scope=local', {}, a.token).catch(() => {});
      set(ACCOUNT, a && !wipe && !gone ? { id: a.id, email: a.email, out: true } : null);
      if (wipe) { for (const b of books()) { keep(b.id, null); store(b.id).destroy(); } keepBooks([{ id: '', name: 'Personal' }]); }
      me.ask = null; me.last = 0;
      tell('out');
    };
    // Kata sandinya ditanya lagi, supaya HP yang tertinggal dalam keadaan terbuka tidak cukup untuk menghapus akun.
    me.erase = async (password, wipe) => {
      const j = await post('/auth/v1/token?grant_type=password', { email: account().email, password });
      await post('/rest/v1/rpc/mt_erase', {}, j.access_token);
      await me.leave({ wipe, forget: true });
    };
    // Perangkat ini sudah berisi, dan akunnya juga. together = digabung (rate = nilai 1 mata uang di sini dalam mata uang akun).
    // Kalau tidak, isi perangkat ini dipindah ke bukunya sendiri.
    me.choose = async (together, rate) => {
      const { room } = me.ask, s = store(''), id = C.newId(), copy = store(id);
      // Disalin dulu ke buku sendiri. Kalau aplikasinya mati di tengah jalan, isinya masih ada di sana.
      for (const doc in s.docs) copy.write(doc, s.docs[doc]);
      copy.emit();
      keepBooks([...books(), { id, name: 'This device' }]);
      try { await take('', room); } catch (e) { forget(find(id)); throw e; }
      if (together) { s.bring({ config: copy.own(), txs: copy.ownTxs() }, rate); forget(find(id)); }
      me.ask = null;
      return run();
    };

    /* ---------- mengelola buku ---------- */

    const mine = me.mine = b => !b.space || !b.people || !account() || (b.people[0] || [])[0] === account().id; // pemiliknya?
    me.shared = b => !!(b && b.people && b.people.length > 1);
    me.add = (name, base, cats) => {
      const id = C.newId(), s = store(id);
      blank(s, base);
      if (cats) silent(() => s.setOwn({ cats }));
      keepBooks([...books(), { id, name }]);
      soon(0);
      return id;
    };
    me.rename = async (id, name, self) => {
      const b = find(id);
      if (name === named(b).name) name = b.name;
      if (b.space) await call('mt_rename', { p_space: b.space, p_name: mine(b) && name !== b.name ? name : null, p_me: self === undefined ? null : self });
      patchBook(id, { name, ...(self !== undefined && b.people && { people: b.people.map(p => p[0] === account().id ? [p[0], self] : p) }) });
    };
    me.invite = async id => {
      for (let i = 0; i < 3 && !find(id).space; i++) await run(); // yang sedang berjalan bisa saja mulai sebelum buku ini ada
      const b = find(id);
      if (!b.space) throw fail(me.state === 'ok' ? 'refused' : me.state);
      return call('mt_invite', { p_space: b.space });
    };
    me.join = async (code, name) => {
      const space = await call('mt_join', { p_code: code, p_name: name });
      for (let i = 0; i < 2 && !books().some(b => b.space === space); i++) await run();
      const b = books().find(x => x.space === space);
      if (!b) throw fail(me.state);
      return b.id;
    };
    me.kick = async (id, person) => { await call('mt_leave', { p_space: find(id).space, p_person: person }); await run(); };
    // Buku yang sudah di akun: pemilik menghapusnya untuk semua, anggota cukup keluar.
    me.remove = async id => {
      const b = find(id);
      if (b.space && account()) await (mine(b) ? call('mt_close', { p_space: b.space }) : call('mt_leave', { p_space: b.space, p_person: account().id }));
      forget(b);
    };
    // Tanda siapa yang mencatat: delapan huruf pertama id-nya, sudah cukup untuk satu keluarga.
    me.self = () => (account() || { id: '' }).id.slice(0, 8);
    me.who = (b, by) => { const p = by && b && (b.people || []).find(x => x[0].startsWith(by)); return p ? p[1] || C.tr`Someone` : ''; };

    return me;
  }

  return { create, rowsOf, apply, address, secretKey };
});
