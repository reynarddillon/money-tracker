// Penghubung: memuat data, berpindah layar, dan menjalankan tindakan tombol.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { tr } = C, S = MT.store, A = MT.app, icon = MT.icon, { $, esc, cash, count, prefs, setPref, show, sheet, toast, hush, storage, lasting } = MT.ui;
  const NAV = () => [['beranda', 'wallet', tr`Home`], ['mutasi', 'arrow-up-down', tr`Statement`], ['grafik', 'chart-column', tr`Reports`], ['rencana', 'target', tr`Plans`], ['atur', 'settings-2', tr`Settings`]];
  const main = $('#main'), nav = $('#nav'), banner = $('#banner');
  const freshView = () => ({ p: null, wallet: '', type: '', cat: '', q: '', open: false, limit: 150, kind: 'out', sort: 'total', hist: 'month', cats: 'out', bills: false });

  Object.assign(A, { store: null, route: 'beranda', now: C.today(), view: freshView(), cfg: null, txs: [] });

  /* ---------- menggambar ---------- */

  // Menu dan teks lain yang tidak ikut digambar ulang tiap kali ada perubahan.
  function speak(lang) {
    if (lang === tr.lang && nav.firstChild) return;
    tr.use(lang);
    nav.innerHTML = `<a class="brand" href="#beranda">${$('#mark').innerHTML}<span>Money Tracker</span></a>`
      + NAV().map(([id, ic, name], i) => `${i === 2 ? `<button type="button" class="add" data-do="entry" aria-keyshortcuts="n">${icon('plus', 24)}<span>${tr('Add|nav')}</span><kbd aria-hidden="true">N</kbd></button>` : ''}<a href="#${id}" data-nav="${id}">${icon(ic, 22)}<span>${name}</span></a>`).join('')
      + '<p id="status" class="soft"></p>';
    nav.setAttribute('aria-label', tr`Main menu`);
    $('.skip').textContent = tr`Skip to content`;
    if ($('.wait', main)) $('.wait', main).textContent = tr`Loading your transactions`;
  }
  speak(prefs.lang || tr.device());

  A.refresh = () => {
    const { store } = A, spoke = tr.lang;
    if (!store) return;
    dress();
    A.now = C.today(); A.cfg = store.config(); A.txs = store.txs();
    if (C.cur().code !== A.cfg.cur || tr.lang !== spoke) { // lembar dan pesan yang masih terbuka memakai mata uang atau bahasa lama
      for (const d of document.querySelectorAll('dialog[open]')) d.close();
      hush(); C.use(A.cfg.cur);
    }
    const abroad = store.kind !== 'demo' && A.foreign().length > 0;
    if (abroad !== !!A.abroad) { A.abroad = abroad; MT.rates.follow(abroad); } // kurs baru diminta kalau memang ada mata uang asing
    A.stamp = A.txs.reduce((n, t) => Math.max(n, t.up), 0); // penanda versi data, supaya grafik tahu kapan harus digambar ulang
    if (!A.view.p) A.view.p = C.period('month', A.now, A.cfg.start);
    const waiting = !store.loaded && !A.txs.length, first = !waiting && !A.cfg.ready && !A.txs.length, name = waiting ? 'tunggu' : first && A.route !== 'atur' ? 'mulai' : A.route;
    document.body.dataset.screen = name; // dipakai CSS untuk tata letak tiap layar
    const fresh = show(main, name, A.screens[name]());
    if (A.after[name]) A.after[name](main, fresh);
    // Isian ini nilainya tidak ditulis di HTML, supaya tidak tergambar ulang saat sedang diketik.
    for (const [k, x] of [['q', A.view.q], ['from', A.view.p.from], ['to', A.view.p.to]]) { const el = $(`[name="${k}"]`, main); if (el && el !== document.activeElement) el.value = x; }
    const at = A.TABS.includes(A.route) ? 'grafik' : A.route;
    for (const a of nav.querySelectorAll('[data-nav]')) if (a.dataset.nav === at) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    document.title = at === 'beranda' ? 'Money Tracker' : `${NAV().find(n => n[0] === at)[2]} | Money Tracker`;
    paintBanner();
    resume();
    if (MT.phone) MT.phone.drawn();
  };

  A.screens.tunggu = () => ({ wait: `<p class="none soft">${A.store.status !== 'offline' ? tr`Loading your transactions` : A.store.blind() ? tr`Can’t reach your account. Check your internet connection.` : tr`Can’t reach your account yet. You can still add transactions, and they’ll be sent once you’re back online.`}</p>` });

  // Tema dan bahasa ikut akun, terang atau gelap ikut perangkat ini. Data contoh tetap memakai pilihan pengguna sendiri, dan semua buku ikut buku utama.
  const home = () => A.sync ? A.sync.store('') : A.real;
  function dress() {
    const { theme, mode, lang } = home().own();
    if (home().loaded && (prefs.theme !== theme || prefs.lang !== lang)) setPref({ theme, lang });
    MT.theme.set({ theme: prefs.theme, mode: prefs.mode || mode });
    speak(prefs.lang || lang);
  }
  const wear = A.wear = patch => {
    setPref(patch);
    A.save(() => home().setConfig(patch));
    MT.theme.set(patch, true);
    A.refresh();
  };

  function paintBanner() {
    const { store } = A, left = store.pending ? store.pending() : 0;
    let html = '';
    if (store.kind === 'demo') html = `<span>${tr`This is sample data and isn’t saved.`}</span> <button type="button" class="link" data-do="leaveDemo">${tr`Start my own`}</button>`;
    else if (store.kind === 'local' && !lasting) html = `<span>${tr`This browser blocks storage, so everything is lost when you close the page.`}</span>`;
    else if (A.alone) html = `<span>${tr`Not connected to your Claude account, so this is only saved on this device.`}</span>`;
    else if (A.kept && store.loaded) {
      const n = A.kept.ownTxs().length, left = count(n, 'transaction');
      html = `<span>${n === 1 ? tr`${left} on this device isn’t in your account yet.` : tr`${left} on this device aren’t in your account yet.`}</span> <button type="button" class="link" data-do="adopt">${tr`Move to my account`}</button>`;
    }
    else if (A.sync) html = A.syncTrouble();
    else if (store.status === 'offline' && left) html = `<span>${tr`${count(left, 'change')} not sent yet. They go out by themselves once you’re back online.`}</span>`;
    if (banner.source !== html) { banner.innerHTML = html; banner.source = html; banner.hidden = !html; }
    $('#status').textContent = store.kind === 'cloud' ? { ok: tr`Synced`, saving: tr`Saving`, offline: tr`Offline`, loading: tr`Loading` }[store.status] : store.kind === 'local' ? (A.sync ? A.syncText() : tr`Saved on this device`) : '';
    if (A.sync) A.paintBook();
  }

  // Kalau aplikasi diperbarui saat sedang dipakai, isian yang belum disimpan dibuka lagi.
  let unsaved = null;
  function resume() {
    if (!unsaved || !A.store.loaded) return;
    const { draft, begin } = unsaved, form = $('#begin', main);
    unsaved = null;
    if (draft) A.openEntry(byId(draft.id), draft);
    if (begin && form) { for (const k in begin) if (form.elements[k]) form.elements[k].value = begin[k]; form.oninput(); }
  }

  let queued = false;
  const later = A.later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; A.refresh(); }); } };

  /* ---------- pindah layar ---------- */

  A.go = route => { if (location.hash === '#' + route) A.refresh(); else location.hash = route; };
  // Ganti alamat tanpa menambah riwayat browser. Halaman yang disematkan kadang tidak boleh melakukannya.
  A.quiet = hash => { try { history.replaceState(null, '', `${location.pathname}${location.search}#${hash}`); } catch (e) { location.hash = hash; } };

  function route() {
    const h = location.hash.slice(1);
    if (h === 'contoh') return A.do.demo();
    if (h === 'catat') { A.refresh(); if (!$('#entry').open && (A.cfg.ready || A.txs.length)) A.openEntry(); return; }
    const next = NAV().some(n => n[0] === h) || A.TABS.includes(h) ? h : 'beranda', moved = next !== A.route;
    A.route = next;
    if (next === 'grafik' && A.view.p && A.view.p.gran === 'day') A.view.p = C.period('week', A.view.p.from);
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    A.refresh();
    if (moved) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }

  /* ---------- mengubah data ---------- */

  // Semua perubahan lewat sini, supaya gagal simpan selalu kelihatan dan tidak diam-diam hilang.
  A.save = fn => {
    try { fn(A.store); } catch (e) {
      toast(e && e.code === 'full' ? tr`Not saved, because this device’s storage is full. Make a backup from Settings first.` : tr`Not saved. Try again.`);
      A.refresh();
      return false;
    }
    if (A.store.kind === 'local' && navigator.storage && navigator.storage.persist && !A.asked) { A.asked = true; navigator.storage.persist().catch(() => {}); }
    return true;
  };

  const stamp = t => ({ ...t, up: Date.now() });
  const say = t => `${C.title(t, A.cfg)}, ${cash(t.a)}`, linked = t => t.t === 'move' && (t.g || C.isDebt(t.w) || C.isDebt(t.w2));

  // Menyimpan catatan baru (old kosong) atau perubahan, lengkap dengan tombol urungkan.
  A.record = (tx, old) => {
    if (!old && A.signed) tx = A.signed(tx); // di buku bersama, siapa yang mencatat ikut disimpan
    const cat = A.cfg.cats.find(k => k.id === tx.c), p = C.period('month', tx.d, A.cfg.start);
    if (!A.save(s => { s.put([tx]); if (!A.cfg.ready) s.setConfig({ ready: true }); })) return false;
    const spent = cat && cat.lim && tx.t === 'out' ? A.store.txs().reduce((n, t) => n + (t.t === 'out' && t.c === cat.id && t.d >= p.from && t.d <= p.to ? t.a : 0), 0) : 0;
    const done = tx.t === 'adj' ? tr`${C.nameOf(A.cfg.wallets, tx.w)} balance adjusted` : linked(tx) ? say(tx) : old ? tr`Changed to ${say(tx)}` : tr`Added ${say(tx)}`;
    toast(done + (spent && spent > cat.lim ? `. ${tr`${cat.name} is ${cash(spent - cat.lim)} over its limit`}` : ''), () => A.save(s => old ? s.put([stamp(old)]) : s.remove(tx.id)));
    return true;
  };

  A.erase = t => { if (A.save(s => s.remove(t.id))) toast(tr`Deleted ${say(t)}`, () => A.save(s => s.put([stamp(t)]))); };

  A.addRule = r => {
    if (!A.save(s => s.setConfig({ rules: [...A.cfg.rules, r], ready: true }))) return false;
    A.tick();
    toast(r.ask ? tr`${say(r)}. You’ll be asked every ${tr(r.every)}` : tr`${say(r)}, will be added every ${tr(r.every)}`, () => A.save(s => {
      s.setConfig({ rules: s.config().rules.filter(x => x.id !== r.id) });
      for (const t of s.txs()) if (t.id.startsWith(`r-${r.id}-`)) s.remove(t.id);
    }));
    return true;
  };

  // Transaksi rutin yang sudah jatuh tempo dicatat saat aplikasi dibuka dan saat hari berganti. Buku yang disinkronkan
  // menunggu kabar dari perangkat lain dulu (paling lama lima detik), supaya tidak tercatat dari jadwal yang sudah lama.
  const opened = Date.now(), heard = () => !A.sync || !A.sync.account() || A.sync.settled || Date.now() - opened > 5000;
  A.tick = () => {
    const { store } = A;
    if (!store || !store.loaded || (store.kind === 'local' && !heard())) return;
    const now = C.today(), cfg = store.config(), run = C.runRules(cfg.rules, now, Date.now(), cfg.wallets);
    if (run.txs.length) { const have = new Set(store.txs().map(t => t.id)); A.save(s => { s.put(run.txs.filter(t => !have.has(t.id))); s.setConfig({ rules: run.rules }); }); }
  };

  /* ---------- tindakan tombol ---------- */

  const byId = id => A.txs.find(t => t.id === id);
  const reset = patch => { Object.assign(A.view, { wallet: '', type: '', cat: '', q: '', open: false, limit: 150 }, patch); if (main.dataset.screen === 'mutasi') main.dataset.screen = ''; };

  Object.assign(A.do, {
    entry: () => A.openEntry(),
    skip() { main.focus(); },
    hide() { setPref({ hide: !prefs.hide }); A.refresh(); },
    // Kembali ke 'auto' kalau hasilnya memang sama dengan setelan perangkat, supaya besok ikut berganti sendiri lagi.
    mode() { const dark = !MT.theme.dark(); wear({ mode: dark === MT.theme.system() ? 'auto' : dark ? 'dark' : 'light' }); },
    edit(el) {
      const t = byId(el.dataset.id);
      if (!t) return;
      if (linked(t)) return A.editLinked(t);
      if (t.t !== 'adj') return A.openEntry(t);
      const [a, w, d] = [cash(Math.abs(t.a)), esc(C.nameOf(A.cfg.wallets, t.w)), C.longDate(t.d)];
      sheet({ title: tr`Balance adjustment`, body: `<p>${t.a > 0 ? tr`${a} was added to ${w} on ${d} to match the real balance.` : tr`${a} was taken off ${w} on ${d} to match the real balance.`}</p>`, submit: tr`Delete adjustment`, danger: true, onSubmit: () => { A.erase(t); } });
    },
    again(el) { // yang dalam mata uang lain memakai kurs hari ini, bukan kurs waktu itu
      const t = byId(el.dataset.id), now = Date.now();
      if (!t) return;
      const { raw, by, ...same } = t, next = { ...same, id: C.newId(), d: A.now, at: now, up: now, ...(t.x ? { a: C.exchange(t.x[1], t.x[0], C.cur().code) } : raw !== undefined && { raw }) };
      A.record(C.settle(next, A.cfg.wallets));
    },
    shift(el) { A.view.p = C.shift(A.view.p, +el.dataset.n, A.cfg.start); A.view.limit = 150; A.refresh(); },
    filter() { A.view.open = !A.view.open; A.refresh(); if (A.view.open) $('input[name=q]', main).focus(); },
    bills() { A.view.bills = !A.view.bills; A.refresh(); },
    cal() { setPref({ cal: !prefs.cal }); A.refresh(); },
    day(el) { A.view.p = C.period('day', el.dataset.d); A.refresh(); scrollTo(0, 0); }, // saringannya tetap dipakai
    unfilter() { reset({}); A.refresh(); },
    more() { A.view.limit += 150; A.refresh(); },
    wallet(el) { reset({ wallet: el.dataset.id, p: C.period('month', A.now, A.cfg.start) }); A.go('mutasi'); },
    cat(el) { reset({ cat: el.dataset.id || '-', wallet: A.view.wallet, open: true }); A.go('mutasi'); },
    // Dari Grafik atau Riwayat ke mutasi periode itu
    open(el, d = { from: el.dataset.from, unit: el.dataset.gran }) { reset({ p: C.period(d.unit, d.from, d.unit === 'month' && A.route === 'riwayat' ? A.cfg.start : 1), wallet: A.view.wallet }); A.go('mutasi'); },
    demo() { dress(); start(S.demo(MT.sample(C.today()))); A.route = 'beranda'; A.quiet('beranda'); A.refresh(); scrollTo(0, 0); },
    // Catatan yang sempat dibuat di perangkat ini saat akun tidak tersambung
    adopt() {
      const { kept, store } = A, file = { config: kept.own(), txs: kept.ownTxs() }, take = rate => {
        if (!A.save(s => s.bring(file, rate))) return false;
        kept.wipe(); A.kept = null; A.refresh();
        toast(tr`Moved to your account`);
      };
      if (store.foreign(file)) A.askRate(file.config.base, store.own().base, take); else take(1);
    },
    leaveDemo() { start(A.real); A.go('beranda'); A.refresh(); },
  });

  // Yang langsung mencatat hanya menerima satu ketukan. Setelah dibayar, tagihan berikutnya naik ke tempat yang sama dan bisa ikut terketuk.
  let tapped = -1e3;
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-do], [data-close]');
    if (!b) return;
    if ('close' in b.dataset) return b.closest('dialog').close();
    if (b.tagName === 'A') e.preventDefault();
    if (['pay', 'again'].includes(b.dataset.do)) { if (e.timeStamp - tapped < 600) return; tapped = e.timeStamp; }
    A.do[b.dataset.do](b);
  });
  $('#sheet').addEventListener('click', e => { if (e.target.id === 'sheet') e.target.close(); });

  // Pilihan di atas daftar: periode, saringan, dan urutan.
  function change(el) {
    const { name, value, type } = el, v = A.view, { p } = v;
    if (type === 'date' && !A.usable(value)) return;
    const day = value > A.now ? A.now : value; // hanya berarti untuk isian tanggal
    if (name === 'theme' || name === 'mode' || name === 'lang') wear({ [name]: value });
    else if (name === 'q') v.q = value.trim();
    else if (name === 'gran') v.p = value === 'range' ? C.range(p.from, p.to < A.now ? p.to : A.now) : C.period(value, p.from <= A.now && A.now <= p.to ? A.now : p.from, A.cfg.start);
    else if (name === 'jump') v.p = C.period(p.gran, day, A.cfg.start);
    else if (name === 'from') v.p = C.range(day, p.to < day ? day : p.to);
    else if (name === 'to') v.p = C.range(p.from > day ? day : p.from, day);
    else if (name in v) v[name] = value;
    else return;
    v.limit = 150;
    A.refresh();
    const again = $(`[name="${name}"]${type === 'radio' ? `[value="${value}"]` : ''}`, main); // bisa ikut tergambar ulang; kembalikan fokusnya
    if (again && document.activeElement === document.body) again.focus({ preventScroll: true });
  }
  // Tahun yang baru diketik separuh (0002, 0020) belum dianggap tanggal.
  A.usable = d => C.isDate(d) && d >= '2000-01-01';

  main.addEventListener('keydown', e => { if (e.target.type === 'date') e.target.typed = true; });
  main.addEventListener('input', e => {
    const el = e.target, wait = el.name === 'q' ? 120 : el.typed ? 900 : 0; // tanggal yang diketik ditunggu sampai lengkap
    if (el.form && el.form.id === 'begin') return;
    clearTimeout(el.timer);
    if (wait) el.timer = setTimeout(change, wait, el); else change(el);
  });

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /^(input|select|textarea)$/i.test(e.target.tagName)) return;
    if (e.key.toLowerCase() === 'n' && A.store && A.store.loaded) { e.preventDefault(); A.openEntry(); }
    if (e.key === '/') { e.preventDefault(); if (A.route !== 'mutasi') location.hash = 'mutasi'; setTimeout(() => { A.view.open = true; A.refresh(); $('input[name=q]', main).focus(); }); }
  });

  /* ---------- mulai ---------- */

  const start = A.start = store => {
    if (A.store) A.store.onChange = null;
    A.store = store; A.view = freshView();
    C.use(store.own().cur);
    let ran = false;
    store.onChange = () => { if (store.loaded && !ran) { ran = true; A.tick(); } later(); };
    store.onError = e => toast(e.code === 'full' ? tr`Your account’s storage is full. Make a backup, then delete old transactions.` : tr`One change was refused and isn’t saved. Try adding it again.`);
    if (store.loaded) { ran = true; A.tick(); }
    if (store.kind !== 'demo') A.real = store;
  };

  async function boot() {
    let store, zone = '';
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* mata uang awalnya jadi USD */ }
    const first = { first: C.guessCode(zone) };
    if (MT.inClaude) {
      const { hot } = self.claude, slow = setTimeout(() => { $('.wait', main).textContent = tr`Still connecting to your account. Check your internet connection.`; }, 10000);
      if (hot && hot.snapshot) hot.snapshot(() => ({ draft: A.draft(), begin: $('#begin', main) && Object.fromEntries(new FormData($('#begin', main))) }));
      if (hot && hot.ready) hot.ready(d => { unsaved = d || null; if (A.store) resume(); });
      try { store = await S.cloud(self.claude, storage, first); } catch (e) { A.alone = true; }
      clearTimeout(slow);
      if (store) { const kept = S.local(storage, first); if (kept.ownTxs().length) A.kept = kept; }
    }
    if (!MT.inClaude) { A.connect(first.first); setTimeout(() => A.tick(), 5100); }
    start(store || (A.sync ? A.sync.store(A.book().id) : S.local(storage, first)));
    addEventListener('themechange', later); // perangkat berganti terang atau gelap, ikon di Home ikut
    addEventListener('rateschange', later);
    addEventListener('hashchange', route);
    route();
    // Hari bisa berganti saat aplikasi dibiarkan terbuka.
    const wake = () => { if (!document.hidden && A.store) { if (A.now !== C.today()) { A.view.p = null; if (A.sync && A.sync.account()) A.sync.run().then(A.tick); else A.tick(); } A.refresh(); } };
    document.addEventListener('visibilitychange', wake);
    setInterval(() => { if (A.now !== C.today()) wake(); }, 60000);
    if (!MT.inClaude && !MT.phone && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  boot();
})();
