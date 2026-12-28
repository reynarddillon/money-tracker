// Reports > Spending: batang per hari atau per bulan, garis saldo, dan urutan kategori paling boros.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { tr } = C, A = MT.app, icon = MT.icon, { $, esc, cash, num, short, count, segments, select } = MT.ui;
  const KIND = () => ({ out: tr`Spending`, in: tr`Income`, saldo: tr`Balance` });
  const SORT = () => [['total', tr`Largest`], ['count', tr`Most often`], ['rise', tr`Biggest rise`]];
  const bits = list => list.filter(Boolean).map(x => `<i>${x}</i>`).join('');

  const span = d => d.unit === 'day' ? C.dayLabel(d.from, A.now) : C.periodLabel(C.period('month', d.from, 1));

  function summary(p, kind, data, { txs, wallets }) {
    const { cfg, view: v } = A, live = data.filter(d => d.from <= A.now);
    if (kind === 'saldo') {
      const open = C.statement(txs, wallets, { from: p.from, to: p.to, wallet: v.wallet }).open, close = live.length ? live[live.length - 1].saldo : open, diff = close - open;
      return { label: p.to >= A.now ? tr`Balance now` : tr`Closing balance`, big: close, sub: diff > 0 ? tr`Up ${cash(diff, chart.cur)} since ${C.shortDate(p.from)}` : diff ? tr`Down ${cash(-diff, chart.cur)} since ${C.shortDate(p.from)}` : tr`No change in this period` };
    }
    const prev = C.compareRange(p, cfg.start, A.now), now = C.totals(txs, p.from, p.to, v.wallet)[kind], before = C.totals(txs, prev.from, prev.to, v.wallet)[kind], diff = now - before, gap = cash(Math.abs(diff), chart.cur), then = C.spanLabel(prev.from, prev.to);
    return { label: KIND()[kind], big: now, sub: !before ? tr`Nothing earlier to compare with` : C.slight(diff) ? tr`About the same as ${then}` : diff > 0 ? tr`${gap} more than ${then}` : tr`${gap} less than ${then}` };
  }

  const read = ({ label, big, sub, link }) => `<span class="label soft">${esc(label)}</span><b class="big n">${cash(big, chart.cur)}</b><span class="soft">${esc(sub)}${link ? ` <button type="button" class="link" data-do="open" data-from="${link.from}" data-gran="${link.unit}">${tr`See statement`}</button>` : ''}</span>`;

  function ranking(p, { txs, cur }) {
    const { cfg, view: v } = A, type = v.kind === 'in' ? 'in' : 'out', prev = C.compareRange(p, cfg.start, A.now);
    const list = C.byCategory(txs, cfg.cats, { from: p.from, to: p.to, prevFrom: prev.from, prevTo: prev.to, by: v.sort, type, wallet: v.wallet }), max = Math.max(...list.map(k => k.total), 1);
    if (!list.length) return '';
    return `<section class="rank"><h2><span>${type === 'out' ? tr`Top spending` : tr`Income sources`}</span>${select('sort', SORT().slice(0, type === 'out' ? 3 : 2), v.sort, `aria-label="${tr`Sort by`}"`)}</h2><ol>${list.map((k, i) => {
      const lim = p.gran === 'month' && k.cat && cur === C.cur() ? k.cat.lim : 0, over = lim && k.total > lim, diff = k.total - k.prev;
      return `<li><a href="#mutasi" data-do="cat" data-id="${esc(k.id || '-')}">
        <span class="ic">${icon(k.cat ? k.cat.icon : 'tag')}</span><b>${esc(k.cat ? k.cat.name : tr`Uncategorized`)}</b><span class="total n">${num(k.total, cur)}</span>
        <span class="bar" aria-hidden="true"><i class="${type === 'in' ? 'in' : over || (v.sort === 'total' && !i) ? 'top' : ''}" style="width:${k.total / max * 100}%"></i>${lim && lim <= max ? `<u style="left:${lim / max * 100}%"></u>` : ''}</span>
        <span class="sub">${bits([k.share < .005 ? '&lt;1%' : `${Math.round(k.share * 100)}%`, k.count === 1 ? tr`once` : tr`${k.count} times`, !k.prev ? '' : C.slight(diff) ? tr`same as before` : diff > 0 ? tr`up ${num(diff, cur)}` : tr`down ${num(-diff, cur)}`, over ? `<span class="neg">${tr`${num(k.total - lim)} over limit`}</span>` : lim ? tr`${num(lim - k.total)} under limit` : ''])}</span></a></li>`;
    }).join('')}</ol></section>`;
  }

  const table = (data, kind) => `<details class="table"><summary>${tr`View as a table`}</summary><div><table><thead><tr><th scope="col">${data[0].unit === 'day' ? tr`Date` : tr`Month`}</th><th scope="col">${tr`In`}</th><th scope="col">${tr`Out`}</th><th scope="col">${tr`Balance`}</th></tr></thead><tbody>${data.filter(d => d.from <= A.now && (d.count || kind === 'saldo')).map(d => `<tr><th scope="row">${span(d)}</th><td class="n">${num(d.in, chart.cur)}</td><td class="n">${num(d.out, chart.cur)}</td><td class="n">${num(d.saldo, chart.cur)}</td></tr>`).join('')}</tbody></table></div></details>`;

  let chart = null;
  A.screens.grafik = () => {
    const { cfg, view: v } = A, seen = C.lens(A.txs, cfg.wallets, v.wallet), { txs, wallets, cur } = seen, p = v.p, data = C.series(txs, wallets, p, v.wallet);
    chart = { cur };
    const sum = summary(p, v.kind, data, seen);
    // Tagihan rutin seperti kost dikeluarkan dari batang harian, supaya kebiasaan sehari-hari tetap terbaca.
    const daily = v.kind === 'out' && data[0].unit === 'day', at = new Map(data.map(d => [d.from, d]));
    let bills = 0;
    for (const d of data) { d.bar = d[v.kind]; d.bill = 0; }
    if (daily) for (const t of txs) if (t.t === 'out' && t.id.startsWith('r-') && at.has(t.d) && (!v.wallet || t.w === v.wallet)) { bills += t.a; if (!v.bills) { at.get(t.d).bar -= t.a; at.get(t.d).bill += t.a; } }
    if (bills === sum.big) for (const d of data) { d.bar = d.out; d.bill = 0; } // isinya cuma tagihan, tidak ada yang perlu dipisah
    const live = data.filter(d => d.from <= A.now), avg = v.kind !== 'saldo' && live.length > 2 ? live.reduce((s, d) => s + d.bar, 0) / live.length : 0, some = data.some(d => d.count);
    chart = { cur, p, kind: v.kind, data, sum, sel: null, avg };
    const mean = avg ? `<p class="aside soft"><svg width="22" height="8" aria-hidden="true"><line class="avg" x1="1" x2="22" y1="4" y2="4"/></svg>${tr`Average ${cash(C.tidy(avg, cur), cur)} a ${tr(data[0].unit)}`}</p>` : '';
    const aside = mean + (bills && bills !== sum.big ? `<p class="aside soft">${v.bills ? tr`Recurring bills of ${cash(bills, cur)} are included.` : tr`Recurring bills of ${cash(bills, cur)} are left out.`} <button type="button" class="link" data-do="bills">${v.bills ? tr`Leave out` : tr`Include`}</button></p>` : '');
    return {
      head: A.reports('grafik', A.exporter()),
      when: A.periodBar(['week', 'month', 'year', 'range']),
      kind: `<div class="kinds">${segments('kind', [['out', tr('Spending|tab')], ['in', tr('Income|tab')], ['saldo', tr`Balance`]], v.kind, tr`What to show`)}${select('wallet', [['', tr`All wallets`], ...cfg.wallets.map(w => [w.id, w.name])], v.wallet, `aria-label="${tr`Wallet`}"`)}</div>`,
      read: `<div class="read" aria-live="polite">${read(sum)}</div>`,
      plot: some || v.kind === 'saldo' ? `<div class="plot" tabindex="0" role="group" aria-label="${tr`${KIND()[v.kind]} chart, ${C.periodLabel(p)}. Use the left and right arrow keys to read each ${tr(data[0].unit)}.`}" data-key="${[p.from, p.to, v.kind, v.wallet, v.bills, sum.big, A.stamp, cfg.cur, tr.lang, cur.code, MT.ui.prefs.hide]}"></div>${aside}${table(data, v.kind)}` : `<p class="none soft">${tr`No transactions in this period.`}</p>`,
      rank: ranking(p, seen),
    };
  };


  /* ---------- gambar ---------- */

  const step = A.step = range => {
    const raw = range / 4, pow = 10 ** Math.floor(Math.log10(raw)), k = raw / pow;
    return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 2.5 ? 2.5 : k <= 5 ? 5 : 10) * pow;
  };

  function labels(data) {
    const n = data.length;
    if (data[0].unit === 'month') return data.map((d, i) => n <= 14 || !(i % Math.ceil(n / 12)) ? [i, C.mon(d.from.slice(5, 7) - 1)] : null).filter(Boolean);
    if (n <= 7) return data.map((d, i) => [i, C.dayName(C.weekday(d.from)).slice(0, 3)]);
    const every = Math.max(1, Math.round(n / 4.4));
    return data.map((d, i) => i % every ? null : [i, n <= 31 && data[0].from.slice(0, 7) === data[n - 1].from.slice(0, 7) ? String(+d.from.slice(8)) : C.shortDate(d.from)]).filter(Boolean);
  }

  function draw(box) {
    const { data, kind, sel } = chart, W = box.clientWidth;
    if (!W) return;
    const H = W > 480 ? 260 : 196, L = 40, T = 24, B = 24, w = W - L, h = H - T - B, live = data.filter(d => d.from <= A.now), vals = live.map(d => d.bar);
    const hi = Math.max(0, ...vals) || 1, lo = Math.min(0, ...vals), y = v => T + h - (v - lo) / (hi - lo) * h, band = w / data.length, cx = i => L + band * (i + .5), r = n => Math.round(n * 10) / 10;
    const unit = step(hi - lo), ticks = [];
    for (let t = Math.ceil(lo / unit) * unit; t <= hi; t += unit) ticks.push(t);
    let s = ticks.map(t => `<line class="${t ? 'grid' : 'base'}" x1="${L}" x2="${W}" y1="${r(y(t))}" y2="${r(y(t))}"/>${t ? `<text x="${L - 8}" y="${r(y(t)) + 4}" text-anchor="end">${esc(short(t, chart.cur))}</text>` : ''}`).join('');
    s += labels(data).map(([i, t]) => `<text x="${r(Math.min(W - 10, Math.max(L + 4, cx(i))))}" y="${H - 5}" text-anchor="middle">${t}</text>`).join('');
    if (kind === 'saldo') {
      const pts = live.map((d, i) => [r(cx(i)), r(y(d.saldo))]), at = sel ?? live.length - 1;
      if (pts.length) s += `<path class="curve" d="M${pts.map(q => q.join(' ')).join('L')}"/>${sel !== null ? `<line class="cross" x1="${pts[at][0]}" x2="${pts[at][0]}" y1="${T}" y2="${T + h}"/>` : ''}<circle class="dot" cx="${pts[at][0]}" cy="${pts[at][1]}" r="4.5"/>`;
    } else {
      const bw = Math.min(band * .64, 30), top = vals.indexOf(Math.max(...vals));
      live.forEach((d, i) => {
        const v = d.bar;
        if (!v) return;
        const x = cx(i) - bw / 2, y0 = y(0), y1 = Math.min(y(v), y0 - 2), q = Math.min(3, bw / 2, y0 - y1);
        s += `<path class="col ${kind === 'in' ? 'in' : i === top ? 'top' : ''}${sel !== null && sel !== i ? ' dim' : ''}" d="M${r(x)} ${r(y0)}V${r(y1 + q)}Q${r(x)} ${r(y1)} ${r(x + q)} ${r(y1)}H${r(x + bw - q)}Q${r(x + bw)} ${r(y1)} ${r(x + bw)} ${r(y1 + q)}V${r(y0)}Z"/>`;
      });
      if (chart.avg) s += `<line class="avg" x1="${L}" x2="${W}" y1="${r(y(chart.avg))}" y2="${r(y(chart.avg))}"/>`;
      if (vals[top] && sel === null) s += `<text class="halo peak" x="${r(Math.min(W - 16, Math.max(L + 14, cx(top))))}" y="${r(y(vals[top])) - 7}" text-anchor="middle">${esc(short(vals[top], chart.cur))}</text>`;
    }
    box.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg>`;
    box.at = x => Math.max(0, Math.min(live.length - 1, Math.floor((x - L) / band)));
  }

  function pick(box, i, sticky) {
    if (chart.sel === i && chart.sticky === !!sticky) return;
    chart.sel = i; chart.sticky = !!sticky;
    const d = i === null ? null : chart.data[i], many = d && count(d.count, 'transaction');
    $('.read').innerHTML = read(d ? { label: span(d), big: d.bar, sub: chart.kind === 'saldo' ? tr`In ${num(d.in, chart.cur)}, out ${num(d.out, chart.cur)}` : !d.count ? tr`No transactions` : d.bill ? tr`${many}, not counting bills of ${num(d.bill, chart.cur)}` : many, link: sticky && d.count ? d : null } : chart.sum);
    draw(box);
  }

  const watch = new ResizeObserver(list => { for (const { target } of list) if (target.isConnected && target.clientWidth !== target.drawn) { target.drawn = target.clientWidth; draw(target); } });
  A.after.grafik = root => {
    const box = $('.plot', root);
    if (!box || box.firstChild) return;
    watch.disconnect(); box.drawn = box.clientWidth; draw(box); watch.observe(box);
    const at = e => box.at(e.clientX - box.getBoundingClientRect().left);
    let was = null;
    box.addEventListener('pointerdown', e => { was = chart.sticky ? chart.sel : null; if (e.pointerType !== 'mouse') pick(box, at(e), true); });
    box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' ? !chart.sticky : e.pressure) pick(box, at(e), e.pointerType !== 'mouse'); });
    box.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !chart.sticky) pick(box, null); });
    box.addEventListener('click', e => { const i = at(e); pick(box, was === i ? null : i, was !== i); });
    box.addEventListener('keydown', e => {
      const live = chart.data.filter(d => d.from <= A.now).length, move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (e.key === 'Escape') pick(box, null);
      else if (move) { e.preventDefault(); pick(box, chart.sel === null ? live - 1 : Math.max(0, Math.min(live - 1, chart.sel + move)), true); }
      else if (e.key === 'Enter' && chart.sel !== null) A.do.open(null, chart.data[chart.sel]);
    });
  };
})();
