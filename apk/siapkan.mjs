// Menyalin aplikasi webnya ke apk/www, lalu menambahkan bagian yang khusus HP. Dijalankan oleh bangun.sh.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const here = new URL('./', import.meta.url), root = new URL('../', here), www = new URL('www/', here);
const EXTRA = ['capacitor.js', 'js/struk.js', 'js/ingat.js', 'js/hp.js']; // harus sudah ada sebelum app.js berjalan

await rm(www, { recursive: true, force: true });
await mkdir(www);
for (const f of ['gaya.css', 'fonts', 'js', 'ikon/ikon.svg']) await cp(new URL(f, root), new URL(f, www), { recursive: true });
await cp(new URL('node_modules/@capacitor/core/dist/capacitor.js', here), new URL('capacitor.js', www));

const last = '<script src="js/app.js"></script>', html = await readFile(new URL('index.html', root), 'utf8');
if (!html.includes(last)) throw new Error('index.html tidak lagi memuat js/app.js');
await writeFile(new URL('index.html', www), html
  .replace(/^<link rel="(manifest|apple-touch-icon)".*\n/gm, '') // hanya untuk versi browser
  .replace(last, [...EXTRA.map(f => `<script src="${f}"></script>`), last].join('\n')));
