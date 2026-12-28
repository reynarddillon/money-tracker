// Pengingat di HP: tagihan dan utang yang jatuh tempo (sehari sebelumnya dan pada harinya), serta ajakan mencatat di malam hari.
// Juga angka untuk widget. Di sini hanya menyusun daftarnya. Yang memasangnya ke Android ada di hp.js.
(function (root, make) {
  const node = typeof module === 'object' && module.exports;
  const api = make(node ? require('./inti.js') : root.MT.core);
  if (node) module.exports = api; else root.MT.remind = api;
})(typeof self !== 'undefined' ? self : globalThis, function (C) {
  'use strict';
  const { tr } = C, MORNING = '09:00', AHEAD = 40, NIGHTS = 14; // setelah dua minggu tidak dibuka, ajakan malamnya berhenti sendiri

  // Yang harus dibayar di satu buku. Transaksi rutin yang mencatat dirinya sendiri tidak perlu diingatkan.
  function dues({ cfg, txs }, now, until) {
    const out = [];
    for (const r of cfg.rules) if (r.ask) for (const d of C.dueDates(r, until)) if (d >= now) { const name = C.title(r, cfg); out.push({ d, name, say: name, a: C.cash(C.cost(r)) }); }
    for (const x of C.debtsOf(cfg, txs, now)) if (x.due && x.left && !x.off && x.due >= now && x.due <= until) out.push({ d: x.due, name: x.who, say: x.dir === 'owe' ? tr`Your debt to ${x.who}` : tr`${x.who}’s debt to you`, a: C.cash(x.left) });
    return out;
  }

  // books = [{ cfg, txs }], clock = jam sekarang ('14:05'), night = jam ajakan malam ('' = tidak usah), hide = jumlahnya dirahasiakan.
  // Yang jatuh di hari yang sama digabung jadi satu. Id-nya tetap untuk tiap hari, jadi tidak pernah dobel.
  function plan(books, { now = C.today(), clock = '00:00', bills = true, night = '', hide = false } = {}) {
    const cur = C.cur().code, all = [], out = [];
    if (bills) for (const b of books) { C.use(b.cfg.cur); all.push(...dues(b, now, C.addDays(now, AHEAD))); }
    C.use(cur);
    const add = (kind, d, at, title, body, go) => { if (d > now || (d === now && at > clock)) out.push({ id: C.toN(d) * 4 + kind, d, at, title, body, go }); };
    for (const d of new Set(all.map(x => x.d))) {
      const list = all.filter(x => x.d === d), one = list.length === 1 && list[0];
      const body = one ? (hide ? '' : one.a) : list.map(x => hide ? x.name : `${x.name} ${x.a}`).join(', ');
      add(0, C.addDays(d, -1), MORNING, one ? tr`${one.say} is due tomorrow` : tr`${list.length} payments are due tomorrow`, body, 'rencana');
      add(1, d, MORNING, one ? tr`${one.say} is due today` : tr`${list.length} payments are due today`, body, 'rencana');
    }
    const noted = books.some(b => b.txs.some(t => t.d === now && !t.id.startsWith('r-')));
    if (night) for (let i = noted ? 1 : 0; i < NIGHTS; i++) add(2, C.addDays(now, i), night, tr`Anything to add for today?`, tr`Write down what you spent before you forget.`, 'catat');
    return out.sort((a, b) => a.d + a.at < b.d + b.at ? -1 : 1);
  }

  // Angka Home untuk lima minggu ke depan, dengan anggapan yang bertambah hanya transaksi rutin. look(cfg, txs, tanggal) = angka satu hari.
  // Dipakai widget, yang harus tetap benar walau aplikasinya tidak dibuka.
  const ahead = (cfg, txs, now, look) => Array.from({ length: 35 }, (_, i) => {
    const d = C.addDays(now, i), run = C.runRules(cfg.rules, d, 0, cfg.wallets);
    return [d, look({ ...cfg, rules: run.rules }, [...txs, ...run.txs], d)];
  });

  return { plan, ahead };
});
