const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/inti.js');
const S = require('../js/simpan.js');
const sample = require('../js/contoh.js');

function check(now) {
  const store = S.demo(sample(now)), cfg = store.config(), txs = store.txs(), { code, step } = C.cur(), at = `${code} ${now}`;
  const saldo = Object.fromEntries(cfg.wallets.map(w => [w.id, w.open]));
  assert.deepEqual([cfg.cur, cfg.base], [code, code]);
  for (const t of txs) {
    assert.ok(t.d <= now && Number.isInteger(t.a), at);
    if (t.w2 in saldo) saldo[t.w2] += t.a;
    if (t.w in saldo) saldo[t.w] += t.t === 'in' ? t.a : -t.a;
    assert.ok(!(saldo[t.w] < 0), `${at}: ${t.w} minus pada ${t.d}`);
  }
  const a = C.allowance(cfg, txs, now);
  assert.equal(a.basis, 'budget');
  assert.ok(a.perDay > 160 * step && a.perDay < 320 * step, `${at}: ${a.perDay}`);
  assert.ok(cfg.rules.some(r => C.diffDays(now, C.nextDue(r)) <= 7), at);
  assert.deepEqual(C.runRules(cfg.rules, now, 1).txs, []);
  assert.equal(C.bills(cfg, now, 7).filter(b => b.r.ask && b.days >= 0).length, 1, `${at}: satu tagihan menunggu dibayar`);
  assert.ok(C.goalsOf(cfg, txs, now).every(g => g.saved > 0 && g.left > 0), at);
  assert.deepEqual(C.debtsOf(cfg, txs, now).map(d => d.left > 0), [true, true]);
  assert.ok(C.balances(txs, cfg.wallets, now).own.jalan > 0, at);
}

test('data contoh masuk akal di tanggal berapa pun dibuka', () => {
  for (let i = 0; i < 60; i++) check(C.addDays('2026-01-28', i * 13));
});

test('data contoh masuk akal di semua mata uang', () => {
  try {
    for (const c of C.LIST) { C.use(c.code); for (const now of ['2026-12-28', '2027-02-01', '2027-03-31']) check(now); }
  } finally { C.use('IDR'); }
});
