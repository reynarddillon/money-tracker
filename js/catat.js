// Lembar Add: isi jumlah, ketuk kategori, selesai. Dipakai juga untuk mengubah catatan lama.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { tr } = C, A = MT.app, icon = MT.icon, { $, esc, prefs, dots, money, unit, moneyBox, options, coins, select, segments, toast } = MT.ui;
  const every = () => [['', tr`Once`], ['week', tr`Every week`], ['month', tr`Every month`], ['year', tr`Every year`]];
  const box = $('#entry');
  let d = null, old = null, guessed = null;

  // Pilihan yang lebarnya mengikuti isinya: teks biasa, dengan <select> transparan di atasnya.
  const chip = (name, list, value, label, cls, ic = '') => `<label class="pick-chip ${cls}">${ic}<span></span>${icon('chevron-down', 16)}<select name="${name}" aria-label="${label}">${options(list, value)}</select></label>`;
  const mouse = matchMedia('(pointer: fine)');

  const wallets = keep => A.cfg.wallets.filter(w => !w.off || w.id === keep).map(w => [w.id, w.name]);
  const other = id => (A.cfg.wallets.find(w => w.id !== id && !w.off) || {}).id || null;
  const main = () => C.cur().code, coinOf = id => (A.cfg.wallets.find(w => w.id === id) || {}).cur || main();

  /* ---------- jumlah dan mata uangnya ----------
     v = jumlah yang diketik dalam mata uang cur, a = nilainya dalam mata uang utama. Keduanya sama kecuali saat belanja
     dalam mata uang lain. a dihitung dari kurs, dan boleh dibetulkan sendiri (fix) kalau bank memakai kurs yang berbeda. */

  const cc = () => C.find(d.cur), abroad = () => d.cur !== main();
  function value() {
    if (!abroad()) d.a = d.v;
    else if (!d.fix) d.a = d.rate ? Math.round(d.v * d.rate) : C.exchange(d.v, d.cur, main());
  }
  // Pindah antar dompet yang mata uangnya beda: yang sampai bisa berbeda dari hitungan kurs.
  const crossing = () => d.t === 'move' && d.w2 && coinOf(d.w) !== coinOf(d.w2);
  const arrives = () => coinOf(d.w2) === main() ? d.a : d.o2 || C.exchange(d.a, main(), coinOf(d.w2));

  function useCoin(code) {
    if (code === d.cur) return;
    d.v = Math.round(d.v / cc().unit * C.find(code).unit); // angkanya tetap, satuannya yang ganti
    d.cur = code; d.fix = false; d.rate = 0; d.o2 = 0;
    if (abroad()) MT.rates.fresh(60e3);
    value();
  }

  A.openEntry = (tx, more = {}) => {
    if (A.store.blind()) return toast(tr`Still connecting to your account. Try again in a moment.`); // mata uang akunnya belum diketahui
    old = tx || null;
    const w = A.cfg.wallets.some(x => x.id === prefs.wallet && !x.off) ? prefs.wallet : A.cfg.wallets[0].id;
    d = tx ? { ...tx, ...more } : { t: 'out', a: 0, n: '', c: null, d: A.now, w, w2: null, every: '', ask: '', ...more, typed: !!(more.a || more.v) };
    guessed = !tx && d.n && !d.c && d.t !== 'move' ? C.guess(A.txs, d.t, d.n, A.cfg.cats) : null;
    if ('v' in d) value();
    else {
      const own = coinOf(d.w), [cur, v] = d.x || (own !== main() && d.o ? [own, Math.abs(d.o)] : [own, C.exchange(d.a, main(), own)]);
      d.cur = cur; d.v = v; d.fix = false;
      if (cur !== main() && v) d.rate = d.a / v; // kurs waktu dicatat tetap dipakai kalau jumlahnya diubah
      if (!tx) { d.rate = 0; value(); }
      d.o2 = tx && crossing() && coinOf(d.w2) !== main() ? d.o2 : 0;
      d.picked = !!d.x;
    }
    if (!tx && abroad()) MT.rates.fresh(60e3);
    frame();
    if (!box.open) box.showModal();
    if (!(old || d.sure) || mouse.matches) $('[name=a]', box).focus({ preventScroll: true }); // di HP, tombol angka baru muncul kalau jumlahnya yang mau diubah
  };

  // Kerangka lembar. Digambar ulang kalau mata uangnya ganti, karena simbol dan tombol uang kertasnya ikut ganti.
  function frame() {
    const c = cc(), digit = k => `<button type="button" class="key" data-key="${k}">${k}</button>`, bill = ({ v, ink }) => `<button type="button" class="key bill" style="--c:${ink}" data-add="${v}" aria-label="${tr`Add ${C.plain(v, c)}`}">+${C.short(v, c)}</button>`;
    const cup = C.short(c.code === 'IDR' ? 18000 : 10 * c.step, c); // harga kopi yang wajar di mata uang ini, untuk contoh
    box.innerHTML = `<form novalidate>
      <header><h2 id="entry-title" class="vh">${old ? tr`Edit transaction` : tr`Add transaction`}</h2>${segments('t', [['out', tr('Expense|tab')], ['in', tr('Income|tab')], ['move', tr`Transfer`]], d.t, tr`Type`)}<button type="button" class="tool" data-close aria-label="${tr`Close`}">${icon('x')}</button></header>
      <div class="top-part">
        <label class="amount"><span class="vh">${tr`Amount`}</span>${unit(c.pre)}<input name="a" inputmode="none" autocomplete="off" placeholder="0" value="${C.plain(d.v, c)}">${unit(c.post)}</label>
        <p class="hint soft" id="entry-hint" role="status"></p>
        <label class="worth" hidden><span>≈</span>${moneyBox('base')}<span class="soft" id="entry-rate"></span></label>
        <div class="memo-line"><input class="memo" name="n" value="${esc(d.n)}" maxlength="120" autocomplete="off" enterkeyhint="done" placeholder="${tr`Note, like coffee ${cup}`}" aria-label="${tr`Note`}">${!old && MT.scan && MT.scan.can() ? `<button type="button" class="tool" data-scan aria-label="${tr`Scan a receipt`}" title="${tr`Scan a receipt`}">${icon('scan-line', 22)}</button>` : ''}</div>
        <div class="opts">
          <label class="pick-chip"><span id="entry-day"></span>${icon('chevron-down', 16)}<input type="date" name="d" value="${d.d}" max="${A.now}" aria-label="${tr`Date`}"></label>
          ${chip('w', wallets(d.w), d.w, tr`Wallet`, 'for-one')}
          ${old ? '' : chip('every', every(), d.every, tr`Repeat`, '', icon('repeat', 16))}
        </div>
        <label class="pick-chip coin"><span>${c.code}</span>${icon('chevron-down', 16)}<select name="cur" aria-label="${tr`Currency`}">${coins(c.code)}</select></label>
      </div>
      <div class="scroll" id="entry-body"></div>
      <div class="pad">
        ${['1', '2', '3'].map(digit).join('')}${bill(c.add[0])}${['4', '5', '6'].map(digit).join('')}${bill(c.add[1])}${['7', '8', '9'].map(digit).join('')}${bill(c.add[2])}${c.dec ? `<button type="button" class="key" data-key="${c.point}" aria-label="${tr`Decimal point`}">${c.point}</button>` : digit('000')}${digit('0')}<button type="button" class="key" data-key="back" aria-label="${tr`Delete last digit`}">${icon('delete', 22)}</button>${bill(c.add[3])}
      </div>
      <footer>${old ? `<button type="button" class="plain" data-drop>${tr`Delete`}</button><button type="button" class="plain" data-copy>${tr`Add again`}</button>` : ''}<button class="main">${tr`Save`}</button></footer>
    </form>`;
    $('#entry-body').source = null;
    $('[name=a]', box).dataset.coin = c.code;
    box.classList.toggle('editing', !!old);
    box.classList.toggle('filled', !!d.sure);
    size(); paint(); tell();
  }

  A.draft = () => box.open && d ? { ...d, id: old && old.id } : null;

  // Hasil pemindaian struk (js/struk.js) mengisi lembar ini. Yang sudah diketik sendiri tidak ditimpa oleh yang tidak ketemu.
  A.fill = r => {
    const was = box.open && d && !old ? d : { n: '' }, { t, w, every, ask } = was, got = r && r.a;
    const scanned = !r ? tr`Couldn’t read this receipt. Type the amount, or scan it again.` : !got ? tr`No total found on this receipt. Type the amount.` : r.sure ? tr`From your receipt. Pick a category to save it.` : tr`Check the amount, then pick a category.`;
    const amount = got ? { v: r.a, cur: r.cur, picked: r.cur !== main() } : was.v ? { v: was.v, a: was.a, cur: was.cur, fix: was.fix, picked: was.picked } : null;
    A.openEntry(null, { t: t === 'in' ? 'in' : 'out', ...(w && { w }), ...(every && { every, ask }), d: (r && r.d) || was.d || A.now, n: was.n.trim() || (r && r.n) || '', ...amount, scanned, sure: !!(got && r.sure) });
  };

  function paint() {
    const move = d.t === 'move', list = A.cfg.cats.filter(k => k.t === d.t && (!k.off || k.id === d.c));
    box.classList.toggle('moving', move);
    box.classList.toggle('abroad', abroad());
    const day = $('[name=d]', box), max = d.every ? '' : A.now; // tagihan boleh mulai di tanggal yang akan datang
    if (day.max !== max) day.max = max; // hanya kalau berubah, supaya tanggal yang sedang diketik tidak terhapus
    $('#entry-day').textContent = d.d === A.now ? tr`Today` : d.d === C.addDays(A.now, -1) ? tr`Yesterday` : C.shortDate(d.d) + (d.d.slice(0, 4) === A.now.slice(0, 4) ? '' : ' ' + d.d.slice(0, 4));
    for (const el of box.querySelectorAll('.opts select')) $('span', el.parentNode).textContent = el.selectedOptions[0].text;
    const cross = move && crossing(), to = cross && C.find(coinOf(d.w2));
    const html = move
      ? `<div class="route"><label class="field"><span>${tr`From`}</span>${select('from', wallets(d.w), d.w)}</label><label class="field"><span>${tr`To`}</span><span class="select"><select name="w2"><option value="">${tr`Pick a wallet`}</option>${options(wallets(d.w2).filter(([id]) => id !== d.w), d.w2)}</select>${icon('chevron-down', 16)}</span></label>${cross ? `<label class="field"><span>${tr`Arrives as`}</span>${moneyBox('got', 0, to)}<small>${tr`From the ${MT.rates.about()}. Change it if your bank gave you a different amount.`}</small></label>` : ''}</div>`
      : `<ul class="cats">${list.map(k => `<li><button type="button" class="cat${(d.c || guessed) === k.id ? ' on' : ''}" data-cat="${esc(k.id)}"${old ? ` aria-pressed="${d.c === k.id}"` : ''}>${icon(k.icon, 22)}<span>${esc(k.name)}</span></button></li>`).join('')}</ul>`;
    const body = $('#entry-body');
    if (body.source !== html) { body.innerHTML = html; body.source = html; }
    // Nilai yang dihitung dari kurs, selama kotaknya tidak sedang diketik
    const got = $('[name=got]', box), base = $('[name=base]', box);
    if (got && got !== document.activeElement) got.value = C.plain(arrives(), to);
    $('.worth', box).hidden = !abroad() || move;
    if (base !== document.activeElement) base.value = C.plain(d.a);
    $('#entry-rate').textContent = d.fix ? tr`typed by you` : d.rate ? tr`rate from that day` : MT.rates.about();
  }

  A.hint = (text, more) => { if (box.open) hint(text, false, more); };
  const hint = (text, bad, more = '') => { const p = $('#entry-hint'); p.innerHTML = esc(text) + more; p.classList.toggle('neg', !!bad); };
  // Keterangan di bawah jumlah: jadwal ulang, atau kategori yang dipakai kalau menekan Enter.
  function tell() {
    const unit = tr(d.every || ''), from = C.shortDate(d.d);
    if (d.every) hint(`${d.ask ? tr`Asks you every ${unit} from ${from}.` : tr`Adds itself every ${unit} from ${from}.`} `, false, `<button type="button" class="link" data-ask>${d.ask ? tr`Add it for me` : tr`Ask me first`}</button>`);
    else hint(guessed && d.v && mouse.matches ? tr`Enter saves it to ${C.nameOf(A.cfg.cats, guessed)}` : d.scanned || (A.into ? A.into() : ''));
  }

  /* ---------- mengetik jumlah ----------
     Yang sedang diketik disimpan apa adanya di kotaknya ('4.' belum sama dengan '4'), nilainya di d.v. */

  const size = () => box.classList.toggle('long', $('[name=a]', box).value.length > 9);
  function took(v) { d.v = v; d.typed = v > 0; d.scanned = ''; if (abroad() && !old) d.fix = false; value(); size(); tell(); }
  function write(text) { const r = C.typed(text, cc()); $('[name=a]', box).value = r.text; took(r.a); }
  const setAmount = n => write(C.plain(Math.min(999999999999 * cc().unit, n), cc()));
  function press(key) {
    const now = $('[name=a]', box).value;
    write(key === 'back' ? now.slice(0, -1) : now + key);
  }

  function need(text) {
    hint(text, true);
    const el = $('.amount', box);
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    if (mouse.matches) $('[name=a]', box).focus();
  }

  function commit(c = d.c || guessed) {
    if (!d.v || !d.a) { d.c = c; paint(); return need(tr`Type the amount first`); }
    const move = d.t === 'move';
    if (move && !d.w2) return hint(tr`Pick the wallet it goes to`, true);
    if (!move && !c) return hint(tr`Pick a category`, true);
    const now = Date.now(), x = abroad() ? [d.cur, d.v] : null;
    let tx = { id: old ? old.id : C.newId(), d: d.d, t: d.t, a: d.a, c: move ? null : c, n: d.n.trim(), w: d.w, w2: move ? d.w2 : null, at: old ? old.at : now, up: now };
    if ('raw' in d) tx.raw = d.raw; // jumlah asli sebelum dikonversi, dipakai lagi kalau angkanya tidak diubah
    if (x) tx.x = x;
    for (const k of ['b', 'by']) if (d[k]) tx[k] = d[k];
    const same = old && ['t', 'w', 'w2', 'a'].every(k => old[k] === tx[k]) && String(old.x) === String(tx.x);
    tx = C.settle(tx, A.cfg.wallets);
    if (same) for (const k of ['o', 'o2']) if (old[k] !== undefined) tx[k] = old[k];
    if (crossing() && d.o2 && coinOf(d.w2) !== main()) tx.o2 = d.o2;
    const rule = d.every && { id: C.newId(), t: tx.t, a: tx.a, c: tx.c, n: tx.n, w: tx.w, w2: tx.w2, every: d.every, from: tx.d, last: null, ...(x && { x }), ...(d.ask && { ask: true }) };
    if (!(rule ? A.addRule(rule) : A.record(tx, old))) return;
    MT.ui.setPref({ wallet: d.w });
    box.close();
  }

  // Fokus tidak dipindah saat tombol ditekan. Kalau pindah, tombol angka ikut hilang, isi lembar bergeser, dan ketukannya meleset.
  box.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  box.addEventListener('submit', e => { e.preventDefault(); commit(); });
  box.addEventListener('close', () => { d = old = null; if (location.hash === '#catat') A.quiet(A.route); });
  box.addEventListener('focusout', e => { if (e.target.name === 'd' && d) e.target.value = d.d; }); // tanggal yang tidak jadi dipakai dikembalikan
  addEventListener('rateschange', () => { if (box.open && d && abroad()) { value(); paint(); } });

  box.addEventListener('click', e => {
    if (e.target === box) return box.close();
    const b = e.target.closest('button');
    if (!b || !d) return;
    const { key, add, cat } = b.dataset;
    if (key) press(key);
    else if (add) setAmount(d.v + +add);
    else if (cat) { if (old) { d.c = cat; paint(); } else commit(cat); return; }
    else if ('drop' in b.dataset) { const t = old; box.close(); return A.erase(t); }
    else if ('copy' in b.dataset) { const { t, a, c, n, w, w2, x, o } = d; return A.openEntry(null, { t, a, c, n, w, w2, ...(x && { x }), ...(o && { o }), ...('raw' in d && { raw: d.raw }) }); }
    else if ('scan' in b.dataset) return MT.scan.start();
    else if ('photo' in b.dataset) return MT.scan.photo();
    else if ('ask' in b.dataset) { d.ask = d.ask ? '' : 'ask'; tell(); }
    else if ('close' in b.dataset) return box.close();
    if (abroad() || d.t === 'move') paint();
  });

  box.addEventListener('input', e => {
    const { name, value: text } = e.target;
    if (name === 'a') { e.target.dataset.money = d.cur === main() ? '' : d.cur; took(dots(e.target, e)); }
    else if (name === 'base') { d.a = money(e.target); d.fix = d.a > 0; }
    else if (name === 'got') { const n = money(e.target); if (coinOf(d.w2) === main()) { d.a = n; d.fix = n > 0; } else d.o2 = n; }
    else if (name === 'cur') { d.picked = true; useCoin(text); frame(); $('[name=a]', box).focus({ preventScroll: true }); }
    else if (name === 't') { d.t = text; d.c = guessed = null; if (text === 'move') { d.w2 = d.w2 || other(d.w); d.picked = false; swapCoin(); } read(); }
    else if (name === 'n') read();
    else if (name === 'd') { if (A.usable(text) && (d.every || text <= A.now)) { d.d = text; tell(); } }
    else if (name === 'every') { d.every = text; if (!text && d.d > A.now) $('[name=d]', box).value = d.d = A.now; tell(); }
    else if (name === 'w' || name === 'from') { d.w = text; if (d.w2 === text) d.w2 = other(text); swapCoin(); for (const el of box.querySelectorAll('[name=w], [name=from]')) el.value = text; }
    else if (name === 'w2') { d.w2 = text || null; d.o2 = 0; }
    paint();
  });
  // Mata uangnya mengikuti dompet, kecuali sudah dipilih sendiri.
  function swapCoin() { if (!d.picked && d.cur !== coinOf(d.w)) { useCoin(coinOf(d.w)); frame(); } }

  // 'coffee 18k' di kotak catatan mengisi jumlah sekaligus menyorot kategorinya. 'coffee 5 usd' sekaligus mengganti mata uangnya.
  // Kalau jumlahnya sudah diketik sendiri, angka di catatan dibiarkan jadi teks biasa.
  function read() {
    const el = $('[name=n]', box), home = d.picked && !d.noted ? d.cur : coinOf(d.w), q = old || d.typed ? { a: 0 } : C.readQuick(el.value, C.find(home));
    d.n = q.a ? q.n : el.value;
    if (!old && !d.typed) {
      const next = (d.t !== 'move' && q.cur) || home;
      if (q.cur && d.t !== 'move') d.picked = d.noted = true; else if (d.noted) d.picked = d.noted = false;
      if (next !== d.cur) {
        const at = el.selectionStart, text = el.value;
        useCoin(next); frame();
        const again = $('[name=n]', box); again.value = text; again.focus({ preventScroll: true }); again.setSelectionRange(at, at);
      }
      d.v = q.a; value(); $('[name=a]', box).value = C.plain(q.a, cc()); size();
    }
    guessed = d.t === 'move' || old ? null : C.guess(A.txs, d.t, d.n, A.cfg.cats);
    tell();
  }

  // Ketik cepat di papan ketik: k atau r = ribu, m atau j = juta.
  box.addEventListener('keydown', e => {
    if (e.target.name !== 'a' || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = { k: 1e3, r: 1e3, m: 1e6, j: 1e6 }[e.key.toLowerCase()];
    if (k) { e.preventDefault(); setAmount(d.v * k); paint(); }
  });
})();
