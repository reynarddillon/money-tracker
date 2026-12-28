'use strict';
// Pembaca struk. Contohnya ditulis sendiri, meniru bentuk struk yang umum. Nilai di struk sungguhan ada di README.
const test = require('node:test'), assert = require('node:assert');
const C = require('../js/inti.js'), R = require('../js/struk.js');
const IDR = C.find('IDR'), NOW = '2026-12-28';

// Teks polos jadi baris-baris seperti hasil pemindaian: bagian yang dipisah dua spasi atau lebih jadi kotak sendiri, bisa dimiringkan.
function scan(text, { deg = 0, drift = 0, big = 0 } = {}) {
  const s = Math.sin(deg * Math.PI / 180), c = Math.cos(deg * Math.PI / 180), out = [];
  text.replace(/^\n+/, '').split('\n').forEach((row, i) => {
    for (const m of row.matchAll(/\S+(?: \S+)*/g)) {
      const h = i < big ? 40 : 20, x0 = m.index * 12, x1 = x0 + m[0].length * 12, y = i * 30 + (x0 > 200 ? drift : 0);
      out.push({ text: m[0], cornerPoints: [[x0, y], [x1, y], [x1, y + h], [x0, y + h]].map(([x, y]) => ({ x: x * c - y * s, y: x * s + y * c })) });
    }
  });
  return out.sort((a, b) => a.text < b.text ? -1 : 1); // urutannya tidak boleh berpengaruh
}
const read = (text, more, main = IDR) => R.read(scan(text, more), { main, now: NOW });

const INDOMARET = `
        PT.INDOMARCO PRISMATAMA
   GD.INDOMARET, JL.ANCOL I NO.9-10
   NPWP : 001.337.994.6-092.000
   CIPUTAT RAYA 28, TANGERANG
28.12.26-14:05     2.1.35    458213/RINA/01
INDOMIE GORENG 85G      2   3100      6,200
AQUA 600ML              1   4000      4,000
SILVERQUEEN 58G         1  15900     15,900
DISKON :                            (1,500)
HARGA JUAL :                         26,100
TOTAL :                              24,600
TUNAI :                              50,000
KEMBALI :                            25,400
PPN : DPP= 22,162        PPN=  2,438
LAYANAN KONSUMEN 0811 1500 280`;

test('struk minimarket: total, tanggal, dan mereknya', () => {
  assert.deepEqual(read(INDOMARET), { a: 24600, sure: true, cur: 'IDR', d: '2026-12-28', n: 'Indomaret' });
  assert.deepEqual(read(`
              ALFAMART
      PT SUMBER ALFARIA TRIJAYA TBK
   JL JALUR SUTERA BARAT KAV 7-9
Bon C123-456-789          Kasir : DEWI
TEH BOTOL 450      2   4,500      9,000
ROTI TAWAR         1  16,500     16,500
Total Item         3             25,500
Total Disc.                           0
Total Belanja                    25,500
Tunai                            30,000
Kembalian                         4,500
Tgl. 27-12-2026 18:22:10  V.2026.1.0`), { a: 25500, sure: true, cur: 'IDR', d: '2026-12-27', n: 'Alfamart' });
});

test('struk restoran: service dan pajak ikut dihitung', () => {
  const r = read(`
WARUNG MAKAN BU SRI
JL. KALIURANG KM 5
Meja 4                 27/12/2026 19:31
2 Nasi Goreng                    50.000
2 Es Teh                         12.000
Subtotal                         62.000
Service 5%                        3.100
PB1 10%                           6.510
Grand Total                      71.610`, { big: 1 });
  assert.deepEqual(r, { a: 71610, sure: true, cur: 'IDR', d: '2026-12-27', n: 'Warung Makan Bu Sri' });
});

