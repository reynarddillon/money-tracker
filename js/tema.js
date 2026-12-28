// Tema dompet serta mode terang dan gelap. Dimuat di <head> sebelum halaman digambar, jadi layar tidak berkedip.
// Warnanya ada di gaya.css; di sini hanya memasang data-look (tema) dan data-dark (mode) di elemen <html>.
(function () {
  'use strict';
  const MT = self.MT = self.MT || {}, root = document.documentElement, night = matchMedia('(prefers-color-scheme: dark)');
  const LIST = [['leather', 'Leather'], ['saddle', 'Saddle'], ['denim', 'Denim'], ['batik', 'Batik'], ['canvas', 'Canvas'], ['oxblood', 'Oxblood'], ['blush', 'Blush'], ['lilac', 'Lilac']];
  const now = { theme: 'leather', mode: 'auto' };

  // Dibuka di claude.ai, pilihan terang/gelap halaman itu ditulis di data-theme. Selain itu ikut setelan perangkat.
  const system = () => root.dataset.theme ? root.dataset.theme === 'dark' : night.matches;
  const dark = () => now.mode === 'dark' || (now.mode !== 'light' && system());

  function paint() {
    root.dataset.look = now.theme;
    root.toggleAttribute('data-dark', dark());
    root.style.colorScheme = dark() ? 'dark' : 'light';
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim();
    if (bg) for (const m of document.querySelectorAll('meta[name="theme-color"]')) m.content = bg; // bilah status HP ikut warna halaman
  }

  function set(next, smooth) {
    const theme = LIST.some(t => t[0] === next.theme) ? next.theme : now.theme, mode = ['auto', 'light', 'dark'].includes(next.mode) ? next.mode : now.mode;
    if (theme === now.theme && mode === now.mode) return;
    now.theme = theme; now.mode = mode;
    if (smooth && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(paint); else paint();
  }

  const follow = () => { paint(); dispatchEvent(new Event('themechange')); };
  night.addEventListener('change', follow);
  new MutationObserver(follow).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  try { set(JSON.parse(localStorage.getItem('money-tracker-ui')) || {}); } catch (e) { /* pakai bawaan */ }
  paint();
  MT.theme = { LIST, now, set, dark, system };
})();
