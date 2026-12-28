// Kurs terbaru dari internet, tanpa akun dan tanpa kunci. Yang dikirim hanya permintaan daftar kurs, tidak ada data pengguna.
// Baru dipakai kalau memang ada mata uang asing: dompet valas, langganan dalam dolar, atau belanja di luar negeri.
(function () {
  'use strict';
  const MT = self.MT, C = MT.core, { tr } = C, { storage } = MT.ui, KEY = 'money-tracker-rates';

  // Dicoba dari atas. Yang pertama berubah tiap menit, yang kedua tiap beberapa menit, yang terakhir sekali sehari.
  const SOURCES = [
    ['fxratesapi.com', 'https://api.fxratesapi.com/latest?base=USD', j => [j.rates, j.timestamp * 1000]],
    ['coingecko.com', 'https://api.coingecko.com/api/v3/exchange_rates', j => { const { usd } = j.rates, out = {}; for (const k in j.rates) out[k.toUpperCase()] = j.rates[k].value / usd.value; return [out, Date.now()]; }],
    ['exchangerate-api.com', 'https://open.er-api.com/v6/latest/USD', j => [j.rates, j.time_last_update_unix * 1000]],
  ];
  let got = 0, busy = null, timer = 0;

  async function ask([from, url, read]) {
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 8000);
    try {
      const r = await fetch(url, { signal: stop.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) return false;
      const [table, at] = read(await r.json());
      if (!C.feed(table, at || Date.now(), from)) return false;
      try { storage.setItem(KEY, JSON.stringify({ table, at: at || Date.now(), from })); } catch (e) { /* tanpa simpanan pun tetap jalan */ }
      return true;
    } catch (e) { return false; } finally { clearTimeout(late); }
  }

  // Memperbarui kalau yang ada sudah lebih tua dari `age` milidetik. Hasilnya true kalau kursnya baru saja berubah.
  function fresh(age = 0) {
    if (!MT.rates.can || Date.now() - got < age) return Promise.resolve(false);
    return busy = busy || (async () => {
      let ok = false;
      for (const s of SOURCES) if ((ok = await ask(s))) break;
      if (ok) got = Date.now();
      busy = null;
      if (ok) dispatchEvent(new Event('rateschange'));
      return ok;
    })();
  }

  // Selama aplikasinya terlihat, diperbarui tiap lima menit.
  function follow(want) {
    clearInterval(timer);
    if (!want || !MT.rates.can) return;
    fresh(5 * 60e3);
    timer = setInterval(() => { if (!document.hidden) fresh(5 * 60e3); }, 60e3);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && timer) fresh(60e3); });

  try { const s = JSON.parse(storage.getItem(KEY)); if (s) C.feed(s.table, s.at, s.from); } catch (e) { /* belum pernah tersambung */ }

  // Dari mana kurs yang sedang dipakai, untuk ditulis di sebelah hasilnya.
  function about() {
    const now = C.fed();
    if (!now) return tr`rough rate from ${C.spanLabel(C.RATE_DATE, C.RATE_DATE)}`;
    const d = new Date(now.at), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, clock = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return day === C.today() ? tr('rate from {0}|clock', tr.lang === 'id' ? clock.replace(':', '.') : clock) : tr`rate from ${C.shortDate(day)}`;
  }

  // Halaman yang dibuka di claude.ai tidak boleh menghubungi alamat lain, jadi di sana dipakai kurs bawaan.
  MT.rates = { can: !MT.inClaude, fresh, follow, about, SOURCES };
})();