test('SPBU dan bukti QRIS', () => {
  assert.deepEqual(read(`
PERTAMINA
SPBU 34.15403
Waktu : 28/12/2026 07:12:33
Nama Produk : PERTALITE
Harga/Liter : Rp. 10,000
Volume      : (L) 2.500
Total Harga : Rp. 25,000
CASH          50,000`), { a: 25000, sure: false, cur: 'IDR', d: '2026-12-28', n: 'Pertamina' });
  assert.deepEqual(read(`
Pembayaran Berhasil
28 Des 2026, 19:40
Rp35.000
Merchant          KEDAI KOPI SENJA
Metode            QRIS
Total Bayar       Rp35.000`), { a: 35000, sure: true, cur: 'IDR', d: '2026-12-28', n: 'Kedai Kopi Senja' });
});

test('foto miring, terbalik, atau kolom angkanya turun sedikit', () => {
  for (const deg of [-12, 3, 20, 90, 180]) assert.equal(read(INDOMARET, { deg }).a, 24600, `${deg} derajat`);
  for (const drift of [-9, 9]) assert.equal(read(INDOMARET, { drift }).a, 24600);
  assert.equal(read('ROTI            20.000\nSUBTOTAL        20.000\nTOTAL\nTUNAI           50.000\nKEMBALI         30.000').a, 20000, 'angka totalnya tidak terbaca, tapi pembayarannya ada');
  assert.equal(read('BAKSO           15.000\n                23.600\nSUBTOTAL        23.600\nTOTAL           50.000\nCASH            26.400\nCHANGE').a, 23600, 'satu kolom bergeser satu baris');
});

test('huruf yang terbaca salah', () => {
  assert.equal(read('NASI           1O.OOO\nTOTAL          1O.OOO').a, 10000);
  assert.equal(read('T0TAL          45. 000').a, 45000);
  assert.equal(read('TOTAI          Rn45.000').a, 45000);
  assert.equal(R.name('WARUNG B0B0'), 'Warung B0B0');
});

test('yang bukan total tidak ikut terambil', () => {
  const total = text => read(text).a;
  assert.equal(total('TOTAL QTY 3\nTOTAL ITEM 3    90.000\nTOTAL           75.000'), 75000);
  assert.equal(total('TOTAL           75.000\nANDA HEMAT      15.000\nTOTAL POIN      120.000'), 75000);
  assert.equal(total('SUBTOTAL        80.000\nVOUCHER         20.000\nTOTAL           60.000\nTUNAI           100.000\nKEMBALI         40.000'), 60000);
  assert.equal(total('TELP 021 7654321\nNO 88123456789\nTOTAL           12.500'), 12500);
  assert.equal(total('TOTAL           44.999\nCASH            45.000\nCHANGE          0'), 45000, 'yang dibayar sudah dibulatkan');
  assert.equal(total('SELAMAT DATANG\nTIDAK ADA ANGKA'), 0);
  assert.deepEqual(R.read([], { main: IDR, now: NOW }), { a: 0, sure: false, cur: 'IDR', d: '', n: '' });
});

test('yakin hanya kalau angkanya terbukti', () => {
  assert.equal(read('TOTAL           75.000').sure, false);
  assert.equal(read('SUBTOTAL        70.000\nPB1             7.000\nTOTAL           77.000').sure, true);
  assert.equal(read('TOTAL           75.000\nDEBIT BCA       75.000').sure, true);
});

test('tanggal: urutan, nama bulan, dan yang tidak masuk akal', () => {
  const day = (text, main) => read(`${text}\nTOTAL     50.000`, {}, main).d;
  assert.equal(day('28/12/26 09:10'), '2026-12-28');
  assert.equal(day('Tgl 5 Agustus 2026'), '2026-08-05');
  assert.equal(day('17 Mei 26'), '2026-05-17');
  assert.equal(day('Dec 3, 2026'), '2026-12-03');
  assert.equal(day('2026-11-30'), '2026-11-30');
  assert.equal(day('ORD #50 -REG #19- 18/12/2026'), '2026-12-18');
  assert.equal(day('12/11/2026'), '2026-11-12');
  assert.equal(day('12/11/2026', C.find('USD')), '2026-12-11');
  assert.equal(day('25/12/26', C.find('JPY')), '2025-12-26');
  assert.equal(day('BERLAKU S/D 31/12/2026\n26/12/2026'), '2026-12-26');
  assert.equal(day('31/12/2026'), '', 'belum terjadi');
  assert.equal(day('01/01/2015'), '', 'terlalu lama, mungkin nomor izin');
  assert.equal(day('31/02/2026'), '');
});

