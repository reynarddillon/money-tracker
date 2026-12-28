// Berkas: ekspor Excel, PDF, CSV, cadangan, dan impor CSV.
// Semua dibuat langsung di perangkat, tanpa internet dan tanpa pustaka luar.
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./inti.js') : root.MT.core, node ? require('./simpan.js') : root.MT.store);
  if (node) module.exports = api; else root.MT.files = api;
})(typeof self !== 'undefined' ? self : globalThis, function (C, S) {
  'use strict';

  const enc = new TextEncoder();
  const fail = code => Object.assign(new Error(code), { code });
  const { tr } = C, KIND = () => ({ out: tr`Expense`, in: tr`Income`, move: tr`Transfer`, adj: tr`Adjustment` });
  const day = d => `${C.shortDate(d)} ${d.slice(0, 4)}`;
  const major = n => n === null ? null : n / C.cur().unit; // di berkas, jumlah ditulis seperti di dunia nyata: 4.5, bukan 450 sen

  /* ---------- isi laporan, dipakai Excel dan PDF ----------
     ctx = { cfg, txs, from, to, wallet, type, cat, q, label, now } */

  // Dompet valas dilaporkan dalam mata uangnya sendiri, sama seperti di layar. Isinya selesai disusun sebelum `await` pertama,
  // jadi mata uang utama sudah kembali sebelum layar sempat digambar ulang.
  const lensed = make => ctx => {
    const { txs, wallets, cur } = C.lens(ctx.txs, ctx.cfg.wallets, ctx.wallet), home = C.cur().code;
    C.use(cur.code);
    try { return make({ ...ctx, txs, cfg: { ...ctx.cfg, wallets } }); } finally { C.use(home); }
  };

  function report(ctx) {
    const { cfg } = ctx, m = C.mutasi(ctx.txs, cfg, ctx);
    const seen = m.rows.map(r => r.tx), by = type => C.byCategory(seen, cfg.cats, { from: ctx.from, to: ctx.to, type });
    const row = ({ tx: t, delta, saldo }) => ({
      t, delta, saldo,
      // Di gabungan semua dompet, pindahan tidak mengubah saldo, jadi jumlahnya ditulis di keterangan.
      text: C.title(t, cfg, ctx.wallet) + (t.t === 'move' && !delta ? `, ${C.cash(t.a)}` : ''),
      cat: t.t === 'in' || t.t === 'out' ? C.nameOf(cfg.cats, t.c) : '',
      wallet: C.nameOf(cfg.wallets, t.w) || C.nameOf(cfg.wallets, t.w2),
      in: delta > 0 ? delta : null, out: delta < 0 ? -delta : null,
    });
    const sum = [];
    if (!m.filtered) sum.push([tr`Opening balance`, m.open]);
    sum.push([tr`Money in`, m.in], [tr`Money out`, m.out]);
    if (m.move) sum.push([ctx.wallet || m.filtered ? tr`Transfers` : tr`Loans`, m.move]);
    if (m.adj) sum.push([tr`Adjustments`, m.adj]);
    if (m.fx) sum.push([tr('Exchange rates|sum'), m.fx]);
    if (!m.filtered) sum.push([tr`Closing balance`, m.close + m.fx]);
    const filter = [ctx.type && KIND()[ctx.type].toLowerCase(), ctx.cat && (C.nameOf(cfg.cats, ctx.cat) || tr`Uncategorized`), ctx.q && tr`matching "${ctx.q}"`].filter(Boolean);
    return {
      m, sum, rows: m.rows.map(row), out: by('out'), in: by('in'),
      wallet: ctx.wallet ? C.nameOf(cfg.wallets, ctx.wallet) : tr`All wallets`,
      unit: tr`Amounts in ${C.cur().name} (${C.cur().code})`,
      note: filter.length ? tr`Only ${filter.join(', ')}` : '',
    };
  }

  const catName = r => r.cat ? r.cat.name : tr`Uncategorized`;

  function fileName(ctx, ext) {
    const { from, to } = ctx, month = from.endsWith('-01') && C.addDays(to, 1).endsWith('-01') && from.slice(0, 7) === to.slice(0, 7);
    const span = month ? from.slice(0, 7) : from.endsWith('-01-01') && to === `${from.slice(0, 4)}-12-31` ? from.slice(0, 4) : from === to ? from : `${from}-${tr`to`}-${to}`;
    const wallet = ctx.wallet ? '-' + (C.nameOf(ctx.cfg.wallets, ctx.wallet).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || tr`Wallet`.toLowerCase()) : '';
    return `${tr('statement|file')}-${span}${wallet}.${ext}`;
  }

  /* ---------- zip ---------- */

  const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc32 = u => { let c = ~0; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

  // null kalau browsernya belum mendukung; pemanggil menyimpan isinya apa adanya.
  async function squeeze(bytes, format) {
    try { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream(format))).arrayBuffer()); } catch (e) { return null; }
  }

  function join(parts) {
    const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  async function zip(files) {
    const body = [], list = [];
    const le = fields => { const u = new Uint8Array(fields.reduce((s, [size]) => s + size, 0)), v = new DataView(u.buffer); let at = 0; for (const [size, n] of fields) { size === 4 ? v.setUint32(at, n, true) : v.setUint16(at, n, true); at += size; } return u; };
    let at = 0;
    for (const [name, text] of files) {
      const raw = enc.encode(text), small = await squeeze(raw, 'deflate-raw'), use = small && small.length < raw.length, data = use ? small : raw, fn = enc.encode(name);
      const info = [[2, 20], [2, 0x800], [2, use ? 8 : 0], [2, 0], [2, 33], [4, crc32(raw)], [4, data.length], [4, raw.length], [2, fn.length], [2, 0]];
      const head = le([[4, 0x04034b50], ...info]);
      body.push(head, fn, data);
      list.push(le([[4, 0x02014b50], [2, 20], ...info, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]]), fn);
      at += head.length + fn.length + data.length;
    }
    const dir = join(list);
    return join([...body, dir, le([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, dir.length], [4, at], [2, 0]])]);
  }

  /* ---------- Excel ---------- */

  const xml = s => String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const XMLNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  // Nomor gaya di styles.xml, urutannya harus sama dengan <cellXfs> di bawah.
  const ST = { text: 0, head: 1, headNum: 2, date: 3, num: 4, title: 5, soft: 6, pct: 7, numBold: 8, bold: 9, count: 10 };
  const styles = money => `${HEAD}<styleSheet xmlns="${XMLNS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="d\\ mmm\\ yyyy"/></numFmts>`
    + '<fonts count="4"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="15"/><name val="Calibri"/><family val="2"/></font><font><sz val="11"/><color rgb="FF6B6B6B"/><name val="Calibri"/><family val="2"/></font></fonts>'
    + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF0F0F0"/><bgColor indexed="64"/></patternFill></fill></fills>'
    + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFBDBDBD"/></bottom><diagonal/></border></borders>'
    + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11">'
    + [[0, 0], [0, 1, 1], [0, 1, 1, 'right'], [164, 0, 0, 'left'], [money, 0], [0, 2], [0, 3], [9, 0], [money, 1], [0, 1], [3, 0]].map(([fmt, font, head, align]) =>
      `<xf numFmtId="${fmt}" fontId="${font}" fillId="${head ? 2 : 0}" borderId="${head ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1"${head ? ' applyFill="1" applyBorder="1"' : ''}${align ? ` applyAlignment="1"><alignment horizontal="${align}"/></xf>` : '/>'}`).join('')
    + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

  const A = i => String.fromCharCode(65 + i);
  const serial = d => C.toN(d) + 25569; // hitungan hari Excel

  // rows: larik sel; sel = null | teks | angka | [isi, gaya]
  function sheet({ rows, widths, table }, text) {
    const body = rows.map((cells, r) => `<row r="${r + 1}">${cells.map((cell, c) => {
      const [v, style] = Array.isArray(cell) ? cell : [cell, typeof cell === 'number' ? ST.num : ST.text];
      if (v === null || v === undefined || v === '') return '';
      return typeof v === 'number' ? `<c r="${A(c)}${r + 1}" s="${style}"><v>${v}</v></c>` : `<c r="${A(c)}${r + 1}" s="${style}" t="s"><v>${text(v)}</v></c>`;
    }).join('')}</row>`).join('');
    const ref = `A1:${A(widths.length - 1)}${rows.length}`;
    return `${HEAD}<worksheet xmlns="${XMLNS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="${ref}"/><sheetViews><sheetView workbookViewId="0"${table ? ' tabSelected="1"' : ' showGridLines="0"'}>`
      + (table ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' : '')
      + `</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>`
      + (table ? `<autoFilter ref="${ref}"/>` : '')
      + `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${table ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  }

  async function xlsx(ctx) {
    const { cfg } = ctx, r = report(ctx), h = (...names) => names.map(n => [n, ST.head]), hn = (...names) => names.map(n => [n, ST.headNum]);
    const main = [[...h(tr`Date`, tr`Type`, tr`Category`, tr`Note`, tr`Wallet`), ...hn(tr`Money in`, tr`Money out`, tr`Balance`)]];
    if (!r.m.filtered) main.push([[serial(ctx.from), ST.date], null, null, tr`Opening balance`, null, null, null, major(r.m.open)]);
    for (const x of r.rows) main.push([[serial(x.t.d), ST.date], KIND()[x.t.t], x.cat, x.t.n || !x.cat ? x.text : null, x.wallet, major(x.in), major(x.out), major(x.saldo)]);

    const recap = [[[`${tr`Summary`} ${ctx.label}`, ST.title]], [[[r.wallet, r.unit, r.note].filter(Boolean).join('. '), ST.soft]], []];
    for (const [name, v] of r.sum) recap.push(name === tr`Closing balance` ? [[name, ST.bold], [major(v), ST.numBold]] : [name, major(v)]);
    for (const [name, list] of [[tr`Spending by category`, r.out], [tr`Income by category`, r.in]]) {
      if (list.length) recap.push([], [...h(name), ...hn(tr`Transactions`, tr`Total`, tr('Share|part'))], ...list.map(k => [catName(k), [k.count, ST.count], major(k.total), [k.share, ST.pct]]));
    }

    const sheets = [
      { name: tr`Statement`, rows: main, widths: [13, 13, 20, 38, 14, 16, 16, 17], table: true },
      { name: tr`Summary`, rows: recap, widths: [34, 17, 17, 10] },
    ];
    const months = C.series(r.m.rows.map(x => x.tx), [], { gran: 'year', from: ctx.from, to: ctx.to, days: C.diffDays(ctx.from, ctx.to) + 1 }).filter(b => b.count);
    if (ctx.from.slice(0, 7) !== ctx.to.slice(0, 7)) {
      sheets.push({ name: tr`By month`, widths: [20, 17, 17, 17], rows: [[...h(tr`Month`), ...hn(tr`Money in`, tr`Money out`, tr`Net`)], ...months.map(b => [C.periodLabel(C.period('month', b.from, 1)), major(b.in), major(b.out), major(b.in - b.out)])] });
    }

    const index = new Map(), text = s => { const k = String(s); if (!index.has(k)) index.set(k, index.size); return index.get(k); };
    const parts = sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s, text)]);
    const strings = `${HEAD}<sst xmlns="${XMLNS}" uniqueCount="${index.size}">${[...index.keys()].map(k => `<si><t xml:space="preserve">${xml(k)}</t></si>`).join('')}</sst>`;
    const REL_DOC = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    return zip([
      ['[Content_Types].xml', `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${REL_DOC}sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${REL_DOC}worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${REL_DOC}styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="${REL_DOC}sharedStrings+xml"/></Types>`],
      ['_rels/.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${HEAD}<workbook xmlns="${XMLNS}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${sheets[0].name}!$A$1:$H$${main.length}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="0">${sheets[0].name}!$1:$1</definedName></definedNames></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId${sheets.length + 2}" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`],
      ['xl/styles.xml', styles(C.cur().dec ? 4 : 3)], ['xl/sharedStrings.xml', strings], ...parts,
    ]);
  }

  /* ---------- PDF ----------
     Memakai Helvetica bawaan pembaca PDF, jadi filenya kecil. Lebar huruf di bawah untuk kode 32 sampai 126. */

  const W1 = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const W2 = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
  const WIDE = { 133: 1000, 145: 222, 146: 222, 147: 333, 148: 333, 149: 350, 151: 1000, 160: 278, 183: 278 };
  const CP = { '€': 128, '‚': 130, '„': 132, '…': 133, 'Š': 138, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '−': 150, '—': 151, '™': 153, 'š': 154, 'œ': 156, 'ž': 158, 'Ÿ': 159 };

  // Huruf yang tidak ada di font ini diganti huruf dasarnya (ż jadi z); yang tidak punya (emoji, kanji) dilepas.
  const BASE = { ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i' };
  const code = ch => { const c = ch.codePointAt(0); return (c >= 32 && c < 127) || (c >= 160 && c < 256) ? c : CP[ch] || 0; };
  const bytes = s => [...String(s).normalize('NFC')].map(ch => code(ch) || code(BASE[ch] || ch.normalize('NFD')[0])).filter((c, i, all) => c && !(c === 32 && all.slice(0, i).filter(Boolean).pop() === 32));
  const says = (s, other) => bytes(s).some(c => c !== 32) ? s : other; // nama yang hurufnya habis dilepas diganti keterangan lain
  const wide = (b, size, bold) => b.reduce((s, c) => s + (c < 127 ? (bold ? W2 : W1)[c - 32] : WIDE[c] || 556), 0) * size / 1000;
  const latin = b => { let s = ''; for (const c of b) s += c > 126 ? '\\' + c.toString(8) : c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : String.fromCharCode(c); return s; };

  function fit(s, max, size, bold) {
    let b = bytes(s);
    while (b.length && b[0] === 32) b = b.slice(1);
    if (wide(b, size, bold) <= max) return b;
    while (b.length && wide([...b, 133], size, bold) > max) b.pop();
    return [...b, 133];
  }

  async function pdf(ctx) {
    const r = report(ctx), L = 42, R = 553, INK = 0.09, SOFT = 0.42, RED = '0.753 0.208 0.227', pages = [], cur = C.cur();
    // Lambang yang tidak ada di font (₹, ₩, zł) ditulis sebagai kodenya.
    const cash = [...cur.pre + cur.post].every(code) ? C.cash : n => C.wrap(C.num(n), { pre: `${cur.code} `, post: '' });
    let page, y;
    const put = s => page.push(s);
    const f = n => String(Math.round(n * 100) / 100);
    const text = (s, x, yy, { size = 9, bold, right, gray = INK, max = 400 } = {}) => {
      const b = fit(s, max, size, bold);
      put(`${gray} g BT /F${bold ? 2 : 1} ${size} Tf ${f(right ? x - wide(b, size, bold) : x)} ${f(yy)} Td (${latin(b)}) Tj ET`);
      return wide(b, size, bold);
    };
    const line = (yy, gray = 0.85, w = 0.5) => put(`${gray} G ${w} w ${L} ${f(yy)} m ${R} ${f(yy)} l S`);
    const open = () => { page = []; pages.push(page); y = 792; };

    open();
    text(tr`Statement`, L, y, { size: 22, bold: true });
    text(ctx.label, R, y + 5, { size: 11, bold: true, right: true });
    text(`${day(ctx.from)} – ${day(ctx.to)}`, R, y - 9, { right: true, gray: SOFT });
    y -= 16;
    text(`${says(r.wallet, tr`One wallet`)}. ${r.unit}`, L, y, { size: 10, gray: SOFT });
    if (r.note) { y -= 13; text(r.note, L, y, { gray: SOFT, max: R - L }); }
    y -= 30;
    const gap = (R - L) / r.sum.length, size1 = Math.min(11, 11 * (gap - 8) / Math.max(...r.sum.map(([, v]) => wide(bytes(cash(v)), 11, true)))); // dikecilkan, bukan dipotong
    r.sum.forEach(([name, v], i) => { text(name, L + i * gap, y, { gray: SOFT }); text(cash(v), L + i * gap, y - 15, { size: Math.floor(size1 * 10) / 10, bold: true }); });
    y -= 44;

    // Lebar kolom angka mengikuti angka terpanjang, sisanya untuk keterangan.
    const many = !ctx.wallet, span = (k, first = 0) => Math.max(50, ...[first, ...r.rows.map(x => x[k] || 0)].map(n => wide(bytes(C.num(n)), 9))) + 14;
    const cols = { text: L + 58, saldo: R, out: R - span('saldo', r.m.open) };
    cols.in = cols.out - span('out'); cols.wallet = cols.in - span('in') - 44;
    const textMax = (many ? cols.wallet : cols.in - span('in')) - cols.text - 10;
    const head = () => {
      text(tr`Date`, L, y, { bold: true }); text(tr`Description`, cols.text, y, { bold: true });
      if (many) text(tr`Wallet`, cols.wallet, y, { bold: true });
      for (const [k, name] of [['in', tr`Money in`], ['out', tr`Money out`], ['saldo', tr`Balance`]]) text(name, cols[k], y, { bold: true, right: true });
      line(y - 6, 0.09, 0.8);
      y -= 19;
    };
    const need = (space, after) => { if (y - space < 50) { open(); if (after) after(); } };

    head();
    if (!r.m.filtered) { text(day(ctx.from), L, y); text(tr`Opening balance`, cols.text, y); text(C.num(r.m.open), cols.saldo, y, { right: true }); line(y - 5.5); y -= 16; }
    for (const x of r.rows) {
      need(0, head);
      text(day(x.t.d), L, y);
      const cat = says(x.cat, ''), name = says(x.text, cat || KIND()[x.t.t]), used = text(name, cols.text, y, { max: textMax });
      if (cat && name !== cat && textMax - used > 40) text(cat, cols.text + used + 7, y, { gray: SOFT, max: textMax - used - 7 });
      if (many) text(x.wallet, cols.wallet, y, { max: 50 });
      if (x.in) text(C.num(x.in), cols.in, y, { right: true });
      if (x.out) text(C.num(x.out), cols.out, y, { right: true });
      text(C.num(x.saldo), cols.saldo, y, { right: true });
      line(y - 5.5);
      y -= 16;
    }
    if (!r.rows.length) { text(tr`No transactions in this period.`, L, y, { gray: SOFT }); y -= 16; }

    for (const [name, list, top] of [[tr`Spending by category`, r.out, true], [tr`Income by category`, r.in, false]]) {
      if (!list.length) continue;
      y -= 18; need(60);
      text(name, L, y, { size: 12, bold: true });
      y -= 22;
      list.forEach((k, i) => {
        need(0);
        text(says(catName(k), tr`Other name`), L, y, { max: 120 });
        put(`0.93 g 172 ${f(y - 0.5)} 220 7 re f ${top && !i ? RED + ' rg' : '0.25 g'} 172 ${f(y - 0.5)} ${f(Math.max(1.5, 220 * k.total / list[0].total))} 7 re f`);
        text(`${Math.round(k.share * 100)}%`, 432, y, { right: true, gray: SOFT });
        text(k.count === 1 ? tr`once` : tr`${k.count} times`, 484, y, { right: true, gray: SOFT });
        text(C.num(k.total), R, y, { right: true });
        y -= 17;
      });
    }

    pages.forEach((p, i) => {
      page = p;
      text(tr`Made with Money Tracker on ${day(ctx.now)}. A personal record, not a bank document.`, L, 28, { size: 8, gray: SOFT });
      text(tr`Page ${i + 1} of ${pages.length}`, R, 28, { size: 8, gray: SOFT, right: true });
    });

    // Rangkai jadi file: katalog, daftar halaman, dua font, info, lalu tiap halaman beserta isinya.
    const out = [], offsets = [];
    let size = 0;
    const add = u => { const b = typeof u === 'string' ? enc.encode(u) : u; out.push(b); size += b.length; };
    const obj = (body, stream) => { offsets.push(size); add(`${offsets.length} 0 obj\n${body}\n`); if (stream) { add('stream\n'); add(stream); add('\nendstream\n'); } add('endobj\n'); };
    add('%PDF-1.4\n%\u00e2\u00e3\n');
    obj(`<< /Type /Catalog /Pages 2 0 R /Lang (${tr.lang}) >>`);
    obj(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`);
    for (const name of ['Helvetica', 'Helvetica-Bold']) obj(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`);
    obj(`<< /Title (${latin(bytes(`${tr`Statement`} ${ctx.label}`))}) /Creator (Money Tracker) >>`);
    for (const [i, p] of pages.entries()) {
      const raw = enc.encode(p.join('\n')), small = await squeeze(raw, 'deflate'), data = small || raw;
      obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`);
      obj(`<< /Length ${data.length}${small ? ' /Filter /FlateDecode' : ''} >>`, data);
    }
    const start = size;
    add(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    return join(out);
  }

  /* ---------- CSV ---------- */

  // Teks yang diawali = + - @ bisa dijalankan Excel sebagai rumus, jadi diberi tanda petik di depan.
  const cell = v => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

  function csv(ctx) {
    const { cfg } = ctx, w = id => id ? C.nameOf(cfg.wallets, id) : '';
    const lines = [[tr`Date`, tr`Type`, tr`Category`, tr`Note`, tr`Amount`, tr`Currency`, tr`Wallet`, tr`To wallet`, tr`Balance`]];
    for (const { tx: t, saldo } of C.mutasi(ctx.txs, cfg, ctx).rows) lines.push([t.d, KIND()[t.t], C.nameOf(cfg.cats, t.c), t.n, major(t.a), C.cur().code, w(t.w), w(t.w2), major(saldo)]);
    return '\uFEFF' + lines.map(l => l.map(cell).join(',')).join('\r\n') + '\r\n';
  }

  function split(text) {
    let s = text.replace(/^\uFEFF/, ''), sep = (/^sep=(.)\r?\n/i.exec(s) || [])[1];
    if (sep) s = s.replace(/^.*\r?\n/, '');
    else { const head = s.split(/\r?\n/, 1)[0], n = c => head.split(c).length; sep = [',', ';', '\t'].reduce((a, b) => n(b) > n(a) ? b : a); }
    const rows = [[]];
    let v = '', quoted = false;
    const end = () => { rows[rows.length - 1].push(v.trim()); v = ''; };
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted) { if (c !== '"') v += c; else if (s[i + 1] === '"') { v += c; i++; } else quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === sep) end();
      else if (c === '\n') { end(); rows.push([]); }
      else if (c !== '\r') v += c;
    }
    end();
    return rows.filter(r => r.some(Boolean));
  }

  const DIGITS = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})/;
  // 12/28/2026: bulannya di depan. Kalau semua tanggalnya bisa dua arti, ikut kebiasaan negara mata uangnya.
  function monthFirst(list) {
    const all = list.map(s => DIGITS.exec(s)).filter(Boolean);
    return all.some(m => m[2] > 12) || (!all.some(m => m[1] > 12) && ['USD', 'PHP'].includes(C.cur().code));
  }
  function readDate(s, us) {
    const MONTH = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 }, month = x => MONTH[x.toLowerCase()];
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s), d = null;
    if (m) d = [m[1], m[2], m[3]];
    else if ((m = DIGITS.exec(s))) d = us ? [m[3], m[1], m[2]] : [m[3], m[2], m[1]];
    else if ((m = /^(\d{1,2})[-/. ]([a-z]{3})[a-z]*[-/., ]+(\d{2,4})/i.exec(s)) && month(m[2])) d = [m[3], month(m[2]), m[1]];
    else if ((m = /^([a-z]{3})[a-z]*[. ]+(\d{1,2}),? +(\d{4})/i.exec(s)) && month(m[1])) d = [m[3], month(m[1]), m[2]];
    if (!d) return null;
    const out = `${d[0].length === 2 ? '20' + d[0] : d[0]}-${String(d[1]).padStart(2, '0')}-${String(d[2]).padStart(2, '0')}`;
    return C.isDate(out) ? out : null;
  }

  const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 ^ c) >>> 0; } return a.toString(36) + b.toString(36); };
  // Judul kolom dalam bahasa Inggris atau Indonesia
  const COLS = {
    d: /\b(date|tanggal|tgl|waktu)\b/, t: /^(type|transaction type|jenis|tipe)/, c: /^(category|kategori)/, n: /^(note|description|memo|payee|details|catatan|keterangan|deskripsi|uraian)/, a: /^(amount|jumlah|nominal|nilai)/, cur: /^(currency|mata uang)/,
    in: /^(money in|paid in|credit|deposit|income|masuk|pemasukan|kredit)/, out: /^(money out|paid out|debit|withdrawal|expense|keluar|pengeluaran|debet)/, w: /^(wallet|account|dompet|akun|rekening)/, w2: /^(to|ke) (wallet|account|dompet|akun|rekening)/,
  };

  // Membaca CSV dari aplikasi ini, tracker lama, atau mutasi bank. Baris yang sudah ada di `have` dilewati.
  function readCsv(text, cfg, have, stamp) {
    const [head = [], ...rows] = split(text), at = {};
    head.forEach((h, i) => { for (const k in COLS) if (at[k] === undefined && COLS[k].test(h.toLowerCase())) { at[k] = i; break; } });
    if (at.d === undefined || (at.a === undefined && at.in === undefined && at.out === undefined)) throw fail('columns');
    const other = at.cur !== undefined && rows.map(r => (r[at.cur] || '').toUpperCase()).find(x => C.find(x) && x !== C.cur().code);
    if (other) throw Object.assign(fail('currency'), { currency: other });
    const cats = [], out = [], used = new Map(), known = new Map(), ids = new Set(have.map(t => t.id)), us = monthFirst(rows.map(r => r[at.d] || ''));
    const sign = t => [t.d, t.t, t.a, t.c || '', t.n.toLowerCase(), t.w, t.w2 || ''].join('|'), bump = (map, k) => { const n = (map.get(k) || 0) + 1; map.set(k, n); return n; };
    for (const t of have) bump(known, sign(t));
    const minus = rows.some(r => /^\D*[-−(]/.test(r[at.a] || ''));
    // Nama bawaan dikenali dalam dua bahasa ('Food' dan 'Makan'), termasuk kalau di sini sudah diganti namanya.
    const named = (list, name) => { const low = name.toLowerCase(); return list.find(x => x.name.toLowerCase() === low) || list.find(x => [S.OLD, S.STOCK].some(names => (names[x.id] || '').toLowerCase() === low)); };
    const wallet = name => name ? (named(cfg.wallets, name) || {}).id : undefined;
    const category = (name, t) => {
      if (!name) return null;
      const hit = named([...cfg.cats, ...cats].filter(k => k.t === t), name);
      if (hit) return hit.id;
      cats.push({ id: 'k-' + hash(`${t}|${name.toLowerCase()}`), name: C.cut(name, 40), icon: 'tag', t, lim: 0 });
      return cats[cats.length - 1].id;
    };
    let dup = 0, bad = 0;
    for (const r of rows) {
      const get = k => at[k] === undefined ? '' : (r[at[k]] || '').replace(/^'(?=[=+\-@])/, '');
      const d = readDate(get('d'), us), word = get('t').toLowerCase(), neg = /^\D*[-−(]/.test(get('a'));
      let a = C.parseMoney(get('a')), t = /adjust|suai/.test(word) ? 'adj' : /transfer|pindah/.test(word) && at.w2 !== undefined ? 'move' : /income|credit|deposit|masuk|kredit/.test(word) ? 'in' : /expense|debit|withdraw|[kg]eluar|debet/.test(word) ? 'out' : null; // 'peNGeluaran', 'peNYesuaian'
      if (!t && at.a === undefined) { const i = C.parseMoney(get('in')), o = C.parseMoney(get('out')); a = i || o; t = i ? 'in' : 'out'; }
      if (!t) t = minus && !neg ? 'in' : 'out';
      if (!d || !a) { bad++; continue; }
      const w = wallet(get('w')) || cfg.wallets[0].id, w2 = t === 'move' ? wallet(get('w2')) || null : null;
      if (t === 'move' && !w2) { bad++; continue; }
      const tx = { id: '', d, t, a: t === 'adj' && neg ? -a : a, c: t === 'in' || t === 'out' ? category(get('c'), t) : null, n: C.cut(get('n'), 120), w, w2, at: C.toN(d) * 864e5 + out.length, up: stamp };
      const key = sign(tx), nth = bump(used, key);
      tx.id = `i-${hash(`${key}|${nth}`)}`;
      if (ids.has(tx.id) || nth <= (known.get(key) || 0)) { dup++; continue; }
      if (!tx.c && (t === 'in' || t === 'out')) tx.c = C.guess([], t, tx.n, cfg.cats); // mutasi bank tidak punya kategori, jadi ditebak dari keterangannya
      out.push(tx);
    }
    const days = out.map(t => t.d).sort();
    return { txs: out, cats: cats.filter(k => out.some(t => t.c === k.id)), dup, bad, from: days[0], to: days[days.length - 1] };
  }

  /* ---------- cadangan ---------- */

  // cfg dan txs dalam mata uang simpannya (own() dan ownTxs()), jadi tidak ada pembulatan yang ikut tersimpan.
  const backup = (cfg, txs, saved) => JSON.stringify({ app: 'money-tracker', v: 2, saved, config: S.cleanConfig(cfg), tx: txs });

  function readBackup(text) {
    let o;
    try { o = JSON.parse(text); } catch (e) { throw fail('format'); }
    if (!o || o.app !== 'money-tracker' || !Array.isArray(o.tx)) throw fail('format');
    return { config: S.cleanConfig(o.config), txs: o.tx.filter(t => t && t.id).map(t => S.clean(t.id, t)).filter(Boolean), saved: o.saved };
  }

  return { report: lensed(report), fileName, xlsx: lensed(xlsx), pdf: lensed(pdf), csv: lensed(csv), readCsv, backup, readBackup };
});
