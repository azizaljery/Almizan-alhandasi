// أيقونة التطبيق وشاشة الافتتاح من شعار الميزان نفسه (dist/assets/mizan-logo.svg): المسار والألوان كما هي.
import fs from 'node:fs';
// الاستعمال (من جذر المستودع): node mobile/scripts/make-icons.mjs  — يحتاج Chromium الخاص بـ Playwright (devDependency في الجذر)
const { chromium } = await import('playwright');
const OUT = 'mobile/assets/';
const svg = fs.readFileSync('dist/assets/mizan-logo.svg', 'utf8');
const glyph = svg.match(/<path d="([^"]+)" fill="([^"]+)"/); const D = glyph[1], GOLD = glyph[2];
const DARK = '#2b211b', BRONZE = '#c39a6b', IVORY = '#f6f2ea';
// الحرف في الشعار ضمن مربع 96: مركزه التقريبي (48,47)؛ يُكبَّر داخل اللوحة
const glyphSvg = (size, scale, fill, bg = null, ring = null) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${bg ? `<rect width="${size}" height="${size}" fill="${bg}"/>` : ''}${ring ? ring : ''}<g transform="translate(${size / 2} ${size / 2}) scale(${scale}) translate(-48 -47)"><path d="${D}" fill="${fill}"/></g></svg>`;
const tile = (size, k) => { const s = size * k, x = (size - s) / 2, r = s * 22 / 90; return `<rect x="${x}" y="${x}" width="${s}" height="${s}" rx="${r}" fill="${DARK}" stroke="${BRONZE}" stroke-width="${s * 2.4 / 90}"/>`; };
const jobs = [
  ['icon-only.png', 1024, glyphSvg(1024, 11.4, GOLD, DARK, `<rect x="40" y="40" width="944" height="944" rx="230" fill="none" stroke="${BRONZE}" stroke-width="22" opacity=".55"/>`)],
  ['icon-foreground.png', 1024, glyphSvg(1024, 7.6, GOLD)],
  ['icon-background.png', 1024, `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${DARK}"/></svg>`],
  ['splash.png', 2732, glyphSvg(2732, 9.2, GOLD, IVORY, tile(2732, .2))],
  ['splash-dark.png', 2732, glyphSvg(2732, 9.2, GOLD, DARK, tile(2732, .2))],
];
const b = await chromium.launch({ ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ['--no-sandbox'] });
for (const [name, size, s] of jobs) {
  const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await p.setContent(`<html><body style="margin:0;background:transparent">${s}</body></html>`);
  await p.locator('svg').screenshot({ path: OUT + name, omitBackground: name === 'icon-foreground.png' });
  await p.close();
}
await b.close();
console.log(fs.readdirSync(OUT).map(f => f + ' ' + fs.statSync(OUT + f).size).join('\n'));
