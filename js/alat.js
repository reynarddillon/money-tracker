// Alat bantu tampilan: teks aman, uang, pembaruan layar sebagian, lembar dialog, dan pemberitahuan.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, icon = MT.icon, { tr } = C;

  const $ = (q, el = document) => el.querySelector(q);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  // localStorage bisa ditolak browser (mode privat, halaman tersemat). Kalau begitu, pakai memori saja.
  function memory() {
    const m = new Map();
    return { get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  }
  let storage, lasting = true;
  try { storage = self.localStorage; storage.setItem('money-tracker-tes', '1'); storage.removeItem('money-tracker-tes'); } catch (e) { storage = memory(); lasting = false; }

  // Pilihan tampilan di perangkat ini saja, tidak ikut disinkronkan.
  const prefs = { hide: false, cal: false, wallet: 'tunai', theme: '', mode: '', lang: '' };
  try { Object.assign(prefs, JSON.parse(storage.getItem('money-tracker-ui'))); } catch (e) { /* pakai bawaan */ }
  const setPref = patch => { Object.assign(prefs, patch); try { storage.setItem('money-tracker-ui', JSON.stringify(prefs)); } catch (e) { /* tidak penting */ } };

  /* ---------- uang di layar, ikut tombol sembunyikan ---------- */

  const DOTS = '•••••';
  // c = mata uangnya, kalau bukan mata uang utama (dompet valas, transaksi di luar negeri).
  const cash = (n, c) => prefs.hide ? C.wrap(DOTS, c) : C.cash(n, c);
  const num = (n, c) => prefs.hide ? DOTS : C.num(n, c);
  const short = (n, c) => prefs.hide ? '•••' : C.short(n, c);
  const signed = (n, c) => prefs.hide ? DOTS : (n > 0 ? '+' : '') + C.num(n, c);
  // Tandanya dibungkus supaya bisa dilepas di tabel lebar, yang kolom In dan Out-nya sudah terpisah.
  const signedHtml = (n, c) => prefs.hide ? DOTS : `${n ? `<span class="sg">${n > 0 ? '+' : '−'}</span>` : ''}${C.num(Math.abs(n), c)}`;
  const count = (n, one, more = one + 's') => `${n} ${tr.lang === 'id' ? tr(one) : n === 1 ? one : more}`; // bahasa Indonesia tidak punya bentuk jamak

  /* ---------- pembaruan layar ----------
     Layar dibagi beberapa bagian; hanya bagian yang isinya berubah yang diganti,
     jadi kotak cari yang sedang diketik atau posisi gulir tidak terganggu. */

  function show(root, name, parts) {
    const fresh = root.dataset.screen !== name;
    if (fresh) {
      root.dataset.screen = name;
      root.replaceChildren(...Object.keys(parts).map(k => { const el = document.createElement('div'); el.dataset.part = k; return el; }));
    }
    for (const el of root.children) {
      const html = parts[el.dataset.part];
      if (html !== undefined && el.source !== html) { el.innerHTML = html; el.source = html; el.hidden = !html; }
    }
    return fresh;
  }

  /* ---------- lembar dialog: dari bawah di HP, kotak di tengah di layar lebar ---------- */

  function sheet({ title, body, submit, danger, extra = '', onSubmit, onReady, cls = '' }) {
    const d = $('#sheet');
    if (d.open) d.close();
    d.className = cls;
    d.innerHTML = `<form novalidate><header><h2 id="sheet-title">${esc(title)}</h2><button type="button" class="tool" data-close aria-label="${tr`Close`}">${icon('x')}</button></header><div class="scroll">${body}</div>${submit || extra ? `<footer>${extra}${submit ? `<button class="main${danger ? ' danger' : ''}">${esc(submit)}</button>` : ''}</footer>` : ''}</form>`;
    const form = $('form', d);
    form.onsubmit = e => {
      e.preventDefault();
      if (!onSubmit || onSubmit(Object.fromEntries(new FormData(form)), form) !== false) d.close();
    };
    d.showModal();
    if (onReady) onReady(form, d);
    return d;
  }

  // Pesan salah di dalam lembar, tepat di bawah kotak yang perlu dibetulkan.
  function complain(form, name, text) {
    const el = form.elements[name], id = `err-${name}`;
    let p = $('#' + id, form);
    if (!p) { p = document.createElement('p'); p.id = id; p.className = 'error'; (el.closest('label') || el).after(p); }
    p.textContent = text;
    el.setAttribute('aria-invalid', 'true');
    el.setAttribute('aria-describedby', id);
    el.focus();
    el.addEventListener('input', () => { p.remove(); el.removeAttribute('aria-invalid'); }, { once: true });
    return false;
  }

  let timer = 0;
  const hush = () => { clearTimeout(timer); $('#toast').classList.remove('show'); $('#say').textContent = ''; };
  function toast(text, undo) {
    const el = $('#toast');
    el.innerHTML = `<span>${esc(text)}</span>${undo ? `<button type="button">${tr`Undo`}</button>` : ''}`;
    // Dinaikkan ke lapisan teratas, supaya tidak tertutup lembar yang sedang terbuka.
    if (el.showPopover) { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); }
    el.classList.add('show');
    $('#say').textContent = text; // dibacakan pembaca layar
    clearTimeout(timer);
    timer = setTimeout(hush, undo ? 6000 : 4000);
    el.onclick = hush; // diketuk = tutup, kalau kebetulan menutupi sesuatu
    if (undo) $('button', el).onclick = e => { e.stopPropagation(); hush(); undo(); }; // undo bisa memunculkan pesan baru, jadi yang ini ditutup dulu
  }

  // Kotak jumlah: pemisah ribuan muncul sendiri saat diketik, kursornya tetap di sebelah angka yang sama.
  // Titik maupun koma yang diketik berarti desimal, apa pun kebiasaan papan ketiknya. Yang ditempel dibaca utuh.
  const coin = el => C.find(el.dataset.money) || C.cur(); // kotak untuk dompet valas menulis kodenya di data-money
  const money = el => C.typed(el.value, coin(el)).a;
  function dots(el, e) {
    const c = coin(el), { dec, point } = c, how = String(e.inputType), real = ch => /\d/.test(ch) || (dec && ch === point);
    let text = C.latin(el.value), at = el.selectionEnd;
    if (/Paste|Drop/.test(how)) { text = C.plain(C.parseMoney(text, c), c); at = text.length; }
    else if (dec && how.startsWith('insert') && /[.,]/.test(text[at - 1])) text = text.slice(0, at - 1) + point + text.slice(at);
    const r = C.typed(text, c);
    let left = [...text.slice(0, at)].filter(real).length + (r.text.startsWith('0' + point) && !/^\D*0/.test(text) ? 1 : 0); // '.5' jadi '0.5'
    el.value = r.text;
    for (at = 0; at < r.text.length && left; at++) if (real(r.text[at])) left--;
    el.setSelectionRange(at, at);
    return r.a;
  }
  document.addEventListener('input', e => { if (e.target.matches('input[data-money]')) dots(e.target, e); });

  const field = (label, input, hint = '') => `<label class="field"><span>${label}</span>${input}${hint ? `<small>${hint}</small>` : ''}</label>`;
  const unit = text => text ? `<i>${esc(text)}</i>` : ''; // spasi di 'CHF ' ikut, karena memang bagian penulisannya
  const moneyBox = (name, value = 0, c = C.cur()) => `<span class="money-box">${unit(c.pre)}<input name="${name}" data-money="${c === C.cur() ? '' : c.code}" inputmode="${c.dec ? 'decimal' : 'numeric'}" autocomplete="off" value="${C.plain(value, c)}" placeholder="0">${unit(c.post)}</span>`;
  const options = (list, value) => list.map(([id, name]) => `<option value="${esc(id)}"${String(id) === String(value ?? '') ? ' selected' : ''}>${esc(name)}</option>`).join('');
  const select = (name, list, value, more = '') => `<span class="select"><select name="${name}" ${more}>${options(list, value)}</select>${icon('chevron-down', 16)}</span>`;
  const segments = (name, list, value, label) => `<div class="segments" role="radiogroup" aria-label="${esc(label)}">${list.map(([id, text]) => `<label><input type="radio" name="${name}" value="${id}"${id === value ? ' checked' : ''}><span>${text}</span></label>`).join('')}</div>`;

  /* ---------- mengirim file ke pengguna ---------- */

  const MIME = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pdf: 'application/pdf', csv: 'text/csv;charset=utf-8', json: 'application/json' };
  async function download(filename, data) {
    const type = MIME[filename.split('.').pop()];
    if (MT.phone) return MT.phone.share(filename, new Blob([data], { type })); // di aplikasi Android: ke folder Documents dan menu bagikan
    if (MT.inClaude) {
      const dl = await self.claude.use('downloads');
      if (!dl) throw Object.assign(new Error('unavailable'), { code: 'unavailable' });
      return dl.save({ filename, data: new Blob([data], { type }) });
    }
    const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  // Semua mata uang untuk <select>, yang utama di atas.
  const coins = value => options([C.cur(), ...C.LIST.filter(c => c !== C.cur()).sort((a, b) => a.name < b.name ? -1 : 1)].map(c => [c.code, `${c.code}, ${c.name}`]), value);

  Object.assign(MT, {
    inClaude: !!(self.claude && typeof self.claude.use === 'function'),
    ui: { $, esc, storage, lasting, prefs, setPref, cash, num, short, signed, signedHtml, count, show, sheet, complain, toast, hush, money, dots, field, unit, moneyBox, options, coins, select, segments, download },
  });
})();
