// Layar Plans: tagihan dan transaksi rutin, target tabungan, serta utang dan piutang.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { tr } = C, A = MT.app, icon = MT.icon, { $, esc, cash, num, signed, count, prefs, sheet, complain, toast, money, field, moneyBox, options, select, segments } = MT.ui;
  const full = d => `${C.shortDate(d)}${d.slice(0, 4) === A.now.slice(0, 4) ? '' : ' ' + d.slice(0, 4)}`;
  const head = (title, act, text, more = '') => `<h2><span>${title}</span><button type="button" class="link" data-do="${act}"${more}>${text}</button></h2>`;
  const wallets = keep => A.cfg.wallets.filter(w => !w.off || w.id === keep).map(w => [w.id, w.name]);
  const usual = () => A.cfg.wallets.some(w => w.id === prefs.wallet && !w.off) ? prefs.wallet : A.cfg.wallets[0].id;
  const dateBox = (name, value, more = '') => `<input type="date" name="${name}" value="${value || ''}" ${more}>`;
  const move = more => { const now = Date.now(); return { id: C.newId(), d: A.now, t: 'move', c: null, n: '', at: now, up: now, ...more }; };
  const keep = tx => A.record(C.settle(tx, A.cfg.wallets));

  // Catatan yang sudah tercatat untuk satu target atau satu utang, yang terbaru di atas.
  const past = (list, name) => list.length ? `<h3>${tr`So far`}</h3><ul class="peek">${list.slice(-6).reverse().map(t => `<li><button type="button" data-do="edit" data-id="${esc(t.id)}"><span class="soft">${full(t.d)}</span><span>${name(t)}</span><span class="n">${num(t.a)}</span></button></li>`).join('')}</ul>${list.length > 6 ? `<p class="soft fine">${tr`${count(list.length - 6, 'older one')} in your statement.`}</p>` : ''}` : '';

  /* ---------- tagihan dan transaksi rutin ---------- */

  function bills() {
    const { cfg, now } = A, list = C.bills(cfg, now, 1e4), p = C.period('month', now, cfg.start), out = cfg.rules.filter(r => r.t === 'out');
    const a = out.reduce((s, r) => s + C.cost(r) * { week: 52 / 12, month: 1, year: 1 / 12 }[r.every], 0), left = out.reduce((s, r) => s + C.cost(r) * C.dueDates(r, p.to).length, 0);
    const note = out.length ? `<p class="soft">${tr`About ${cash(C.tidy(a))} a month.`} ${left ? tr`${cash(left)} still due by ${C.shortDate(p.to)}.` : tr`Nothing left to pay this month.`}</p>` : '';
    return `<section class="block">${head(tr`Bills and repeats`, 'addBill', tr`Add`)}${note}${list.length ? `<ul class="rows bills">${list.map(b => A.billRow(b, tr`${b.days < 0 && !b.r.ask ? tr`Today` : A.dueText(b.d, b.days)}, every ${tr(b.r.every)}`)).join('')}</ul>` : `<p class="soft">${tr`Rent, subscriptions, an allowance. They add themselves on the day, or wait until you say it’s paid.`}</p>`}${MT.phone && MT.phone.unset() && cfg.rules.some(r => r.ask) ? `<p class="soft">${tr`${`<button type="button" class="link" data-do="bell">${tr`Remind me`}</button>`} before they’re due.`}</p>` : ''}</section>`;
  }

  Object.assign(A.do, {
    addBill: () => A.openEntry(null, { every: 'month', ask: 'ask' }),

    pay(el) {
      const { cfg } = A, r = cfg.rules.find(x => x.id === el.dataset.id), due = r && C.nextDue(r);
      if (!r) return;
      const { tx, rule } = C.payBill(r, due, { d: A.now, stamp: Date.now() }), put = next => A.cfg.rules.map(x => x.id === r.id ? next : x);
      if (!A.save(s => { s.put([C.settle(A.signed ? A.signed(tx) : tx, cfg.wallets)]); s.setConfig({ rules: put(rule) }); })) return;
      toast(r.t === 'in' ? tr`${C.title(r, cfg)} received, ${cash(tx.a)}` : tr`${C.title(r, cfg)} paid, ${cash(tx.a)}`, () => A.save(s => { s.remove(tx.id); s.setConfig({ rules: put(r) }); }));
    },

    rule(el) {
      const { cfg } = A, r = cfg.rules.find(x => x.id === el.dataset.id), write = rules => A.save(s => s.setConfig({ rules })), c = r && r.x ? C.find(r.x[0]) : C.cur();
      if (!r) return;
      const due = C.nextDue(r) || r.from, put = next => A.cfg.rules.map(x => x.id === r.id ? next : x);
      sheet({
        title: C.title(r, cfg), submit: tr`Save`, extra: `<button type="button" class="plain" data-stop>${tr`Stop`}</button>${r.ask ? `<button type="button" class="plain" data-skip>${tr`Skip once`}</button>` : ''}`,
        body: `<p class="soft">${tr`Every ${tr(r.every)} since ${C.spanLabel(r.from, r.from)}.`} ${due < A.now ? tr`Due ${full(due)}` : tr`Next one: ${C.dayLabel(due, A.now)}`}.${r.x ? ` ${tr`${cash(C.cost(r))} at the ${MT.rates.about()}.`}` : ''}</p>`
          + field(tr`Amount`, moneyBox('a', r.x ? r.x[1] : r.a, c), tr`Past transactions stay as they are.`) + field(tr`Note`, `<input name="n" value="${esc(r.n)}" maxlength="120" autocomplete="off">`)
          + (r.t === 'move' ? '' : field(tr`Wallet`, select('w', wallets(r.w), r.w))) + field(tr`When it’s due`, select('ask', [['', tr`Add it by itself`], ['1', tr`Wait until I say it’s paid`]], r.ask ? '1' : '')),
        onReady(f, d) {
          $('[data-stop]', f).onclick = () => { d.close(); if (write(cfg.rules.filter(x => x !== r))) toast(tr`${C.title(r, cfg)} is stopped`, () => write([...A.cfg.rules, r])); };
          if (r.ask) $('[data-skip]', f).onclick = () => { d.close(); if (write(put({ ...r, last: due }))) toast(tr`Skipped ${full(due)}`, () => write(put(r))); };
        },
        onSubmit(v, f) {
          const a = money(f.elements.a), { ask, x, ...rest } = r;
          if (!a) return complain(f, 'a', tr`Type the amount first.`);
          write(put({ ...rest, a: x ? C.exchange(a, x[0], C.cur().code) : a, ...(x && { x: [x[0], a] }), ...(v.ask && { ask: true }), ...(v.w && { w: v.w }), n: v.n.trim() }));
          if (!v.ask) A.tick();
        },
      });
    },
  });

  /* ---------- target tabungan ---------- */

  // Saku kecil dari bahan dompet yang sedang dipakai. Lembarannya naik mengikuti yang sudah terkumpul.
  const pouch = share => `<span class="pouch" style="--p:${Math.max(0, Math.min(1, share)).toFixed(3)}" aria-hidden="true"><i style="--c:${C.cur().notes[0].ink}"></i><b></b></span>`;
  const month = d => `${C.monthName(d.slice(5, 7) - 1)} ${d.slice(0, 4)}`;
  const status = g => !g.left ? tr`All set aside` : g.by ? (g.by < A.now ? tr`Planned for ${full(g.by)}, ${cash(g.left)} to go` : g.pace && g.pace >= g.need ? tr`On track for ${full(g.by)}` : tr`${cash(C.tidy(g.need))} a month gets you there by ${full(g.by)}`) : g.eta ? tr`Ready around ${month(g.eta)} at this pace` : g.saved ? tr`${cash(g.left)} to go` : tr`Nothing set aside yet`;

  function goals() {
    const list = C.goalsOf(A.cfg, A.txs, A.now), live = list.filter(g => !g.off), done = list.filter(g => g.off);
    const row = g => `<li><button type="button" class="goal" data-do="goal" data-id="${esc(g.id)}">${pouch(g.saved / g.a)}<span class="what"><b>${esc(g.name)}</b><span class="n">${cash(g.saved)} <span class="soft">${tr`of ${cash(g.a)}`}</span></span><span class="track"><i style="width:${Math.min(100, Math.max(0, g.saved / g.a * 100))}%"></i></span><span class="soft fine">${status(g)}</span></span></button></li>`;
    return `<section class="block">${head(tr`Savings goals`, 'editGoal', tr`Add`)}${live.length ? `<ul class="goals">${live.map(row).join('')}</ul>` : `<p class="soft">${tr`Something you’re saving for, like a laptop or a trip. You’ll see how much to put aside each month.`}</p>`}${done.length ? `<details class="old"><summary>${tr`Finished goals`}</summary><ul class="goals">${done.map(row).join('')}</ul></details>` : ''}</section>`;
  }

  const setGoals = next => A.save(s => s.setConfig({ goals: next }));
  Object.assign(A.do, {
    goal(el) {
      const { cfg, txs, now } = A, g = C.goalsOf(cfg, txs, now).find(x => x.id === el.dataset.id);
      if (!g) return;
      const mine = txs.filter(t => t.g === g.id), home = g.w && cfg.wallets.find(w => w.id === g.w), at = {}; // berapa yang disisihkan di tiap dompet
      for (const t of mine) { const id = t.gt < 0 ? t.w : t.w2; at[id] = (at[id] || 0) + (t.gt < 0 ? -t.a : t.a); }
      const from = usual() === g.w ? (wallets().find(([id]) => id !== g.w) || [g.w])[0] : usual(), spots = wallets().filter(([id]) => at[id] > 0), togo = g.left ? tr`${cash(g.left)} to go` : '', state = status(g);
      sheet({
        title: g.name, submit: tr`Add money`, cls: 'plan', extra: `<button type="button" class="plain" data-edit>${tr`Edit`}</button>`,
        body: `<div class="goal">${pouch(g.saved / g.a)}<span class="what"><b class="big n">${cash(g.saved)}</b><span class="track"><i style="width:${Math.min(100, Math.max(0, g.saved / g.a * 100))}%"></i></span><span class="soft">${togo && togo !== state ? `${togo}. ` : ''}${state}</span></span></div>
          ${g.saved > 0 ? segments('how', [['in', tr`Add money`], ['out', tr`Take out`]], 'in', tr`Add or take out`) : ''}${field(tr`Amount`, moneyBox('a'))}<div class="put"></div>${past(mine, t => t.gt < 0 ? tr`Taken out` : tr`Set aside`)}`,
        onReady(f, d) {
          const put = () => {
            const out = f.elements.how && f.elements.how.value === 'out', box = $('.put', f);
            box.innerHTML = out ? (home ? field(tr`Move it to`, select('w', wallets(), from), tr`It’s in ${esc(home.name)} now.`) : field(tr`From`, select('w', spots, (spots[0] || [])[0]), tr`The money stays in that wallet and is free to spend again.`))
              : field(tr`From`, select('w', wallets(), from), home ? tr`Goes to ${esc(home.name)}.` : tr`The money stays in that wallet, but no longer counts in your daily limit.`);
            $('footer .main', f).textContent = out ? tr`Take out` : tr`Add money`;
          };
          put(); f.addEventListener('input', e => { if (e.target.name === 'how') put(); });
          $('[data-edit]', f).onclick = () => A.do.editGoal({ dataset: { id: g.id } });
        },
        onSubmit(v, f) {
          const a = money(f.elements.a), out = v.how === 'out';
          if (!a) return complain(f, 'a', tr`Type the amount first.`);
          if (out && a > (home ? g.saved : at[v.w] || 0)) return complain(f, 'a', tr`There is ${cash(home ? g.saved : at[v.w] || 0)} set aside here.`);
          if (!keep(move({ a, g: g.id, ...(out ? { gt: -1, w: g.w || v.w, w2: v.w } : { w: v.w, w2: g.w || v.w }) }))) return false;
          if (!out && g.left && a >= g.left) toast(tr`${g.name} is all set aside`);
        },
      });
    },

    editGoal(el) {
      const { cfg, txs } = A, g = cfg.goals.find(x => x.id === (el && el.dataset.id)), used = g && txs.some(t => t.g === g.id), ICONS = ['laptop', 'smartphone', 'plane-takeoff', 'house', 'car', 'bike', 'graduation-cap', 'gift', 'heart', 'umbrella', 'gamepad-2', 'piggy-bank'];
      sheet({
        title: g ? tr`Edit goal` : tr`New goal`, submit: tr`Save`, extra: g ? `<button type="button" class="plain" data-off>${g.off ? tr`Use again` : used ? tr`Finish` : tr`Delete`}</button>` : '',
        body: field(tr`What for`, `<input name="name" value="${esc(g ? g.name : '')}" maxlength="40" autocomplete="off" placeholder="${tr`New laptop`}">`) + field(tr`How much`, moneyBox('a', g ? g.a : 0)) + field(tr`By when`, dateBox('by', g && g.by, `min="${C.addDays(A.now, 1)}"`), tr`Optional. With a date you’ll see how much to put aside each month.`)
          + field(tr`Keep the money in`, select('w', [['', tr`The wallet it’s already in`], ...wallets(g && g.w)], g ? g.w || '' : '')) + MT.ui.iconPick(g ? g.icon : 'piggy-bank', ICONS),
        onReady(f, d) {
          const off = $('[data-off]', f);
          if (off) off.onclick = () => { d.close(); setGoals(used ? A.cfg.goals.map(x => x.id === g.id ? { ...x, off: !g.off } : x) : A.cfg.goals.filter(x => x.id !== g.id)); };
        },
        onSubmit(v, f) {
          const name = v.name.trim(), a = money(f.elements.a), next = { name, a, by: C.isDate(v.by) ? v.by : null, w: v.w || null, icon: v.icon || 'piggy-bank' };
          if (!name) return complain(f, 'name', tr`Give it a name, like New laptop.`);
          if (!a) return complain(f, 'a', tr`Type how much you need.`);
          setGoals(g ? A.cfg.goals.map(x => x.id === g.id ? { ...x, ...next } : x) : [...A.cfg.goals, { id: C.newId(), ...next }]);
        },
      });
    },
  });

  /* ---------- utang dan piutang ---------- */

  function debts() {
    const list = C.debtsOf(A.cfg, A.txs, A.now), live = list.filter(d => d.left && !d.off), done = list.filter(d => !d.left || d.off);
    const when = d => d < A.now ? A.dueText(d) : tr`Due ${d === A.now ? tr`today` : d === C.addDays(A.now, 1) ? tr`tomorrow` : full(d)}`;
    const state = d => d.off ? tr`Closed` : !d.left ? tr`Settled` : d.due ? when(d.due) : d.paid ? tr`${num(d.paid)} of ${num(d.total)} paid` : tr`Since ${full(d.d || A.now)}`;
    const row = d => `<li><button type="button" data-do="debt" data-id="${esc(d.id)}"><span class="ic">${icon('handshake')}</span><span class="what"><b>${esc(d.who)}</b><span class="sub">${d.n ? `<i>${esc(d.n)}</i>` : ''}<i class="x${d.left && !d.off && d.due && d.due < A.now ? ' neg' : ''}">${state(d)}</i></span></span><span class="amt n">${num(d.left || d.total)}</span>${icon('chevron-right', 16)}</button></li>`;
    const part = (dir, title) => { const mine = live.filter(d => d.dir === dir); return mine.length ? `<h3><span>${title}</span><span class="n">${cash(mine.reduce((s, d) => s + d.left, 0))}</span></h3><ul class="rows">${mine.map(row).join('')}</ul>` : ''; };
    return `<section class="block debts">${head(tr`Debts`, 'editDebt', tr`Add`)}${live.length ? part('owe', tr`You owe`) + part('lent', tr`Owed to you`) : `<p class="soft">${done.length ? tr`No open debts.` : tr`Money you borrowed from someone, or lent to a friend. It never counts as income or spending.`}</p>`}${done.length ? `<details class="old"><summary>${tr`Settled debts`}</summary><ul class="rows">${done.map(row).join('')}</ul></details>` : ''}</section>`;
  }

  const setDebts = next => A.save(s => s.setConfig({ debts: next }));
  Object.assign(A.do, {
    debt(el) {
      const { cfg, txs, now } = A, d = C.debtsOf(cfg, txs, now).find(x => x.id === el.dataset.id), owe = d && d.dir === 'owe';
      if (!d) return;
      const mine = txs.filter(t => t.w === d.id || t.w2 === d.id || t.b === d.id), name = t => t.b ? tr`Paid back` : C.isDebt(t.w) ? (owe ? tr`Borrowed` : tr`Got back`) : owe ? tr`Paid back` : tr`Lent`;
      const pay = owe ? tr`Pay back` : tr`Get paid back`, more = owe ? tr`Borrow more` : tr`Lend more`;
      sheet({
        title: owe ? tr`You owe ${d.who}` : tr`${d.who} owes you`, submit: pay, cls: 'plan', extra: `<button type="button" class="plain" data-edit>${tr`Edit`}</button>`,
        body: `<div class="left"><b class="big n">${cash(d.left)}</b><span class="track"><i style="width:${d.total ? Math.min(100, d.paid / d.total * 100) : 0}%"></i></span><span class="soft">${d.paid ? tr`${cash(d.paid)} of ${cash(d.total)} paid` : tr`Since ${full(d.d || now)}`}${d.due && d.left ? `. ${d.due < now ? tr`It was due ${full(d.due)}` : tr`Due ${full(d.due)}`}` : ''}${d.n ? `. ${esc(d.n)}` : ''}</span></div>
          ${segments('how', [['pay', pay], ['more', more]], 'pay', tr`What happened`)}${field(tr`Amount`, moneyBox('a', d.left))}<div class="put"></div>${field(tr`Date`, dateBox('d', now, `max="${now}"`))}${past(mine, name)}`,
        onReady(f) {
          const put = () => {
            const paying = f.elements.how.value === 'pay', into = paying !== owe, was = f.elements.w && f.elements.w.value;
            $('.put', f).innerHTML = field(into ? tr`Into` : tr`From`, select('w', wallets(), was || usual()))
              + (owe && paying ? field(tr`Count it as spending`, select('c', [['', tr`No, it only pays back a loan`], ...cfg.cats.filter(k => k.t === 'out' && !k.off).map(k => [k.id, k.name])], ''), tr`Pick a category for things like instalments, where you didn’t receive the money itself.`) : '');
            $('footer .main', f).textContent = paying ? pay : more;
            if (f.elements.a.value === f.elements.a.defaultValue || !f.elements.a.value) f.elements.a.value = paying ? f.elements.a.defaultValue : '';
          };
          put(); f.addEventListener('input', e => { if (e.target.name === 'how') put(); });
          $('[data-edit]', f).onclick = () => A.do.editDebt({ dataset: { id: d.id } });
        },
        onSubmit(v, f) {
          const a = money(f.elements.a), paying = v.how === 'pay', day = A.usable(v.d) && v.d <= now ? v.d : now;
          if (!a) return complain(f, 'a', tr`Type the amount first.`);
          if (paying && a > d.left) return complain(f, 'a', tr`Only ${cash(d.left)} is left.`);
          const tx = paying && v.c ? move({ t: 'out', a, d: day, c: v.c, n: tr`Paid back ${d.who}`, w: v.w, w2: null, b: d.id }) : move({ a, d: day, ...(paying === owe ? { w: v.w, w2: d.id } : { w: d.id, w2: v.w }) });
          if (!keep(tx)) return false;
          if (paying && a === d.left) toast(tr`You’re even with ${d.who}`);
        },
      });
    },

    editDebt(el) {
      const { cfg, txs, now } = A, d = cfg.debts.find(x => x.id === (el && el.dataset.id)), used = d && txs.some(t => t.w === d.id || t.w2 === d.id || t.b === d.id);
      sheet({
        title: d ? tr`Edit debt` : tr`New debt`, submit: tr`Save`, cls: 'plan', extra: d ? `<button type="button" class="plain" data-off>${d.off ? tr`Open again` : used ? tr`Close` : tr`Delete`}</button>` : '',
        body: (d ? '' : segments('dir', [['owe', tr`I owe someone`], ['lent', tr`Someone owes me`]], 'owe', tr`Who owes whom`)) + field(tr`Name`, `<input name="who" value="${esc(d ? d.who : '')}" maxlength="40" autocomplete="off" placeholder="${tr`Who`}">`)
          + (d && !d.open ? '' : field(tr`Amount`, moneyBox('a', d ? d.open : 0), d && used ? tr`The part that didn’t go through one of your wallets.` : ''))
          + (d ? '' : '<div class="put"></div>' + field(tr`Date`, dateBox('d', now, `max="${now}"`))) + field(tr`Due`, dateBox('due', d && d.due), tr`Optional.`) + field(tr`Note`, `<input name="n" value="${esc(d ? d.n : '')}" maxlength="120" autocomplete="off">`),
        onReady(f, box) {
          const put = () => { if (d) return; const owe = f.elements.dir.value === 'owe'; $('.put', f).innerHTML = field(owe ? tr`The money went into` : tr`The money came from`, select('w', [...wallets(), ['', tr`None of my wallets`]], usual()), tr`Pick “None of my wallets” for something you bought on credit, or a debt from before you used this app.`); };
          put(); f.addEventListener('input', e => { if (e.target.name === 'dir') put(); });
          const off = $('[data-off]', f);
          if (off) off.onclick = () => { box.close(); setDebts(used ? A.cfg.debts.map(x => x.id === d.id ? { ...x, off: !d.off } : x) : A.cfg.debts.filter(x => x.id !== d.id)); };
        },
        onSubmit(v, f) {
          const who = v.who.trim(), a = f.elements.a ? money(f.elements.a) : 0, due = C.isDate(v.due) ? v.due : null, n = v.n.trim();
          if (!who) return complain(f, 'who', tr`Type who it is.`);
          if (f.elements.a && !a && !used) return complain(f, 'a', tr`Type the amount first.`);
          if (d) return void setDebts(A.cfg.debts.map(x => x.id === d.id ? { ...x, who, due, n, ...(f.elements.a && { open: a }) } : x));
          const id = 'd-' + C.newId(), day = A.usable(v.d) && v.d <= now ? v.d : now;
          if (!setDebts([...A.cfg.debts, { id, who, dir: v.dir, open: v.w ? 0 : a, d: day, due, n }])) return false;
          if (v.w) A.save(s => s.put([C.settle(move({ a, d: day, ...(v.dir === 'owe' ? { w: id, w2: v.w } : { w: v.w, w2: id }) }), A.cfg.wallets)]));
          toast(v.dir === 'owe' ? tr`You owe ${who} ${cash(a)}` : tr`${who} owes you ${cash(a)}`);
        },
      });
    },
  });

  // Catatan yang menempel pada target atau utang: jumlah dan tanggalnya bisa dibetulkan, atau dihapus.
  A.editLinked = t => {
    const { cfg, now } = A, c = C.cur();
    sheet({
      title: C.kind(t, cfg), submit: tr`Save`, extra: `<button type="button" class="plain" data-drop>${tr`Delete`}</button>`,
      body: field(tr`Amount`, moneyBox('a', t.a, c)) + field(tr`Date`, dateBox('d', t.d, `max="${now}"`)) + field(tr`Note`, `<input name="n" value="${esc(t.n)}" maxlength="120" autocomplete="off">`),
      onReady: (f, d) => { $('[data-drop]', f).onclick = () => { d.close(); A.erase(t); }; },
      onSubmit(v, f) {
        const a = money(f.elements.a), { raw, ...rest } = t;
        if (!a) return complain(f, 'a', tr`Type the amount first.`);
        const next = { ...(a === t.a ? t : rest), a, d: A.usable(v.d) && v.d <= now ? v.d : t.d, n: v.n.trim(), up: Date.now() };
        A.record(a === t.a ? next : C.settle(next, cfg.wallets), t);
      },
    });
  };

  A.screens.rencana = () => ({ head: A.header(tr`Plans`), bills: bills(), goals: goals(), debts: debts() });
})();