test('belanja di luar negeri', () => {
  const my = read(`
KEDAI MAKAN AH SENG SDN BHD
27/12/2026
NASI LEMAK        RM 8.50
TEH TARIK         RM 2.40
TOTAL             RM 10.90
CASH              RM 20.00
CHANGE            RM 9.10`);
  assert.deepEqual(my, { a: 1090, sure: true, cur: 'MYR', d: '2026-12-27', n: 'Kedai Makan Ah Seng' });
  assert.equal(read('KOPITIAM PTE LTD\nLAKSA      6.50\nTOTAL      6.50').cur, 'SGD');
  assert.equal(read('LAWSON\nONIGIRI    ¥180\nTEA        ¥1,160\nTOTAL      ¥1,340').cur, 'JPY');
  assert.equal(read('DINER\nBURGER     $12.00\nTOTAL      $13.05').cur, 'USD');
  assert.equal(read('DINER\nBURGER     $12.00\nTOTAL      $13.05', {}, C.find('SGD')).cur, 'SGD', 'dolar yang dipakai sendiri');
  assert.equal(read('OTAK-OTAK SINGAPORE\n2          22.000\nTOTAL      22.000').cur, 'IDR', 'nama makanan bukan negara');
  assert.equal(read('BUBUR HONGKONG    Rp 18.000\nTOTAL             Rp 18.000').cur, 'IDR');
});

test('nama toko: bukan alamat, bukan sapaan, dan tidak kepanjangan', () => {
  const shop = text => read(`${text}\nBARANG     5.000\nTOTAL      5.000`).n;
  assert.equal(shop('SELAMAT DATANG\nTOKO MAJU JAYA\nJL. MERDEKA NO. 5\nTELP 0812 3456 7890'), 'Toko Maju Jaya');
  assert.equal(shop('POPULAR BOOK\nCO. (M) SDN BHD'), 'Popular Book');
  assert.equal(shop('MR. D.I.Y. (M) SDN BHD\nLOT 1851, JALAN KPB 6'), 'MR. D.I.Y');
  assert.equal(shop('PT. SUMBER REJEKI MAKMUR ABADI SEJAHTERA NUSANTARA TBK'), 'Sumber Rejeki Makmur Abadi');
  assert.equal(shop('INVOICE\nNo. 12'), '');
  assert.equal(read('INDOMARET\nSTARBUCKS FRAPPUCCINO     28.000\nTOTAL      28.000').n, 'Indomaret', 'nama barang bukan nama toko');
});

test('masukan ngawur tidak membuat galat', () => {
  let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 600; i++) {
    const lines = Array.from({ length: Math.floor(rnd() * 12) }, () => ({ text: Array.from({ length: Math.floor(rnd() * 24) }, () => '0123456789.,-/: RpTOTALcashkembali$€()%xX日'[Math.floor(rnd() * 44)]).join(''), ...(rnd() < .8 ? { cornerPoints: Array.from({ length: 4 }, () => ({ x: rnd() * 500, y: rnd() * 900 })) } : { boundingBox: { left: 1, top: rnd() * 90, right: rnd() * 99, bottom: 99 } }) }));
    for (const main of C.LIST) { const r = R.read(lines, { main, now: NOW }); assert.ok(Number.isInteger(r.a) && r.a >= 0 && C.find(r.cur) && (r.d === '' || C.isDate(r.d)), JSON.stringify(lines)); }
  }
});
