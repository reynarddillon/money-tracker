// Penyimpanan. Bentuk datanya sama di mana pun disimpan:
//   config       setelan, dompet, kategori, transaksi rutin, target tabungan, utang
//   m-2026-12    satu dokumen per bulan: { items: { <id>: catatan } }
// Semua jumlah disimpan dalam satu mata uang (config.base) dan tidak pernah ditulis ulang. Kalau yang ditampilkan
// (config.cur) berbeda, jumlahnya dikonversi saat dibaca dan dikembalikan saat ditulis. Angka aslinya ikut dibawa
// di `raw`, jadi ganti mata uang lalu kembali lagi tidak mengubah satu rupiah pun.
// local  = di perangkat ini (localStorage). Bisa beberapa buku yang terpisah, dan bisa disinkronkan oleh sinkron.js
// cloud  = di akun Claude pengguna, dipakai saat aplikasi dibuka sebagai artifact
// demo   = di memori saja, untuk melihat-lihat dengan data contoh
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./inti.js') : root.MT.core);
  if (node) module.exports = api; else root.MT.store = api;
})(typeof self !== 'undefined' ? self : globalThis, function (C) {
  'use strict';

  const HOME = 'money-tracker:', BOX = 'money-tracker-antrean:', LAST = 'money-tracker-kurs:';
  const TYPES = ['out', 'in', 'move', 'adj'];
  const monthDoc = d => 'm-' + d.slice(0, 7);
  const fail = (code, cause) => Object.assign(new Error(code), { code, cause });

  /* ---------- mata uang ---------- */

  // rates: [[kode, nilai 1 unitnya dalam base]]. Larik, karena objek digabung (bukan diganti) oleh database akun.
  const rateOf = (c, code) => code === c.base ? 1 : ((c.rates || []).find(r => r[0] === code) || [])[1] || 0;
  const factor = c => c.cur === c.base ? 1 : C.find(c.cur).unit / C.find(c.base).unit / rateOf(c, c.cur);
  const see = f => (x, k) => { const v = Math.round(x[k] * f); return v === x[k] ? x : { ...x, [k]: v, raw: x[k] }; };
  const keep = f => ({ raw, ...x }, k) => ({ ...x, [k]: raw !== undefined && Math.round(raw * f) === x[k] ? raw : x[k] / f });
  const times = f => (x, k) => ({ ...x, [k]: x[k] * f });
  // Semua jumlah di dalam setelan: anggaran, saldo awal dompet, batas kategori, transaksi rutin, target, dan utang.
  const LISTS = [['wallets', 'open'], ['cats', 'lim'], ['rules', 'a'], ['goals', 'a'], ['debts', 'open']];
  const each = (c, fn) => {
    const out = { ...c };
    if ('budget' in c) out.budget = fn({ a: c.budget }, 'a').a;
    for (const [list, k] of LISTS) if (c[list]) out[list] = c[list].map(x => fn(x, k));
    return out;
  };

  /* ---------- versi 1 ----------
     Selalu rupiah, dan nama dompet serta kategori bawaannya berbahasa Indonesia. Nama yang belum pernah diganti ikut jadi Inggris. */

  const OLD = {
    tunai: 'Tunai', makan: 'Makan', kopi: 'Jajan & kopi', kost: 'Kost & tagihan', belanja: 'Belanja', kuliah: 'Kuliah', pulsa: 'Pulsa & data', hiburan: 'Hiburan', sehat: 'Kesehatan', lain: 'Lainnya',
    saku: 'Uang saku', gaji: 'Gaji', beasiswa: 'Beasiswa', kerja: 'Sampingan', hadiah: 'Hadiah', 'lain-in': 'Lainnya',
  };
  function upgrade(c) {
    if (c.v >= 2) return c;
    const d = C.defaults(), rename = list => list.map(x => x && x.name === OLD[x.id] ? { ...x, name: C.nameOf([...d.wallets, ...d.cats], x.id) } : x);
    return { ...c, v: 2, cur: 'IDR', base: 'IDR', rates: [], ...(Array.isArray(c.wallets) && { wallets: rename(c.wallets) }), ...(Array.isArray(c.cats) && { cats: rename(c.cats) }) };
  }

  // Nama bawaan selalu disimpan dalam bahasa Inggris dan baru diterjemahkan saat tampil, jadi ganti bahasa tidak mengubah data.
  // Nama yang pernah diganti sendiri dibiarkan apa adanya.
  const STOCK = (d => Object.fromEntries([...d.wallets, ...d.cats].map(x => [x.id, x.name])))(C.defaults());
  const shown = x => C.tr.lang === 'id' && OLD[x.id] && x.name === STOCK[x.id] ? { ...x, name: OLD[x.id] } : x;

  // Kode yang tidak dikenal atau kurs yang hilang tidak boleh membuat aplikasinya macet.
  function sane(c) {
    const base = C.find(c.base) ? c.base : 'IDR', rates = (Array.isArray(c.rates) ? c.rates : []).filter(r => Array.isArray(r) && C.find(r[0]) && r[0] !== base && r[1] > 0 && Number.isFinite(r[1])).map(r => [r[0], r[1]]);
    return { ...c, base, rates, cur: C.find(c.cur) && rateOf({ base, rates }, c.cur) ? c.cur : base };
  }

  /* ---------- merapikan ---------- */

  // Data bisa datang dari file atau perangkat lain, jadi selalu dirapikan sebelum dipakai.
  const key = x => String(x ?? '').replace(/[^\w-]/g, '').slice(0, 60);
  const amount = x => Number.isFinite(+x) && Math.abs(+x) < 9e15 ? +x : 0; // boleh pecahan: hasil mencatat dalam mata uang lain
  const whole = x => Math.round(amount(x));
  const coin = x => Array.isArray(x) && C.find(x[0]) && whole(x[1]) > 0 ? [x[0], whole(x[1])] : null; // jumlah dalam mata uang aslinya
  const maybe = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v)); // yang kosong tidak ikut disimpan
  function clean(id, t) {
    if (!t || !C.isDate(t.d) || !TYPES.includes(t.t)) return null;
    const a = amount(t.a);
    if (!a || (a < 0 && t.t !== 'adj')) return null;
    const move = t.t === 'move', goal = move && key(t.g);
    return {
      id: key(id), d: t.d, t: t.t, a, c: key(t.c) || null, n: C.cut(t.n, 120), w: key(t.w) || 'tunai', w2: move && key(t.w2) || null, at: +t.at || 0, up: +t.up || 0,
      // x = jumlah asli dalam mata uang lain, o dan o2 = jumlah di dompet valas, g = target tabungan, b = utang yang dicicil, by = anggota yang mencatat
      ...maybe({ x: coin(t.x), o: whole(t.o), o2: move && whole(t.o2), g: goal, gt: goal && t.gt < 0 && -1, b: t.t === 'out' && key(t.b), by: key(t.by) }),
    };
  }

  function cleanConfig(c) {
    const d = C.defaults(), src = sane(upgrade(c && typeof c === 'object' ? c : {}));
    const str = (x, max = 40) => C.cut(String(x ?? '').trim(), max);
    const list = (x, make) => (Array.isArray(x) ? x : []).filter(i => i && key(i.id)).map(make).filter(Boolean);
    const wallets = list(src.wallets, w => ({ id: key(w.id), name: str(w.name) || C.tr`Wallet`, icon: str(w.icon) || 'wallet', open: amount(w.open), ...(C.KINDS[w.kind] && { kind: w.kind }), ...(C.find(w.cur) && { cur: w.cur, fo: whole(w.fo) }), ...(w.off && { off: true }) }));
    const cats = list(src.cats, k => (k.t === 'out' || k.t === 'in') && { id: key(k.id), name: str(k.name) || C.tr`Unnamed`, icon: str(k.icon) || 'tag', t: k.t, lim: Math.max(0, amount(k.lim)), ...(k.off && { off: true }) });
    const rules = list(src.rules, r => TYPES.slice(0, 3).includes(r.t) && amount(r.a) > 0 && ['week', 'month', 'year'].includes(r.every) && C.isDate(r.from)
      && { id: key(r.id), t: r.t, a: amount(r.a), c: key(r.c) || null, n: str(r.n, 120), w: key(r.w) || 'tunai', w2: key(r.w2) || null, every: r.every, from: r.from, last: C.isDate(r.last) ? r.last : null, ...maybe({ x: coin(r.x), ask: !!r.ask }) });
    const goals = list(src.goals, g => amount(g.a) > 0 && { id: key(g.id), name: str(g.name) || C.tr`Goal`, icon: str(g.icon) || 'piggy-bank', a: amount(g.a), by: C.isDate(g.by) ? g.by : null, w: key(g.w) || null, ...(g.off && { off: true }) });
    const debts = list(src.debts, d => C.isDebt(key(d.id)) && (d.dir === 'owe' || d.dir === 'lent')
      && { id: key(d.id), who: str(d.who) || C.tr`Someone`, dir: d.dir, open: Math.max(0, amount(d.open)), d: C.isDate(d.d) ? d.d : null, due: C.isDate(d.due) ? d.due : null, n: str(d.n, 120), ...(d.off && { off: true }) });
    return {
      v: 2, cur: src.cur, base: src.base, rates: src.rates, theme: key(src.theme) || d.theme, mode: ['light', 'dark'].includes(src.mode) ? src.mode : 'auto', lang: src.lang === 'id' ? 'id' : 'en',
      budget: Math.max(0, amount(src.budget)), start: src.start >= 1 && src.start <= 28 ? Math.round(src.start) : 1, ready: !!src.ready, rules, goals, debts,
      wallets: wallets.length ? wallets : d.wallets, cats: cats.length ? cats : d.cats, up: +src.up || 0,
    };
  }

  // Yang lebih baru jadi dasar, lalu ditambah dompet, kategori, dan lain-lain yang cuma ada di sebelah.
  // Mata uang dan bahasanya selalu ikut yang sudah ada di sini.
  function mergeConfig(have, file) {
    const [a, b] = !have.ready || (file.up || 0) > (have.up || 0) ? [file, have] : [have, file], out = { ...a };
    if (have.ready) for (const [k] of LISTS) out[k] = [...(a[k] || []), ...(b[k] || []).filter(x => !(a[k] || []).some(y => y.id === x.id))];
    return { ...out, lang: have.lang, cur: have.cur, base: have.base, rates: [...have.rates, ...file.rates.filter(r => file.base === have.base && !have.rates.some(x => x[0] === r[0]))] };
  }

  function merge(doc, patch) {
    const out = { ...doc, ...patch };
    if (patch.items) out.items = { ...(doc && doc.items), ...patch.items };
    return out;
  }

  // Bagian yang sama untuk semua tempat simpan. `write(id, patch)` diisi masing-masing.
  // hint = mata uang dan bahasa yang dipakai selama belum ada apa pun yang tersimpan.
  function base(kind, hint = {}) {
    const s = {
      kind, hint, docs: {}, loaded: true, status: 'ok', onChange: null, write: null,
      fixed: false, // true = buku ini juga ada di perangkat lain, jadi mata uang simpannya tidak boleh berubah lagi
      emit() { cache = null; if (s.onChange) s.onChange(s); },
      blind: () => false, // true = mata uang akunnya belum diketahui, jadi belum boleh mencatat
      // Isi yang tersimpan, dalam mata uang simpan. Yang dipakai layar adalah config() dan txs().
      own() {
        const c = s.docs.config || {}, old = !(c.v >= 2) && s.loaded && (c.ready || Object.keys(s.docs).some(id => id.startsWith('m-'))); // ada isinya tapi tanpa versi = versi 1
        return sane({ ...C.defaults(), ...(old ? upgrade(c) : { ...s.hint, ...(c.v >= 2 && { lang: 'en' }), ...c }) }); // data dari sebelum ada pilihan bahasa tetap Inggris
      },
      ownTxs() {
        const map = new Map();
        for (const id in s.docs) if (id.startsWith('m-')) for (const [k, v] of Object.entries((s.docs[id] || {}).items || {})) {
          const t = clean(k, v), old = map.get(k);
          if (t && (!old || t.up > old.up)) map.set(k, t);
        }
        return [...map.values()].sort(C.order);
      },
      config() { const o = s.own(), c = each(o, see(factor(o))); return { ...c, wallets: c.wallets.map(shown), cats: c.cats.map(shown) }; },
      txs() {
        const view = see(factor(s.own()));
        return cache = cache || s.ownTxs().map(t => view(t, 'a'));
      },
      // Sebelum tulisan pertama, mata uang, bahasa, dan versinya dicatat dulu. Selama akun belum terbaca tidak ada yang ditebak-tebak ke sana.
      pin() {
        const c = s.docs.config;
        if (s.loaded && !(c && c.v >= 2)) { const o = s.own(); s.write('config', { v: 2, lang: o.lang, cur: o.cur, base: o.base, rates: o.rates, ...(c && c.wallets && { wallets: o.wallets }), ...(c && c.cats && { cats: o.cats }), up: Date.now() }); }
      },
      put(list) { const back = keep(factor(s.own())); s.putOwn(list.map(t => back(t, 'a'))); },
      putOwn(list) {
        const add = {}, drop = {};
        s.pin();
        for (const { id, ...t } of list) {
          const to = monthDoc(t.d), was = ((s.docs[to] || {}).items || {})[id];
          for (const k in was) if (!(k in t) && was[k] !== null) t[k] = null; // tanda yang dilepas ditulis kosong, karena database akun menggabungkan objek
          (add[to] = add[to] || {})[id] = t;
          for (const doc in s.docs) if (doc.startsWith('m-') && doc !== to && s.docs[doc].items && s.docs[doc].items[id]) (drop[doc] = drop[doc] || {})[id] = null;
        }
        for (const doc in add) s.write(doc, { items: add[doc] }); // yang baru ditulis dulu, baru yang lama dilepas
        for (const doc in drop) s.write(doc, { items: drop[doc] });
        s.emit();
      },
      remove(id) {
        for (const doc in s.docs) if (doc.startsWith('m-') && s.docs[doc].items && s.docs[doc].items[id]) s.write(doc, { items: { [id]: null } });
        s.emit();
      },
      // Perubahan dari perangkat lain, ditulis apa adanya dan cukup sekali gambar ulang.
      swap({ config, put = [], drop = [] }) {
        const to = new Map(put.map(t => [t.id, monthDoc(t.d)])), gone = new Set(drop), patch = {};
        const mark = (doc, id, v) => { (patch[doc] = patch[doc] || {})[id] = v; };
        for (const doc in s.docs) if (doc.startsWith('m-')) for (const id in s.docs[doc].items || {}) if (gone.has(id) || (to.has(id) && to.get(id) !== doc)) mark(doc, id, null);
        for (const { id, ...t } of put) mark(to.get(id), id, t);
        if (config) s.write('config', config);
        for (const doc in patch) s.write(doc, { items: patch[doc] });
        s.emit();
      },
      setOwn(patch) { s.pin(); s.write('config', { ...patch, up: Date.now() }); s.emit(); },
      setConfig(patch) {
        const o = s.own(), f = factor(o), next = each(patch, keep(f));
        if ('budget' in patch && Math.round(o.budget * f) === patch.budget) next.budget = o.budget;
        for (const k of ['wallets', 'cats']) if (next[k]) next[k] = next[k].map(x => { const was = o[k].find(y => y.id === x.id); return was && x.name === shown(was).name ? { ...x, name: was.name } : x; });
        s.setOwn(next);
      },
      // Belum ada jumlah apa pun, jadi mata uangnya boleh diganti begitu saja (free).
      free: () => !s.fixed && s.empty(),
      empty() { const o = s.own(); return !o.budget && !o.rules.length && !o.goals.length && !o.debts.length && !o.wallets.some(w => w.open || w.fo) && !o.cats.some(k => k.lim) && !s.ownTxs().length; },
      // Nilai 1 `code` dalam mata uang yang sedang tampil, dari kurs yang pernah dipakai. 0 = belum pernah.
      rate(code) { const o = s.own(); return rateOf(o, code) / rateOf(o, o.cur); },
      setCurrency(code, rate) {
        const o = s.own();
        if (!rate) rate = C.rough(code, o.cur);
        s.setOwn(s.free() ? { cur: code, base: code, rates: [] } : code === o.base ? { cur: code } : { cur: code, rates: [...o.rates.filter(r => r[0] !== code), [code, rate * rateOf(o, o.cur)]] });
      },
      // Memasukkan isi cadangan atau penyimpanan lain: { config, txs } dalam mata uang simpannya sendiri. Di sini belum ada
      // jumlah apa pun = ikut mata uangnya. Kalau berbeda, rate = nilai 1 unit mata uang itu dalam mata uang simpan di sini.
      foreign: file => !s.free() && file.config.base !== s.own().base,
      bring({ config, txs }, rate) {
        const o = s.own(), follow = s.free(), f = s.foreign({ config }) ? rate * C.find(o.base).unit / C.find(config.base).unit : 1;
        const add = mergeTxs(s.ownTxs(), txs.map(t => times(f)(t, 'a')));
        s.setOwn({ ...mergeConfig(o, each(config, times(f))), ...(follow && { cur: config.cur, base: config.base, rates: config.rates }), ready: true });
        s.putOwn(add);
        return add.length;
      },
      wipe() {
        const { cur, base: stored, rates, theme, mode, lang } = s.own();
        for (const doc in s.docs) if (doc.startsWith('m-')) s.write(doc, { items: Object.fromEntries(Object.keys(s.docs[doc].items || {}).map(k => [k, null])) });
        s.write('config', { ...C.defaults(), cur, ...(s.fixed ? { base: stored, rates } : { base: cur }), theme, mode, lang, up: Date.now() });
        s.emit();
      },
      close() {},
    };
    let cache = null;
    return s;
  }

  function demo(docs) {
    const s = base('demo');
    s.docs = docs;
    s.write = (id, patch) => { s.docs[id] = merge(s.docs[id], patch); };
    return s;
  }

  // book kosong = buku utama. Buku lain memakai awalan sendiri, jadi dompet, kategori, dan catatannya benar-benar terpisah.
  function local(storage, { first = 'IDR', book = '' } = {}) {
    const s = base('local', { cur: first, base: first, lang: C.tr.device() }), KEY = book ? `money-tracker@${book}:` : HOME;
    s.book = book;
    const names = () => { const out = []; for (let i = 0; i < storage.length; i++) { const k = storage.key(i); if (k && k.startsWith(KEY)) out.push(k); } return out; };
    const read = id => {
      const raw = storage.getItem(KEY + id);
      if (!raw) return null;
      try { return JSON.parse(raw); } catch (e) {
        storage.setItem(`${KEY}rusak:${Date.now()}:${id}`, raw);
        storage.removeItem(KEY + id);
        return null;
      }
    };
    s.refresh = () => {
      s.docs = {};
      for (const k of names()) if (!k.includes('rusak')) { const id = k.slice(KEY.length), d = read(id); if (d) s.docs[id] = d; }
      s.emit();
    };
    s.destroy = () => { for (const k of names()) storage.removeItem(k); s.docs = {}; s.emit(); };
    s.write = (id, patch) => {
      if (s.note) s.note(id, patch); // sinkron.js mencatat apa yang perlu dikirim
      const doc = merge(read(id), patch); // dibaca ulang supaya tab lain tidak tertimpa
      if (doc.items) for (const k in doc.items) if (doc.items[k] === null) delete doc.items[k];
      try { storage.setItem(KEY + id, JSON.stringify(doc)); } catch (e) { throw fail('full', e); }
      s.docs[id] = doc;
    };
    s.refresh();
    if (typeof addEventListener === 'function') addEventListener('storage', e => { if (!e.key || e.key.startsWith(KEY)) s.refresh(); });
    return s;
  }

  async function cloud(claude, storage, { first = 'IDR', retry = [1000, 4000, 10000, 30000], check = 3000, hold = 30000 } = {}) {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    const uid = db && user ? await user.id() : null;
    if (!uid) throw fail('no-account');
    const s = base('cloud', { cur: first, base: first, lang: C.tr.device() }), col = db.collection('data/users/' + uid), box = BOX + uid;
    let server = {}, queue = [], busy = false, tries = 0, timer = 0, slow = 0, recheck = 0, stop = null, closed = false, last = null;
    try { queue = JSON.parse(storage.getItem(box)) || []; } catch (e) { /* antrean tidak wajib ada */ }
    // Mata uang dan bahasa akun ini dari kunjungan terakhir, supaya catatan yang dibuat sebelum tersambung tidak salah satuan.
    try { last = storage.getItem(LAST + uid); if (last) s.hint = { v: 2, lang: 'en', ...JSON.parse(last) }; } catch (e) { last = null; }
    s.blind = () => !s.loaded && !last;
    s.loaded = false; s.status = 'loading'; s.onError = null;
    s.pending = () => queue.filter(o => !o.sent).length;

    // Bagian kiriman yang belum terlihat di server; null kalau sudah beres.
    // Kosong di server = belum sampai atau tertimpa perangkat lain. null di server = sengaja dihapus.
    function left(op) {
      const now = server[op.id];
      if (!op.patch.items) return op.sent && now && now.up >= op.patch.up ? null : op.patch;
      const have = (now && now.items) || {}, items = {};
      for (const [k, v] of Object.entries(op.patch.items)) {
        const cur = have[k];
        const done = v === null ? !cur || cur.up > op.at : cur ? cur.up >= v.up : cur === null && op.sent;
        if (!done) items[k] = v;
      }
      return Object.keys(items).length ? { items } : null;
    }

    // Yang tampil di layar = isi server + kiriman yang belum terlihat di sana.
    const view = () => {
      const d = { ...server };
      for (const op of queue) { const p = left(op); if (p) d[op.id] = merge(d[op.id], p); }
      s.docs = d;
    };
    const keep = () => { try { if (queue.length) storage.setItem(box, JSON.stringify(queue)); else storage.removeItem(box); } catch (e) { /* tetap jalan dari memori */ } };
    const set = status => { s.status = status; view(); s.emit(); };

    async function send(op) {
      const patch = left(op), ref = col.doc(op.id);
      if (!patch) return;
      if (server[op.id] || (await ref.get()).exists) await ref.update(patch); else await ref.set(patch);
    }

    async function pump() {
      if (busy || closed || !s.loaded || !queue.some(o => !o.sent)) return;
      busy = true; clearTimeout(timer);
      if (s.status !== 'offline') set('saving');
      for (let op; !closed && (op = queue.find(o => !o.sent));) {
        try { await send(op); tries = 0; op.sent = Date.now(); keep(); } catch (e) {
          const code = e && e.code;
          if (code !== 'invalid_argument' && code !== 'quota_exceeded') { // gangguan sementara: antrean disimpan, dicoba lagi
            busy = false;
            if (closed) return;
            timer = setTimeout(pump, retry[Math.min(tries++, retry.length - 1)]);
            return set('offline');
          }
          queue = queue.filter(o => o !== op); keep();
          if (s.onError) s.onError(fail(code === 'quota_exceeded' ? 'full' : 'refused', e));
        }
      }
      busy = false;
      if (closed) return;
      set('ok');
      clearTimeout(recheck);
      recheck = setTimeout(verify, check);
    }

    // Kiriman yang sudah terkirim tetap diawasi sebentar. Dua perangkat bisa membuat dokumen bulan
    // yang sama bersamaan dan salah satunya tertimpa; yang hilang dikirim ulang.
    function verify() {
      const now = Date.now();
      queue = queue.filter(o => {
        if (!o.sent) return true;
        if (left(o)) { o.sent = 0; return true; }
        return now - o.sent < hold;
      });
      keep(); view(); pump();
    }

    s.write = (id, patch) => {
      // Tindakan terakhir pada catatan yang sama menang: lepaskan dari kiriman sebelumnya.
      if (patch.items) for (const o of queue) if (o.id === id && o.patch.items) o.patch = { items: Object.fromEntries(Object.entries(o.patch.items).filter(([k]) => !(k in patch.items))) };
      queue = queue.filter(o => !o.patch.items || Object.keys(o.patch.items).length);
      queue.push({ id, patch, at: Date.now(), sent: 0 });
      keep(); view(); setTimeout(pump);
    };
    s.close = () => { closed = true; [timer, slow, recheck].forEach(clearTimeout); if (stop) stop(); };

    function listen() {
      slow = setTimeout(() => { if (!s.loaded) set('offline'); }, 10000);
      stop = col.onSnapshot(snap => {
        server = {};
        for (const d of snap.docs) server[d.id] = d.data();
        view();
        const sure = !snap.metadata.fromCache;
        if (sure) {
          clearTimeout(slow); s.loaded = true;
          if (s.status === 'loading' || (s.status === 'offline' && !s.pending())) s.status = 'ok';
          const { cur, base: stored, rates, lang } = s.own(), now = JSON.stringify({ cur, base: stored, rates, lang });
          if (snap.docs.length && now !== last) { last = now; try { storage.setItem(LAST + uid, now); } catch (e) { /* cuma jaga-jaga */ } }
        }
        if (sure) verify();
        s.emit();
      }, e => {
        clearTimeout(slow);
        if (closed) return;
        set('offline');
        if (e && e.code === 'unavailable') setTimeout(() => { if (!closed) listen(); }, 3000);
      });
    }
    view(); listen();
    if (typeof addEventListener === 'function') addEventListener('online', () => { tries = 0; pump(); });
    return s;
  }

  // Yang perlu ditulis saat memulihkan cadangan: catatan baru dan yang versinya lebih baru.
  function mergeTxs(have, incoming) {
    const map = new Map(have.map(t => [t.id, t]));
    return incoming.filter(t => !map.has(t.id) || t.up > map.get(t.id).up);
  }

  return { local, cloud, demo, clean, cleanConfig, mergeTxs, mergeConfig, monthDoc, LISTS, OLD, STOCK };
});
