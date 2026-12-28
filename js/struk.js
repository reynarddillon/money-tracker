// Membaca struk: dari baris-baris teks hasil pemindaian (beserta posisinya) menjadi total, tanggal, dan nama toko.
// Pemindainya sendiri ada di hp.js. Di sini hanya hitungan, supaya bisa diuji dengan struk sungguhan.
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./inti.js') : root.MT.core);
  if (node) module.exports = api; else root.MT.receipt = api;
})(typeof self !== 'undefined' ? self : globalThis, function (C) {
  'use strict';

  /* ---------- menyusun baris ----------
     Pembaca teks memisahkan 'TOTAL' di kiri dari angkanya di kanan, dan struk yang difoto jarang lurus.
     Jadi miringnya dibetulkan dulu, lalu yang sejajar digabung lagi. */

  function corners(l) {
    const p = l.cornerPoints, b = l.boundingBox;
    return p && p.length === 4 ? p.map(q => [q.x, q.y]) : [[b.left, b.top], [b.right, b.top], [b.right, b.bottom], [b.left, b.bottom]];
  }

  function rows(lines) {
    const boxes = lines.filter(l => l && String(l.text || '').trim() && (l.boundingBox || l.cornerPoints)).map(l => ({ text: String(l.text).trim(), p: corners(l) }));
    let dx = 0, dy = 0;
    for (const { p, text } of boxes) if (text.length > 2) { dx += p[1][0] - p[0][0] + p[2][0] - p[3][0]; dy += p[1][1] - p[0][1] + p[2][1] - p[3][1]; }
    const len = Math.hypot(dx, dy) || 1, cos = dx || dy ? dx / len : 1, sin = dy / len;
    const items = boxes.map(({ text, p }) => {
      const q = p.map(([x, y]) => [x * cos + y * sin, y * cos - x * sin]);
      return { text, x0: Math.min(q[0][0], q[3][0]), x1: Math.max(q[1][0], q[2][0]), y: (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, h: Math.max(1, (q[3][1] - q[0][1] + q[2][1] - q[1][1]) / 2) };
    }).sort((a, b) => a.y - b.y);
    const out = [];
    for (const it of items) {
      // Dicocokkan dengan tetangga terdekatnya di baris itu, bukan rata-ratanya, karena kertasnya bisa melengkung.
      let best = null, near = Infinity;
      for (const r of out.slice(-6)) {
        if (r.some(o => Math.min(o.x1, it.x1) - Math.max(o.x0, it.x0) > .3 * Math.min(it.h, o.h))) continue;
        const side = r.reduce((m, o) => { const gap = Math.max(o.x0 - it.x1, it.x0 - o.x1); return gap < m.gap ? { gap, o } : m; }, { gap: Infinity }).o;
        const off = Math.abs(side.y - it.y) / Math.min(side.h, it.h);
        if (off < .55 && off < near) { best = r; near = off; }
      }
      if (best) best.push(it); else out.push([it]);
    }
    return out.map(r => { r.sort((a, b) => a.x0 - b.x0); return { text: r.map(i => i.text).join('  '), h: Math.max(...r.map(i => i.h)), y: r[0].y }; }).sort((a, b) => a.y - b.y);
  }

  /* ---------- angka ---------- */

  // Huruf yang sering tertukar dengan angka. Dibetulkan hanya di dalam bentuk yang jelas-jelas uang, seperti '1O.OOO'.
  const LOOKS = { O: 0, o: 0, Q: 0, D: 0, I: 1, l: 1, '|': 1, S: 5, s: 5, B: 8, Z: 2, z: 2 };
  function mend(text) {
    return text
      .replace(/(\d)\s*([.,])\s*(?=\d{3}(?!\d))/g, '$1$2') // '45. 000'
      .replace(/\b([A-Za-z]{2})(?=\d[\d.,]*[.,]\d)/g, '$1 ') // 'Rn45.000', RM atau Rp yang salah baca
      .replace(/(?<![\w.,])[\dOoQDIl|SsBZz]{1,3}(?:[.,][\dOoQDIl|SsBZz]{3})+(?![\w])/g, m => /\d/.test(m) || /^[1Il|][.,][Oo]{3}$/.test(m) ? m.replace(/[^\d.,]/g, c => LOOKS[c]) : m);
  }
  const DATES = /\b\d{1,4}[-/]\d{1,2}[-/]\d{1,4}\b|\b\d{1,2}\s?:\s?\d{2}(?:\s?:\s?\d{2})?\b/g;
  const NUM = /(^|[^\w.,/#-])(?:(?:rp|idr|[a-z]{0,3}\$|rm|[a-z]{3}|[€£¥₩฿₱₫₹₺])\s?[.:]?\s*)?([-−(]\s*)?(\d+(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d*[.,]\d{1,2}|\d+)(?![\w/%#]|[.,-]\d)/gi;

  // Semua angka yang mungkin uang di satu baris, dari kiri ke kanan. point = tanda desimal yang dipakai struk ini.
  function amounts(text, c, point) {
    const out = [], s = mend(text).replace(DATES, ' ');
    for (const m of s.matchAll(NUM)) {
      const raw = m[3], sep = /[.,]/.test(raw), tail = s.slice(m.index + m[0].length);
      if (!sep && (raw.length > 8 || (raw.length > 1 && raw[0] === '0'))) continue; // nomor telepon, nomor struk
      const cut = /[.,]\d{1,2}$/.test(raw) || (c.dec && point && raw.split(/[.,]/).length === 2 && raw.includes(point)) ? Math.max(raw.lastIndexOf('.'), raw.lastIndexOf(',')) : raw.length; // '100.000' di struk yang memakai titik untuk sen
      const a = Math.round(((+raw.slice(0, cut).replace(/\D/g, '') || 0) + (+`.${raw.slice(cut + 1)}` || 0)) * c.unit);
      if (a < 1e12) out.push({ a, minus: !!m[2] || /^\s?[-−](?![\d-])/.test(tail) });
    }
    return out;
  }

  /* ---------- total ---------- */

  // Kata kuncinya dibaca tanpa tanda baca, dan nol yang terbaca di tengah huruf dianggap O.
  const plain = text => mend(text).toUpperCase().replace(/[^A-Z0-9&%]+/g, ' ').replace(/\b(?=\S*[A-Z]{2})[A-Z015]{3,}\b/g, w => w.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S')).trim();

  // Jenis baris, dari kata kuncinya. Yang pertama cocok dipakai.
  const TOTAL = '(?:TOTAL|TOTAI|TOTA|TOTL|TOAL|OTAL|TTL|TL)', TAX = '(?:PPN|PAJAK|TAX|GST|SST|VAT)';
  const KINDS = [
    ['back', /\b(KEMBALI(AN)?|KEMBAL|CHANGED?|CHNG|(?<!\bS[A-Z]{1,6}\s)CHG|CG|SUSUK)\b/],
    ['less', new RegExp(`${TOTAL}\\s(DIS[CK]|HEMAT|SAV)|\\b(HEMAT|SAVED|SAVINGS?|DIS[CK]|DISKON|DISCOUNT|VOUCHER|COUPON|KUPON)\\b`)],
    ['skip', new RegExp(`${TOTAL}\\s(ITEMS?|QTY|PCS|BARANG|POIN|CUP|PAX|QUANTITY|PRODUK|${TAX}|INCLUDED)|(?<!\\d\\s)ITEMS?\\s${TOTAL}|\\b(POIN|POINTS?|SALDO|LIMIT)\\b`)],
    ['part', new RegExp(`\\b(SUB|SUR)\\s?-?\\s?${TOTAL}|${TOTAL}\\s\\d+\\s(ITEM|PCS)|\\bSUBT|\\bDPP\\b|${TOTAL}.*\\b(EXCL\\w*|BEFORE|SEBELUM)\\b|\\b(EXCL\\w*|BEFORE)\\b.*${TOTAL}`)],
    ['best', new RegExp(`\\b(GRAND|GRND|GRD|NETT?O?|FINAL|ROUND\\w*)\\s(D\\s)?(${TOTAL}|AMOUNT|AMT)\\b|\\b${TOTAL}\\s(BAYAR|BELANJA|PEMBAYARAN|TAGIHAN|HARGA|DUE|AMOUNT|AMT|PAYABLE|AKHIR|TRANSAKSI|BILL|JUAL|PENJUALAN|INCL\\w*|INC|ROUND\\w*|SALES?)\\b|\\b(JUMLAH|JML)\\s(BAYAR|TOTAL|DIBAYAR|TAGIHAN|HARGA|BELANJA)|HARUS DIBAYAR|\\b(AMOUNT|BALANCE|AMT)\\s(DUE|PAYABLE)\\b|\\bNETTO\\b`)],
    ['good', new RegExp(`\\b${TOTAL}(?!\\s(?!RP|IDR|RM|MYR|RUPIAH|RINGGIT)[A-Z]{3})\\b|\\b(JUMLAH|JML|DUE?|TAGIHAN|NOMINAL|PAYABLE)\\b`)],
    ['fair', new RegExp(`\\b${TOTAL}\\b`)], // 'TOTAL FOOD'
    ['cash', /\b(TUNAI|CASH|TENDER(ED)?)\b/],
    ['card', /\b(BAYAR|DIBAYAR|PAY|PAID|PAYMENT|PEMBAYARAN|DEBIT|DEBET|KREDIT|CREDIT|CARD|KARTU|QRIS|GOPAY|OVO|DANA|SHOPEEPAY|LINKAJA|EDC|VISA|MASTER|MASTERCARD|BCA|MANDIRI|BNI|BRI|FLAZZ|E ?MONEY|TRANSFER)\b/],
  ];
  const PAY = /\b(TUNAI|CASH|BAYAR|PAID|PAYMENT|DEBIT|CARD)\b/;
  const kindOf = label => (KINDS.find(k => k[1].test(label)) || [''])[0];
  const RECAP = new RegExp(`\\b${TAX}\\s(SUMMARY|ANALYSIS|DETAILS?|CODE|RATE)\\b|\\bSUMMARY\\b`); // ringkasan pajak di bawah total: angkanya mirip, tapi bukan
  const TRUST = { best: 3, good: 2, fair: 1, part: .5, card: 1.5, cash: 0 };

  function total(list, c) {
    const marks = { '.': 0, ',': 0 };
    if (c.dec) for (const r of list) for (const m of mend(r.text).matchAll(/\d([.,])\d{2}(?![\d.,])/g)) marks[m[1]]++;
    const point = marks['.'] === marks[','] ? '' : marks['.'] > marks[','] ? '.' : ',';
    const seen = list.map((r, i) => { const label = plain(r.text); return { i, y: r.y, h: r.h, label, kind: kindOf(label), got: amounts(r.text, c, point).filter(x => c.dec || x.a >= 100 || !x.a) }; });
    const recap = seen.findIndex(r => RECAP.test(r.label));
    if (recap > 0 && seen.slice(0, recap).some(r => ['best', 'good', 'cash', 'card'].includes(r.kind))) seen.splice(recap);
    const last = r => r.got[r.got.length - 1], around = (r, kind) => seen.slice(Math.max(0, r.i - 1), r.i + 2).some(o => kind.includes(o.kind));

    // Nilai satu baris berlabel. Kalau tidak ada angkanya, pakai baris angka tanpa keterangan yang paling dekat, di atas atau di bawahnya.
    const value = r => {
      const own = r.got.filter(x => !x.minus || r.kind === 'cash' || r.kind === 'card').pop(); // pembayaran kadang ditulis minus
      if (own) return own.a;
      const near = [seen[r.i + 1], seen[r.i - 1]].filter(o => o && !/[A-Z]{3}/.test(o.label) && o.got.length && Math.abs(o.y - r.y) < 2.2 * Math.max(o.h, r.h)).sort((a, b) => Math.abs(a.y - r.y) - Math.abs(b.y - r.y))[0];
      return near ? last(near).a : null;
    };
    const of = (...kinds) => seen.filter(r => kinds.includes(r.kind)).map(r => ({ a: value(r), i: r.i, kind: r.kind })).filter(x => x.a !== null);
    const flat = seen.flatMap(r => r.got.map(x => ({ a: x.a, r }))), times = a => flat.filter(x => x.a === a).length;

    /* Bukti dari hitungannya, jauh lebih bisa dipercaya daripada katanya:
       uang yang dibayar - kembalian = total, dan subtotal + pajak + layanan - diskon = total. */
    const proof = new Map(), prove = (a, n) => { if (a > 0) proof.set(a, Math.max(n, proof.get(a) || 0)); };
    for (const p of of('cash', 'card')) prove(p.a, 1);
    for (const r of seen.filter(r => r.kind === 'back')) flat.forEach((b, k) => {
      if (Math.abs(b.r.i - r.i) > 1) return; // kolom angkanya bisa bergeser satu baris dari labelnya
      for (let n = Math.max(0, k - 5); n < k; n++) {
        const p = flat[n];
        if (r.i - p.r.i > 5 || !(around(p.r, ['cash', 'card']) || !/[A-Z]{3}/.test(p.r.label) || PAY.test(p.r.label))) continue;
        if (!b.a) { if (['cash', 'card'].includes(p.r.kind)) prove(p.a, 2); } else if (flat.slice(0, n).some(x => x.a && x.a === p.a - b.a)) prove(p.a - b.a, 5);
      }
    });
    for (const s of seen.filter(r => r.kind === 'part' || /\bNETTO\b/.test(r.label))) {
      const start = value(s);
      let sums = [start];
      for (const r of start ? seen.slice(s.i + 1, s.i + 9) : []) {
        const x = r.got.length ? last(r) : null;
        if (r.kind === 'back') break;
        if (!x || !x.a) continue;
        if (sums.slice(1).some(v => Math.abs(v - x.a) <= (c.dec ? 0 : 1))) { prove(x.a, 4); sums = [x.a]; } // diteruskan: masih bisa ada pembulatan sesudahnya
        else if (r.kind === 'cash' || r.kind === 'card') break;
        else if (sums.length < 64) sums = sums.concat(sums.map(v => v + (x.minus || r.kind === 'less' ? -x.a : x.a)));
      }
    }

    const pool = [...of('best', 'good', 'fair', 'part', 'cash', 'card'), ...[...proof].filter(([a, n]) => n > 2 && times(a)).map(([a]) => ({ a, i: flat.find(x => x.a === a).r.i, kind: '' }))].filter(x => x.a > 0);
    const rank = x => (TRUST[x.kind] || 0) + (x.kind === 'cash' || x.kind === 'card' && proof.get(x.a) < 3 ? 0 : proof.get(x.a) || 0) + (times(x.a) > 1 ? 1 : 0) + x.i / (list.length * 2);
    const pick = pool.sort((x, y) => rank(y) - rank(x))[0];
    if (pick) {
      // Hanya ada subtotal: angka tanpa keterangan sesudahnya yang sedikit lebih besar adalah totalnya.
      const after = pick.kind === 'part' && seen.slice(pick.i + 1).find(r => r.got.length && !/[A-Z]{3}/.test(r.label) && last(r).a > pick.a && last(r).a < pick.a * 1.35);
      if (after) return { a: last(after).a, sure: false };
      const round = [...proof.keys()].find(a => Math.abs(a - pick.a) <= Math.min(pick.a * .02, c.dec ? c.unit * .05 : 500)); // yang dibayar beda sedikit karena pembulatan
      const a = proof.has(pick.a) || !round ? pick.a : round;
      return { a, sure: (proof.get(a) || 0) > 2 || times(a) > 1 };
    }
    const rest = flat.filter(x => !['back', 'skip', 'less'].includes(x.r.kind)).map(x => x.a);
    return { a: rest.length ? Math.max(...rest) : 0, sure: false };
  }

  /* ---------- tanggal ---------- */

  const MONTH = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, mei: 5, jun: 6, jul: 7, aug: 8, agu: 8, agt: 8, ags: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, des: 12 };
  const MON = Object.keys(MONTH).join('|'), LATER = /\b(EXP\w*|VALID|BERLAKU|UNTIL|HINGGA|SAMPAI|PROMO|LAHIR|BIRTH|TEMPO|PENGUKUHAN|PKP)\b/;
  const DAY = new RegExp(`(?<!\\d)(?=(?:(20\\d\\d)\\s?[-/.]\\s?(\\d{1,2})\\s?[-/.]\\s?(\\d{1,2})|(\\d{1,2})\\s?[-/.]\\s?(\\d{1,2})\\s?[-/.]\\s?(20\\d\\d|\\d\\d)|(\\d{1,2})[\\s\\-/.]*(${MON})[a-z]*[\\s\\-/.,']*(20\\d\\d|\\d\\d)|(${MON})[a-z]*\\.?\\s*(\\d{1,2})(?:st|nd|rd|th)?[\\s,]+(20\\d\\d))(?!\\d))`, 'gi'); // (?=) supaya '19- 18/01/2018' tetap ketemu tanggalnya

  // '12/11/26' bisa 12 November atau 11 Desember. Urutan yang lazim di negara mata uangnya dicoba lebih dulu, dan yang jatuh di masa depan dibuang.
  function when(list, c, now) {
    const oldest = C.addDays(now, -3 * 366), us = ['USD', 'PHP'].includes(c.code), east = ['JPY', 'KRW', 'CNY', 'TWD'].includes(c.code);
    const found = list.filter(r => !LATER.test(plain(r.text))).flatMap(r => [...r.text.matchAll(DAY)].sort((a, b) => /20\d\d/.test(b[0] + b.slice(1).join(' ')) - /20\d\d/.test(a[0] + a.slice(1).join(' '))));
    const good = ([y, m, d]) => { const s = `${String(y).length === 2 ? '20' + y : y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`; return C.isDate(s) && s <= now && s >= oldest ? s : ''; };
    const first = ways => { for (const m of found) for (const w of ways(m)) { const s = good(w); if (s) return s; } return ''; };
    return first(([, y1, m1, d1, a, b, y, d3, mon3, y3, mon4, d4, y4]) => y1 ? [[y1, m1, d1]] : mon3 ? [[y3, MONTH[mon3.toLowerCase()], d3]] : mon4 ? [[y4, MONTH[mon4.toLowerCase()], d4]]
      : east && y.length === 2 ? [[a, b, y], [y, b, a]] : us ? [[y, a, b], [y, b, a]] : [[y, b, a], [y, a, b]])
      || first(m => m[6] && m[6].length === 2 ? [[m[4], m[5], m[6]]] : []); // '26-12-28'
  }

  /* ---------- nama toko ---------- */

  // Di struk sering tertulis nama perusahaannya, padahal yang dikenal orang mereknya.
  const BRANDS = [['Indomaret', 'indomar(et|co)'], ['Alfamart', 'alfa ?mart|sumber alfaria'], ['Alfamidi', 'alfa ?midi|midi utama'], ['Superindo', 'super ?indo'], ['Hypermart', 'hypermart'], ['Transmart', 'transmart|carrefour'], ['Lotte Mart', 'lotte ?(mart|grosir)'],
    ['Circle K', 'circle ?k'], ['FamilyMart', 'family ?mart'], ['Lawson', 'lawson'], ['McDonald’s', 'mc ?donald|rekso nasional'], ['KFC', 'kfc|kentucky fried|fast ?food indonesia'], ['Starbucks', 'starbucks|sari coffee'], ['Pizza Hut', 'pizza hut|sari ?melati'],
    ['HokBen', 'hok ?ben|hoka hoka'], ['Kopi Kenangan', 'kopi kenangan'], ['Janji Jiwa', 'janji jiwa'], ['Mixue', 'mixue'], ['Watsons', 'watsons?|duta intidaya'], ['Guardian', 'guardian'], ['Kimia Farma', 'kimia farma'], ['Apotek K-24', 'k-?24'], ['Miniso', 'miniso'], ['Gramedia', 'gramedia'], ['Pertamina', 'pertamina|spbu'], ['Uniqlo', 'uniqlo']]
    .map(([name, words]) => [name, new RegExp(`(?<![a-z])(${words})(?![a-z])`, 'i')]);
  const FIRM = /\b(PT|CV|UD|TBK|SDN|BHD|S\/B|LTD|LIMITED|PTE|PLT|INC|LLC|CORP|GMBH|ENTERPRISE|TRADING)\b/;
  const PLACE = /\b(JL|JLN|JALAN|JI|JIN|LRG|LORONG|GANG|GG|RT|RW|KEL|KEC|KAB|BLOK|BLOCK|RUKO|LT|LANTAI|FLOOR|FLR|LEVEL|LOT|UNIT|TAMAN|TMN|BANDAR|STREET|ROAD|AVENUE|TEL|TELP|TLP|PHONE|FAX|HP|WA|HOTLINE|NPWP|REG|ROC|GST|SST|ID|WWW|HTTPS?|COM|EMAIL|INSTAGRAM|IG|MALL|PLAZA)\b|@|\d{5}/;
  const TALK = /\b(STRUK|RECEIPT|RESIT|INVOICE|TAX|BILL|NOTA|CASH(?! ?&)|CREDIT|DATE|TGL|TANGGAL|WAKTU|TIME|JAM|HOURS|BUKA|OPEN|WELCOME|SELAMAT|DATANG|THANK\w*|TERIMA|KASIH|ORDER|TABLE|MEJA|CASHIER|KASIR|COPY|CUSTOMER|SERVER|WAITER|GUEST|CHECK|NO|TRX|TRANSAKSI|TRANSFER|BERHASIL|SUCCESS\w*|DUPLICATE|REPRINT|MEMBER|QUEUE|ANTRIAN|PAX|QTY|ITEM|HARGA|PRICE|DELIVERED|OPERATED|OWNED|MANAGED|GOODS|SOLD)\b/;
  const PAYEE = /^\s*(?:nama\s)?(?:merchant|penerima|kepada|tujuan|nama toko|outlet|store|paid to|recipient)\b(?:\s*:\s*|\s{2,})(\S.{2,})$/i; // bukti transfer atau QRIS
  const PRICED = /\d[.,]\d{2,3}(?!\d)/;

  function shop(list) {
    for (const r of list) { const m = PAYEE.exec(r.text); if (m && name(m[1]) && !TALK.test(m[1].toUpperCase()) && !PLACE.test(m[1].toUpperCase())) return name(m[1]); }
    const quiet = list.filter(r => !PRICED.test(r.text)); // 'Starbucks' di daftar belanja Indomaret bukan nama tokonya
    for (const r of quiet) for (const [brand, re] of BRANDS) if (re.test(r.text)) return brand;
    const mid = [...list].map(r => r.h).sort((a, b) => a - b)[list.length >> 1] || 1, picks = [];
    for (const [i, r] of list.slice(0, 9).entries()) {
      const up = r.text.toUpperCase().replace(/\([^)]*\)?/g, ' '), letters = (up.match(/[A-Z]/g) || []).length, firm = FIRM.test(up), n = name(r.text);
      if (i && PRICED.test(up) && !firm) break; // sudah masuk daftar barang
      if (firm && !/\p{L}/u.test(n.replace(/enterprise|trading/gi, ''))) { const was = picks.find(x => x.i === i - 1); if (was) was.score += .8; continue; } // 'SDN BHD' di baris kedua: namanya di baris atasnya
      if (!/\p{L}{3}|\p{L}\P{L}*\p{L}/u.test(n) || letters < up.replace(/\s/g, '').length * .5 || (PLACE.test(up) && !firm) || TALK.test(up)) continue;
      picks.push({ i, n, score: Math.min(2.5, r.h / mid) + (firm ? .8 : 0) - i * .3 });
    }
    return picks.length ? picks.sort((a, b) => b.score - a.score)[0].n : '';
  }

  // 'PT. SUMBER REJEKI MAKMUR, TBK' -> 'Sumber Rejeki Makmur'
  function name(text) {
    const s = text.replace(/\([^)]*\)?/g, ' ').replace(/\bS\/B\b/gi, ' ').replace(/[^\p{L}\d&'’.\- ]+/gu, ' ').split(/\s+/).filter(w => w && !/^(PT|CV|UD|TBK|SDN|BHD|LTD|PTE|PLT|INC|LLC|CO|CORP)\.?$/i.test(w) && !/^[.\-'’&]+$/.test(w) && !/^\d{5,}/.test(w));
    const caps = s.join('') === s.join('').toUpperCase();
    let out = '';
    for (const w of s) {
      const next = caps && /[AEIOU]/.test(w) && w.length > (s.length > 1 ? 1 : 3) && !/\d|\.\w/.test(w) ? w[0] + w.slice(1).toLowerCase() : w;
      if (out && (out + next).length > 30) break;
      out += (out ? ' ' : '') + next;
    }
    return out.replace(/[.\-\s]+$/, '');
  }

  /* ---------- mata uang ---------- */

  const MARK = new Map(C.LIST.flatMap(c => [[c.code, c.code], ...[c.pre, c.post].map(x => x.trim().toUpperCase()).filter(x => x && !/^(R|KR\.?)$/.test(x)).map(x => [x, c.code])]).reverse()); // dibalik: '¥' dan '$' jadi milik yang lebih umum
  const LAND = [['MYR', /\b(SDN|BHD|MALAYSIA|KUALA LUMPUR|RINGGIT)\b/], ['SGD', /\b(PTE|SINGAPORE)\b/], ['HKD', /HONG ?KONG/], ['TWD', /TAIWAN|TAIPEI/], ['AUD', /AUSTRALIA|\bABN\b/], ['NZD', /NEW ZEALAND/], ['CAD', /CANADA/], ['THB', /THAILAND|BANGKOK|\bBAHT\b/], ['JPY', /\bJAPAN\b|TOKYO|OSAKA/], ['KRW', /\bKOREA\b|SEOUL/], ['PHP', /PHILIPPINES|MANILA/], ['VND', /VIET ?NAM|HANOI/], ['GBP', /UNITED KINGDOM|LONDON/], ['AED', /DUBAI/], ['SAR', /SAUDI|MAKKAH|MECCA|RIYADH/]];

  // Belanja di luar negeri: dikenali dari tanda yang menempel di angkanya ('RM 12.50'), atau dari nama negaranya.
  // Kalau tanda mata uang utama ada di mana pun, struknya dianggap dalam mata uang utama.
  function coin(list, main) {
    const votes = new Map(), all = list.map(r => r.text.toUpperCase()).join('\n'), land = (LAND.find(l => l[1].test(all)) || [])[0];
    const cents = (all.match(/\d[.,]\d{2}(?![\d.,])/g) || []).length, thousands = (all.match(/\d[.,]\d{3}(?!\d)/g) || []).length;
    const fits = c => c && (c.dec ? cents > thousands : thousands >= cents); // 'Otak-otak Singapore 22.000' tetap rupiah
    if (new RegExp(`\\b${main.code}\\b`).test(all) || (main.code === 'IDR' && /\bRP\b|\bRP\.?\s?\d|\bNPWP\b|\bPPN\b|RUPIAH/.test(all))) return main;
    for (const m of all.matchAll(/(?<![\w$])([A-Z]{0,3}\$|[€£¥₩฿₱₫₹₺]|[A-Z]{2,3})(?:\s?[.:]?\s?)(?=\d+[.,]?\d)/g)) {
      let code = MARK.get(m[1]);
      if (m[1] === '$') code = main.pre.includes('$') ? main.code : land && C.find(land).dec ? land : 'USD';
      if (m[1] === '¥' && main.code === 'CNY') code = 'CNY';
      if (code) votes.set(code, (votes.get(code) || 0) + 1);
    }
    if (votes.has(main.code)) return main;
    // Tanda di angkanya sudah cukup. Kalau cuma nama negara atau 'RM' di judul kolom, bentuk angkanya harus tidak cocok dengan mata uang utama.
    const marked = [...votes].sort((a, b) => b[1] - a[1]).map(v => C.find(v[0])).find(fits);
    return marked || (!fits(main) && [land, /\bRM\b/.test(all) && 'MYR'].map(C.find).find(fits)) || main;
  }

  /* Hasil lengkapnya: jumlah a (satuan terkecil mata uang cur), tanggal d, dan nama toko n. Yang tidak ketemu dikosongkan.
     sure = angkanya cocok dengan hitungan di struknya, atau tercetak lebih dari sekali. Selain itu perlu dicek. */
  function read(lines, { main = C.cur(), now = C.today() } = {}) {
    const list = rows(lines), c = coin(list, main);
    return { ...total(list, c), cur: c.code, d: when(list, c, now), n: shop(list) };
  }

  return { rows, amounts, total, when, shop, name, coin, read };
});
