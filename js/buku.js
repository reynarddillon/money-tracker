// Buku (kumpulan dompet yang terpisah dan bisa dipakai bersama keluarga), akun, dan keadaan sinkronnya. Mesinnya di sinkron.js.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { tr } = C, A = MT.app, icon = MT.icon, { $, esc, storage, prefs, setPref, count, sheet, complain, toast, field, coins, segments, rateBox } = MT.ui;
  const SERVER = 'money-tracker-server', baked = MT.server || {};
  let sync = null;

  /* ---------- menyambungkan ---------- */

  const saved = () => { try { return JSON.parse(storage.getItem(SERVER)) || {}; } catch (e) { return {}; } };
  const server = () => baked.url ? baked : saved();
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  // Dibuka di beberapa tab: menyinkronkannya bergantian.
  function lock(fn) {
    let ran = false;
    if (!navigator.locks) return fn();
    return navigator.locks.request('money-tracker', () => { ran = true; return fn(); }).catch(e => { if (ran) throw e; return fn(); });
  }

  // Dipanggil sekali saat aplikasi dibuka. Di claude.ai tidak dipakai: di sana datanya sudah ikut akun Claude.
  A.connect = first => {
    sync = A.sync = MT.sync.create({ storage, server, send: (...a) => fetch(...a), uuid, lock, first });
    sync.onState = () => { A.tick(); A.later(); };
    sync.onBooks = A.later;
    sync.onGone = b => { if ((prefs.book || '') === b.id) A.openBook(''); toast(tr`${b.name} was deleted, or you were removed from it`); };
    const poll = () => { if (!document.hidden) sync.run(); };
    setInterval(poll, 15000);
    addEventListener('online', poll);
    document.addEventListener('visibilitychange', () => { if (!document.hidden || sync.waiting()) sync.run(); });
    addEventListener('storage', e => { // tab lain masuk, keluar, atau mengubah daftar buku
      if (e.key && e.key !== 'money-tracker-books' && e.key !== 'money-tracker-account') return;
      if (!sync.find(prefs.book || '')) A.openBook(''); else A.later();
      sync.run();
    });
    sync.run();
  };

  A.book = () => sync.find(prefs.book || '') || sync.books()[0];
  A.openBook = id => { setPref({ book: id }); A.start(sync.store(id)); A.refresh(); };

  /* ---------- keadaannya dalam kata-kata ---------- */

  const WHY = () => ({
    offline: tr`Can’t reach the server. Check your internet connection.`, full: tr`This device’s storage is full.`, expired: tr`You’ve been signed out. Sign in again to keep syncing.`,
    paused: tr`The server is asleep because nobody used it for a while. Whoever set it up can wake it at supabase.com.`, refused: tr`The server didn’t accept this. Check the key.`,
    'no-server': tr`There’s no Supabase project at this address.`, 'no-tables': tr`This project isn’t ready yet. Run server/skema.sql in its SQL Editor first.`,
    invalid_credentials: tr`That email and password don’t match.`, weak_password: tr`Pick a longer password, at least 6 characters.`, same_password: tr`That’s already your password.`,
    user_already_exists: tr`This email already has an account. Choose Sign in above.`, signup_disabled: tr`This server isn’t taking new accounts.`,
    validation_failed: tr`Check the email address.`, email_address_invalid: tr`Check the email address.`,
    email_not_confirmed: tr`This server still wants the email confirmed. Turn off “Confirm email” in Supabase, then create the account again with the same password.`,
    'bad-code': tr`This code doesn’t work. Codes last two days, so ask for a new one.`, 'not-owner': tr`Only the person who made this book can do that.`, 'not-member': tr`You’re no longer in this book.`,
    unsent: tr`Some changes haven’t been sent yet and would be lost. Connect to the internet first.`, 'too-many-people': tr`A book can have up to 20 people.`, 'too-many-books': tr`You can have up to 30 books.`,
  });
  const why = e => { const text = WHY()[e.code]; if (!text) console.error(e); return text || tr`That didn’t work. Try again.`; };
  const FINE = ['ok', 'busy', 'out'];
  const can = A.canSync = () => !!server().url;

  A.syncText = () => {
    const n = sync.waiting(), wait = text => n ? tr`${text}, ${count(n, 'change')} waiting` : text;
    if (!sync.account()) return tr`Saved on this device`;
    return { ok: n ? tr`Syncing` : tr`Synced`, busy: tr`Syncing`, out: tr`Syncing`, offline: wait(tr`Offline`), choose: tr`Waiting for your choice`, expired: tr`Signed out`, paused: tr`Server asleep` }[sync.state] || wait(tr`Not syncing`);
  };
  // Yang perlu diurus pengguna. Sekadar tidak ada sinyal bukan masalah: semuanya aman di perangkat dan terkirim sendiri nanti.
  A.syncTrouble = () => {
    if (!sync.account() || FINE.includes(sync.state) || sync.state === 'offline') return '';
    if (sync.state === 'choose') return `<span>${tr`This device and your account both have data.`}</span> <button type="button" class="link" data-do="choose">${tr`Choose what to do`}</button>`;
    return `<span>${WHY()[sync.state] || tr`Syncing stopped. Your data is safe on this device.`}</span>${sync.state === 'expired' ? ` <button type="button" class="link" data-do="signIn">${tr`Sign in`}</button>` : ''}`;
  };

  const me = () => (sync.account() || {}).id;
  const others = b => (b.people || []).filter(p => p[0] !== me()).map(p => p[1] || tr`Someone`);
  const join = a => a.length < 2 ? a.join('') : tr`${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
  const crowd = b => sync.account() && sync.shared(b) ? join([tr`You`, ...(others(b).length > 3 ? [...others(b).slice(0, 2), tr`${others(b).length - 2} others`] : others(b))]) : '';
  const face = b => !b.id ? 'wallet' : crowd(b) ? 'users' : 'book-open';

  // Siapa yang mencatat. Catatan sendiri tidak diberi nama, supaya daftarnya tidak penuh.
  A.member = by => !sync || !by || A.store.kind !== 'local' || by === sync.self() ? '' : sync.who(A.book(), by);
  A.signed = tx => sync && A.store.kind === 'local' && sync.account() && sync.shared(A.book()) ? { ...tx, by: sync.self() } : tx;
  A.into = () => sync && A.store.kind === 'local' && A.book().id ? tr`Goes in ${A.book().name}` : '';

  // Baris paling atas: buku mana yang sedang dibuka. Hanya ada kalau bukunya lebih dari satu.
  A.paintBook = () => {
    const el = $('#book'), many = sync && A.store.kind === 'local' && sync.books().length > 1, b = many && A.book();
    const html = b ? `<button type="button" data-do="books" aria-haspopup="dialog" aria-label="${tr`Book: ${esc(b.name)}. Switch to another book`}">${icon(face(b), 18)}<b>${esc(b.name)}</b>${icon('chevron-down', 16)}</button><span class="soft">${esc(sync.account() && sync.state === 'offline' ? A.syncText() : crowd(b))}</span>` : '';
    if (el.source !== html) { el.innerHTML = html; el.source = html; el.hidden = !html; }
  };

  // Bagian di Settings
  A.cloudRows = line => {
    const on = sync.account(), list = sync.books(), now = A.book();
    const top = on ? { name: on.email, sub: A.syncText(), ic: FINE.includes(sync.state) ? 'cloud' : 'cloud-off' } : { ic: 'cloud', name: can() ? tr`Sign in or create an account` : tr`Set up cloud sync`, sub: tr`Backs up by itself, on all your devices` };
    return line({ act: 'account', ...top }) + list.map(b => line({ act: 'editBook', id: b.id, ic: face(b), name: b.name, sub: crowd(b) || (on ? tr`Only you` : tr`On this device`), value: list.length > 1 && b.id === now.id ? tr`open` : '' })).join('');
  };

  /* ---------- lembar yang menunggu server ----------
     Selama menunggu tombolnya terkunci. Kalau gagal, alasannya ditulis di bawah kotak yang perlu dibetulkan. */

  const AT = { weak_password: 'password', same_password: 'password', invalid_credentials: 'password', refused: 'key' };
  const grumble = (f, text) => { let p = $('.error', f); if (!p) { p = document.createElement('p'); p.className = 'error last'; p.setAttribute('role', 'alert'); $('.scroll', f).append(p); } p.textContent = text; };
  const wait = (name, job) => (v, f) => {
    const b = $('footer .main', f), text = b.textContent, d = f.closest('dialog');
    if (b.disabled) return false;
    for (const p of f.querySelectorAll('.error')) p.remove();
    for (const el of f.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
    b.disabled = true; b.textContent = tr`One moment`;
    const free = () => { b.disabled = false; b.textContent = text; };
    job(v, f).then(() => { free(); if (f.isConnected && d.open) d.close(); }, e => {
      free();
      const at = [AT[e.code], name].find(k => f.elements[k] && f.elements[k].closest);
      if (!f.isConnected || !d.open) toast(why(e)); else if (at) complain(f, at, why(e)); else grumble(f, why(e));
    });
    return false;
  };
  // Lembar berikutnya dibuka setelah lembar ini selesai menutup dirinya.
  const next = fn => setTimeout(fn);
  const box = (name, more) => `<input name="${name}" autocomplete="off" ${more}>`;
  const plainKeys = 'autocapitalize="none" spellcheck="false"';

  /* ---------- akun ---------- */

  const secret = (name, kind) => `<span class="money-box"><input type="password" name="${name}" autocomplete="${kind}" ${plainKeys}><button type="button" class="link" data-peek aria-label="${tr`Show password`}">${tr`Show`}</button></span>`;
  const peek = f => { const b = $('[data-peek]', f); b.onclick = () => { const el = b.previousElementSibling, open = el.type === 'password'; el.type = open ? 'text' : 'password'; b.textContent = open ? tr`Hide` : tr`Show`; b.setAttribute('aria-label', open ? tr`Hide password` : tr`Show password`); }; };

  function signIn(then) {
    if (!can()) return connect(then);
    const old = (() => { try { return JSON.parse(storage.getItem('money-tracker-account')) || {}; } catch (e) { return {}; } })();
    sheet({
      title: tr`Cloud account`, submit: tr`Create account`, extra: baked.url ? '' : `<button type="button" class="plain" data-do="server">${tr`Server`}</button>`,
      body: `${segments('how', [['new', tr`Create account`], ['old', tr`Sign in`]], old.email ? 'old' : 'new', tr`New or existing account`)}<p class="soft tell"></p>${field(tr`Email`, `<input type="email" name="email" value="${esc(old.email || '')}" autocomplete="username" inputmode="email" ${plainKeys}>`)}${field(tr`Password`, secret('password', 'new-password'), '<span id="about-pass"></span>')}`,
      onReady(f) {
        const put = () => {
          const fresh = f.elements.how.value === 'new';
          $('footer .main', f).textContent = fresh ? tr`Create account` : tr`Sign in`;
          $('.tell', f).textContent = fresh ? tr`Everything on this device is backed up to your account, and stays the same on every device you sign in to.` : tr`Your books come back on this device.`;
          $('#about-pass', f).textContent = fresh ? tr`At least 6 characters. Keep it somewhere safe, because there’s no reset by email.` : '';
          f.elements.password.autocomplete = fresh ? 'new-password' : 'current-password';
        };
        put(); peek(f);
        f.addEventListener('input', e => { if (e.target.name === 'how') put(); });
      },
      onSubmit: (v, f) => !v.email.trim() ? complain(f, 'email', tr`Type your email address.`) : !v.password ? complain(f, 'password', tr`Type a password.`) : wait('email', async () => {
        const fresh = v.how === 'new', before = sync.store('').ownTxs().length;
        await sync.sign(v.email, v.password, fresh);
        const n = sync.store('').ownTxs().length;
        if (sync.ask) return next(() => choose(then));
        toast(sync.state !== 'ok' ? tr`Signed in. ${WHY()[sync.state] || tr`Syncing starts in a moment.`}` : !fresh && n > before ? tr`Signed in, ${count(n, 'transaction')} loaded` : tr`Signed in. Your data is backed up`);
        if (then) next(then);
      })(v, f),
    });
  }

  // Di GitHub Pages, petunjuknya ada di repo yang namanya sama dengan alamat halamannya.
  const guide = () => { const m = /^([\w-]+)\.github\.io$/.exec(location.hostname); return m ? `<a class="link" href="https://github.com/${m[1]}/${location.pathname.split('/')[1]}#cloud-backup-sync-and-sharing" target="_blank" rel="noreferrer">README</a>` : 'README'; };
  // Alamat servernya, kalau tidak sudah dipasang di js/server.js.
  function connect(then) {
    const now = saved();
    sheet({
      title: tr`Cloud sync`, submit: tr`Connect`,
      body: `<p>${tr`Backup, sync, and family sharing run on a free Supabase project of your own. The ${guide()} shows how to make one in about five minutes.`}</p>${field('Project URL', box('url', `value="${esc(now.url || '')}" inputmode="url" placeholder="https://abcdefgh.supabase.co" ${plainKeys}`))}${field('Publishable key', box('key', `value="${esc(now.key || '')}" placeholder="sb_publishable_" ${plainKeys}`), tr`This one is safe to share. Never paste the secret key here.`)}`,
      onSubmit(v, f) {
        const url = MT.sync.address(v.url), key = v.key.trim();
        if (!url) return complain(f, 'url', tr`Copy the project URL from Supabase. It ends in supabase.co.`);
        if (MT.sync.secretKey(key)) return complain(f, 'key', tr`That’s the secret key. Use the publishable one instead.`);
        if (!key) return complain(f, 'key', tr`Copy the publishable key from Supabase.`);
        return wait('url', async () => {
          storage.setItem(SERVER, JSON.stringify({ url, key }));
          try { await sync.check(); } catch (e) { if (now.url) storage.setItem(SERVER, JSON.stringify(now)); else storage.removeItem(SERVER); throw e; }
          if (now.url && now.url !== url) await sync.leave({ forget: true });
          next(() => signIn(then));
        })(v, f);
      },
    });
  }

  // Perangkat ini sudah berisi, akunnya juga: digabung, atau jadi dua buku.
  function choose(then) {
    const { here, from, to } = sync.ask || {}, rate = from !== to && from && rateBox(from, to);
    if (!from) return;
    sheet({
      title: tr`Two sets of data`, submit: tr`Continue`, cls: 'switch',
      body: `<p>${tr`This device has ${here ? count(here, 'transaction') : tr`balances of its own`}, and your account already has data too.`}</p><fieldset class="choice"><legend class="vh">${tr`What should happen?`}</legend>${[['one', tr`Put them together`, tr`Everything here moves into your account`], ['two', tr`Keep them apart`, tr`What’s here becomes a book of its own, called This device`]].map(([id, name, sub], i) => `<label><input type="radio" name="how" value="${id}"${i ? '' : ' checked'}><span class="what"><b>${name}</b><span class="soft">${sub}</span></span></label>`).join('')}</fieldset>${rate ? `<div class="rate"><p>${tr`This device is in ${from} and your account is in ${to}, so the amounts will be converted.`}</p>${rate.html}</div>` : ''}`,
      onReady(f) { if (rate) f.addEventListener('input', () => { $('.rate', f).hidden = f.elements.how.value === 'two'; }); },
      onSubmit(v, f) {
        const together = v.how === 'one', r = rate && together ? rate.read(f) : 1;
        if (!r) return complain(f, 'rate', tr`Type the rate first.`);
        return wait('how', async () => {
          await sync.choose(together, r);
          toast(together ? tr`Everything is in your account now` : tr`Done. Switch books at the top of the screen`);
          if (then) next(then);
        })(v, f);
      },
    });
  }

  function signOut() {
    sheet({
      title: tr`Sign out`, submit: tr`Sign out`,
      body: `<p>${tr`Your books stay on this device and stop syncing.`}</p><label class="check"><input type="checkbox" name="wipe"><span>${tr`Remove them from this device too`}</span></label>`,
      onSubmit: wait('wipe', async v => {
        if (v.wipe && sync.waiting()) await sync.run();
        if (v.wipe && sync.waiting()) throw Object.assign(new Error('unsent'), { code: 'unsent' });
        await sync.leave({ wipe: !!v.wipe });
        if (v.wipe) A.openBook('');
        toast(tr`Signed out`);
      }),
    });
  }

  function password() {
    sheet({
      title: tr`Change password`, submit: tr`Save`, body: field(tr`New password`, secret('password', 'new-password'), tr`At least 6 characters. Your other devices will ask you to sign in again.`),
      onReady: peek,
      onSubmit: (v, f) => v.password ? wait('password', async () => { await sync.password(v.password); toast(tr`Password changed`); })(v, f) : complain(f, 'password', tr`Type a new password.`),
    });
  }

  function eraseAccount() {
    sheet({
      title: tr`Delete account`, submit: tr`Delete account`, danger: true,
      body: `<p>${tr`This deletes your account and everything backed up in it. Books you share stay with the others in them, including what you added. It can’t be undone.`}</p>${field(tr`Password`, secret('password', 'current-password'))}<label class="check"><input type="checkbox" name="wipe"><span>${tr`Erase the books on this device too`}</span></label>`,
      onReady: peek,
      onSubmit: (v, f) => v.password ? wait('password', async () => { await sync.erase(v.password, !!v.wipe); if (v.wipe) A.openBook(''); toast(tr`Account deleted`); })(v, f) : complain(f, 'password', tr`Type a password.`),
    });
  }

  /* ---------- buku ---------- */

  // Buku baru untuk sendiri, untuk bersama, atau ikut buku orang lain dengan kode.
  function newBook(how = 'me') {
    const mine = () => prefs.me || '';
    sheet({
      title: tr`New book`, submit: tr`Create`,
      body: `<p class="soft">${tr`A separate set of wallets and transactions, like for your family or a business.`}</p>${can() ? segments('how', [['me', tr`Just me`], ['us', tr`Shared`], ['join', tr`Join`]], how, tr`Who is it for`) : ''}<div class="put"></div>`,
      onReady(f) {
        const put = () => {
          const kind = f.elements.how ? f.elements.how.value : 'me', name = field(tr`Your name`, box('self', `value="${esc(mine())}" maxlength="30"`), tr`Shown to the others next to what you add.`);
          $('.put', f).innerHTML = kind === 'join' ? field(tr`Code`, box('code', 'maxlength="14" autocapitalize="characters" spellcheck="false" placeholder="ABCDE FGHJK" class="code"')) + name
            : field(tr`Name`, box('name', `maxlength="40" placeholder="${kind === 'us' ? tr`Family` : tr`Business`}"`)) + field(tr`Currency`, `<span class="select"><select name="cur">${coins(C.cur().code)}</select>${icon('chevron-down', 16)}</span>`) + (kind === 'us' ? name : '');
          $('footer .main', f).textContent = kind === 'join' ? tr`Join` : tr`Create`;
        };
        put();
        f.addEventListener('input', e => { if (e.target.name === 'how') put(); });
      },
      onSubmit(v, f) {
        const name = (v.name || '').trim(), self = (v.self || '').trim(), kind = v.how || 'me';
        if (kind !== 'join' && !name) return complain(f, 'name', tr`Give it a name, like Family.`);
        if (kind !== 'join' && sync.books().some(b => b.name.toLowerCase() === name.toLowerCase())) return complain(f, 'name', tr`You already have a book with this name.`);
        if (kind === 'join' && v.code.replace(/[^a-z0-9]/gi, '').length !== 10) return complain(f, 'code', tr`The code has 10 letters and numbers.`);
        if (kind !== 'me' && !self) return complain(f, 'self', tr`Type your name, so the others know who added what.`);
        if (self) setPref({ me: self });
        if (kind === 'join') return sync.account() ? wait('code', () => enter(v.code, self))(v, f) : void next(() => signIn(() => enter(v.code, self).catch(e => toast(why(e)))));
        const id = sync.add(name, v.cur, A.store.own().cats.filter(k => !k.off).map(k => ({ ...k, lim: 0 }))); // kategorinya sama dengan buku yang sedang dibuka
        A.openBook(id);
        if (kind === 'us') next(() => invite(id)); else toast(tr`${name} is ready`);
      },
    });
  }
  async function enter(code, self) {
    const id = await sync.join(code, self);
    A.openBook(id);
    toast(tr`You’re in ${sync.find(id).name}`);
  }

  function invite(id) {
    if (!sync.account()) return signIn(() => invite(id));
    const b = sync.find(id), show = ({ code, until }) => {
      const nice = `${code.slice(0, 5)} ${code.slice(5)}`, text = tr`Join “${b.name}” in Money Tracker with this code: ${nice}`, share = MT.phone ? () => MT.phone.say(text) : navigator.share ? () => navigator.share({ text }) : null, day = new Date(until);
      sheet({
        title: tr`Invite to ${b.name}`, submit: share ? tr`Share` : tr`Copy`,
        body: `<p class="big-code n">${esc(nice)}</p><p>${tr`On the other phone, open Money Tracker, go to Settings, press New book, then Join, and type this code.`}</p><p class="soft">${tr`It works until ${C.dayLabel(`${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`, A.now)}. Everyone who joins can see and change this book.`}</p>`,
        onSubmit() { (share ? share() : navigator.clipboard.writeText(text).then(() => toast(tr`Copied`))).catch(e => { if (!e || e.name !== 'AbortError') toast(tr`Can’t share from here. Copy the code by hand.`); }); return false; },
      });
    };
    sheet({ title: tr`Invite to ${b.name}`, body: `<p class="soft">${tr`Getting a code`}</p>` });
    const at = $('#sheet form');
    (async () => {
      const mine = (b.people || []).find(p => p[0] === me()), r = await sync.invite(id);
      if (prefs.me && !(mine && mine[1])) await sync.rename(id, b.name, prefs.me);
      if (at.isConnected) show(r);
    })().catch(e => { if (at.isConnected) $('.scroll', at).innerHTML = `<p>${esc(why(e))}</p>`; });
  }

  function editBook(id) {
    const b = sync.find(id);
    if (!b) return;
    const on = sync.account(), own = sync.mine(b), shared = on && sync.shared(b), people = on && b.people || [], mine = (people.find(p => p[0] === me()) || [])[1] || '', now = A.book();
    const row = ([who, name], i) => `<li><span><b>${esc(name || (who === me() ? tr`You` : tr`Someone`))}</b> <span class="soft">${[who === me() && name ? tr`you` : '', i ? '' : tr`made this book`].filter(Boolean).join(', ')}</span></span>${own && who !== me() ? `<button type="button" class="link" data-kick="${esc(who)}">${tr`Remove`}</button>` : ''}</li>`;
    sheet({
      title: tr`Edit book`, submit: tr`Save`, extra: `${id ? `<button type="button" class="plain" data-drop>${own ? tr`Delete` : tr`Leave`}</button>` : ''}${id !== now.id ? `<button type="button" class="plain" data-open>${tr`Open`}</button>` : ''}`,
      body: (own ? field(tr`Name`, box('name', `value="${esc(b.name)}" maxlength="40"`)) : `<p>${esc(b.name)}</p>`) + (shared ? field(tr`Your name here`, box('self', `value="${esc(mine)}" maxlength="30"`)) : '')
        + (!id ? `<p class="soft">${tr`Only you can see this book. To share with your family, make a new one.`}</p>` : `<h3>${tr`People`}</h3>${shared ? `<ul class="people">${people.map(row).join('')}</ul>` : `<p class="soft">${tr`Only you, for now.`}</p>`}${own && (on || can()) ? `<button type="button" class="more" data-invite>${tr`Invite someone`}</button>` : ''}`),
      onReady(f, d) {
        f.onclick = e => {
          const t = e.target.closest('button');
          if (!t) return;
          if ('open' in t.dataset) { d.close(); A.openBook(id); }
          if ('invite' in t.dataset) invite(id);
          if ('drop' in t.dataset) dropBook(b);
          if (t.dataset.kick) { t.disabled = true; sync.kick(id, t.dataset.kick).then(() => { if (f.isConnected && d.open) editBook(id); }, err => { t.disabled = false; toast(why(err)); }); }
        };
      },
      onSubmit(v, f) {
        const name = own ? v.name.trim() : b.name, self = shared ? v.self.trim() : undefined;
        if (!name) return complain(f, 'name', tr`Give it a name, like Family.`);
        if (sync.books().some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return complain(f, 'name', tr`You already have a book with this name.`);
        if (name === b.name && (self === undefined || self === mine)) return;
        if (self) setPref({ me: self });
        return wait(own ? 'name' : 'self', () => sync.rename(id, name, self))(v, f);
      },
    });
  }

  function dropBook(b) {
    const own = sync.mine(b), all = count(sync.store(b.id).ownTxs().length, 'transaction');
    const text = !own ? tr`The book disappears from your devices. What you added stays there for the others.` : !sync.account() ? tr`This deletes ${all} and all wallets in this book. It can’t be undone.`
      : sync.shared(b) ? tr`This deletes ${all} and all wallets in this book, for everyone in it. It can’t be undone.` : tr`This deletes ${all} and all wallets in this book, on all your devices. It can’t be undone.`;
    sheet({
      title: own ? tr`Delete ${b.name}` : tr`Leave ${b.name}`, submit: own ? tr`Delete book` : tr`Leave book`, danger: true, body: `<p>${text}</p>`,
      onSubmit: wait('', async () => { await sync.remove(b.id); if ((prefs.book || '') === b.id) A.openBook(''); else A.refresh(); toast(own ? tr`${b.name} deleted` : tr`You left ${b.name}`); }),
    });
  }
  A.dropBook = dropBook;

  Object.assign(A.do, {
    signIn: () => signIn(), choose: () => choose(), server: () => connect(), newBook: () => newBook(), editBook: el => editBook(el.dataset.id || ''),
    account() {
      const on = sync.account();
      if (!on) return signIn();
      if (sync.state === 'expired') return signIn();
      sheet({
        title: tr`Cloud account`,
        body: `<dl class="calc"><div><dt>${tr`Email`}</dt><dd>${esc(on.email)}</dd></div><div><dt>${tr`Status`}</dt><dd id="sync-now">${A.syncText()}</dd></div></dl>${FINE.includes(sync.state) || !WHY()[sync.state] ? `<p class="soft">${tr`Changes are sent a moment after you make them. Other devices see them within about 15 seconds while the app is open.`}</p>` : `<p>${WHY()[sync.state]}</p>`}<ul class="rows acts-list">${[['now', 'refresh-cw', tr`Sync now`], ['pass', 'key-round', tr`Change password`], ['out', 'log-out', tr`Sign out`], ['erase', 'trash-2', tr`Delete account`]].map(([k, ic, name]) => `<li><button type="button" data-k="${k}"><span class="ic">${icon(ic)}</span><span class="what"><b>${name}</b></span></button></li>`).join('')}</ul>`,
        onReady(f) {
          f.onclick = async e => {
            const b = e.target.closest('[data-k]'), k = b && b.dataset.k;
            if (k === 'pass') password();
            if (k === 'out') signOut();
            if (k === 'erase') eraseAccount();
            if (k === 'now') { $('#sync-now', f).textContent = tr`Syncing`; await sync.run(); if (f.isConnected) $('#sync-now', f).textContent = A.syncText(); }
          };
        },
      });
    },
    books() {
      const now = A.book();
      sheet({
        title: tr`Books`, extra: `<button type="button" class="plain" data-do="newBook">${tr`New book`}</button><button type="button" class="plain" data-this>${tr`Edit this one`}</button>`,
        body: `<ul class="coins shelf">${sync.books().map(b => `<li><button type="button" value="${esc(b.id)}"${b.id === now.id ? ' aria-current="true"' : ''}><span class="ic">${icon(face(b))}</span><span class="what"><b>${esc(b.name)}</b>${crowd(b) ? `<span class="sub"><i>${esc(crowd(b))}</i></span>` : ''}</span>${b.id === now.id ? icon('check', 18) : ''}</button></li>`).join('')}</ul>`,
        onReady(f, d) {
          $('.shelf', f).onclick = e => { const b = e.target.closest('button'); if (b) { d.close(); if (b.value !== now.id) A.openBook(b.value); } };
          $('[data-this]', f).onclick = () => editBook(now.id);
        },
      });
    },
  });
})();
