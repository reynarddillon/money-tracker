// Reports: arus kas tiap periode, kekayaan bersih, serta ramalan dan tren. Layar Spending ada di grafik.js.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { tr } = C, O = MT.outlook, A = MT.app, icon = MT.icon, { $, esc, cash, num, short, signed, count, segments, sheet } = MT.ui;

  const TABS = () => [['grafik', tr`Spending`], ['riwayat', tr`Cash flow`], ['bersih', tr`Net worth`], ['ramal', tr`Forecast`]];
  A.TABS = TABS().map(t => t[0]);
  A.reports = (at, tools = '') => `${A.header(tr`Reports`, tools)}<nav class="tabs" aria-label="${tr`Reports`}">${TABS().map(([id, name]) => `<a href="#${id}"${id === at ? ' aria-current="page"' : ''}>${name}</a>`).join('')}</nav>`;

  /* ---------- Cash flow ---------- */

  A.screens.riwayat = () => {
    const g = A.view.hist, list = C.history(A.txs, g, A.cfg.start, A.now), max = Math.max(1, ...list.map(p => Math.max(p.in, p.out)));
    const done = list.slice(1).filter(p => p.count), avg = done.reduce((s, p) => s + p.out, 0) / (done.length || 1), by = [...done].sort((a, b) => a.out - b.out);
    const lines = done.length ? [tr`You spend ${cash(C.tidy(avg))} a ${tr(g)} on average.`, done.length > 1 ? tr`The lowest was ${C.periodLabel(by[0])}, the highest ${C.periodLabel(by[by.length - 1])}.` : ''] : [];
    const wide = n => n && Math.max(1, n / max * 100);
    return {
      head: A.reports('riwayat', A.exporter()),
      when: `<div class="when">${segments('hist', [['week', tr`Week`], ['month', tr`Month`], ['year', tr`Year`]], g, tr`Group by`)}</div>`,
      note: lines.length ? `<p class="finding">${lines.join(' ')}</p>` : '',
      list: `<ul class="hist">${list.slice(0, 120).map((p, i) => !p.count ? `<li class="blank soft"><span>${C.periodLabel(p)}</span><span>${i ? tr`No transactions` : tr`No transactions yet`}</span></li>` : `<li><button type="button" data-do="flow" data-from="${p.from}" data-gran="${g}">
        <span class="name"><b>${C.periodLabel(p)}</b>${i ? '' : `<span class="soft">${tr`so far`}</span>`}</span>
        <span class="bars" aria-hidden="true"><i class="in" style="width:${wide(p.in)}%"></i><i class="out" style="width:${wide(p.out)}%"></i></span>
        <span class="nums n"><span class="pos"><span class="vh">${tr`Money in`} </span>${signed(p.in)}</span><span><span class="vh">${tr`Money out`} </span>${signed(-p.out)}</span></span>
        <span class="net n ${p.net < 0 ? 'neg' : ''}"><span class="soft">${tr`Net`}</span> ${signed(p.net)}</span></button></li>`).join('')}</ul>`,
    };
  };

  // Laporan arus kas satu periode: dari saldo awal sampai saldo akhir, dirinci per kategori.
  A.do.flow = el => {
    const { cfg, txs, now } = A, g = el.dataset.gran, p = C.period(g, el.dataset.from, g === 'month' ? cfg.start : 1), f = O.flow(cfg, txs, p, now);
    const line = (name, n, cls = '') => `<div class="${cls}"><dt>${esc(name)}</dt><dd class="n">${n}</dd></div>`;
    const part = (name, total, list, sign) => line(name, signed(sign * total), 'head') + list.map(k => line(k.cat ? k.cat.name : tr`Uncategorized`, num(k.total), 'sub-line')).join('');
    const other = [[tr`Borrowed`, f.borrowed], [tr`Paid back`, -f.repaid], [tr`Lent out`, -f.lent], [tr`Got back`, f.returned], [tr`Balance adjustments`, f.adj], [tr('Exchange rates|sum'), f.fx]].filter(x => x[1]);
    sheet({
      title: C.periodLabel(p), submit: tr`See statement`,
      body: `<dl class="calc flow">${line(tr`Opening balance`, cash(f.open))}${part(tr`Money in`, f.in, f.ins, 1)}${part(tr`Money out`, f.out, f.outs, -1)}${other.map(([k, n]) => line(k, signed(n))).join('')}${line(p.to >= now ? tr`Balance now` : tr`Closing balance`, cash(f.close), 'strong')}</dl><p class="soft">${keep(f)}</p>`,
      onSubmit() { A.do.open(null, { from: p.from, unit: g }); },
    });
  };
  const keep = f => !f.in ? tr`No income in this period.` : f.net > 0 ? tr`You kept ${Math.round(f.net / f.in * 100)}% of your income.` : f.net < 0 ? tr`You spent ${cash(-f.net)} more than you earned.` : tr`You spent exactly what you earned.`;

  /* ---------- grafik garis ----------
     spec = { points: [{ x (hari), v, lo, hi, dash }], ticks: [[x, teks]], read(i) } dan yang bertanda dash digambar putus-putus. */

  const drawn = new WeakMap(), r1 = n => Math.round(n * 10) / 10;
  function draw(box) {
    const s = drawn.get(box), { points: pts, sel } = s, W = box.clientWidth;
    if (!W) return;
    const H = W > 480 ? 260 : 196, L = 40, R = 10, T = 14, B = 24, w = W - L - R, h = H - T - B, all = pts.flatMap(p => p.lo === undefined ? [p.v] : [p.v, p.lo, p.hi]);
    const hi = Math.max(0, ...all) || 1, lo = Math.min(0, ...all), x0 = pts[0].x, x1 = pts[pts.length - 1].x || 1, X = x => r1(L + (x - x0) / (x1 - x0 || 1) * w), Y = v => r1(T + h - (v - lo) / (hi - lo) * h);
    const unit = A.step(hi - lo), path = l => 'M' + l.map(p => `${X(p.x)} ${Y(p.v)}`).join('L');
    let g = '';
    for (let t = Math.ceil(lo / unit) * unit; t <= hi; t += unit) g += `<line class="${t ? 'grid' : 'base'}" x1="${L}" x2="${W}" y1="${Y(t)}" y2="${Y(t)}"/>${t ? `<text x="${L - 8}" y="${Y(t) + 4}" text-anchor="end">${esc(short(t))}</text>` : ''}`;
    // Label yang kesempitan dilewati, dari kanan supaya yang terbaru selalu ada.
    let edge = Infinity;
    for (const [x, text] of [...s.ticks].reverse()) { const half = text.length * 3.4 + 2, at = Math.min(W - half, Math.max(L + half - 6, X(x))); if (at + half > edge) continue; edge = at - half - 8; g += `<text x="${r1(at)}" y="${H - 5}" text-anchor="middle">${esc(text)}</text>`; }
    const turn = pts.findIndex(p => p.dash), past = turn < 0 ? pts : pts.slice(0, turn), next = turn < 0 ? [] : pts.slice(turn - 1);
    if (next.length) g += `<path class="band" d="${'M' + next.map(p => `${X(p.x)} ${Y(p.hi ?? p.v)}`).join('L')}L${[...next].reverse().map(p => `${X(p.x)} ${Y(p.lo ?? p.v)}`).join('L')}Z"/><path class="curve dash" d="${path(next)}"/>`;
    g += `<path class="curve" d="${path(past)}"/>`;
    const at = sel ?? past.length - 1;
    if (sel !== null) g += `<line class="cross" x1="${X(pts[at].x)}" x2="${X(pts[at].x)}" y1="${T}" y2="${T + h}"/>`;
    g += `<circle class="dot" cx="${X(pts[at].x)}" cy="${Y(pts[at].v)}" r="4.5"/>`;
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${g}</svg>`;
    s.near = px => { const x = x0 + (px - L) / w * (x1 - x0); let best = 0; pts.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i; }); return best; };
  }
  function pick(box, i) {
    const s = drawn.get(box);
    if (s.sel === i) return;
    s.sel = i; $('.read').innerHTML = s.read(i); draw(box);
  }
  const watch = new ResizeObserver(list => { for (const { target } of list) if (target.isConnected && target.clientWidth !== target.drawn) { target.drawn = target.clientWidth; draw(target); } });
  function plot(root, spec) {
    const box = $('.plot', root);
    if (!box || box.firstChild) return;
    drawn.set(box, { ...spec, sel: null });
    watch.disconnect(); box.drawn = box.clientWidth; draw(box); watch.observe(box);
    const at = e => drawn.get(box).near(e.clientX - box.getBoundingClientRect().left), last = spec.points.length - 1;
    let was = null;
    box.addEventListener('pointerdown', e => { was = drawn.get(box).sel; if (e.pointerType !== 'mouse') pick(box, at(e)); });
    box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.pressure) pick(box, at(e)); });
    box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') pick(box, null); });
    box.addEventListener('click', e => { if (was !== null && was === at(e)) pick(box, null); });
    box.addEventListener('keydown', e => {
      const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key], { sel } = drawn.get(box);
      if (e.key === 'Escape') pick(box, null);
      else if (move) { e.preventDefault(); pick(box, sel === null ? spec.points.findIndex(p => p.dash) - 1 >= 0 ? spec.points.findIndex(p => p.dash) - 1 : last : Math.max(0, Math.min(last, sel + move))); }
    });
  }
  const read = (label, big, sub) => `<span class="label soft">${esc(label)}</span><b class="big n">${big}</b><span class="soft">${sub}</span>`;
  const frame = (label, k) => `<div class="plot" tabindex="0" role="group" aria-label="${tr`${label}. Use the left and right arrow keys to read each point.`}" data-key="${esc([...k, A.stamp, A.cfg.cur, tr.lang, MT.ui.prefs.hide].join())}"></div>`;
  const table = (heads, rows) => `<details class="table"><summary>${tr`View as a table`}</summary><div><table><thead><tr>${heads.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(([h, ...c]) => `<tr><th scope="row">${h}</th>${c.map(x => `<td class="n">${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
  const full = d => `${C.shortDate(d)} ${d.slice(0, 4)}`;

  /* ---------- Net worth ---------- */

  let line = null;
  A.screens.bersih = () => {
    const { cfg, txs, now } = A, w = C.worth(cfg, txs, now), path = O.path(cfg, txs, now), n = path.length, before = n > 1 ? path[n - 2] : null;
    const say = i => {
      const p = i === null ? path[n - 1] : path[i], prev = i === null ? before : path[i - 1], diff = prev ? p.net - prev.net : 0;
      return read(i === null || p.d === now ? tr`Net worth now` : tr`Net worth on ${full(p.d)}`, cash(p.net), prev ? (diff > 0 ? tr`Up ${cash(diff)} since ${full(prev.d)}` : diff ? tr`Down ${cash(-diff)} since ${full(prev.d)}` : tr`The same as on ${full(prev.d)}`) : tr`Everything you have, minus what you owe`);
    };
    line = { points: path.map(p => ({ x: C.toN(p.d), v: p.net })), ticks: path.map(p => [C.toN(p.d), C.mon(p.d.slice(5, 7) - 1)]), read: say };
    const groups = Object.entries(C.KINDS).map(([id, [name]]) => ({ id, name: { bank: tr`Bank accounts`, ewallet: tr`E-wallets`, card: tr`Credit cards`, invest: tr`Investments` }[id] || tr(name), list: [] })), rest = { name: tr`Other wallets`, list: [] };
    for (const x of cfg.wallets) if (w.by[x.id]) (groups.find(g => g.id === x.kind) || rest).list.push(x);
    const wallet = x => `<li><a href="#mutasi" data-do="wallet" data-id="${esc(x.id)}"><span class="soft">${esc(x.name)}${x.cur ? `<span class="n own">${A.inside(x, w)}</span>` : ''}</span><span class="n${w.by[x.id] < 0 ? ' neg' : ''}">${num(w.by[x.id])}</span></a></li>`;
    const part = (name, total, rows, neg) => `<li class="part"><h3><span>${name}</span><span class="n${neg ? ' neg' : ''}">${num(total)}</span></h3><ul>${rows}</ul></li>`;
    const debts = dir => w.debts.filter(d => d.dir === dir && d.left), debt = d => `<li><button type="button" data-do="debt" data-id="${esc(d.id)}"><span class="soft">${esc(d.who)}</span><span class="n">${num(d.left)}</span></button></li>`;
    const have = [...groups, rest].filter(g => g.list.length).map(g => { const total = g.list.reduce((s, x) => s + w.by[x.id], 0); return part(g.name, total, g.list.map(wallet).join(''), total < 0); });
    if (debts('lent').length) have.push(part(tr`Owed to you`, w.lent, debts('lent').map(debt).join('')));
    if (debts('owe').length) have.push(part(tr`You owe`, -debts('owe').reduce((s, d) => s + d.left, 0), debts('owe').map(debt).join(''), true));
    return {
      head: A.reports('bersih'),
      read: `<div class="read" aria-live="polite">${say(null)}</div>`,
      plot: n > 1 ? frame(tr`Net worth over time`, ['bersih', n, w.net]) + table([tr`Date`, tr`You have`, tr`Owed to you`, tr`You owe`, tr`Net worth`], [...path].reverse().map(p => [full(p.d), num(p.have), num(p.lent), num(p.owe), num(p.net)])) : `<p class="aside soft">${tr`The line starts once you have a month of transactions.`}</p>`,
      parts: have.length ? `<h2>${tr`What it’s made of`}</h2><ul class="parts">${have.join('')}</ul>${cfg.wallets.some(x => x.cur) ? `<p class="soft fine">${tr`Foreign wallets are valued at the ${MT.rates.about()}.`} <button type="button" class="link" data-do="rates">${tr`See rates`}</button></p>` : ''}` : `<p class="none soft">${tr`Nothing here yet. Add a wallet balance or a transaction first.`}</p>`,
    };
  };
  A.after.bersih = root => plot(root, line);

  /* ---------- Forecast ---------- */

  A.screens.ramal = () => {
    const { cfg, txs, now } = A, f = O.forecast(cfg, txs, now), head = A.reports('ramal');
    if (!f.enough) return { head, read: `<p class="none soft">${tr`The forecast learns from your own habits, so it needs ${count(O.NEED, 'day')} of transactions first. ${count(f.days, 'more day')} to go.`}</p>`, plot: '', month: '', trends: trends() };
    const m = f.month, from = C.addDays(now, -Math.min(59, C.diffDays(C.period('month', f.since, 1).from, now))), past = C.series(txs, cfg.wallets, { gran: 'range', from, to: now, days: C.diffDays(from, now) + 1 }), days = past[0].unit === 'day' ? past : [];
    const wide = (m.high - m.low) / 2, ends = [{ to: m.to, saldo: m.saldo, bottom: m.saldo - (m.high - m.expected), top: m.saldo + (m.expected - m.low) }, ...f.months].filter(x => x.to > now);
    const fix = C.balances(txs, cfg.wallets, now).total - days[days.length - 1].saldo; // dompet valas memakai kurs terbaru
    const pts = [...days.map(d => ({ d: d.from, x: C.toN(d.from), v: d.saldo + fix })), ...ends.map(x => ({ d: x.to, x: C.toN(x.to), v: x.saldo, lo: x.bottom, hi: x.top, dash: true }))], goal = f.months[f.months.length - 1];
    const say = i => {
      const p = i === null ? null : pts[i];
      if (!p) return read(tr`Likely balance on ${full(goal.to)}`, cash(C.tidy(goal.saldo)), tr`Between ${cash(C.tidy(goal.bottom))} and ${cash(C.tidy(goal.top))}`);
      return p.dash ? read(tr`Likely balance on ${full(p.d)}`, cash(C.tidy(p.v)), tr`Between ${cash(C.tidy(p.lo))} and ${cash(C.tidy(p.hi))}`) : read(p.d === now ? tr`Balance today` : tr`Balance on ${full(p.d)}`, cash(p.v), tr`From your transactions`);
    };
    const starts = [...new Set(pts.map(p => p.d.slice(0, 7)))].map(k => k + '-01').filter(d => C.toN(d) >= pts[0].x);
    line = { points: pts, ticks: starts.map(d => [C.toN(d), C.mon(d.slice(5, 7) - 1)]), read: say };
    const over = cfg.budget && m.expected > cfg.budget, name = cfg.start === 1 ? tr`This month` : tr`Until ${C.shortDate(m.to)}`, near = wide && C.tidy(m.low) !== C.tidy(m.high);
    const total = `<b class="n">${cash(C.tidy(m.expected))}</b>`, likely = over ? tr`You’ll likely spend ${total}, which is ${`<span class="neg">${tr`${cash(C.tidy(m.expected - cfg.budget))} over your budget`}</span>`}.` : cfg.budget ? tr`You’ll likely spend ${total}, ${cash(C.tidy(cfg.budget - m.expected))} under your budget.`
      : f.usual ? tr`You’ll likely spend ${total}. You usually spend ${cash(C.tidy(f.usual))}.` : tr`You’ll likely spend ${total}.`;
    return {
      head,
      read: `<div class="read" aria-live="polite">${say(null)}</div>`,
      plot: frame(tr`Balance so far and the likely balance for the next months`, ['ramal', now, m.saldo, goal.saldo]) + `<p class="aside soft"><svg width="22" height="8" aria-hidden="true"><line class="curve dash" x1="1" x2="22" y1="4" y2="4"/></svg>${tr`Forecast, based on ${cash(C.tidy(f.daily))} a day plus your bills and usual income`}</p>${f.empty ? `<p class="aside"><span class="neg">${tr`At this pace your money runs out around ${full(f.empty)}.`}</span></p>` : ''}`,
      month: `<section class="ahead"><h2>${name}</h2><p>${likely}${near ? ` <span class="soft">${tr`It could end up between ${cash(C.tidy(m.low))} and ${cash(C.tidy(m.high))}.`}</span>` : ''}</p>
        <table class="next"><thead><tr><th scope="col">${tr`Next months`}</th><th scope="col">${tr`In`}</th><th scope="col">${tr`Out`}</th><th scope="col">${tr`Balance`}</th></tr></thead><tbody>${f.months.map(x => `<tr><th scope="row">${cfg.start === 1 ? C.monthName(x.from.slice(5, 7) - 1) : C.spanLabel(x.from, x.to)}</th>${[x.in, x.out, x.saldo].map(n => `<td class="n">${num(C.tidy(n))}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`,
      trends: trends(),
    };
  };
  A.after.ramal = root => { if (line) plot(root, line); };

  function trends() {
    const list = O.trends(A.cfg, A.txs, A.now).slice(0, 6), max = Math.max(1, ...list.flatMap(t => [t.recent, t.usual]));
    if (!list.length) return '';
    return `<section class="rank trends"><h2>${tr`What changed lately`}</h2><p class="soft">${tr`The last 30 days next to what you usually spend in 30 days. The mark shows the usual amount.`}</p><ul>${list.map(t => `<li><a href="#mutasi" data-do="cat" data-id="${esc(t.id || '-')}"><span class="ic">${icon(t.cat ? t.cat.icon : 'tag')}</span><b>${esc(t.cat ? t.cat.name : tr`Uncategorized`)}</b><span class="total n ${t.diff > 0 ? 'neg' : 'pos'}">${signed(C.tidy(t.diff))}</span>
      <span class="bar" aria-hidden="true"><i class="${t.diff > 0 ? 'top' : 'in'}" style="width:${t.recent / max * 100}%"></i>${t.usual ? `<u style="left:${t.usual / max * 100}%"></u>` : ''}</span><span class="sub"><i class="n">${tr`${num(t.recent)} lately`}</i><i class="n">${t.usual ? tr`usually ${num(C.tidy(t.usual))}` : tr`new`}</i></span></a></li>`).join('')}</ul></section>`;
  }
})();
