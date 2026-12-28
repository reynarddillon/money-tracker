const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/uang.js');

const eq = assert.deepEqual;
const c = code => M.find(code);
const flat = s => s.replace(/\u00a0/g, ' '); // spasi tak putus ditulis biasa supaya tesnya terbaca

test('daftar mata uang lengkap dan masuk akal', () => {
  eq(M.LIST.length, 30);
  eq(new Set(M.LIST.map(x => x.code)).size, 30);
  const lum = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  for (const x of M.LIST) {
    assert.ok(x.rate > 0 && x.step > 0 && Number.isInteger(x.step), x.code);
    assert.ok(x.notes.length >= 3 && x.notes.every((n, i, all) => Number.isInteger(n.v) && (!i || n.v < all[i - 1].v)), x.code);
    eq(x.add.length, 4, x.code);
    assert.ok(x.add.every((n, i, all) => !i || n.v > all[i - 1].v), x.code);
    for (const n of [...x.notes, ...x.add]) assert.ok(1.05 / (lum(n.ink) + .05) >= 4.5, `${x.code} ${n.v} ${n.ink}`);
  }
});

test('jumlah ditulis dengan cara negaranya', () => {
  const want = {
    IDR: 'Rp1.234.567', USD: '$1,234.56', EUR: '€1,234.56', GBP: '£1,234.56', SGD: 'S$1,234.56', MYR: 'RM1,234.56', VND: '1.234.567 ₫', INR: '₹1,234.56', JPY: '¥1,234,567',
    KRW: '₩1,234,567', TWD: 'NT$1,234,567', CHF: 'CHF 1’234.56', SAR: 'SAR 1,234.56', TRY: '₺1.234,56', BRL: 'R$ 1.234,56', ZAR: 'R1 234.56', PLN: '1 234,56 zł', CZK: '1 234,56 Kč', DKK: '1.234,56 kr.',
  };
  for (const [code, text] of Object.entries(want)) eq(flat(M.cash(c(code).dec ? 123456 : 1234567, c(code))), text);
  eq(M.cash(123456789, c('INR')), '₹12,34,567.89');
  eq([M.cash(-450, c('USD')), M.cash(5, c('USD')), M.cash(0, c('USD')), flat(M.cash(-450, c('SEK')))], ['−$4.50', '$0.05', '$0.00', '−4,50 kr']);
  eq([0, 450, 400, 123400, 25000].map(n => M.plain(n, c('USD'))), ['', '4.50', '4', '1,234', '250']);
  eq(M.plain(25000, c('IDR')), '25.000');
});

test('bentuk pendek untuk tombol dan sumbu grafik', () => {
  eq([999, 25000, 18500, 1000000, 1500000, 999960, 2500000000].map(n => M.short(n)), ['999', '25k', '18,5k', '1M', '1,5M', '1M', '2,5B']);
  eq([450, 1200, 99999, 125000, 100000000].map(n => M.short(n, c('USD'))), ['4.50', '12', '999.99', '1.3k', '1M']);
  eq(M.short(-250000, c('EUR')), '−2.5k');
});

test('baca jumlah yang diketik, apa pun tanda ribuannya', () => {
  const idr = {
    '25000': 25000, '25.000': 25000, 'Rp 25.000': 25000, 'Rp.500': 500, 'Rp. 5.000': 5000, '25.000,00': 25000, '1.250.000': 1250000, '1,250,000': 1250000,
    '25rb': 25000, '25 ribu': 25000, '25k': 25000, '12,5rb': 12500, '1,5jt': 1500000, '1.5jt': 1500000, '1.5m': 1500000, '2 juta': 2000000, '1.500rb': 1500000, '': 0, 'abc': 0,
  };
  for (const [text, want] of Object.entries(idr)) eq(M.parseMoney(text), want, text);
  const usd = { '4.5': 450, '4,50': 450, '$4.50': 450, '1,234': 123400, '1.234': 123400, '1,234.56': 123456, '1.234,56': 123456, '.75': 75, '0.750': 75, '1.5k': 150000, '12': 1200, '1 234,50': 123450, "1'234.50": 123450, '2m': 200000000 };
  for (const [text, want] of Object.entries(usd)) eq(M.parseMoney(text, c('USD')), want, text);
  for (const x of M.LIST) for (const n of [1, 99, 100, 12345, 987654321]) {
    eq(M.parseMoney(M.cash(n, x), x), n, `${x.code} ${M.cash(n, x)}`);
    eq(M.parseMoney(M.plain(n, x), x), n, `${x.code} ${M.plain(n, x)}`);
  }
});

