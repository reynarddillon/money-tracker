const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const C = require('../js/inti.js');
const S = require('../js/simpan.js');
const B = require('../js/berkas.js');

const eq = assert.deepEqual;
let n = 0;
const tx = (d, t, a, c, note = '', w = 'tunai', w2 = null) => ({ id: 't' + (++n), d, t, a, c, n: note, w, w2, at: n, up: 1 });
const cfg = { ...C.defaults(), ready: true };
cfg.wallets = cfg.wallets.map(w => w.id === 'tunai' ? { ...w, open: 100000 } : w);
const txs = [
  tx('2026-11-20', 'out', 20000, 'makan', 'soto'),
  tx('2026-12-01', 'in', 2000000, 'saku', 'from home', 'bank'),
  tx('2026-12-02', 'move', 300000, null, '', 'bank', 'tunai'),
  tx('2026-12-02', 'out', 18000, 'kopi', 'latte <large> & bread'),
  tx('2026-12-03', 'out', 850000, 'kost', '', 'bank'),
  tx('2026-12-04', 'adj', -2000, null, ''),
  tx('2026-12-05', 'out', 25000, 'makan', '=SUM(A1:A9)'),
];
const DEC = { cfg, txs, from: '2026-12-01', to: '2026-12-31', label: 'December 2026', now: '2026-12-28' };
const using = async (code, fn) => { C.use(code); try { return await fn(); } finally { C.use('IDR'); } };

// Pembaca zip kecil untuk tes: baca daftar isi di akhir file, lalu cek crc tiap isi.
function unzip(u) {
  const b = Buffer.from(u), end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])), out = {};
  let p = b.readUInt32LE(end + 16);
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    const method = b.readUInt16LE(p + 10), crc = b.readUInt32LE(p + 16), size = b.readUInt32LE(p + 20), full = b.readUInt32LE(p + 24);
    const nameLen = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42), name = b.toString('utf8', p + 46, p + 46 + nameLen);
    const start = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), body = b.subarray(start, start + size);
    const raw = method === 8 ? zlib.inflateRawSync(body) : body;
    eq([raw.length, zlib.crc32(raw)], [full, crc], name);
    out[name] = raw.toString('utf8');
    p += 46 + nameLen + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}

// Isi lembar kerja sebagai larik baris, teks diambil dari sharedStrings.
function cells(files, i) {
  const un = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const strings = [...files['xl/sharedStrings.xml'].matchAll(/<si><t[^>]*>([\s\S]*?)<\/t><\/si>/g)].map(m => un(m[1]));
  return [...files[`xl/worksheets/sheet${i}.xml`].matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map(r => {
    const row = {};
    for (const m of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*)>(?:<f>.*?<\/f>)?<v>(.*?)<\/v><\/c>/g)) row[m[1]] = m[2].includes('t="s"') ? strings[+m[3]] : +m[3];
    return row;
  });
}

test('Excel: mutasi lengkap dengan saldo berjalan, tanggal asli, dan teks aman', async () => {
  const files = unzip(await B.xlsx(DEC)), rows = cells(files, 1);
  const serial = d => C.toN(d) + 25569;
  eq(Object.values(rows[0]), ['Date', 'Type', 'Category', 'Note', 'Wallet', 'Money in', 'Money out', 'Balance']);
  eq(rows[1], { A: serial('2026-12-01'), D: 'Opening balance', H: 80000 });
  eq(rows[2], { A: serial('2026-12-01'), B: 'Income', C: 'Allowance', D: 'from home', E: 'Bank', F: 2000000, H: 2080000 });
  eq(rows[3], { A: serial('2026-12-02'), B: 'Transfer', D: 'Bank to Cash, Rp300.000', E: 'Bank', H: 2080000 });
  eq(rows[4].D, 'latte <large> & bread');
  eq(rows[6], { A: serial('2026-12-04'), B: 'Adjustment', D: 'Balance adjustment', E: 'Cash', G: 2000, H: 1210000 });
  eq(rows[7].D, '=SUM(A1:A9)'); // tersimpan sebagai teks, bukan rumus
  eq(rows.length, 8);
  assert.match(files['xl/worksheets/sheet1.xml'], /<pane ySplit="1"/);
  assert.match(files['xl/worksheets/sheet1.xml'], /<autoFilter ref="A1:H8"/);
});

