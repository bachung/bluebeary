// Packs the built site (dist/) into ONE self-contained HTML file (dist-single/index.html):
// CSS, JS, fonts and images are all inlined, so it can be opened from disk or dropped anywhere.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const MIME = { '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml' };
const dataUri = (file) => `data:${MIME[extname(file)]};base64,${readFileSync(file).toString('base64')}`;
const resolveAsset = (ref, from) => {
  const clean = ref.replace(/^['"]|['"]$/g, '').split(/[?#]/)[0];
  if (/^(data:|https?:)/.test(clean) || !MIME[extname(clean)]) return null;
  for (const base of [from, dist, join(dist, 'assets')]) {
    const f = join(base, clean.replace(/^\//, ''));
    if (existsSync(f)) return f;
  }
  return null;
};

let html = readFileSync(join(dist, 'index.html'), 'utf8');

html = html.replace(/<link[^>]+rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (tag, href) => {
  const file = join(dist, href);
  const css = readFileSync(file, 'utf8').replace(/url\(([^)]+)\)/g, (m, ref) => {
    const f = resolveAsset(ref, dirname(file));
    return f ? `url(${dataUri(f)})` : m;
  });
  return `<style>${css}</style>`;
});
html = html.replace(/<script[^>]+type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (tag, src) => {
  const js = readFileSync(join(dist, src), 'utf8').replace(/<\/script/g, '<\\/script');
  return `<script type="module">${js}</script>`;
});
html = html.replace(/(src|href)="([^"]+\.(?:jpg|png|svg))"/g, (m, attr, ref) => {
  const f = resolveAsset(ref, dist);
  return f ? `${attr}="${dataUri(f)}"` : m;
});

mkdirSync(join(root, 'dist-single'), { recursive: true });
writeFileSync(join(root, 'dist-single', 'index.html'), html);
console.log(`dist-single/index.html  ${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB`);
