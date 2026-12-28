// Layar Settings, layar pertama kali, dan lembar untuk mata uang, unduh laporan, cadangan, serta impor.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { tr } = C, S = MT.store, F = MT.files, A = MT.app, icon = MT.icon;
  const { $, esc, cash, num, short, signed, count, prefs, setPref, sheet, complain, toast, money, field, moneyBox, options, coins, select, segments, download } = MT.ui;
  const ICONS = () => ({
    utensils: tr`Food`, coffee: tr`Coffee`, cake: tr`Cake`, cigarette: tr`Cigarette`, bike: tr`Bike`, car: tr`Car`, bus: tr`Bus`, fuel: tr`Fuel`, plane: tr`Plane`, 'bed-double': tr`Bed`, house: tr`House`, 'house-plug': tr`Electricity`, wifi: tr`Wifi`, signal: tr`Signal`,
    smartphone: tr`Phone`, 'shopping-bag': tr`Shopping bag`, shirt: tr`Shirt`, scissors: tr`Scissors`, 'washing-machine': tr`Washing machine`, 'book-open': tr`Book`, 'graduation-cap': tr`Graduation cap`, briefcase: tr`Briefcase`, wrench: tr`Wrench`, ticket: tr`Ticket`, clapperboard: tr`Film`, 'gamepad-2': tr`Game`, music: tr`Music`, dumbbell: tr`Dumbbell`,
    'heart-pulse': tr`Health`, pill: tr`Medicine`, baby: tr`Baby`, dog: tr`Pet`, gift: tr`Gift`, 'hand-heart': tr`Donation`, 'hand-coins': tr`Money received`, 'piggy-bank': tr`Piggy bank`, banknote: tr`Banknote`, landmark: tr`Bank`, wallet: tr`Wallet`, 'credit-card': tr`Card`, 'trending-up': tr`Investment`, store: tr`Shop`, laptop: tr`Laptop`, 'plane-takeoff': tr`Trip`, heart: tr`Heart`, umbrella: tr`Umbrella`, award: tr`Award`, tag: tr`Tag`, ellipsis: tr`Other`,
  });
  const iconPick = MT.ui.iconPick = (value, only) => `<fieldset class="icons"><legend>${tr`Icon`}</legend>${(only || Object.keys(ICONS())).map(n => [n, ICONS()[n]]).map(([n, label]) => `<label title="${label}"><input type="radio" name="icon" value="${n}"${n === value ? ' checked' : ''} aria-label="${label}"><span>${icon(n, 22)}</span></label>`).join('')}</fieldset>`;
  const theDay = n => tr`the ${n + (tr.lang === 'id' ? '' : { 1: 'st', 2: 'nd', 3: 'rd', 21: 'st', 22: 'nd', 23: 'rd' }[n] || 'th')}`; // 'the 25th', 'tanggal 25'

  /* ---------- layar Settings ---------- */

  const line = ({ act, id = '', ic, name, sub = '', value = '', cls = '' }) => `<li><button type="button" data-do="${act}" data-id="${esc(id)}" class="${cls}">${ic ? `<span class="ic">${icon(ic)}</span>` : ''}<span class="what"><b>${esc(name)}</b>${sub ? `<span class="sub"><i>${esc(sub)}</i></span>` : ''}</span>${value ? `<span class="amt${/^[a-z]/i.test(value) ? '' : ' n'}">${value}</span>` : ''}${icon('chevron-right', 16)}</button></li>`;
  const block = (title, rows, add = '') => `<section class="block"><h2><span>${title}</span>${add}</h2><ul class="rows">${rows}</ul></section>`;
  const adder = (act, text) => `<button type="button" class="link" data-do="${act}">${text}</button>`;

  // Jenis dompet: [nama, ikon bawaan, keterangan]
  const KIND = () => ({
    bank: [tr`Bank account`, 'landmark', ''], cash: [tr`Cash`, 'banknote', ''], ewallet: [tr`E-wallet`, 'smartphone', ''], card: [tr`Credit card`, 'credit-card', tr`What you owe is taken off your balance.`],
    saving: [tr`Savings`, 'piggy-bank', tr`Not counted in your daily limit.`], invest: [tr`Investment`, 'trending-up', tr`Not counted in your daily limit.`], business: [tr`Business`, 'store', tr`Spending from here doesn’t touch your budget or daily limit.`],
  });
  // Mata uang asing yang dipakai: dompet valas, tagihan, dan belanja setahun terakhir.
  const foreign = () => {
    const { cfg, txs, now } = A, year = C.addDays(now, -366), set = new Set([...cfg.wallets.map(w => w.cur), ...cfg.rules.map(r => r.x && r.x[0]), ...txs.filter(t => t.x && t.d > year).map(t => t.x[0])]);
    set.delete(C.cur().code);
    return [...set].filter(Boolean);
  };
  A.foreign = foreign;

  // Tiap kotak adalah dompet kecil dari bahannya, dengan lembaran mata uang yang sedang dipakai.
  function looks() {
    const [a, b] = C.cur().notes, { theme, mode } = MT.theme.now;
    return `<section class="block"><h2>${tr`Appearance`}</h2>${segments('mode', [['auto', tr`Auto`], ['light', tr`Light`], ['dark', tr`Dark`]], mode, tr`Light or dark`)}${segments('lang', tr.LIST, tr.lang, tr`Language`)}
      <div class="looks" role="radiogroup" aria-label="${tr`Theme`}">${MT.theme.LIST.map(([id, name]) => `<label class="look" data-look="${id}"><input type="radio" name="theme" value="${id}"${id === theme ? ' checked' : ''}><span class="mini" aria-hidden="true"><i style="--c:${a.ink}"></i><i style="--c:${b.ink}"></i><b></b></span><span>${tr(name)}</span></label>`).join('')}</div></section>`;
  }

  A.screens.atur = () => {
    const { cfg, txs, store, now, view: v } = A, b = C.balances(txs, cfg.wallets, now), last = prefs.saved, c = C.cur(), abroad = foreign();
    const cats = cfg.cats.filter(k => k.t === v.cats), wallets = cfg.wallets, kinds = KIND();
    const books = A.sync && store.kind === 'local', on = books && A.sync.account();
    const where = on ? tr`Saved on this device and in your account` : { local: MT.phone ? tr`Saved on this phone` : tr`Saved in this browser only`, cloud: tr`Saved to your Claude account and the same on all your devices`, demo: tr`Sample data, never saved` }[store.kind];
    return {
      head: A.header(tr`Settings`),
      look: looks(),
      phone: MT.phone ? block(tr`This phone`, line({ act: 'bell', ic: 'bell', name: tr`Reminders`, sub: MT.phone.bell() }) + line({ act: 'lock', ic: 'key-round', name: tr`App lock`, sub: MT.phone.lock() }) + line({ act: 'widget', ic: 'smartphone', name: tr`Home screen widget`, sub: tr`Today’s number, with Add and Scan` })) : '',
      cloud: books ? block(tr`Cloud and sharing`, A.cloudRows(line), adder('newBook', tr`New book`)) : '',
      money: block(tr`Money`, line({ act: 'currency', name: tr`Currency`, sub: c.name, value: c.code }) + line({ act: 'budget', name: tr`Monthly budget`, sub: cfg.budget ? '' : tr`Not set, so your daily limit comes from your balance`, value: cfg.budget ? cash(cfg.budget) : '' }) + line({ act: 'budget', name: tr`Month starts on`, value: theDay(cfg.start) }) + line({ act: 'rates', name: tr`Exchange rates`, sub: abroad.length ? `${abroad.join(', ')}, ${MT.rates.about()}` : tr`For foreign wallets and spending abroad` })),
      wallets: block(tr`Wallets`, wallets.map(w => line({ act: 'editWallet', id: w.id, ic: w.icon, name: w.name, sub: w.off ? tr`Archived` : kinds[w.kind] && kinds[w.kind][0] !== w.name ? kinds[w.kind][0] : '', value: A.inside(w, b), cls: w.off ? 'off' : '' })).join(''), adder('editWallet', tr`Add`)),
      cats: block(tr`Categories`, cats.map(k => line({ act: 'editCat', id: k.id, ic: k.icon, name: k.name, sub: k.off ? tr`Archived` : '', value: k.lim ? tr`limit ${short(k.lim)}` : '', cls: k.off ? 'off' : '' })).join(''), adder('editCat', tr`Add`)).replace('<ul', `${segments('cats', [['out', tr('Expense|tab')], ['in', tr('Income|tab')]], v.cats, tr`Category type`)}<ul`),
      data: block(tr`Data`, [
        line({ act: 'export', ic: 'download', name: tr`Download report`, sub: tr`Excel, PDF, or CSV` }),
        line({ act: 'backup', ic: 'copy', name: tr`Back up`, sub: last ? tr`Last backup: ${C.dayLabel(last, now)}` : tr`One file with all your transactions and settings` }),
        line({ act: 'restore', ic: 'upload', name: tr`Restore backup`, sub: tr`Added to what you already have` }),
        line({ act: 'importCsv', ic: 'file-text', name: tr`Import CSV`, sub: tr`From another tracker or your bank` }),
        line({ act: 'wipe', ic: 'trash-2', name: tr`Erase all data` }),
      ].join('')),
      about: `<p class="soft about">${where}. ${count(txs.length, 'transaction')}.${store.kind === 'demo' ? '' : ` <button type="button" class="link" data-do="demo">${tr`Look around with sample data`}</button>`}</p>`,
    };
  };

  /* ---------- mata uang ---------- */

  // Kurs ditanyakan dari arah yang angkanya di atas 1, hasilnya selalu nilai 1 `a` dalam `b`.
  function rateBox(a, b, known) {
    const x = known || C.rough(a, b), up = x >= 1, [one, many] = up ? [a, b] : [b, a], near = up ? x : 1 / x;
    return {
      html: field(tr`Exchange rate`, `<span class="money-box wide"><i>1 ${one} =</i><input name="rate" inputmode="decimal" autocomplete="off" value="${C.rateText(near, C.find(many))}"><i>${many}</i></span>`, known ? tr`The rate you used last time.` : tr`A rough rate from ${C.spanLabel(C.RATE_DATE, C.RATE_DATE)}. Type today’s rate if you want it exact.`),
      read(form) { const n = C.readRate(form.elements.rate.value, near); return n > 0 ? (up ? n : 1 / n) : 0; },
    };
  }

  MT.ui.rateBox = rateBox;

  // Data dari penyimpanan lain yang mata uangnya berbeda: tanyakan kursnya dulu, baru dimasukkan.
  A.askRate = (from, to, then) => {
    const box = rateBox(from, to);
    sheet({
      title: tr`Convert ${from} to ${to}`, submit: tr`Move to my account`,
      body: `<p>${tr`The transactions on this device are in ${from} and your account is in ${to}.`}</p>${box.html}`,
      onSubmit(v, f) { const r = box.read(f); return r ? then(r) : complain(f, 'rate', tr`Type the rate first.`); },
    });
  };

  function switchTo(code, rate) {
    const { cur, base, rates } = A.store.own(), back = () => { if (A.save(s => s.setOwn({ cur, base, rates }))) A.refresh(); };
    if (!A.save(s => s.setCurrency(code, rate))) return false;
    A.refresh();
    toast(tr`Now in ${C.cur().name} (${code})`, back);
    return true;
  }

  // Mengganti mata uang saat sudah ada catatan: angkanya dikonversi, atau dibiarkan kalau dulu salah pilih.
  function convert(to) {
    const from = C.cur(), box = rateBox(to.code, from.code, A.store.rate(to.code)), last = A.txs[A.txs.length - 1], a = last && !prefs.hide ? Math.abs(last.a) : from.notes[0].v;
    const keep = f => f.elements.how.value === 'keep', rate = f => keep(f) ? 1 : box.read(f);
    sheet({
      title: tr`Switch to ${to.code}`, submit: tr`Switch`, cls: 'switch',
      body: `<fieldset class="choice"><legend>${tr`What should happen to your amounts?`}</legend>${[['convert', tr`Convert them`, tr`Shown in ${to.name} at this rate`], ['keep', tr`Keep the numbers`, tr`If you picked the wrong currency before`]].map(([id, name, sub], i) => `<label><input type="radio" name="how" value="${id}"${i ? '' : ' checked'}><span class="what"><b>${name}</b><span class="soft">${sub}</span></span></label>`).join('')}</fieldset><div class="rate">${box.html}</div><p class="soft" id="becomes" role="status"></p><p class="soft">${tr`You can switch back to ${from.code} at any time and get your exact amounts again.`}</p>`,
      onReady(f) {
        const tell = () => { const r = rate(f); $('.rate', f).hidden = keep(f); $('#becomes', f).textContent = r ? tr`${C.cash(a)} becomes ${C.cash(a / from.unit * to.unit / r, to)}.` : tr`Type the rate to see the result.`; };
        f.oninput = tell; tell();
      },
      onSubmit(v, f) { const r = rate(f); return r ? switchTo(to.code, r) : complain(f, 'rate', tr`Type the rate first.`); },
    });
  }

  const allCoins = () => {
    const cur = C.cur(), known = c => c === cur ? 0 : A.store.rate(c.code) && !A.store.empty() ? 1 : 2; // yang dipakai dan pernah dipakai di atas
    return [...C.LIST].sort((a, b) => known(a) - known(b) || (a.name < b.name ? -1 : 1));
  };

  Object.assign(A.do, {
    currency() {
      const cur = C.cur(), list = allCoins();
      sheet({
        title: tr`Currency`, cls: 'tall',
        body: `<label class="search">${icon('search', 18)}<input type="search" name="find" placeholder="${tr`Search currency or country`}" aria-label="${tr`Search currency or country`}" autocomplete="off" enterkeyhint="search"></label>
          <ul class="coins">${list.map(c => `<li data-find="${esc(`${c.code} ${c.land}`.toLowerCase())}"><button type="button" value="${c.code}"${c === cur ? ' aria-current="true"' : ''}><span class="sign">${esc((c.pre + c.post).trim())}</span><b>${c.name}</b><span class="soft">${c.code}</span>${c === cur ? icon('check', 18) : ''}</button></li>`).join('')}</ul><p class="none soft" hidden>${tr`No currency found.`}</p>`,
        onReady(f, d) {
          const rows = [...f.querySelectorAll('.coins li')];
          f.elements.find.oninput = e => {
            const words = e.target.value.toLowerCase().split(/\s+/).filter(Boolean);
            for (const li of rows) li.hidden = !words.every(w => ` ${li.dataset.find}`.includes(` ${w}`));
            $('.none', f).hidden = rows.some(li => !li.hidden);
          };
          $('.coins', f).onclick = e => {
            const b = e.target.closest('button'), to = b && C.find(b.value);
            if (!to) return;
            if (to === cur) return d.close();
            if (A.store.free() || to.code === A.store.own().base) { d.close(); switchTo(to.code); } else convert(to);
          };
        },
        onSubmit(v, f) { const li = f.querySelector('.coins li:not([hidden]) button'); if (v.find.trim() && li) li.click(); return false; },
      });
    },

    budget() {
      sheet({
        title: tr`Budget`, submit: tr`Save`,
        body: field(tr`Monthly budget`, moneyBox('budget', A.cfg.budget), tr`Spread evenly into a daily limit. Leave it empty to use your balance instead.`)
          + field(tr`Month starts on`, select('start', Array.from({ length: 28 }, (_, i) => [i + 1, theDay(i + 1).replace(/^./, x => x.toUpperCase())]), A.cfg.start), tr`Match it to the day you get paid.`),
        onSubmit: (v, f) => { A.save(s => s.setConfig({ budget: money(f.elements.budget), start: +v.start })); A.view.p = C.period('month', A.now, +v.start); },
      });
    },

    editWallet(el) {
      const { cfg, txs, now } = A, w = cfg.wallets.find(x => x.id === el.dataset.id), b = w && C.balances(txs, [w]), used = !!w && (txs.some(t => t.w === w.id || t.w2 === w.id) || cfg.rules.some(r => r.w === w.id || r.w2 === w.id));
      const main = C.cur(), kinds = KIND(), have = !w ? 0 : w.cur ? b.own[w.id] : b.by[w.id], card = () => $('[name=kind]').value === 'card', coin = f => C.find(f.elements.cur ? f.elements.cur.value : (w && w.cur) || main.code);
      const write = next => A.save(s => s.setConfig({ wallets: next }));
      sheet({
        title: w ? tr`Edit wallet` : tr`New wallet`, submit: tr`Save`, extra: w ? `<button type="button" class="plain" data-off>${w.off ? tr`Use again` : used ? tr`Archive` : tr`Delete`}</button>` : '',
        body: field(tr`Name`, `<input name="name" value="${esc(w ? w.name : '')}" maxlength="40" autocomplete="off" placeholder="${tr`Name of the bank or account`}">`)
          + field(tr`Type`, select('kind', Object.entries(kinds).map(([id, [name]]) => [id, name]), (w && w.kind) || 'bank'), '<span id="about-kind"></span>')
          + (used ? '' : field(tr`Currency`, select('cur', C.LIST.map(c => [c.code, `${c.name} (${c.code})`]).sort((x, y) => x[0] === main.code ? -1 : y[0] === main.code ? 1 : x[1] < y[1] ? -1 : 1), (w && w.cur) || main.code)))
          + '<div class="put"></div>' + iconPick(w ? w.icon : 'landmark'),
        onReady(f, d) {
          let own = !!w; // ikon yang dipilih sendiri tidak diganti lagi oleh jenis dompetnya
          const put = first => {
            const c = coin(f), [, , text] = kinds[f.elements.kind.value], el = f.elements.saldo, typed = el && !first ? money(el) / C.find(el.dataset.money || main.code).unit * c.unit : Math.abs(have);
            $('#about-kind', f).textContent = c === main ? text : `${text ? `${text} ` : ''}${tr`Its value in ${main.code} follows today’s exchange rate.`}`;
            $('.put', f).innerHTML = field(card() ? tr`You owe now` : w ? tr`Balance now` : tr`Starting balance`, moneyBox('saldo', Math.round(typed), c), used ? tr`If you change this, the difference is added as a balance adjustment.` : '');
            if (first) f.elements.saldo.dataset.was = f.elements.saldo.value + card();
          };
          put(true);
          f.addEventListener('input', e => {
            const { name, value } = e.target;
            if (name === 'icon') own = true;
            if (name === 'kind' && !own) f.elements.icon.value = kinds[value][1];
            if (name === 'kind' || name === 'cur') put();
          });
          const off = $('[data-off]', f);
          if (off) off.onclick = () => {
            if (!w.off && have) return complain(f, 'saldo', tr`There is still money in this wallet. Transfer it to another wallet first, or set the balance to 0.`);
            if (!w.off && cfg.wallets.filter(x => !x.off).length < 2) return complain(f, 'name', tr`You need at least one wallet in use.`);
            d.close();
            write(used ? cfg.wallets.map(x => x.id === w.id ? { ...x, off: !w.off } : x) : cfg.wallets.filter(x => x.id !== w.id));
          };
        },
        onSubmit(v, f) {
          const name = v.name.trim(), c = coin(f), el = f.elements.saldo, n = money(el), touched = el.dataset.was !== el.value + card(), saldo = touched ? (card() ? -n : n) : have, abroad = c !== main;
          if (!name) return complain(f, 'name', tr`Give it a name, like the name of your bank.`);
          if (cfg.wallets.some(x => x !== w && x.name.toLowerCase() === name.toLowerCase())) return complain(f, 'name', tr`Another wallet already has this name.`);
          const start = abroad ? { cur: c.code, fo: saldo, open: C.exchange(saldo, c.code, main.code) } : { open: saldo }, look = { name, icon: v.icon || 'wallet', kind: v.kind }, { cur, fo, ...plain } = w || {};
          if (!w) return void write([...cfg.wallets, { id: C.newId(), ...look, ...start }]);
          if (!write(cfg.wallets.map(x => x.id === w.id ? (used ? { ...x, ...look } : touched || c.code !== (w.cur || main.code) ? { ...plain, ...look, ...start } : { ...x, ...look }) : x))) return;
          const diff = saldo - have;
          if (used && diff) A.record({ id: C.newId(), d: now, t: 'adj', a: abroad ? C.exchange(diff, c.code, main.code) || Math.sign(diff) : diff, c: null, n: '', w: w.id, w2: null, at: Date.now(), up: Date.now(), ...(abroad && { o: diff }) });
        },
      });
    },

    // Kurs yang sedang dipakai, plus hitungan cepat dari satu mata uang ke mata uang utama.
    rates() {
      const main = C.cur(), used = foreign(), first = used[0] || (main.code === 'USD' ? 'EUR' : 'USD');
      const rate = c => { const up = C.rough(c, main.code) >= 1, [one, many] = up ? [c, main.code] : [main.code, c]; return `1 ${one} = ${C.rateText(C.rough(one, many), C.find(many))} ${many}`; };
      const list = () => (used.length ? used : ['USD', 'EUR', 'SGD', 'JPY'].filter(c => c !== main.code)).map(c => `<div><dt>${C.find(c).name}</dt><dd class="n">${rate(c)}</dd></div>`).join('');
      const from = () => { const f = C.fed(), s = f && MT.rates.SOURCES.find(x => x[0] === f.from); return `${f ? tr`From ${`<a class="link" href="https://${esc(f.from)}" target="_blank" rel="noreferrer">${esc(f.from)}</a>`}, ${MT.rates.about()}.` : tr`A ${MT.rates.about()}, built into the app.`}${MT.rates.can ? ` <button type="button" class="link" data-fresh>${tr`Update now`}</button>` : ''}`; };
      sheet({
        title: tr`Exchange rates`,
        body: `<div class="swap">${field(tr`Convert`, moneyBox('n', 100 * C.find(first).unit, C.find(first)))}${field(tr`From`, select('from', C.LIST.filter(c => c !== main).map(c => [c.code, `${c.code}, ${c.name}`]).sort((a, b) => a[1] < b[1] ? -1 : 1), first))}</div><p class="big n" id="result" role="status"></p><dl class="calc rates"></dl><p class="soft fine" id="source"></p>`,
        onReady(f, d) {
          const tell = () => { const c = f.elements.from.value; $('#result', f).textContent = C.cash(C.exchange(money(f.elements.n), c, main.code)); $('.rates', f).innerHTML = list(); $('#source', f).innerHTML = from(); };
          f.oninput = e => {
            if (e.target.name === 'from') { const el = f.elements.n, c = C.find(e.target.value), n = Math.round(money(el) / C.find(el.dataset.money).unit * c.unit); el.closest('.money-box').outerHTML = moneyBox('n', n, c); }
            tell();
          };
          f.onclick = async e => {
            const b = e.target.closest('[data-fresh]');
            if (!b) return;
            b.textContent = tr`Updating`; b.disabled = true;
            if (!await MT.rates.fresh()) toast(tr`Can’t reach the exchange rates. Check your internet connection.`);
            if (d.open) tell();
          };
          tell(); MT.rates.fresh(5 * 60e3).then(ok => { if (ok && d.open) tell(); });
        },
      });
    },

    editCat(el) {
      const { cfg, txs, view } = A, k = cfg.cats.find(x => x.id === el.dataset.id), type = k ? k.t : view.cats, used = k && (txs.some(t => t.c === k.id) || cfg.rules.some(r => r.c === k.id));
      const write = next => A.save(s => s.setConfig({ cats: next })), same = cfg.cats.filter(x => x.t === type), at = same.indexOf(k);
      const swap = n => { const list = [...cfg.cats], i = list.indexOf(k), j = list.indexOf(same[at + n]); [list[i], list[j]] = [list[j], list[i]]; return list; };
      sheet({
        title: k ? tr`Edit category` : type === 'out' ? tr`Add expense category` : tr`Add income category`, submit: tr`Save`,
        extra: k ? `<button type="button" class="plain" data-off>${k.off ? tr`Use again` : used ? tr`Archive` : tr`Delete`}</button><button type="button" class="tool" data-up aria-label="${tr`Move up`}"${at > 0 ? '' : ' disabled'}>${icon('chevron-up')}</button><button type="button" class="tool" data-down aria-label="${tr`Move down`}"${at < same.length - 1 ? '' : ' disabled'}>${icon('chevron-down')}</button>` : '',
        body: field(tr`Name`, `<input name="name" value="${esc(k ? k.name : '')}" maxlength="40" autocomplete="off">`) + (type === 'out' ? field(tr`Monthly limit`, moneyBox('lim', k ? k.lim : 0), tr`Optional. You’ll be told when you go over it.`) : '') + iconPick(k ? k.icon : 'tag'),
        onReady(f, d) {
          const on = (q, fn) => { const b = $(q, f); if (b) b.onclick = () => { d.close(); write(fn()); }; };
          on('[data-off]', () => used ? cfg.cats.map(x => x === k ? { ...k, off: !k.off } : x) : cfg.cats.filter(x => x !== k));
          on('[data-up]', () => swap(-1)); on('[data-down]', () => swap(1));
        },
        onSubmit(v, f) {
          const name = v.name.trim(), lim = f.elements.lim ? money(f.elements.lim) : 0;
          if (!name) return complain(f, 'name', tr`Give it a name, like Skincare.`);
          if (same.some(x => x !== k && x.name.toLowerCase() === name.toLowerCase())) return complain(f, 'name', tr`You already have this category.`);
          write(k ? cfg.cats.map(x => x === k ? { ...k, name, lim, icon: v.icon || k.icon } : x) : [...cfg.cats, { id: C.newId(), name, icon: v.icon || 'tag', t: type, lim }]);
        },
      });
    },

    why() {
      const { cfg, txs, now } = A, a = C.allowance(cfg, txs, now);
      if (!a.basis) return A.do.start();
      const rows = a.basis === 'budget' ? [[tr`Monthly budget`, cash(cfg.budget)], [tr`Spent before today`, cash(-a.before)]] : [[tr`Balance before today’s spending`, cash(a.base)]];
      if (a.aside) rows.push([tr`Set aside for goals`, cash(-a.aside)]);
      if (a.bills) rows.push([tr`Bills still to pay`, cash(-a.bills)]);
      rows.push([tr`Left for ${count(a.daysLeft, 'day')}, until ${C.shortDate(a.period.to)}`, cash(a.pool)], [tr`Daily limit`, cash(a.perDay)], [tr`Spent today`, cash(-a.spent)], [tr`Safe to spend today`, cash(a.left)]);
      sheet({
        title: tr`How it’s worked out`, body: `<dl class="calc">${rows.map(([k, v], i) => `<div class="${i === rows.length - 1 ? 'strong' : ''}"><dt>${k}</dt><dd class="n">${v}</dd></div>`).join('')}</dl><p class="soft">${a.basis === 'budget' ? '' : `${cfg.wallets.every(C.daily) ? tr`You have no monthly budget, so this uses the balance of your wallets.` : tr`You have no monthly budget, so this uses the balance of your everyday wallets.`} `}${tr`The daily limit is rounded down. Recurring bills don’t count against today.`}</p>`,
        extra: `<button type="button" class="plain" data-do="budget">${tr`Change budget`}</button>`,
      });
    },

    /* ---------- unduh dan cadangan ---------- */

    export() {
      const { cfg, now, view: v } = A, thisMonth = C.period('month', now, cfg.start), first = A.txs.length ? A.txs[0].d : now, filtered = A.route === 'mutasi' && !!(v.type || v.cat || v.q);
      const spans = [['m', tr`This month`, thisMonth], ['p', tr`Last month`, C.shift(thisMonth, -1, cfg.start)], ['y', tr`This year`, C.period('year', now)], ['s', tr`Everything`, C.range(first, now)]].map(([k, name, p]) => [k, name, { ...p, label: k === 's' ? tr`All transactions` : C.periodLabel(p) }]);
      if (A.route === 'mutasi' || A.route === 'grafik') spans.unshift(['v', tr`Shown now: ${C.periodLabel(v.p)}`, { ...v.p, label: C.periodLabel(v.p) }]);
      sheet({
        title: tr`Download report`, submit: tr`Download`,
        body: `<fieldset class="choice"><legend>${tr`File type`}</legend>${[['xlsx', 'Excel', tr`Statement, summary, and monthly totals you can recalculate.`, 'file-spreadsheet'], ['pdf', 'PDF', tr`Ready to print or send.`, 'file-text'], ['csv', 'CSV', tr`For Google Sheets or another app.`, 'copy']].map(([id, name, sub, ic], i) => `<label><input type="radio" name="kind" value="${id}"${i ? '' : ' checked'}><span class="ic">${icon(ic, 22)}</span><span class="what"><b>${name}</b><span class="soft">${sub}</span></span></label>`).join('')}</fieldset>`
          + field(tr`Period`, select('span', spans.map(([k, name]) => [k, name]), spans[0][0])) + field(tr`Wallet`, select('wallet', [['', tr`All wallets`], ...cfg.wallets.map(w => [w.id, w.name])], v.wallet))
          + (filtered ? `<label class="check"><input type="checkbox" name="same" checked><span>${tr`Only what the filter shows`}</span></label>` : ''),
        onSubmit(x) {
          const { from, to, label } = spans.find(s => s[0] === x.span)[2], ctx = { cfg, txs: A.txs, from, to, label, wallet: x.wallet, now, ...(x.same && { type: v.type, cat: v.cat, q: v.q }) };
          give(F.fileName(ctx, x.kind), () => x.kind === 'csv' ? F.csv(ctx) : F[x.kind](ctx));
        },
      });
    },

    async backup() {
      const { store } = A;
      const book = A.sync && store.kind === 'local' && A.book().id ? `${A.book().name.toLowerCase().replace(/[^\p{L}\d]+/gu, '-')}-` : '';
      if (await give(`money-tracker-backup-${book}${A.now}.json`, () => F.backup(store.own(), store.ownTxs(), new Date().toISOString()))) { setPref({ saved: A.now }); A.refresh(); }
    },

    restore() {
      choose('.json,application/json', text => {
        let r;
        try { r = F.readBackup(text); } catch (e) { return toast(tr`This isn’t a Money Tracker backup`); }
        const { store } = A, all = count(r.txs.length, 'transaction'), add = S.mergeTxs(store.ownTxs(), r.txs).length, own = store.own().base, day = String(r.saved).slice(0, 10), box = store.foreign(r) && rateBox(r.config.base, own);
        sheet({
          title: tr`Restore backup`, submit: tr`Restore`,
          body: `<p>${C.isDate(day) ? tr`This backup from ${C.spanLabel(day, day)} has ${all}.` : tr`This backup has ${all}.`} ${!add ? tr`You already have all of them.` : add === r.txs.length ? tr`All of them will be added.` : add === 1 ? tr`${add} of them is not here yet and will be added.` : tr`${add} of them are not here yet and will be added.`}</p><p class="soft">${tr`Nothing you have now is deleted. If the same transaction is in both, the newer version is kept.`}</p>${box ? `<p>${tr`The backup is in ${r.config.base} and your data is in ${own}, so the amounts will be converted.`}</p>${box.html}` : ''}`,
          onSubmit(v, f) {
            const rate = box ? box.read(f) : 1;
            if (!rate) return complain(f, 'rate', tr`Type the rate first.`);
            if (A.save(s => s.bring(r, rate))) { A.tick(); toast(tr`${count(add, 'transaction')} restored`); A.go('beranda'); }
          },
        });
      });
    },

    importCsv() {
      choose('.csv,.txt,text/csv,text/plain', text => {
        let r;
        try { r = F.readCsv(text, A.cfg, A.txs, Date.now()); } catch (e) { return toast(e.code === 'currency' ? tr`This file is in ${e.currency}. Change your currency to ${e.currency} in Settings, then import it again.` : tr`No date and amount columns found in this file`); }
        const skip = [r.dup && tr`${r.dup} already here`, r.bad && tr`${r.bad} unreadable`].filter(Boolean);
        if (!r.txs.length) return toast(r.dup ? tr`You already have everything in this file` : tr`No transactions found in this file`);
        const t = C.totals(r.txs, r.from, r.to), show = r.txs.slice(0, 4), fresh = esc(r.cats.map(k => k.name).join(', '));
        sheet({
          title: tr`Import CSV`, submit: tr`Import ${count(r.txs.length, 'transaction')}`,
          body: `<p>${[tr`${C.spanLabel(r.from, r.to)}. Money in ${cash(t.in)}, money out ${cash(t.out)}.`, skip.length && tr`Skipped: ${skip.join(', ')}.`, fresh && (r.cats.length === 1 ? tr`New category: ${fresh}.` : tr`New categories: ${fresh}.`)].filter(Boolean).join(' ')}</p><h3>${show.length === 1 ? tr`First one` : tr`First few`}</h3><ul class="peek">${show.map(x => `<li><span class="soft">${C.shortDate(x.d)}</span><span>${esc(C.title(x, { ...A.cfg, cats: [...A.cfg.cats, ...r.cats] }))}</span><span class="n ${x.t === 'in' ? 'pos' : ''}">${signed(C.effect(x) || x.a)}</span></li>`).join('')}</ul>`,
          onSubmit() {
            const ids = r.txs.map(x => x.id);
            if (A.save(s => { s.setConfig({ ready: true, ...(r.cats.length && { cats: [...A.cfg.cats, ...r.cats] }) }); s.put(r.txs); })) toast(tr`${count(ids.length, 'transaction')} imported`, () => A.save(s => ids.forEach(id => s.remove(id))));
          },
        });
      });
    },

    wipe() {
      const { sync } = A, here = sync && A.store.kind === 'local' && A.book(), old = here && !sync.account() && here.space; // pernah masuk akun, sekarang sedang keluar
      if (here && !sync.mine(here)) return A.dropBook(here);
      const all = count(A.txs.length, 'transaction'), where = here && sync.shared(here) ? tr`for everyone in this book` : A.store.kind === 'cloud' || (here && sync.account()) ? tr`from your account and all your devices` : tr`from this device`;
      if (old) return sheet({
        title: tr`Erase all data`, submit: tr`Erase everything`, danger: true,
        body: `<p>${sync.books().length > 1 ? tr`This removes all your books from this device.` : tr`This removes ${all}, your wallets, and your budget from this device.`} ${tr`Your account keeps its copy, so you can sign in and get it back.`}</p>${sync.waiting() ? `<p>${tr`${count(sync.waiting(), 'change')} made after you signed out will be lost.`}</p>` : ''}`,
        onSubmit() { sync.leave({ wipe: true }).then(() => { setPref({ saved: null, wallet: 'tunai' }); A.openBook(''); A.go('beranda'); }); },
      });
      sheet({
        title: tr`Erase all data`, submit: tr`Erase everything`, danger: true, extra: `<button type="button" class="plain" data-do="backup">${tr`Back up first`}</button>`,
        body: `<p>${here && sync.books().length > 1 ? tr`This deletes ${all}, your wallets, categories, and budget in ${esc(here.name)} ${where}. It can’t be undone.` : tr`This deletes ${all}, your wallets, categories, and budget ${where}. It can’t be undone.`}</p>`,
        onSubmit() { A.save(s => s.wipe()); setPref({ saved: null, wallet: 'tunai' }); A.go('beranda'); },
      });
    },
  });

  // Membuat file lalu menyerahkannya ke pengguna. true kalau berhasil. Di HP download() menjawab filenya ditaruh di mana, atau null kalau batal.
  async function give(name, make) {
    try {
      const said = await download(name, await make());
      if (said === null) return false;
      if (!MT.inClaude) toast(said || tr`${name} downloaded`);
      return true;
    } catch (e) {
      if (!e || e.code !== 'declined') toast(e && e.code === 'rate_limited' ? tr`Too many downloads. Wait a moment, then try again.` : tr`This file can’t be downloaded here. Try opening the app in your browser.`);
      return false;
    }
  }

  function choose(accept, then) {
    const el = document.createElement('input');
    el.type = 'file'; el.hidden = true;
    if (!MT.phone) el.accept = accept; // Android sering salah mengenali jenis file kiriman, lalu filenya tidak bisa dipilih
    el.onchange = async () => { const f = el.files[0]; el.remove(); if (f) then(await f.text()); };
    el.addEventListener('cancel', () => el.remove());
    document.body.append(el);
    el.click();
  }

  /* ---------- pertama kali dibuka ---------- */

  const openings = () => { const b = C.balances(A.txs, A.cfg.wallets, A.now).by; return A.cfg.wallets.filter(w => !w.off).map(w => field(esc(w.name), moneyBox(`w-${w.id}`, Math.max(0, b[w.id])))).join(''); };
  // Yang diisi adalah saldo sekarang, jadi transaksi yang sudah tercatat dikeluarkan dulu dari saldo awalnya.
  const fill = form => {
    const b = C.balances(A.txs, A.cfg.wallets, A.now).by;
    const list = A.cfg.wallets.map(w => { const el = form.elements[`w-${w.id}`]; return el && el.value !== el.defaultValue ? { ...w, open: money(el) - (b[w.id] - w.open) } : w; });
    return A.save(s => s.setConfig({ ready: true, budget: money(form.elements.budget), wallets: list }));
  };
  const pickLine = (name, label, text, list, value) => `<label class="field"><span>${label}</span><span class="pick-chip"><span>${text}</span>${icon('chevron-down', 16)}<select name="${name}" aria-label="${label}">${options(list, value)}</select></span></label>`;
  const coinPick = () => { const c = C.cur(); return pickLine('cur', tr`Currency`, c.name, [...C.LIST].sort((a, b) => a.name < b.name ? -1 : 1).map(x => [x.code, `${x.name} (${x.code})`]), c.code); };
  const langPick = () => pickLine('lang', tr`Language`, tr.LIST.find(x => x[0] === tr.lang)[1], tr.LIST, tr.lang);

  A.screens.mulai = () => ({
    intro: `<h1>${tr`How much money do you have right now?`}</h1><p class="soft">${tr`This is your starting balance. A rough number is fine, you can change it later.`}</p>`,
    hero: MT.wallet.html(),
    form: `<form id="begin" novalidate><div class="lines">${langPick()}${coinPick()}${openings()}</div>${field(tr`Monthly budget`, moneyBox('budget', A.cfg.budget), tr`Optional. It’s used to work out how much you can spend each day.`)}<div class="acts"><button class="main">${tr`Start`}</button><button type="button" class="plain" data-do="demo">${tr`See an example first`}</button></div><p class="soft">${A.sync && A.canSync() ? tr`Coming from another device or tracker? ${adder('signIn', tr`Sign in`)}, ${adder('restore', tr`restore a backup`)}, or ${adder('importCsv', tr`import a CSV`)}.` : tr`Coming from another device or tracker? ${adder('restore', tr`Restore a backup`)} or ${adder('importCsv', tr`import a CSV`)}.`}</p></form>`,
  });
  A.after.mulai = root => {
    const form = $('#begin', root), hero = $('[data-part="hero"]', root), boxes = [...form.querySelectorAll('[data-money]')];
    const total = () => { const n = A.cfg.wallets.reduce((s, w) => s + (form.elements[`w-${w.id}`] ? money(form.elements[`w-${w.id}`]) : 0), 0); MT.wallet.set(hero, { label: tr`In your wallet`, big: n, sub: n ? tr`All wallets together` : tr`Type an amount and the notes slide in here`, notes: n, hold: 4 }); };
    form.oninput = e => {
      const { name, value } = e ? e.target : {};
      if (name !== 'cur' && name !== 'lang') return total();
      // Angka yang sudah diketik ikut pindah ke mata uang atau bahasa yang baru dipilih.
      const typed = boxes.map(el => [el.name, money(el) / C.cur().unit]);
      if (name === 'lang') A.wear({ lang: value }); else if (A.save(s => s.setCurrency(value))) A.refresh(); else return;
      const fresh = $('#begin', root);
      for (const [box, x] of typed) fresh.elements[box].value = C.plain(Math.round(x * C.cur().unit));
      fresh.oninput(); fresh.elements[name].focus();
    };
    form.onsubmit = e => { e.preventDefault(); if (fill(form)) scrollTo(0, 0); };
    total();
  };

  // Dipakai lagi dari Home kalau dulu dilewati.
  A.do.start = () => sheet({
    title: tr`Balance and budget`, submit: tr`Save`,
    body: `<p class="soft">${tr`Either one is enough to work out how much you can spend each day.`}</p>${openings()}${field(tr`Monthly budget`, moneyBox('budget', A.cfg.budget))}`,
    onSubmit: (v, form) => { fill(form); },
  });
})();