test('angka Arab, Persia, dan lebar penuh dibaca seperti angka biasa', () => {
  M.use('IDR');
  eq([M.parseMoney('١٥٠٬٠٠٠'), M.typed('۱۸۰۰۰').a, M.typed('１２３').text, M.readQuick('قهوة ١٨٠٠٠').a], [150000, 18000, '123', 18000]);
  M.use('USD');
  eq(M.parseMoney('٤٫٥'), 450);
  M.use('IDR');
});

test('ketikan dirapikan sambil jalan, sen tidak dipaksakan', () => {
  const t = (s, code) => { const r = M.typed(s, c(code)); return [flat(r.text), r.a]; };
  eq(t('1234567', 'IDR'), ['1.234.567', 1234567]);
  eq(t('0012', 'IDR'), ['12', 12]);
  eq(t('', 'IDR'), ['', 0]);
  eq(t('0', 'IDR'), ['0', 0]);
  eq([t('1234', 'USD'), t('1234.', 'USD'), t('1,234.5', 'USD'), t('1,234.567', 'USD'), t('.5', 'USD'), t('0.05', 'USD')], [['1,234', 123400], ['1,234.', 123400], ['1,234.5', 123450], ['1,234.56', 123456], ['0.5', 50], ['0.05', 5]]);
  eq([t('1234,5', 'PLN'), t('123456', 'INR')], [['1 234,5', 123450], ['1,23,456', 12345600]]);
  eq(t('9999999999999999', 'USD'), ['999,999,999,999', 99999999999900]);
});

test('baca catatan cepat: nama dan jumlah sekaligus', () => {
  const q = (s, code) => { const r = M.readQuick(s, c(code)); return [r.a, r.n]; };
  const idr = {
    'kopi 18rb': [18000, 'kopi'], 'makan siang 25.000': [25000, 'makan siang'], '2 es teh 10rb': [10000, '2 es teh'], 'parkir 2000': [2000, 'parkir'], '15rb': [15000, ''],
    'kiriman 1,5 juta dari rumah': [1500000, 'kiriman dari rumah'], 'beli 2 buku': [0, 'beli 2 buku'], 'kopi': [0, 'kopi'], 'coffee 18k': [18000, 'coffee'], 'rent 1.5m': [1500000, 'rent'], 'kabel 5 m': [0, 'kabel 5 m'],
  };
  for (const [text, want] of Object.entries(idr)) eq(q(text, 'IDR'), want, text);
  const usd = {
    'coffee 4.50': [450, 'coffee'], 'coffee 4,50': [450, 'coffee'], 'lunch 12': [1200, 'lunch'], '2 coffees': [0, '2 coffees'], 'bus $3 home': [300, 'bus home'], 'rent 1.2k': [120000, 'rent'], '2 tickets 30': [3000, '2 tickets'],
    'laptop 1,250': [125000, 'laptop'], 'cable 5m': [0, 'cable 5m'], 'usd 7 snacks': [700, 'snacks'], '4.5': [450, ''],
  };
  for (const [text, want] of Object.entries(usd)) eq(q(text, 'USD'), want, text);
  eq([q('kawa 9 zł', 'PLN'), q('bak kut teh S$8', 'SGD'), q('kopi $2', 'SGD'), q('ramen 980', 'JPY'), q('tea 60', 'TWD')], [[900, 'kawa'], [800, 'bak kut teh'], [200, 'kopi'], [980, 'ramen'], [60, 'tea']]);
});

test('kurs ditulis dan dibaca kembali tanpa salah arti', () => {
  eq([M.rateText(18420, c('IDR')), M.rateText(1.30125, c('SGD')), M.rateText(33.05, c('TWD')), M.rateText(161.8, c('JPY')), M.rateText(4.15, c('PLN'))], ['18.420', '1.3013', '33.05', '161.8', '4,15']);
  eq([M.readRate('18.420', 18000), M.readRate('18,420', 18000), M.readRate('18420', 18000), M.readRate('18.420,5', 18000), M.readRate('1.069', 1.07), M.readRate('1,069', 1.07), M.readRate('', 5)], [18420, 18420, 18420, 18420.5, 1.069, 1.069, 0]);
  for (const a of M.LIST) for (const b of M.LIST) {
    const x = M.rough(a.code, b.code);
    if (a !== b && x >= 1) assert.ok(Math.abs(M.readRate(M.rateText(x, b), x) / x - 1) < 1e-3, `${a.code} ${b.code} ${x} ${M.rateText(x, b)}`);
  }
});

test('pecah jumlah jadi lembaran uang', () => {
  eq(M.notes(85000), [50000, 20000, 10000, 5000]);
  eq(M.notes(73500), [50000, 20000, 2000, 1000]);
  eq([M.notes(0), M.notes(999), M.notes(-5000)], [[], [], []]);
  eq(M.notes(1250000, 6), [100000, 100000, 100000, 100000, 100000, 100000]);
  eq(M.notes(8750, 8, c('USD')), [5000, 2000, 1000, 500, 100, 100]);
});

