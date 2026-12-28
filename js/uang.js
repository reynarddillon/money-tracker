// Mata uang: daftar, cara menulis jumlah, cara membaca ketikan, dan uang kertasnya.
// Semua jumlah di aplikasi ini bilangan bulat dalam satuan terkecil: rupiah untuk IDR, sen untuk USD.
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./bahasa.js') : root.MT.tr);
  if (node) module.exports = api; else root.MT.money = api;
})(typeof self !== 'undefined' ? self : globalThis, function (tr) {
  'use strict';

  // Tinta lembaran. Semuanya cukup gelap untuk tulisan putih.
  const INK = {
    red: '#b23648', orange: '#ad531a', ochre: '#8a6810', olive: '#6b7a20', green: '#24804f', teal: '#17787a',
    cyan: '#1f7898', blue: '#2a66a5', purple: '#6f519f', pink: '#a93d78', brown: '#765643', grey: '#656d75',
  };

  // kode, nama, negara (untuk pencarian), tulisan (# = angkanya), angka desimal, pemisah ribuan lalu desimal,
  // kelipatan jatah harian, kurs kira-kira per 1 dolar AS, uang kertas dari yang terbesar, tombol tambah cepat.
  // Warna uang kertas mengikuti seri yang beredar. Kurs hanya isian awal: 23 Des 2026 (VND, TWD, SAR, AED: 28 Des).
  const RATE_DATE = '2026-12-23';
  const LIST = [
    ['IDR', 'Indonesian rupiah', 'Indonesia', 'Rp#', 0, '.,', 500, 18420, '100000 red, 50000 blue, 20000 green, 10000 purple, 5000 orange, 2000 grey, 1000 olive', [10000, 20000, 50000, 100000]],
    ['USD', 'US dollar', 'United States America', '$#', 2, ',.', .5, 1, '100 teal, 50 pink, 20 green, 10 orange, 5 purple, 1 grey'],
    ['EUR', 'Euro', 'Europe Eropa', '€#', 2, ',.', .5, .9365, '200 ochre, 100 green, 50 orange, 20 blue, 10 red, 5 grey'],
    ['GBP', 'British pound', 'United Kingdom England Britain', '£#', 2, ',.', .5, .7837, '50 red, 20 purple, 10 orange, 5 teal'],
    ['SGD', 'Singapore dollar', 'Singapore', 'S$#', 2, ',.', .5, 1.301, '100 orange, 50 blue, 10 red, 5 green, 2 purple'],
    ['MYR', 'Malaysian ringgit', 'Malaysia', 'RM#', 2, ',.', .5, 4.17, '100 purple, 50 teal, 20 orange, 10 red, 5 green, 1 blue'],
    ['THB', 'Thai baht', 'Thailand', '฿#', 2, ',.', 5, 34.04, '1000 brown, 500 purple, 100 red, 50 blue, 20 green'],
    ['PHP', 'Philippine peso', 'Philippines', '₱#', 2, ',.', 5, 64.23, '1000 blue, 500 ochre, 200 green, 100 purple, 50 red, 20 orange'],
    ['VND', 'Vietnamese dong', 'Vietnam', '# ₫', 0, '.,', 1000, 25920, '500000 cyan, 200000 red, 100000 green, 50000 pink, 20000 blue, 10000 ochre'],
    ['INR', 'Indian rupee', 'India', '₹#', 2, ',.', 5, 92.85, '500 grey, 200 orange, 100 purple, 50 cyan, 20 olive, 10 brown'],
    ['JPY', 'Japanese yen', 'Japan', '¥#', 0, ',.', 50, 161.8, '10000 brown, 5000 purple, 1000 blue', [100, 500, 1000, 5000]],
    ['KRW', 'South Korean won', 'Korea', '₩#', 0, ',.', 500, 1338, '50000 ochre, 10000 green, 5000 orange, 1000 blue'],
    ['CNY', 'Chinese yuan', 'China Cina renminbi', '¥#', 2, ',.', 1, 6.702, '100 red, 50 green, 20 brown, 10 blue, 5 purple, 1 olive'],
    ['HKD', 'Hong Kong dollar', 'Hong Kong', 'HK$#', 2, ',.', 1, 7.837, '1000 ochre, 500 brown, 100 red, 50 green, 20 blue, 10 purple'],
    ['TWD', 'New Taiwan dollar', 'Taiwan', 'NT$#', 0, ',.', 5, 33.05, '2000 purple, 1000 blue, 500 brown, 200 green, 100 red'],
    ['AUD', 'Australian dollar', 'Australia', 'A$#', 2, ',.', .5, 1.539, '100 green, 50 ochre, 20 red, 10 blue, 5 purple'],
    ['NZD', 'New Zealand dollar', 'New Zealand', 'NZ$#', 2, ',.', .5, 1.861, '100 red, 50 purple, 20 green, 10 blue, 5 orange'],
    ['CAD', 'Canadian dollar', 'Canada', 'C$#', 2, ',.', .5, 1.438, '100 brown, 50 red, 20 green, 10 purple, 5 blue'],
    ['CHF', 'Swiss franc', 'Switzerland', 'CHF #', 2, '’.', .5, .8661, '200 brown, 100 blue, 50 green, 20 red, 10 ochre'],
    ['SAR', 'Saudi riyal', 'Saudi Arabia', 'SAR #', 2, ',.', 1, 3.75, '500 blue, 100 red, 50 green, 20 olive, 10 brown, 5 purple'],
    ['AED', 'UAE dirham', 'United Arab Emirates Dubai', 'AED #', 2, ',.', 1, 3.6725, '1000 teal, 500 blue, 200 ochre, 100 red, 50 purple, 20 cyan, 10 green, 5 brown'],
    ['TRY', 'Turkish lira', 'Turkey', '₺#', 2, '.,', 5, 51.49, '200 pink, 100 blue, 50 orange, 20 green, 10 red, 5 purple', [20, 50, 100, 200]],
    ['BRL', 'Brazilian real', 'Brazil', 'R$ #', 2, '.,', 1, 5.654, '200 grey, 100 cyan, 50 brown, 20 ochre, 10 red, 5 purple, 2 blue'],
    ['MXN', 'Mexican peso', 'Mexico', 'MX$#', 2, ',.', 5, 20.03, '1000 grey, 500 blue, 200 green, 100 red, 50 pink, 20 cyan'],
    ['ZAR', 'South African rand', 'South Africa', 'R#', 2, ' .', 5, 17.79, '200 orange, 100 blue, 50 red, 20 brown, 10 green'],
    ['PLN', 'Polish zloty', 'Poland', '# zł', 2, ' ,', 1, 4.15, '500 cyan, 200 ochre, 100 green, 50 blue, 20 pink, 10 brown'],
    ['CZK', 'Czech koruna', 'Czechia', '# Kč', 2, ' ,', 5, 22.92, '5000 grey, 2000 green, 1000 purple, 500 brown, 200 orange, 100 teal'],
    ['SEK', 'Swedish krona', 'Sweden', '# kr', 2, ' ,', 5, 10.51, '1000 brown, 500 red, 200 green, 100 blue, 50 orange, 20 purple'],
    ['NOK', 'Norwegian krone', 'Norway', '# kr', 2, ' ,', 5, 9.954, '1000 purple, 500 ochre, 200 blue, 100 red, 50 green'],
    ['DKK', 'Danish krone', 'Denmark', '# kr.', 2, '.,', 1, 7.001, '500 blue, 200 green, 100 orange, 50 purple'],
  ].map(([code, name, land, mark, dec, sep, step, rate, notes, add]) => {
    const unit = 10 ** dec, [pre, post] = mark.replace(' ', '\u00a0').split('#');
    const paper = notes.split(', ').map(x => { const [v, ink] = x.split(' '); return { v: v * unit, ink: INK[ink] }; });
    return {
      code, get name() { return tr(name); }, land: `${name} ${land} ${tr.ID[name]}`, pre, post, // land = kata pencarian, dua bahasa sekaligus
      dec, unit, group: sep[0] === ' ' ? '\u00a0' : sep[0], point: sep[1], step: step * unit, rate, notes: paper,
      // Tombol tambah cepat: empat lembar terkecil, kecuali yang jarang dipakai belanja. Uang logam (tidak ada lembarannya) abu-abu.
      add: (add ? add.map(v => v * unit) : paper.slice(-4).map(n => n.v).reverse()).map(v => paper.find(n => n.v === v) || { v, ink: INK.grey }),
      coarse: paper[paper.length - 1].v >= 1000 * unit, // angka kecil tidak pernah berarti harga
    };
  });

  const find = code => LIST.find(c => c.code === code) || null;
  let now = LIST[0];
  const cur = () => now, use = code => (now = find(code) || now);

  // Mata uang awal ditebak dari zona waktu perangkat, tanpa meminta lokasi.
  const ZONES = {
    IDR: 'Jakarta Pontianak Makassar Jayapura', SGD: 'Singapore', MYR: 'Kuala_Lumpur Kuching', THB: 'Bangkok', PHP: 'Manila', VND: 'Ho_Chi_Minh Saigon', INR: 'Kolkata Calcutta',
    JPY: 'Tokyo', KRW: 'Seoul', CNY: 'Shanghai Urumqi', HKD: 'Hong_Kong', TWD: 'Taipei', NZD: 'Auckland Chatham', CAD: 'Toronto Vancouver Edmonton Winnipeg Halifax Regina St_Johns Montreal',
    CHF: 'Zurich', GBP: 'London Belfast', SAR: 'Riyadh', AED: 'Dubai', TRY: 'Istanbul', BRL: 'Sao_Paulo Bahia Fortaleza Recife Manaus', MXN: 'Mexico_City Monterrey Tijuana Cancun Merida', ZAR: 'Johannesburg',
    PLN: 'Warsaw', CZK: 'Prague', SEK: 'Stockholm', NOK: 'Oslo', DKK: 'Copenhagen',
    EUR: 'Berlin Paris Madrid Rome Amsterdam Brussels Vienna Dublin Lisbon Helsinki Athens Luxembourg Malta Bratislava Ljubljana Zagreb Tallinn Riga Vilnius Nicosia Sofia Monaco Canary',
  };
  function guessCode(zone) {
    const z = String(zone ?? ''), city = z.split('/').pop();
    return z.startsWith('Australia/') ? 'AUD' : Object.keys(ZONES).find(k => ZONES[k].split(' ').includes(city)) || 'USD';
  }

  /* ---------- menulis ---------- */

  const grouped = (s, c) => s.replace(c.code === 'INR' ? /\B(?=(?:\d\d)*\d{3}$)/g : /\B(?=(?:\d{3})+$)/g, c.group); // India: 12,34,567
  function num(n, c = now) {
    const r = Math.round(n) || 0, s = String(Math.abs(r)).padStart(c.dec + 1, '0'), cut = s.length - c.dec;
    return (r < 0 ? '−' : '') + grouped(s.slice(0, cut), c) + (c.dec ? c.point + s.slice(cut) : '');
  }
  const wrap = (text, c = now) => { const minus = text.startsWith('−'); return (minus ? '−' : '') + c.pre + (minus ? text.slice(1) : text) + c.post; };
  const cash = (n, c = now) => wrap(num(n, c), c);
  // Untuk kotak isian: nol dikosongkan, dan angka bulat tidak diberi ',00'.
  const plain = (n, c = now) => !n ? '' : n % c.unit ? num(n, c) : num(n / c.unit, { ...c, dec: 0 });

  function short(n, c = now) {
    const v = Math.abs(Math.round(n)) / c.unit, sign = n < 0 ? '−' : '';
    if (v < 1000) return sign + (Number.isInteger(v) ? v : v.toFixed(c.dec).replace('.', c.point));
    const units = [[1e3, tr`k`], [1e6, tr`M`], [1e9, tr`B`], [1e12, tr`T`]];
    let i = units.length - 1;
    while (i && v < units[i][0]) i--;
    const round = x => x < 100 ? Math.round(x * 10) / 10 : Math.round(x);
    let x = round(v / units[i][0]);
    if (x >= 1000 && units[i + 1]) { i++; x = round(v / units[i][0]); }
    return sign + String(x).replace('.', c.point) + units[i][1];
  }

  // Rata-rata dibulatkan sedikit untuk mata uang tanpa sen, supaya enak dibaca.
  const tidy = (n, c = now) => { const k = c.dec ? 1 : Math.max(1, c.step / 5); return Math.round(n / k) * k; };
  // Selisih sekecil ini dianggap sama saja.
  const slight = (n, c = now) => Math.abs(n) < 2 * c.step;

  /* ---------- membaca ---------- */

  // Papan ketik berbahasa Arab, Persia, atau Jepang bisa mengirim angkanya sendiri. Panjang teksnya tetap, jadi kursornya tidak bergeser.
  const latin = s => String(s ?? '').replace(/[٠-٩۰-۹０-９]/g, d => d.charCodeAt(0) & 15).replace(/٫/g, '.').replace(/٬/g, ',');

  const UNIT = { k: 1e3, rb: 1e3, ribu: 1e3, m: 1e6, jt: 1e6, juta: 1e6, million: 1e6 };

  // Tanda ribuan dan desimal terbalik di tiap negara, jadi artinya dibaca dari bentuknya:
  // dua macam tanda = yang terakhir desimal; satu tanda yang diikuti tepat tiga angka = ribuan.
  function toNumber(raw) {
    const t = raw.replace(/[.,]+$/, ''), at = Math.max(t.lastIndexOf('.'), t.lastIndexOf(',')), head = t.slice(0, at), tail = t.slice(at + 1);
    const dec = at >= 0 && !head.includes(t[at]) && (/[.,]/.test(head) || tail.length !== 3 || /^0?$/.test(head));
    return parseFloat(dec ? `${head.replace(/[.,]/g, '')}.${tail}` : t.replace(/[.,]/g, '')) || 0;
  }
  const toAmount = (raw, unit, c) => Math.round(toNumber(raw) * (UNIT[unit] || 1) * c.unit);

  function parseMoney(text, c = now) {
    const t = latin(text).toLowerCase().replace(/(\d)[\s\u00a0\u202f’']+(?=\d)/g, '$1').replace(/([a-z])\./g, '$1'); // 'Rp.500' bukan nol koma lima
    const m = /([.,]?\d[\d.,]*)(?:\s*(ribu|rb|k|juta|jt|million|m)(?!\p{L}))?/u.exec(t); // 'k' di '9 kr' dan '9 Kč' bukan ribuan
    return m ? toAmount(m[1], m[2], c) : 0;
  }

  // Yang sedang diketik dirapikan tanpa mengubah maksudnya: '1234.5' jadi '1,234.5', belum dipaksa '1,234.50'.
  function typed(text, c = now) {
    const s = latin(text), at = c.dec ? s.indexOf(c.point) : -1, digits = x => x.replace(/\D/g, '');
    const whole = digits(at < 0 ? s : s.slice(0, at)).replace(/^0+(?=\d)/, '').slice(0, 12), cents = at < 0 ? '' : digits(s.slice(at)).slice(0, c.dec);
    return { a: (+whole || 0) * c.unit + (+cents.padEnd(c.dec, '0') || 0), text: whole || at >= 0 ? grouped(whole || '0', c) + (at < 0 ? '' : c.point + cents) : '' };
  }

  // Tanda yang cukup jelas untuk dibaca sebagai mata uang lain. 'kr' dan 'R' dipakai beberapa negara, jadi hanya kodenya yang dikenali.
  const SIGNS = { '€': 'EUR', '£': 'GBP', '¥': 'JPY', '₩': 'KRW', '฿': 'THB', '₱': 'PHP', '₫': 'VND', '₹': 'INR', '₺': 'TRY', $: 'USD', us$: 'USD', s$: 'SGD', a$: 'AUD', nz$: 'NZD', c$: 'CAD', hk$: 'HKD', nt$: 'TWD', mx$: 'MXN', r$: 'BRL', rm: 'MYR', rp: 'IDR', 'zł': 'PLN', 'kč': 'CZK' };
  const SIGN = [...Object.keys(SIGNS), ...LIST.map(c => c.code.toLowerCase())].sort((a, b) => b.length - a.length).map(x => x.replace('$', '\\$')).join('|');
  const ABROAD = `\\s(?:(${SIGN})\\.?\\s?(\\d[\\d.,’']*)(?:\\s?(ribu|rb|k|juta|jt|million|m))?|(\\d[\\d.,’']*)(?:\\s?(ribu|rb|k|juta|jt|million|m))?\\s?(${SIGN}))(?=\\s)`;
  // '5 usd' saat mata uangnya rupiah. null = tidak ada, atau tandanya milik mata uang yang sedang dipakai.
  function readAbroad(s, c) {
    const re = new RegExp(ABROAD, 'gi');
    for (let m; (m = re.exec(s));) {
      const mark = m[1] || m[6], code = SIGNS[mark.toLowerCase()] || mark.toUpperCase(), to = find(code);
      if (code === c.code || (mark === '$' && c.pre.includes('$')) || (mark === '¥' && c.code === 'CNY') || (code === 'TRY' && /[a-z]/.test(mark))) continue; // 'try 5' bukan lira
      const word = (m[3] || m[5] || '').toLowerCase(), a = toAmount((m[2] || m[4]).replace(/[’']/g, ''), word === 'm' && to.dec ? '' : word, to);
      if (a > 0) return { a, n: `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`.replace(/\s+/g, ' ').trim(), cur: code };
    }
    return null;
  }

  // 'coffee 4.50' -> jumlah 4,50 dan catatan 'coffee'. Angka yang mungkin cuma bagian catatan ('beli 2 buku') dibiarkan.
  function readQuick(text, c = now) {
    const s = ` ${latin(text).trim().replace(/\s+/g, ' ')} `, abroad = readAbroad(s, c);
    if (abroad) return abroad;
    const own = [c.code, c.pre.trim(), c.post.trim(), c.pre.includes('$') && '$'].filter(Boolean).map(x => x.replace(/[$.]/g, '\\$&')).join('|');
    const re = new RegExp(`\\s(?:(${own})\\.?\\s?)?(\\d[\\d.,’']*)(?:\\s?(ribu|rb|k|juta|jt|million|${own})|(m))?(?=\\s)`, 'gi');
    let best = null, m;
    while ((m = re.exec(s))) {
      const word = (m[3] || m[4] || '').toLowerCase(), unit = UNIT[word] && !(word === 'm' && c.dec) ? word : '', mark = m[1] || (word && !UNIT[word]);
      if (word === 'm' && !unit) continue; // '5m' = lima meter, kecuali di mata uang yang biasa jutaan
      const a = toAmount(m[2].replace(/[’']/g, ''), unit, c), last = m.index + m[0].length === s.length - 1;
      const sure = mark || unit || (c.dec ? /[.,]\d/ : /[.,]\d{3}/).test(m[2]) ? 2 : c.coarse ? +(a >= 100) : +last;
      if (sure && a > 0 && (!best || sure >= best.sure)) best = { a, sure, i: m.index, len: m[0].length };
    }
    if (!best) return { a: 0, n: s.trim() };
    return { a: best.a, n: `${s.slice(0, best.i)} ${s.slice(best.i + best.len)}`.replace(/\s+/g, ' ').trim() };
  }

  /* ---------- kurs ---------- */

  // Kurs terbaru dari internet (kurs.js): nilai 1 dolar AS dalam tiap mata uang. Selama belum ada, dipakai kurs bawaan di atas.
  // Angka yang jauh dari kurs bawaan pasti salah baca, jadi mata uang itu tetap memakai bawaannya.
  let live = null;
  function feed(table, at, from) {
    if (!table) { live = null; return false; }
    const good = {};
    for (const c of LIST) { const x = +table[c.code]; if (x > 0 && Math.abs(Math.log(x / c.rate)) < Math.log(5)) good[c.code] = x; }
    if (Object.keys(good).length < 20 || !good.USD) return false;
    live = { good, at, from };
    return true;
  }
  const fed = () => live && { at: live.at, from: live.from };
  const perDollar = code => (live && live.good[code]) || find(code).rate;

  // Berapa `to` untuk 1 `from`, dari kurs terbaru yang ada.
  const rough = (from, to) => perDollar(to) / perDollar(from);
  // Jumlah dalam satuan terkecil, dari satu mata uang ke mata uang lain.
  const exchange = (n, from, to) => from === to ? n : Math.round(n / find(from).unit * rough(from, to) * find(to).unit);
  // Kurs ditulis dari arah yang angkanya di atas 1, dengan 4 sampai 5 angka penting: '18.420' atau '1.3013'.
  function rateText(x, c) {
    const places = Math.max(0, 4 - Math.floor(Math.log10(x))), [whole, cents = ''] = x.toFixed(Math.min(places, 6)).split('.'), tail = cents.replace(/0+$/, '');
    return grouped(whole, c) + (tail ? c.point + tail : '');
  }
  // '1.069' bisa berarti seribu enam puluh sembilan atau satu koma nol enam. Yang lebih dekat ke kurs kira-kira yang dipakai.
  function readRate(text, near) {
    const t = latin(text).replace(/[^\d.,]/g, '').replace(/[.,]+$/, ''), at = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
    const dec = parseFloat(at < 0 ? t : `${t.slice(0, at).replace(/[.,]/g, '')}.${t.slice(at + 1)}`) || 0, int = parseFloat(t.replace(/[.,]/g, '')) || 0;
    const far = x => x > 0 ? Math.abs(Math.log(x / near)) : Infinity;
    return far(dec) <= far(int) ? dec : int;
  }

  /* ---------- uang kertas ---------- */

  function notes(n, max = 8, c = now) {
    const out = [];
    for (const { v } of c.notes) while (n >= v && out.length < max) { out.push(v); n -= v; }
    return out;
  }

  return { tr, LIST, RATE_DATE, find, cur, use, guessCode, num, wrap, cash, plain, short, tidy, slight, latin, parseMoney, typed, readQuick, feed, fed, rough, exchange, rateText, readRate, notes };
});