test('Excel: lembar ringkasan, per bulan hanya kalau lebih dari satu bulan', async () => {
  const one = unzip(await B.xlsx(DEC));
  assert.ok(!one['xl/worksheets/sheet3.xml']);
  const flat = cells(one, 2).map(r => Object.values(r));
  for (const line of [['All wallets. Amounts in Indonesian rupiah (IDR)'], ['Opening balance', 80000], ['Money in', 2000000], ['Money out', 893000], ['Adjustments', -2000], ['Closing balance', 1185000], ['Rent & bills', 1, 850000, 850000 / 893000]]) assert.ok(flat.some(r => JSON.stringify(r) === JSON.stringify(line)), JSON.stringify(line));
  const year = unzip(await B.xlsx({ ...DEC, from: '2026-01-01', to: '2026-12-31', label: '2026' }));
  const months = cells(year, 3).map(r => Object.values(r));
  eq(months.slice(0, 3), [['Month', 'Money in', 'Money out', 'Net'], ['November 2026', 0, 20000, -20000], ['December 2026', 2000000, 893000, 1107000]]);
});

test('Excel: ikut saringan dompet dan kategori', async () => {
  const bank = cells(unzip(await B.xlsx({ ...DEC, wallet: 'bank' })), 1);
  eq(bank.map(r => [r.F, r.G, r.H]).slice(1), [[undefined, undefined, 0], [2000000, undefined, 2000000], [undefined, 300000, 1700000], [undefined, 850000, 850000]]);
  const food = unzip(await B.xlsx({ ...DEC, cat: 'makan' }));
  eq(cells(food, 1).length, 2); // tanpa baris saldo awal, karena yang tampil cuma sebagian
  eq(cells(food, 2)[1].A, 'All wallets. Amounts in Indonesian rupiah (IDR). Only Food');
});

test('Excel: mata uang dengan sen ditulis dengan koma desimal, jumlah transaksi tetap bulat', () => using('USD', async () => {
  const files = unzip(await B.xlsx(DEC)), rows = cells(files, 1), styles = [...files['xl/styles.xml'].split('<cellXfs')[1].matchAll(/<xf numFmtId="(\d+)"/g)].map(m => +m[1]);
  eq([rows[1].H, rows[2].F, rows[4].G], [800, 20000, 180]);
  const styleOf = (sheet, ref) => styles[+new RegExp(`r="${ref}" s="(\\d+)"`).exec(files[`xl/worksheets/sheet${sheet}.xml`])[1]];
  const at = cells(files, 2).findIndex(r => r.A === 'Rent & bills') + 1;
  eq([styleOf(1, 'H2'), styleOf(2, `B${at}`), styleOf(2, `C${at}`)], [4, 3, 4]); // 4 = #,##0.00 dan 3 = #,##0
}));

function pages(u) {
  const b = Buffer.from(u), s = b.toString('latin1'), start = +/startxref\n(\d+)/.exec(s)[1];
  assert.ok(s.startsWith('%PDF-1.'));
  assert.equal(s.slice(start, start + 4), 'xref');
  const entries = [...s.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].map(m => +m[1]);
  entries.forEach((at, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, at), `objek ${i + 1}`));
  const list = [];
  for (const m of s.matchAll(/<<([^>]*)\/Length (\d+)([^>]*)>>\nstream\n/g)) {
    const at = m.index + m[0].length, raw = b.subarray(at, at + +m[2]);
    assert.equal(s.slice(at + +m[2], at + +m[2] + 10), '\nendstream');
    list.push((`${m[1]}${m[3]}`.includes('FlateDecode') ? zlib.inflateSync(raw) : raw).toString('latin1'));
  }
  return list;
}
const words = page => [...page.matchAll(/\(((?:\\.|[^\\)])*)\) Tj/g)].map(m => m[1].replace(/\\(\d{3})/g, (_, o) => Buffer.from([parseInt(o, 8)]).toString('latin1')).replace(/\\(.)/g, '$1'));