test('mata uang awal ditebak dari zona waktu', () => {
  eq(['Asia/Jakarta', 'Asia/Makassar', 'Asia/Singapore', 'Australia/Perth', 'Europe/Berlin', 'America/New_York', 'America/Argentina/Ushuaia', undefined].map(M.guessCode), ['IDR', 'IDR', 'SGD', 'AUD', 'EUR', 'USD', 'USD', 'USD']);
  for (const x of M.LIST) if (x.code !== 'USD') assert.ok(['Asia/Jakarta', 'Asia/Singapore', 'Asia/Kuching', 'Asia/Bangkok', 'Asia/Manila', 'Asia/Saigon', 'Asia/Kolkata', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Shanghai', 'Asia/Hong_Kong', 'Asia/Taipei', 'Australia/Sydney', 'Pacific/Auckland', 'America/Toronto', 'Europe/Zurich', 'Europe/London', 'Asia/Riyadh', 'Asia/Dubai', 'Europe/Istanbul', 'America/Sao_Paulo', 'America/Mexico_City', 'Africa/Johannesburg', 'Europe/Warsaw', 'Europe/Prague', 'Europe/Stockholm', 'Europe/Oslo', 'Europe/Copenhagen', 'Europe/Paris'].some(z => M.guessCode(z) === x.code), x.code);
});

test('mata uang yang dipakai bisa diganti, kode yang tidak dikenal diabaikan', () => {
  eq(M.cur().code, 'IDR');
  M.use('USD');
  eq([M.cash(450), M.parseMoney('4.5')], ['$4.50', 450]);
  M.use('XXX');
  eq(M.cur().code, 'USD');
  M.use('IDR');
});

test('kurs dari internet menggantikan kurs bawaan, angka yang ngawur dilewati', () => {
  const table = Object.fromEntries(M.LIST.map(x => [x.code, x.rate * 1.02]));
  eq(M.fed(), null);
  assert.ok(M.feed({ ...table, USD: 1, IDR: 18453.4, JPY: 1e9, THB: 'x' }, 1000, 'contoh'));
  eq(M.fed(), { at: 1000, from: 'contoh' });
  eq(M.rough('USD', 'IDR'), 18453.4);
  eq(M.rough('USD', 'JPY'), c('JPY').rate); // ribuan kali lipat dari wajarnya, jadi tidak dipercaya
  eq(M.rough('USD', 'THB'), c('THB').rate);
  eq([M.exchange(1000, 'USD', 'IDR'), M.exchange(18453400, 'IDR', 'USD'), M.exchange(-260, 'USD', 'IDR')], [184534, 100000, -47979]);
  eq(M.exchange(777, 'EUR', 'EUR'), 777);
  eq(M.feed({ USD: 1, IDR: 18453 }, 2000, 'separuh'), false); // daftarnya terlalu pendek, pasti bukan jawaban yang benar
  eq(M.fed().from, 'contoh');
  M.feed(null);
  eq([M.fed(), M.rough('USD', 'IDR')], [null, c('IDR').rate]);
});

test('catatan cepat dalam mata uang lain', () => {
  const idr = c('IDR'), usd = c('USD');
  const q = (text, cur) => { const r = M.readQuick(text, cur); return [r.a, r.n, r.cur || null]; };
  eq(q('coffee 5 usd', idr), [500, 'coffee', 'USD']);
  eq(q('pad thai 120 THB', idr), [12000, 'pad thai', 'THB']);
  eq(q('¥980 ramen', idr), [980, 'ramen', 'JPY']);
  eq(q('museum €14.50', idr), [1450, 'museum', 'EUR']);
  eq(q('hotel 1.2jt vnd', idr), [1200000, 'hotel', 'VND']);
  eq(q('S$ 4.80 kopi', idr), [480, 'kopi', 'SGD']);
  eq(q('RM12 nasi lemak', usd), [1200, 'nasi lemak', 'MYR']);
  eq(q('Rp25.000 bakso', usd), [25000, 'bakso', 'IDR']);
  eq(q('lunch $12', idr), [1200, 'lunch', 'USD']);
  // Mata uang sendiri dan kata biasa tidak berubah
  eq(q('kopi 18rb', idr), [18000, 'kopi', null]);
  eq(q('kopi Rp18.000', idr), [18000, 'kopi', null]);
  eq(q('lunch $12', usd), [1200, 'lunch', null]);
  eq(q('kaki lima $12', c('SGD')), [1200, 'kaki lima', null]); // '$' di Singapura = dolar mereka sendiri
  eq(q('try 5 burgers 40', usd), [4000, 'try 5 burgers', null]);
  eq(q('¥980 ramen', c('CNY')), [98000, 'ramen', null]);
});
