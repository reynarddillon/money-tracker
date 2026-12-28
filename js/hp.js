// Khusus aplikasi Android: berbagi file, tombol kembali, bilah sistem, pengingat, widget, kunci aplikasi, dan pemindai struk.
// File ini, struk.js, dan ingat.js hanya ikut di APK (lihat apk/siapkan.mjs). Versi browser tidak memuatnya.
(function () {
  'use strict';
  const cap = self.capacitorExports;
  if (!cap || !cap.Capacitor.isNativePlatform()) return;
  const MT = self.MT, { tr } = MT, A = MT.app, { prefs, setPref, sheet, complain, toast, field, select, cash } = MT.ui;
  const [App, Splash, Files, Share, Bell, Scanner, Reader, Phone] = ['App', 'SplashScreen', 'Filesystem', 'Share', 'LocalNotifications', 'DocumentScanner', 'TextRecognition', 'Phone'].map(n => cap.registerPlugin(n));

  /* ---------- bilah sistem dan tombol kembali ---------- */

  // Jam dan baterai di atas layar ikut terang atau gelapnya tema, bukan setelan HP.
  const bars = () => cap.SystemBars.setStyle({ style: MT.theme.dark() ? 'DARK' : 'LIGHT' }).catch(() => {});
  new MutationObserver(bars).observe(document.documentElement, { attributes: true, attributeFilter: ['data-dark'] });
  bars();

  // Android memperbesar tulisan setelah CSS dihitung, jadi angka di dompet perlu tahu seberapa besar supaya tidak melewati tepinya.
  const probe = document.body.appendChild(Object.assign(document.createElement('span'), { textContent: '0'.repeat(20) })), pen = document.createElement('canvas').getContext('2d');
  probe.style.cssText = 'position:absolute;visibility:hidden;font:50px sans-serif'; pen.font = '50px sans-serif';
  document.documentElement.style.setProperty('--zoom', Math.max(1, probe.offsetWidth / pen.measureText(probe.textContent).width).toFixed(2));
  probe.remove();

  // Tombol kembali: menutup lembar, lalu mundur lewat layar yang tadi dibuka. Di Home aplikasinya dikecilkan, bukan dimatikan.
  let trail = [];
  addEventListener('hashchange', () => {
    const to = location.hash.slice(1), at = trail.indexOf(to);
    if (!to || to === 'beranda') trail = []; else if (to !== 'catat') trail = at < 0 ? [...trail, to] : trail.slice(0, at + 1);
  });
  App.addListener('backButton', () => {
    const open = [...document.querySelectorAll('dialog[open]')].pop();
    if (open) return open.close();
    if (A.route === 'beranda') return App.minimizeApp();
    trail.pop();
    location.hash = trail[trail.length - 1] || 'beranda';
  });

  /* ---------- berkas ---------- */

  const base64 = blob => new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => fail(r.error); r.readAsDataURL(blob); });

  // Laporan dan cadangan disimpan di folder Documents, lalu menu bagikan dibuka supaya bisa langsung dikirim.
  // Hasilnya kalimat untuk pengguna, atau null kalau tidak jadi. Android 10 ke bawah tidak mengizinkan yang pertama, jadi cukup dibagikan.
  async function share(filename, blob) {
    const data = await base64(blob);
    let said = null;
    try { await Files.writeFile({ path: `Money Tracker/${filename}`, data, directory: 'DOCUMENTS', recursive: true }); said = tr`Saved in Documents, Money Tracker`; } catch (e) { /* lanjut ke menu bagikan */ }
    try {
      await Files.rmdir({ path: 'kirim', directory: 'CACHE', recursive: true }).catch(() => {}); // sisa kiriman sebelumnya
      const { uri } = await Files.writeFile({ path: `kirim/${filename}`, data, directory: 'CACHE', recursive: true });
      await Share.share({ files: [uri], dialogTitle: tr`Send a copy` });
      said = said || tr`${filename} sent`;
    } catch (e) { if (!said && !/cancel/i.test(e.message)) throw e; }
    return said;
  }

  /* ---------- pengingat ---------- */

  const NIGHT = ['18:00', '19:00', '20:00', '21:00', '22:00'], OURS = { channelId: 'pengingat', smallIcon: 'ic_stat_dompet', isExactNotification: false };
  let timer = 0, last = '';

  // Dipasang ulang tiap isinya berubah: tagihan dibayar, ada catatan hari ini, atau setelannya diganti.
  async function ring() {
    const { bell } = prefs;
    if (!bell || !A.sync || !A.store || A.store.kind === 'demo') return;
    const d = new Date(), clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const books = A.sync.books().map(b => A.sync.store(b.id)).map(s => ({ cfg: s.config(), txs: s.txs() }));
    const list = MT.remind.plan(books, { ...bell, clock, hide: prefs.hide || prefs.lock }), sign = JSON.stringify(list);
    if (sign === last) return;
    last = sign;
    try {
      const { notifications: old } = await Bell.getPending();
      if (old.length) await Bell.cancel({ notifications: old.map(({ id }) => ({ id })) });
      if (!list.length || (await Bell.checkPermissions()).display !== 'granted') return;
      await Bell.createChannel({ id: 'pengingat', name: tr`Reminders`, importance: 3, visibility: 0 });
      await Bell.schedule({ notifications: list.map(({ id, d: day, at, title, body, go }) => ({ id, title, body, largeBody: body, extra: { go }, schedule: { at: new Date(`${day}T${at}:00`), allowWhileIdle: true }, ...OURS })) });
    } catch (e) { last = ''; console.error(e); }
  }
  const push = () => { clearTimeout(timer); ring(); glance(); };
  const plan = () => { clearTimeout(timer); timer = setTimeout(push, 1500); };
  App.addListener('pause', push);

  const bell = () => { const { bills, night } = prefs.bell || {}; return [bills && tr`Bills and debts`, night && (bills ? tr`every evening at ${night}` : tr`Every evening at ${night}`)].filter(Boolean).join(', ') || tr`Off`; };
  A.do.bell = () => {
    const { bills = true, night = '' } = prefs.bell || {};
    sheet({
      title: tr`Reminders`, submit: tr`Save`,
      body: field(tr`Bills and debts`, select('bills', [['1', tr`The day before and on the day`], ['', tr`Don’t remind me`]], bills ? '1' : ''), tr`For debts with a due date, and bills that wait until you say they’re paid.`)
        + field(tr`Writing things down`, select('night', [['', tr`Don’t remind me`], ...NIGHT.map(t => [t, tr`Every evening at ${t}`])], night), tr`Only on days when you haven’t added anything.`),
      onSubmit(v, f) {
        const next = { bills: !!v.bills, night: v.night }, done = () => { setPref({ bell: next }); ring(); A.refresh(); };
        if (!next.bills && !next.night) return void done();
        Bell.requestPermissions().then(p => {
          if (p.display !== 'granted') return complain(f, 'bills', tr`Notifications are off for this app. Turn them on in your phone’s settings, then save again.`);
          done(); f.closest('dialog').close(); toast(tr`Reminders are on`);
        });
        return false;
      },
    });
  };

  /* ---------- widget dan kunci aplikasi ----------
     Sisi Androidnya ada di Widget.java dan MainActivity.java. Tulisannya dikirim dari sini supaya ikut bahasa aplikasinya. */

  let given = '';
  function glance() {
    if (!A.store || !A.store.loaded || A.store.kind === 'demo') return;
    const shy = prefs.hide || prefs.lock, safe = tr`Safe to spend today`;
    const days = !A.cfg.ready && !A.txs.length ? [] : MT.remind.ahead(A.cfg, A.txs, A.now, A.hero).map(([d, h]) => shy ? [d, safe, '•••••', '', 0] : [d, h.label, cash(h.big), h.sub, h.late ? 1 : 0]);
    const data = JSON.stringify({ add: tr('Add|nav'), scan: tr`Scan a receipt`, open: tr`Open the app to see today’s number`, unlock: tr`Unlock`, days });
    if (data !== given) { given = data; Phone.widget({ data }).catch(e => { given = ''; console.error(e); }); }
  }
  A.do.widget = async () => { if (!(await Phone.pin()).ok) toast(tr`Touch and hold your home screen, then choose Widgets`); };

  // Menyalakan maupun mematikannya harus lolos sidik jari atau PIN HP dulu.
  A.do.lock = async () => {
    const lock = !prefs.lock, { ok, none } = await Phone.lock({ on: lock });
    if (none) toast(tr`Set a screen lock on your phone first`);
    if (!ok) return;
    setPref({ lock }); push(); A.refresh();
    toast(lock ? tr`App lock is on` : tr`App lock is off`);
  };

  /* ---------- pemindai struk ----------
     Pemindai dokumen Google mencari tepi kertas dan meluruskannya, lalu tulisannya dibaca di HP ini juga.
     Fotonya tidak dikirim ke mana-mana, dan dihapus begitu selesai dibaca. */

  async function read(path) {
    A.hint(tr`Reading the receipt`);
    let r = null;
    try { r = MT.receipt.read((await Reader.processImage({ path, script: 'LATIN' })).blocks.flatMap(b => b.lines)); } catch (e) { console.error(e); }
    Files.deleteFile({ path }).catch(() => {});
    A.fill(r);
  }

  async function scan() {
    let shot;
    try { shot = await Scanner.scanDocument({ galleryImportAllowed: true, pageLimit: 1, resultFormats: 'JPEG', scannerMode: 'BASE' }); } catch (e) {
      if (!/^Failed to start/.test(e.message)) return; // ditutup sebelum memotret
      Scanner.installGoogleDocumentScannerModule().catch(() => {}); // mungkin belum terunduh, jadi berikutnya sudah siap
      return A.hint(tr`The scanner isn’t ready on this phone yet.` + ' ', `<button type="button" class="link" data-photo>${tr`Take a photo instead`}</button>`);
    }
    if (shot.scannedImages && shot.scannedImages[0]) return read(shot.scannedImages[0]);
  }

  // Tanpa layanan Google: kamera biasa, tulisannya tetap bisa dibaca.
  function photo() {
    const el = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
    el.setAttribute('capture', 'environment');
    el.addEventListener('cancel', () => el.remove());
    el.onchange = async () => {
      const f = el.files[0];
      el.remove();
      if (f) read((await Files.writeFile({ path: 'struk.jpg', data: await base64(f), directory: 'CACHE' })).uri);
    };
    document.body.append(el);
    el.click();
  }

  /* ---------- dibuka dari luar ---------- */

  const ready = fn => A.store && A.store.loaded && A.cfg ? fn() : setTimeout(ready, 100, fn);
  const go = where => Phone.unlocked().then(() => ready(() => { // kalau terkunci, tunggu dibuka dulu
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    if (where !== 'catat' && where !== 'pindai') location.hash = where;
    else if (A.cfg.ready || A.txs.length) { A.openEntry(); if (where === 'pindai') scan(); }
  }));
  // Dari widget dan dari pintasan yang muncul saat ikon aplikasinya ditekan lama. Yang membuka aplikasinya dari mati juga lewat sini.
  const visit = r => { const m = /^moneytracker:\/\/(catat|pindai)/.exec((r && r.url) || ''); if (m) go(m[1]); };
  App.addListener('appUrlOpen', visit);
  Bell.addListener('localNotificationActionPerformed', e => go((e.notification.extra || {}).go || 'rencana'));
  // Android boleh mematikan aplikasi selama pemindainya terbuka. Hasilnya disusulkan setelah aplikasinya hidup lagi.
  App.addListener('appRestoredResult', r => { const shot = r.pluginId === 'DocumentScanner' && r.success && r.data && r.data.scannedImages; if (shot && shot[0]) ready(() => read(shot[0])); });

  // Dipanggil app.js tiap kali layar selesai digambar. Yang pertama sekaligus menutup layar pembuka.
  let shown = false;
  const drawn = () => { if (!shown) { shown = true; Splash.hide().catch(() => {}); } plan(); };

  const lock = () => prefs.lock ? tr`Opens with your fingerprint or screen lock` : tr`Off`;

  MT.phone = { share, say: text => Share.share({ text, dialogTitle: tr`Send the invite` }).catch(() => {}), drawn, bell, lock, unset: () => !prefs.bell };
  MT.scan = { can: () => true, start: scan, photo };
})();
