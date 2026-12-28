// Tiap teks di kode harus punya padanan Indonesianya, dan tidak ada padanan yang menganggur.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../js/inti.js');
const { tr } = C;

const JS = path.join(__dirname, '../js'), read = f => fs.readFileSync(path.join(JS, f), 'utf8'), eq = assert.deepEqual;
const files = fs.readdirSync(JS).filter(f => f.endsWith('.js') && f !== 'bahasa.js' && f !== 'capacitor.js');

// Ujung satu teks `…` yang isiannya bisa berisi teks lain. Hasilnya kunci kamusnya: tr`Spent ${a} of ${b}` jadi 'Spent {0} of {1}'.
function template(s, i) {
  let key = '', n = 0;
  for (i++; s[i] !== '`'; i++) {
    if (s[i] === '\\') key += s[++i];
    else if (s[i] === '$' && s[i + 1] === '{') { i = code(s, i + 2); key += `{${n++}}`; }
    else key += s[i];
  }
  return { key, end: i };
}
// Ujung satu isian ${…}: kurung kurawal penutup yang sepadan.
function code(s, i) {
  for (let deep = 0; ; i++) {
    if (s[i] === '`') i = template(s, i).end;
    else if (s[i] === "'" || s[i] === '"') { const q = s[i]; for (i++; s[i] !== q; i++) if (s[i] === '\\') i++; }
    else if (s[i] === '{') deep++;
    else if (s[i] === '}' && !deep--) return i;
  }
}

const used = new Map();
for (const f of files) {
  const s = read(f), add = (key, at) => used.set(key, `${f}:${s.slice(0, at).split('\n').length}`);
  for (const m of s.matchAll(/(?<![\w$])tr`/g)) add(template(s, m.index + 2).key, m.index);
  for (const m of s.matchAll(/(?<![\w$])tr\('((?:[^'\\]|\\.)*)'/g)) add(m[1].replace(/\\(.)/g, '$1'), m.index);
  for (const m of s.matchAll(/(?<![\w$.])count\([^;`]*?, '([^']+)'\)/g)) add(m[1], m.index); // count(3, 'transaction')
}
// Yang kuncinya datang dari variabel
tr.use('en');
for (const w of ['week', 'month', 'year', 'day', 'Personal', 'This device']) used.set(w, 'pilihan');
for (let i = 0; i < 12; i++) used.set(C.monthName(i), 'bulan');
for (let i = 0; i < 7; i++) used.set(C.dayName(i), 'hari');
for (const c of C.LIST) used.set(c.name, 'mata uang');
for (const [name] of Object.values(C.KINDS)) used.set(name, 'jenis dompet');
for (const m of read('tema.js').matchAll(/\['\w+', '([^']+)'\]/g)) used.set(m[1], 'tema');
for (const m of read('contoh.js').matchAll(/^\s*\['\w+', \[([^\]]+)\]/gm)) for (const [, n] of m[1].matchAll(/'([^']+)'/g)) used.set(n, 'data contoh');

test('semua teks di kode punya padanan, dan tidak ada yang menganggur', () => {
  assert.ok(used.size > 700, `cuma ${used.size} yang terbaca`);
  eq([...used].filter(([k]) => !(k in tr.ID)).map(([k, at]) => `${at} ${k}`), []);
  eq(Object.keys(tr.ID).filter(k => !used.has(k)), []);
});

test('isian di tiap padanan lengkap, dan tidak ada kunci yang tertulis dua kali', () => {
  const holes = s => (s.match(/\{\d\}/g) || []).sort().join();
  eq(Object.entries(tr.ID).filter(([k, v]) => holes(k) !== holes(v)), []);
  const src = read('bahasa.js'), body = src.slice(src.indexOf('const ID = {') + 12, src.indexOf('\n  };')).replace(/^\s*\/\/.*$/gm, ''), seen = new Set(), twice = [];
  const pair = /\s*(?:'((?:[^'\\]|\\.)*)'|([A-Za-z]\w*)): '(?:[^'\\]|\\.)*',/y;
  let at = 0;
  for (let m; (m = pair.exec(body)); at = pair.lastIndex) { const k = m[1] ?? m[2]; if (seen.has(k)) twice.push(k); seen.add(k); }
  assert.equal(body.slice(at).trim(), ''); // kamusnya terbaca sampai habis
  eq([twice, seen.size], [[], Object.keys(tr.ID).length]);
});

test('isian, kata bertanda, dan teks yang belum punya padanan', t => {
  t.after(() => tr.use('en'));
  eq([tr`Spent ${1} of ${2}`, tr('Add|nav'), tr`Tidak ada di kamus ${7}`, tr('Skipped: {0}.', '$& {0}')], ['Spent 1 of 2', 'Add', 'Tidak ada di kamus 7', 'Skipped: $& {0}.']);
  tr.use('id');
  eq([tr`Spent ${1} of ${2}`, tr('Add|nav'), tr`Tidak ada di kamus ${7}`, tr('Skipped: {0}.', '$& {0}')], ['Keluar 1 dari 2', 'Catat', 'Tidak ada di kamus 7', 'Dilewati: $& {0}.']);
  tr.use('xx');
  eq(tr`Home`, 'Home');
});

test('tanggal, bentuk pendek, dan jenis transaksi ikut bahasanya', t => {
  t.after(() => { tr.use('en'); C.use('IDR'); });
  C.use('IDR'); tr.use('id');
  eq([C.shortDate('2026-08-17'), C.dayLabel('2026-12-27', '2026-12-28'), C.dayLabel('2026-12-20', '2026-12-28'), C.periodLabel(C.period('month', '2026-05-10', 1)), C.short(1500000), C.short(250000)], ['17 Agu', 'Kemarin', 'Minggu, 20 Des', 'Mei 2026', '1,5jt', '250rb']);
  eq(C.title({ t: 'move', a: 1, w: 'a', w2: 'b', n: '' }, { wallets: [{ id: 'a', name: 'BCA' }, { id: 'b', name: 'GoPay' }], cats: [], goals: [], debts: [] }, 'a'), 'Pindah ke GoPay');
});
