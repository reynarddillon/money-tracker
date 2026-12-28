// Layar Home dan Statement (mutasi). Tiap fungsi mengembalikan potongan HTML per bagian layar.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { tr } = C, icon = MT.icon, { esc, cash, num, short, signed, signedHtml, count, prefs, segments, select } = MT.ui;
  const A = MT.app = { screens: {}, do: {}, after: {} };

  /* ---------- potongan yang dipakai bersama ---------- */

  A.header = (title, tools = '') => `<header class="page-head"><h1>${title}</h1><div class="tools">${tools}</div></header>`;
  A.tool = (name, action, label, more = '') => `<button type="button" class="tool" data-do="${action}" aria-label="${label}" title="${label}" ${more}>${icon(name)}</button>`;
  A.exporter = () => A.tool('download', 'export', tr`Download Excel, PDF, or CSV`);

  const catOf = t => A.cfg.cats.find(k => k.id === t.c);
  const iconOf = A.iconOf = t => t.t === 'adj' ? 'scale' : t.t !== 'move' ? (catOf(t) || { icon: 'tag' }).icon : t.g ? (A.cfg.goals.find(g => g.id === t.g) || { icon: 'piggy-bank' }).icon : C.isDebt(t.w) || C.isDebt(t.w2) ? 'handshake' : 'arrow-left-right';

  // Satu baris transaksi. Di layar lebar kolomnya terpisah seperti buku tabungan.
  // cur = mata uang dompet valas yang sedang dibuka. Kalau tidak, jumlah aslinya ditulis kecil di bawah.
  function row({ tx: t, delta, saldo }, { wallet, ledger, cur } = {}) {
    const name = C.title(t, A.cfg, wallet), kind = C.kind(t, A.cfg, wallet), where = C.nameOf(A.cfg.wallets, t.w) || C.nameOf(A.cfg.wallets, t.w2);
    const flat = t.t === 'move' && !delta, side = flat ? 'flat' : delta > 0 ? 'in' : 'out', foreign = t.x && !(cur && cur.code === t.x[0]) ? cash(t.x[1], C.find(t.x[0])) : '', who = A.member ? A.member(t.by) : '';
    return `<li><button type="button" class="tx" data-do="edit" data-id="${esc(t.id)}">
      <span class="ic">${icon(iconOf(t))}</span>
      <span class="what"><b>${esc(name)}${ledger && (foreign || who) ? ` <span class="x-in n">${esc([foreign, who].filter(Boolean).join(', '))}</span>` : ''}</b><span class="sub">${t.n || t.c ? `<i class="k${t.n && !foreign && !who ? '' : ' same'}">${esc(kind)}</i>` : ''}<i class="w">${esc(where)}</i>${foreign || who ? `<i class="x n">${esc([foreign, who].filter(Boolean).join(', '))}</i>` : ''}</span></span>
      <span class="amt ${side} n">${flat ? num(t.a, cur) : signedHtml(delta, cur)}</span>${ledger ? `<span class="saldo n"><span class="word">${tr`Balance`} </span>${num(saldo, cur)}</span>` : ''}
    </button></li>`;
  }

  const groups = rows => { const out = []; for (const r of rows) { const last = out[out.length - 1]; if (last && last.d === r.tx.d) last.rows.push(r); else out.push({ d: r.tx.d, rows: [r] }); } return out; };
  const daySpent = rows => rows.reduce((s, r) => s + (r.tx.t === 'out' ? r.tx.a : 0), 0);

  function dayList(rows, opt) {
    return groups(rows).map(g => {
      const out = daySpent(g.rows);
      return `<section class="day"><h3><span>${C.dayLabel(g.d, A.now)}</span>${out ? `<span class="soft n">${tr`spent ${num(out, opt.cur)}`}</span>` : ''}</h3><ul>${g.rows.map(r => row(r, opt)).join('')}</ul></section>`;
    }).join('');
  }

  A.periodBar = grans => {
    const p = A.view.p, atEnd = p.to >= A.now;
    const pick = p.gran === 'range'
      ? `<div class="period free"><input type="date" name="from" min="2000-01-01" max="${A.now}" aria-label="${tr`From date`}"><span class="soft">${tr`to`}</span><input type="date" name="to" min="2000-01-01" max="${A.now}" aria-label="${tr`To date`}"></div>`
      : `<div class="period">${A.tool('chevron-left', 'shift', tr`Previous period`, 'data-n="-1"')}<label class="pick"><span>${C.periodLabel(p)}</span><input type="date" name="jump" value="${p.from <= A.now && A.now <= p.to ? A.now : p.from}" min="2000-01-01" max="${A.now}" aria-label="${tr`Jump to a date`}"></label>${A.tool('chevron-right', 'shift', tr`Next period`, `data-n="1"${atEnd ? ' disabled' : ''}`)}</div>`;
    const name = { day: tr`Day`, week: tr`Week`, month: tr`Month`, year: tr`Year`, range: tr`Custom` };
    return `<div class="when">${segments('gran', grans.map(g => [g, name[g]]), p.gran, tr`Period`)}${pick}</div>`;
  };

  /* ---------- Home ---------- */

  A.hero = (cfg, txs, now) => {
    const a = C.allowance(cfg, txs, now), over = a.spent - a.pool, { step } = C.cur();
    if (!a.basis) return { label: tr`Spent today`, big: a.spent, notes: 0, sub: tr`Add a balance or a budget to see what you can spend each day` };
    if (a.pool <= 0) return { label: a.basis !== 'budget' ? tr`Short for your upcoming bills` : over ? tr`Over this month’s budget` : tr`This month’s budget is used up`, big: over, notes: 0, late: over > 0, sub: a.bills ? tr`Includes ${cash(a.bills)} of bills still to come` : tr`${count(a.daysLeft, 'day')} left this month` };
    if (a.left < 0) {
      const next = a.daysLeft > 1 ? Math.floor(Math.max(0, -over) / (a.daysLeft - 1) / step) * step : 0;
      return { label: tr`Over today’s budget`, big: -a.left, notes: 0, late: true, sub: a.daysLeft > 1 ? tr`${cash(next)} a day from tomorrow` : tr`A new month starts tomorrow` };
    }
    return { label: tr`Safe to spend today`, big: a.left, notes: a.left, sub: a.spent ? tr`Spent ${cash(a.spent)} of ${cash(a.perDay)}` : tr`Nothing spent yet today` };
  };

  function quick() {
    const list = C.frequent(A.txs.filter(t => !t.id.startsWith('r-')), 'out', 6);
    return list.length ? `<section class="quick"><h2>${tr`Add again`}</h2><ul class="chips">${list.map(t => `<li><button type="button" class="chip" data-do="again" data-id="${esc(t.id)}">${icon(iconOf(t), 18)}<span>${esc(C.title(t, A.cfg))}</span><b>${short(t.a)}</b></button></li>`).join('')}</ul></section>` : '';
  }

  function month() {
    const { cfg, txs, now } = A, p = C.period('month', now, cfg.start), t = C.totals(txs, p.from, now), prev = C.compareRange(p, cfg.start, now), before = C.totals(txs, prev.from, prev.to).out;
    const a = C.allowance(cfg, txs, now), counted = a.before + a.spent; // dompet bisnis, tabungan, dan valas tidak memakan anggaran
    const diff = t.out - before, name = cfg.start === 1 ? tr`This month` : C.periodLabel(p), used = Math.round(cfg.budget ? counted / cfg.budget * 100 : 0), days = Math.round((C.diffDays(p.from, now) + 1) / p.days * 100), over = counted > cfg.budget;
    const bar = cfg.budget ? `<div class="budget"><div class="track" role="img" aria-label="${tr`${used} percent of the budget used, ${days} percent of the month gone`}"><i class="${over ? 'over' : ''}" style="width:${Math.min(100, used)}%"></i><u style="left:${days}%"></u></div><p class="soft">${over ? tr`${cash(counted - cfg.budget)} over your ${cash(cfg.budget)} budget` : tr`${used}% of ${cash(cfg.budget)} spent, ${days}% of the month gone`}</p></div>` : '';
    const span = C.spanLabel(prev.from, prev.to), gap = cash(Math.abs(diff)), cmp = before && t.count ? `<p class="soft">${C.slight(diff) ? tr`Spent about the same as ${span}` : diff > 0 ? tr`Spent ${gap} more than ${span}` : tr`Spent ${gap} less than ${span}`}</p>` : '';
    return `<section class="month"><h2>${name}</h2><dl class="pair"><div><dt>${tr`Income`}</dt><dd class="pos n">${cash(t.in)}</dd></div><div><dt>${tr`Spending`}</dt><dd class="n">${cash(t.out)}</dd></div></dl>${bar}${cmp}</section>`;
  }

  // Isi satu dompet dalam mata uangnya sendiri
  A.inside = (w, b) => w.cur ? cash(b.own[w.id], C.find(w.cur)) : num(b.by[w.id]);

  function saldo() {
    const { cfg, txs, now } = A, w = C.worth(cfg, txs, now), list = cfg.wallets.filter(x => !x.off || w.by[x.id]), total = Object.values(w.by).reduce((s, x) => s + x, 0);
    return `<section class="saldos"><h2><span>${tr`Balance`}</span><span class="n">${cash(total)}</span></h2><ul>${list.map(x => `<li><a href="#mutasi" data-do="wallet" data-id="${esc(x.id)}"><span class="soft">${esc(x.name)}</span><b class="n ${w.by[x.id] < 0 ? 'neg' : ''}">${A.inside(x, w)}</b></a></li>`).join('')}</ul>${w.net !== total ? `<p><span class="soft">${tr`Net worth, with debts`}</span><a class="link n" href="#bersih">${cash(w.net)}</a></p>` : ''}</section>`;
  }

  // Kapan jatuh temponya, dengan kata yang langsung terbaca.
  A.dueText = (d, days = C.diffDays(A.now, d)) => days < 0 ? tr`${count(-days, 'day')} late` : days === 1 ? tr`Tomorrow` : days < 8 ? C.dayLabel(d, A.now) : C.shortDate(d);

  // Baris tagihan. Yang menunggu dibayar punya tombol sendiri di kanan.
  A.billRow = ({ r, d, days, more, a }, sub = A.dueText(d, days)) => `<li${r.ask && days <= 7 ? ' class="payable"' : ''}><button type="button" data-do="rule" data-id="${esc(r.id)}"><span class="ic">${icon(iconOf(r))}</span><span class="what"><b>${esc(C.title(r, A.cfg))}</b><span class="sub"><i class="${r.ask && days < 0 ? 'neg' : ''}">${more ? tr`${sub}, and ${more} more` : sub}</i></span></span><span class="amt n ${r.t === 'in' ? 'in' : ''}">${r.t === 'move' ? num(a) : signed(r.t === 'in' ? a : -a)}</span></button>${r.ask && days <= 7 ? `<button type="button" class="paid" data-do="pay" data-id="${esc(r.id)}">${r.t === 'in' ? tr`Received` : tr`Paid`}</button>` : ''}</li>`;

  function bills() {
    const { cfg, txs, now } = A, soon = C.bills(cfg, now, 7), late = C.debtsOf(cfg, txs, now).filter(d => !d.off && d.left && d.due && C.diffDays(now, d.due) <= 7);
    const owed = late.map(d => `<li><button type="button" data-do="debt" data-id="${esc(d.id)}"><span class="ic">${icon('handshake')}</span><span class="what"><b>${d.dir === 'owe' ? tr`Pay back ${esc(d.who)}` : tr`Get back from ${esc(d.who)}`}</b><span class="sub"><i class="${d.due < now ? 'neg' : ''}">${A.dueText(d.due)}</i></span></span><span class="amt n ${d.dir === 'lent' ? 'in' : ''}">${signed(d.dir === 'lent' ? d.left : -d.left)}</span></button></li>`);
    return soon.length || owed.length ? `<section class="bills"><h2><span>${tr`Coming up`}</span><a class="link" href="#rencana">${tr`See plans`}</a></h2><ul class="rows">${soon.map(b => A.billRow(b)).join('')}${owed.join('')}</ul></section>` : '';
  }

  function recent() {
    const rows = A.txs.slice(-10).reverse().map(t => ({ tx: t, delta: C.effect(t) }));
    if (!rows.length) return `<section class="recent empty"><h2>${tr`Nothing here yet`}</h2><p class="soft">${tr`Press Add, type the amount, then pick a category. That’s it.`}</p></section>`;
    return `<section class="recent"><h2><span>${tr`Latest`}</span><a class="link" href="#mutasi">${tr`See statement`}</a></h2>${dayList(rows, {})}</section>`;
  }

  A.screens.beranda = () => {
    const day = C.dayName(C.weekday(A.now)), dark = MT.theme.dark();
    return {
      head: A.header(`${day.slice(0, 3)}<span class="rest">${day.slice(3)}</span>, ${C.shortDate(A.now)}`, A.tool(dark ? 'sun' : 'moon', 'mode', dark ? tr`Switch to light mode` : tr`Switch to dark mode`) + A.tool(prefs.hide ? 'eye-off' : 'eye', 'hide', prefs.hide ? tr`Show amounts` : tr`Hide amounts`) + `<a class="tool only-small" href="#atur" aria-label="${tr`Settings`}" title="${tr`Settings`}">${icon('settings-2')}</a>`),
      hero: MT.wallet.html('button', 'type="button" data-do="why"'),
      quick: quick(), month: month(), saldo: saldo(), bills: bills(), recent: recent(),
    };
  };
  A.after.beranda = root => {
    const h = A.hero(A.cfg, A.txs, A.now), el = MT.ui.$('[data-part="hero"]', root);
    MT.wallet.set(el, h);
    MT.ui.$('.inside', el).setAttribute('aria-label', tr`${h.label} ${cash(h.big)}. ${h.sub}. See how it’s worked out`);
  };

  /* ---------- Statement ---------- */

  // Sebulan dalam kotak-kotak, Senin di depan. Makin banyak keluar makin gelap kotaknya. Yang paling boros merah, pemasukan hijau.
  function calendar(rows, p, cur) {
    const { unit } = cur || C.cur(), brief = n => short(n < 100 * unit ? n : Math.round(n / unit) * unit, cur); // tanpa sen kalau sudah ratusan, supaya muat
    const by = new Map(groups(rows).map(g => [g.d, { out: daySpent(g.rows), in: g.rows.reduce((s, r) => s + (r.tx.t === 'in' ? r.tx.a : 0), 0) }])), top = Math.max(1, ...[...by.values()].map(x => x.out)), split = p.from.slice(0, 7) !== p.to.slice(0, 7);
    let days = '';
    for (let d = p.from; d <= p.to; d = C.addDays(d, 1)) {
      const x = by.get(d), n = `<span>${split && (d === p.from || d.endsWith('-01')) ? C.shortDate(d) : +d.slice(8)}</span>`, at = d === p.from ? ` style="grid-column:${(C.weekday(d) + 6) % 7 + 1}"` : '';
      days += `<li class="${d === A.now ? 'now' : d > A.now ? 'later' : ''}"${at}>${x ? `<button type="button" class="${x.out === top ? 'top' : ''}" style="--v:${(x.out / top).toFixed(2)}" data-do="day" data-d="${d}" aria-label="${esc([C.dayLabel(d, A.now), x.out && tr`spent ${cash(x.out, cur)}`, x.in && `${tr`Money in`} ${cash(x.in, cur)}`].filter(Boolean).join(', '))}">${n}${x.out ? `<b class="n">${esc(brief(x.out))}</b>` : ''}${x.in ? `<i class="n">+${esc(brief(x.in))}</i>` : ''}</button>` : n}</li>`;
    }
    return `<div class="cal"><div class="heads" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 0].map(i => `<span>${C.dayName(i).slice(0, 3)}</span>`).join('')}</div><ol>${days}</ol></div>`;
  }

  const all = (list, name) => [['', name], ...list], bare = t => !t.c && (t.t === 'in' || t.t === 'out');
  A.screens.mutasi = () => {
    const { cfg, view: v } = A, { txs, wallets, cur } = C.lens(A.txs, cfg.wallets, v.wallet), m = C.mutasi(txs, { ...cfg, wallets }, { ...v, from: v.p.from, to: v.p.to, now: A.now }), rows = m.rows.slice().reverse(), shown = rows.slice(0, v.limit), sum = [];
    if (!m.filtered) sum.push([tr`Opening balance`, cash(m.open, cur), '']);
    sum.push([tr`Money in`, cash(m.in, cur), 'pos'], [tr`Money out`, cash(m.out, cur), '']);
    if (m.move) sum.push([v.wallet || m.filtered ? tr`Transfers` : tr`Loans`, signed(m.move, cur), '']);
    if (m.adj) sum.push([tr`Adjustments`, signed(m.adj, cur), '']);
    if (m.fx) sum.push([tr('Exchange rates|sum'), signed(m.fx), '']); // supaya penutupnya sama dengan Home
    if (!m.filtered) sum.push([tr`Closing balance`, cash(m.close + m.fx, cur), 'strong']); else sum.push([tr`Transactions`, String(m.rows.length), '']);
    const len = Math.max(0, ...shown.map(r => Math.max(num(r.saldo, cur).length, num(r.tx.a, cur).length))); // kolom angka selebar angka terpanjang
    const month = v.p.gran === 'month', cal = month && prefs.cal;
    const none = A.txs.length ? (m.filtered ? tr`Nothing matches this filter.` : tr`No transactions in this period.`) : tr`Nothing here yet. Press Add to start.`;
    return {
      head: A.header(tr`Statement`, A.tool('search', 'filter', tr`Search and filter`, `aria-expanded="${!!v.open}"`) + (month ? A.tool(cal ? 'list' : 'calendar', 'cal', cal ? tr`Show as a list` : tr`Show as a calendar`) : '') + A.exporter()),
      when: A.periodBar(['day', 'week', 'month', 'year', 'range']),
      filter: `<div class="filter${v.open ? ' open' : ''}" role="search"><label class="search">${icon('search', 18)}<input type="search" name="q" placeholder="${tr`Search note or amount`}" aria-label="${tr`Search note or amount`}" autocomplete="off" enterkeyhint="search"></label>
        <div class="selects">${select('wallet', all(cfg.wallets.map(w => [w.id, w.name]), tr`Wallet`), v.wallet, `aria-label="${tr`Wallet`}"`)}${select('type', all([['out', tr`Expense`], ['in', tr`Income`], ['move', tr`Transfer`], ['adj', tr`Adjustment`]], tr`Type`), v.type, `aria-label="${tr`Type`}"`)}${select('cat', all([...cfg.cats.map(k => [k.id, k.t === 'in' ? tr`${k.name} (income)` : k.name]), ...(A.txs.some(bare) ? [['-', tr`Uncategorized`]] : [])], tr`Category`), v.cat, `aria-label="${tr`Category`}"`)}</div></div>`,
      sum: `<dl class="sum" style="--k:${sum.length}">${sum.map(([k, x, cls]) => `<div class="${cls}"><dt>${k}</dt><dd class="n">${x}</dd></div>`).join('')}</dl>${v.wallet || v.type || v.cat || v.q ? `<p class="soft active">${tr`Filtered.`} <button type="button" class="link" data-do="unfilter">${tr`Show everything`}</button></p>` : ''}`,
      list: rows.length && cal ? calendar(rows, v.p, cur) : rows.length ? `<h2 class="vh">${tr`Transactions`}</h2><div class="ledger" style="--len:${len}"><div class="cols soft" aria-hidden="true">${[tr`Transaction`, tr`Category`, tr`Wallet`, tr`In`, tr`Out`, tr`Balance`].map(x => `<span>${x}</span>`).join('')}</div>${dayList(shown, { wallet: v.wallet, ledger: true, cur })}</div>${rows.length > shown.length ? `<button type="button" class="more" data-do="more">${tr`Show ${Math.min(150, rows.length - shown.length)} more`}</button>` : ''}` : `<p class="none soft">${none}</p>`,
    };
  };
})();