test('PDF: isi, halaman, dan penunjuk objeknya benar', async () => {
  const [one, ...rest] = pages(await B.pdf(DEC)), t = words(one);
  eq(rest.length, 0);
  for (const w of ['Statement', 'December 2026', 'All wallets. Amounts in Indonesian rupiah (IDR)', 'Opening balance', 'Rp80.000', 'Rp1.185.000', '1 Dec 2026', 'from home', '2.000.000', 'once', 'Page 1 of 1']) assert.ok(t.includes(w), w);
  assert.ok(t.some(w => w === 'Made with Money Tracker on 28 Dec 2026. A personal record, not a bank document.'));
});

test('PDF: ratusan baris terbagi rapi, tidak ada yang hilang atau keluar kertas', async () => {
  const many = Array.from({ length: 300 }, (_, i) => tx(C.addDays('2026-12-01', i % 28), 'out', 1000 + i, 'makan', `entry number ${i} with a very long name indeed ${'x'.repeat(60)}`));
  const list = pages(await B.pdf({ ...DEC, txs: many })), all = list.flatMap(words);
  assert.ok(list.length > 5 && list.length < 14, String(list.length));
  eq(new Set(all.map(w => (/^entry number (\d+)/.exec(w) || [])[1]).filter(Boolean)).size, 300);
  for (const page of list) for (const m of page.matchAll(/([\d.]+) ([\d.]+) Td/g)) assert.ok(+m[1] >= 40 && +m[1] <= 556 && +m[2] >= 24 && +m[2] <= 818, m[0]);
  assert.ok(all.includes(`Page ${list.length} of ${list.length}`));
});

test('PDF: huruf yang tidak dikenal font tidak merusak file', async () => {
  const list = [tx('2026-12-01', 'out', 5000, 'kopi', '☕ kopi ☕ (es) \\ café'), tx('2026-12-02', 'out', 5000, 'makan', '寿司'), tx('2026-12-03', 'out', 5000, 'makan', 'Żabka, Łódź')];
  const t = words(pages(await B.pdf({ ...DEC, txs: list }))[0]);
  for (const w of ['kopi (es) \\ caf\xe9', 'Food', 'Zabka, L\xf3dz']) assert.ok(t.includes(w), t.join('|'));
});

test('PDF: semua mata uang tertulis utuh, dan angka panjang tidak saling menimpa', async () => {
  for (const c of C.LIST) await using(c.code, async () => {
    const big = c.unit * 12345678, list = [tx('2026-12-01', 'in', big * 9, 'saku'), tx('2026-12-02', 'out', big, 'makan'), tx('2026-12-02', 'adj', -big, null)];
    const [page] = pages(await B.pdf({ ...DEC, txs: list })), t = words(page), money = c.code === 'EUR' ? /^\x80/ : /^[\x20-\x7e\xa0-\xff\x92]+$/;
    assert.ok(t.some(w => money.test(w) && w.replace(/\D/g, '').startsWith('12345678')), `${c.code}: ${t.join('|')}`);
    assert.ok(!t.some(w => /\d\x85$/.test(w)), `${c.code}: angka terpotong`); // \x85 = tanda titik tiga
    // Tepi kiri tiap angka harus lewat dari tepi kanan kolom sebelumnya.
    const at = [...page.matchAll(/([\d.]+) ([\d.]+) Td \(((?:\\.|[^\\)])*)\)/g)].map(m => ({ x: +m[1], y: m[2], s: m[3] })), row = at.filter(p => p.y === at.find(q => q.s.startsWith('2 Dec')).y);
    const right = p => p.x + p.s.replace(/\\\d{3}/g, '0').length * 9 * .556;
    row.sort((a, b) => a.x - b.x).slice(2).reduce((a, b) => { assert.ok(b.x > right(a) - 9, `${c.code}: ${a.s} menimpa ${b.s}`); return b; }, { x: 0, s: '' });
  });
});

