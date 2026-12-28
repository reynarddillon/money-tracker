// Dompet di Home. Lembaran yang menyembul menunjukkan sisa jatah hari ini.
// Gambarnya sengaja abstrak (warna, angka, dan garis guilloche hasil rumus), bukan tiruan uang asli.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { $, prefs, cash } = MT.ui;

  const W = 320, H = 200, MAX = 5; // jarak antar lembar: --step dan --peek di gaya.css
  const TILT = [-1.1, .9, -.5, 1.2, -.8], PUSH = [0, 14, 5, 18, 9];
  const PETALS = [9, 7, 11, 8, 6, 10, 5], WAVES = [5, 7, 4, 6, 8, 5, 7]; // kelopak roset dan kerapatan gelombang, beda di tiap pecahan

  const f = n => Math.round(n * 10) / 10;
  const line = pts => 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L');

  function waves(k) {
    let d = '';
    for (let j = 0; j < 11; j++) {
      const pts = [];
      for (let x = 0; x <= W; x += 5) pts.push([x, 26 + 13 * Math.sin(x / W * k * Math.PI + j * .28) * Math.cos(j * .3) + j * 2.2]);
      d += line(pts);
    }
    return d;
  }
  function rosette(cx, cy, r, k) {
    let d = '';
    for (let j = 0; j < 6; j++) {
      const pts = [];
      for (let i = 0; i <= 144; i++) { const t = i / 144 * 2 * Math.PI, q = r * (.66 + .34 * Math.cos(k * t + j * Math.PI / 6)) * (1 - j * .07); pts.push([cx + q * Math.cos(t), cy + q * Math.sin(t)]); }
      d += line(pts);
    }
    return d;
  }

  // Tiap pecahan digambar sekali sebagai <symbol>, saat mata uangnya pertama kali tampil, lalu dipakai berulang.
  const drawn = new Set();
  function plates(c) {
    if (drawn.has(c.code)) return;
    drawn.add(c.code);
    document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${c.notes.map(({ v, ink }, i) => { const face = C.plain(v, c); return `
      <symbol id="note-${c.code}-${v}" viewBox="0 0 ${W} ${H}">
        <rect width="${W}" height="${H}" rx="5" fill="${ink}"/>
        <rect x="206" width="82" height="${H}" fill="#fff" opacity=".1"/>
        <path d="${waves(WAVES[i % 7])}" fill="none" stroke="#fff" stroke-width=".55" opacity=".34"/>
        <path d="${rosette(247, 46, 40, PETALS[i % 7])}" fill="none" stroke="#fff" stroke-width=".5" opacity=".62"/>
        <rect x="3.5" y="3.5" width="${W - 7}" height="${H - 7}" rx="3" fill="none" stroke="#fff" stroke-width=".7" opacity=".45"/>
        <rect x="10" y="5.5" width="${face.length * 8.6 + 12}" height="15" rx="2" fill="${ink}"/>
        <text x="14" y="17.6" fill="#fff" font-size="14.5" font-weight="600">${face}</text>
      </symbol>`; }).join('')}</svg>`);
  }

  // tag 'button' membuat isi saku bisa ditekan untuk melihat cara hitungnya
  const html = (tag = 'div', more = '') => `<div class="wallet">
      <div class="notes" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="front"><div class="skin" aria-hidden="true"><i></i></div><div class="stitch" aria-hidden="true"></div><${tag} class="inside" ${more}><span class="label"></span><b class="big"></b><span class="sub"></span></${tag}></div>
    </div>`;

  // Lembaran lama dipertahankan elemennya, jadi yang masuk, keluar, dan bergeser bisa dianimasikan.
  // hold = jumlah lembar yang tempatnya disisakan, supaya isian di bawahnya tidak bergeser saat angka diketik.
  function setNotes(el, amount, hold = 0) {
    const c = C.cur(), box = $('.notes', el), list = prefs.hide ? [] : C.notes(Math.max(0, amount), hold || MAX).map(v => `${c.code}-${v}`), seen = {}, first = !box.dataset.ready;
    const keys = list.map(v => `${v}-${seen[v] = (seen[v] || 0) + 1}`), old = new Map([...box.querySelectorAll('.note:not(.gone)')].map(n => [n.dataset.key, n]));
    plates(c);
    box.style.height = `calc(var(--step) * ${Math.max(hold - 1, list.length - 1, 0)} + ${list.length || hold ? 'var(--peek)' : '20px'} + 4px)`;
    box.classList.toggle('blank', !!hold && !list.length);
    for (const [key, n] of old) if (!keys.includes(key)) { n.classList.add('gone'); setTimeout(() => n.remove(), 420); }
    keys.forEach((key, i) => {
      let n = old.get(key);
      const y = `var(--step) * ${i + 1 - list.length} - var(--peek)`, to = `translate(${PUSH[i]}px, calc(${y})) rotate(${TILT[i]}deg)`;
      if (!n) {
        n = document.createElement('div');
        n.className = 'note'; n.dataset.key = key;
        n.innerHTML = `<svg viewBox="0 0 ${W} ${H}"><use href="#note-${list[i]}"/></svg>`;
        n.style.transform = first ? `translate(${PUSH[i]}px, 0)` : `translate(${PUSH[i]}px, calc(${y} - 44px))`; // pertama kali: keluar dari saku. Setelah itu: masuk dari atas
        n.style.opacity = first ? 1 : 0;
        n.style.transitionDelay = `${first ? (list.length - 1 - i) * 45 : 0}ms`;
        box.append(n);
        n.getBoundingClientRect();
      }
      n.style.zIndex = i;
      n.style.transform = to; n.style.opacity = 1;
    });
    box.dataset.ready = 1;
  }

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  // Angka bergerak dari nilai lama ke nilai baru, supaya terlihat ke mana uangnya pergi.
  function tween(el, to) {
    const { code, step } = C.cur(), from = +el.dataset.n || 0, start = performance.now(), same = el.dataset.code !== code || from === to || prefs.hide || still.matches;
    el.dataset.n = to; el.dataset.code = code;
    cancelAnimationFrame(el.frame);
    if (same) { el.textContent = cash(to); return; }
    const move = t => {
      const k = Math.min(1, (t - start) / 420), v = k === 1 ? to : Math.round((from + (to - from) * (1 - (1 - k) ** 3)) / step) * step;
      el.textContent = cash(v);
      if (k < 1) el.frame = requestAnimationFrame(move);
    };
    el.frame = requestAnimationFrame(move);
  }

  function set(el, { label, big, sub, late, notes: amount, hold }) {
    $('.wallet', el).classList.toggle('late', !!late);
    $('.label', el).textContent = label;
    $('.sub', el).textContent = sub;
    $('.big', el).style.setProperty('--len', cash(big).length);
    tween($('.big', el), big);
    setNotes(el, amount, hold);
  }

  MT.wallet = { html, set };
})();