test('PDF: angka dalam satu kolom rata kanan di semua mata uang', async () => {
  const W = { ',': 278, '.': 278, '\xa0': 278, '\x92': 222 }; // lebar huruf Helvetica yang sebenarnya, angka 556
  for (const c of C.LIST) await using(c.code, async () => {
    const list = [tx('2026-12-01', 'in', c.unit * 7654321, 'saku'), tx('2026-12-02', 'out', c.unit * 5, 'makan'), tx('2026-12-03', 'out', c.unit * 1234, 'makan')];
    const [page] = pages(await B.pdf({ ...DEC, txs: list })), ends = new Set();
    for (const [, x, raw] of page.matchAll(/\/F1 9 Tf ([\d.]+) [\d.]+ Td \(((?:\\\d{3}|[\d.,])+)\)/g)) {
      const s = raw.replace(/\\(\d{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
      ends.add((+x + [...s].reduce((n, ch) => n + (W[ch] || 556), 0) * 9 / 1000).toFixed(1));
    }
    assert.ok(ends.size && ends.size <= 3, `${c.code}: tepi kanan ${[...ends].join(' ')}`); // masuk, keluar, saldo
  });
});

test('CSV: kolom, tanda kutip, dan pencegahan rumus', async () => {
  const lines = B.csv(DEC).split('\r\n');
  eq(lines[0], '\uFEFFDate,Type,Category,Note,Amount,Currency,Wallet,To wallet,Balance');
  eq(lines[1], '2026-12-01,Income,Allowance,from home,2000000,IDR,Bank,,2080000');
  eq(lines[2], '2026-12-02,Transfer,,,300000,IDR,Bank,Cash,2080000');
  eq(lines[5], '2026-12-04,Adjustment,,,-2000,IDR,Cash,,1210000');
  eq(lines[6].split(',')[3], "'=SUM(A1:A9)");
  eq(B.csv({ ...DEC, txs: [tx('2026-12-01', 'out', 5000, 'makan', 'rice, "chicken"')] }).split('\r\n')[1], '2026-12-01,Expense,Food,"rice, ""chicken""",5000,IDR,Cash,,95000');
  await using('EUR', () => eq(B.csv({ ...DEC, txs: [tx('2026-12-01', 'out', 450, 'makan')] }).split('\r\n')[1], '2026-12-01,Expense,Food,,4.5,EUR,Cash,,995.5'));
});

test('impor CSV: dari tracker lama, kategori baru dibuat, impor ulang tidak dobel', () => {
  const old = '\uFEFFTanggal,Jenis,Kategori,Catatan,Jumlah\r\n2026-10-02,Pengeluaran,Makan,"nasi, ayam",15000\r\n2026-10-02,Pengeluaran,Makan,"nasi, ayam",15000\r\n2026-10-03,Pemasukan,Uang saku,,500000\r\n2026-10-04,Pengeluaran,Servis motor,\'+oli,75000\r\nbukan tanggal,Pengeluaran,Makan,,1\r\n';
  const r = B.readCsv(old, cfg, [], 5);
  eq([r.txs.length, r.dup, r.bad, r.cats.map(c => [c.name, c.t]), r.from, r.to], [4, 0, 1, [['Servis motor', 'out']], '2026-10-02', '2026-10-04']);
  eq(r.txs[0], { id: r.txs[0].id, d: '2026-10-02', t: 'out', a: 15000, c: 'makan', n: 'nasi, ayam', w: 'tunai', w2: null, at: r.txs[0].at, up: 5 });
  eq([r.txs[2].c, r.txs[3].n, r.txs[3].c], ['saku', '+oli', r.cats[0].id]);
  eq(new Set(r.txs.map(t => t.id)).size, 4);
  const again = B.readCsv(old, { ...cfg, cats: [...cfg.cats, ...r.cats] }, r.txs, 6);
  eq([again.txs.length, again.dup, again.cats.length], [0, 4, 0]);
});

test('impor CSV: ekspor versi 1 (bahasa Indonesia) masuk ke dompet dan kategori yang benar', () => {
  const v1 = '\uFEFFTanggal,Jenis,Kategori,Catatan,Jumlah,Dompet,Ke dompet,Saldo\r\n2026-12-01,Pemasukan,Lainnya,,5000,Bank,,0\r\n2026-12-02,Pindah,,,300000,Bank,Tunai,0\r\n2026-12-03,Pengeluaran,Lainnya,,18000,Tunai,,0\r\n2026-12-04,Penyesuaian,,,-2000,Tunai,,0\r\n';
  eq(B.readCsv(v1, cfg, [], 1).txs.map(t => [t.t, t.a, t.c, t.w, t.w2]), [['in', 5000, 'lain-in', 'bank', null], ['move', 300000, null, 'bank', 'tunai'], ['out', 18000, 'lain', 'tunai', null], ['adj', -2000, null, 'tunai', null]]);
});

test('impor CSV: hasil ekspor sendiri kembali sama, dan tidak dobel dengan yang sudah ada', async () => {
  for (const code of ['IDR', 'USD', 'JPY', 'CHF']) await using(code, () => {
    const text = B.csv({ ...DEC, from: '2026-01-01' });
    eq([B.readCsv(text, cfg, txs, 9).txs.length, B.readCsv(text, cfg, txs, 9).dup], [0, 7]);
    const back = B.readCsv(text, cfg, [], 9).txs;
    eq(C.balances(back, cfg.wallets), C.balances(txs, cfg.wallets));
    eq(back.map(t => [t.d, t.t, t.a, t.c, t.n, t.w, t.w2]), txs.map(t => [t.d, t.t, t.a, t.c, t.n, t.w, t.w2]));
  });
});

test('impor CSV: file dalam mata uang lain ditolak dengan menyebut mata uangnya', () => {
  const text = 'Date,Type,Amount,Currency\n2026-12-01,Expense,4.50,USD\n';
  assert.throws(() => B.readCsv(text, cfg, [], 1), { code: 'currency', currency: 'USD' });
  return using('USD', () => eq(B.readCsv(text, cfg, [], 1).txs.map(t => t.a), [450]));
});

test('impor CSV: format bank dan format Excel Indonesia', () => {
  const bank = 'Tgl;Keterangan;Debet;Kredit\n28/12/2026;Tarik tunai;"200.000,00";\n1-12-2026;Gaji;;"Rp 3.500.000"\n2 Des 2026;Admin;6.500;0\n';
  eq(B.readCsv(bank, cfg, [], 1).txs.map(t => [t.d, t.t, t.a, t.n]), [['2026-12-28', 'out', 200000, 'Tarik tunai'], ['2026-12-01', 'in', 3500000, 'Gaji'], ['2026-12-02', 'out', 6500, 'Admin']]);
  const signed = 'date\tdescription\tamount\n2026-12-01\tlunch\t-25000\n2026-12-02\tsalary\t100000\n';
  eq(B.readCsv(signed, cfg, [], 1).txs.map(t => [t.t, t.a]), [['out', 25000], ['in', 100000]]);
  eq(B.readCsv('sep=;\nTanggal;Jumlah\n2026-12-01;5000\n', cfg, [], 1).txs.map(t => [t.t, t.a]), [['out', 5000]]);
  assert.throws(() => B.readCsv('nama,umur\nbudi,3\n', cfg, [], 1), { code: 'columns' });
});

test('impor CSV: format bank berbahasa Inggris, bulan di depan atau di belakang', () => using('USD', () => {
  const read = text => B.readCsv(text, cfg, [], 1).txs.map(t => [t.d, t.t, t.a, t.n]);
  eq(read('Transaction Date,Post Date,Description,Type,Amount\n12/28/2026,12/29/2026,COFFEE SHOP,Sale,-4.50\n12/01/2026,12/02/2026,PAYROLL,Payment,"2,150.00"\n'), [['2026-12-28', 'out', 450, 'COFFEE SHOP'], ['2026-12-01', 'in', 215000, 'PAYROLL']]);
  eq(read('Date,Description,Withdrawals,Deposits\n28/12/2026,Transfer to J,20.00,\n01/12/2026,Refund,,5.25\n'), [['2026-12-28', 'out', 2000, 'Transfer to J'], ['2026-12-01', 'in', 525, 'Refund']]);
  eq(read('Date,Type,Description,Amount\n"Dec 5, 2026",Transfer,to savings,-100\n5 December 2026,Interest,paid,1.25\n'), [['2026-12-05', 'out', 10000, 'to savings'], ['2026-12-05', 'in', 125, 'paid']]);
  eq(read('Date,Amount\n03/04/2026,1\n').map(t => t[0]), ['2026-03-04']); // dolar AS: bulan di depan
  C.use('EUR');
  eq(read('Date,Amount\n03/04/2026,1\n').map(t => t[0]), ['2026-04-03']);
}));

test('impor CSV: kategori kosong ditebak dari keterangannya, dan impor ulang tetap tidak dobel', () => {
  const text = 'Tanggal;Keterangan;Debet;Kredit\n06/11/2026;QRIS WARTEG BAHARI;18.000,00;\n07/11/2026;TRSF E-BANKING;150.000,00;\n';
  const first = B.readCsv(text, cfg, []), again = B.readCsv(text, cfg, first.txs);
  eq(first.txs.map(t => [t.n, t.c]), [['QRIS WARTEG BAHARI', 'makan'], ['TRSF E-BANKING', null]]);
  eq(again.txs.length, 0);
});

test('cadangan: simpan lalu pulihkan persis, file lain ditolak', () => {
  const mine = { ...cfg, cur: 'USD', rates: [['USD', 18420]], theme: 'denim', mode: 'dark' }, r = B.readBackup(B.backup(mine, txs, '2026-12-28T10:00:00Z'));
  eq(r.txs, txs);
  eq(r.config, S.cleanConfig(mine));
  eq([r.config.cur, r.config.base, r.config.theme, r.config.mode], ['USD', 'IDR', 'denim', 'dark']);
  for (const bad of ['', '{}', '[]', 'halo', '{"app":"lain","tx":[]}', 'null']) assert.throws(() => B.readBackup(bad), { code: 'format' }, bad);
  eq(B.readBackup(JSON.stringify({ app: 'money-tracker', v: 1, config: null, tx: [{ id: 'x' }, null, txs[0]] })).txs.length, 1);
});

test('cadangan versi 1 terbaca sebagai rupiah dengan nama Inggris', () => {
  const r = B.readBackup(JSON.stringify({ app: 'money-tracker', v: 1, config: { v: 1, ready: true, budget: 1500000, wallets: [{ id: 'tunai', name: 'Tunai', open: 5 }], cats: [{ id: 'makan', name: 'Makan', t: 'out' }] }, tx: [txs[0]] }));
  eq([r.config.base, r.config.cur, r.config.budget, r.config.wallets[0].name, r.config.cats[0].name, r.txs[0].a], ['IDR', 'IDR', 1500000, 'Cash', 'Food', 20000]);
});

test('nama file menjelaskan isinya', () => {
  eq(B.fileName(DEC, 'xlsx'), 'statement-2026-12.xlsx');
  eq(B.fileName({ ...DEC, wallet: 'bank' }, 'pdf'), 'statement-2026-12-bank.pdf');
  eq(B.fileName({ ...DEC, from: '2026-01-01', to: '2026-12-31' }, 'csv'), 'statement-2026.csv');
  eq(B.fileName({ ...DEC, from: '2026-12-21', to: '2026-12-27' }, 'csv'), 'statement-2026-12-21-to-2026-12-27.csv');
});

test('dompet valas dilaporkan dalam mata uangnya sendiri, dan mata uang utama kembali seperti semula', async () => {
  const home = { ...cfg, wallets: [...cfg.wallets, { id: 'usd', name: 'Travel', icon: 'plane', kind: 'saving', cur: 'USD', fo: 5000, open: 921000 }] };
  const list = [...txs, { id: 'v1', d: '2026-12-10', t: 'out', a: 184200, x: ['USD', 1000], o: 1000, c: 'makan', n: 'ramen', w: 'usd', w2: null, at: 90, up: 1 }];
  const ctx = { ...DEC, cfg: home, txs: list, wallet: 'usd' }, r = B.report(ctx);
  eq(r.unit, 'Amounts in US dollar (USD)');
  eq(r.sum, [['Opening balance', 5000], ['Money in', 0], ['Money out', 1000], ['Closing balance', 4000]]);
  eq(C.cur().code, 'IDR');
  const rows = cells(unzip(await B.xlsx(ctx)), 1);
  eq([rows[1].H, rows[2].G, rows[2].H], [50, 10, 40]);
  assert.match(B.csv(ctx), /ramen,10,USD,Travel,,40\r\n/);
  assert.match(Buffer.from(await B.pdf(ctx)).toString('latin1'), /^%PDF/);
  eq(C.cur().code, 'IDR');
  // Semua dompet: tetap mata uang utama, dan selisih kursnya ditulis supaya penutupnya sama dengan saldo di Home
  const all = B.report({ ...DEC, cfg: home, txs: list }), close = all.sum.find(s => s[0] === 'Closing balance')[1];
  eq(close, C.balances(list, home.wallets, DEC.now).total);
  eq(all.rows.find(x => x.t.id === 'v1').out, 184200);
});
