#!/usr/bin/env node
/*
 * Writes every file of the mascot and of the logo from their two sources,
 * mascot/ponos-robot.js (the robot) and mascot/ponos-logo.js (the icon):
 *
 *   mascot/robot.svg          the robot, the appliance alone, its variables kept
 *   mascot/logo.svg           the logo, flat (the simple head at 32 px and under)
 *   mascot/favicon.svg        the simple head, the tab's
 *   mascot/icon.svg           the app's icon: the appliance in matter
 *   mascot/scene.svg          the scene: a ticket goes in, the head hands back a pull
 *   mascot/scene-dark.svg     request — the site's and the README's, light and dark
 *   mascot/og.png             the Open Graph card, 1200 × 630, in English
 *   mascot/og-fr.png          the same, in French
 *   mascot/social-preview.png the repository's, 1280 × 640 (GitHub, Settings ›
 *                             Social preview — uploaded by hand, there is no API)
 *   mascot/states.png         every state, light and dark, and the sizes
 *   frontend/public/pwa/*     the app icons: the appliance in matter, cut out or on stone
 *   mascot/favicon.ico        the logo at 16 and 32 (the simple head) and 48 px, for whoever asks /favicon.ico
 *   src/ponos/icons/*         the desktop's icons: the app's icon cut out, for the dock
 *                             and the notifications
 *   desktop/tauri/src-tauri/icons/*  the desktop app's: its icon, the PWA's, and
 *                             in tray/ the simple head in the face of each state, for the
 *                             system tray
 *   docker/dokploy/ponos.svg  the logo, for the Dokploy template
 *
 * The site serves them from docs/, as copies: site.toml names them, and
 * scripts/build_blog.py, run at the end, puts them there.
 *
 *   node scripts/mascot.mjs
 *
 * Node, not Python like release.py: the drawing is a JavaScript module, and
 * importing it is the only way to be sure the files say what the page shows.
 * The PNGs are screenshots from headless Chrome ($CHROME, or google-chrome on
 * the PATH) — the only rasteriser that reads the SVG exactly as a browser
 * does. The robot on the page stays vector; the PNGs are only for the places
 * that will not take an SVG (social cards, a pull request).
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'mascot');
const load = (name) => import(`data:text/javascript;base64,${readFileSync(join(out, name)).toString('base64')}`);
const { STATES, standalone } = await load('ponos-robot.js');
const { logo, icon: appIcon } = await load('ponos-logo.js');

writeFileSync(join(out, 'robot.svg'), standalone({ title: 'Ponos' }));
writeFileSync(join(out, 'logo.svg'), logo());
writeFileSync(join(out, 'favicon.svg'), logo({ small: true }));
writeFileSync(join(out, 'icon.svg'), appIcon());
writeFileSync(join(root, 'docker', 'dokploy', 'ponos.svg'), logo());

/* The scene (PON-782): a ticket goes in on the left, the head — happy, the
   `success` face — sits in the middle, and the pull request it hands back
   comes out on the right, its diff and three checks turning green one after
   the other. The head is `standalone()` nested as it is: the scene places it,
   it never redraws it. Its stylesheet is scoped to `svg.head` first, or its
   `svg { width: 100% }` would size the whole scene.

   No words but a pull request number, so one drawing serves every language;
   no ground, so it sits on the page, the README or a card as it is. One file
   per theme rather than prefers-color-scheme inside: the site follows its own
   toggle, not the system's. It moves for eight seconds and starts again; under
   prefers-reduced-motion nothing moves and it holds the last pose — the one
   the PNGs show. The colours are those of docs/tokens.css, which an SVG used
   as an image cannot read, hence written here. */
const SCENE_COLOURS = {
  light: { card: '#ffffff', line: '#dde2ee', ink: '#0b1020', bar: '#dde2ee', orange: '#e8611a', 'orange-ink': '#c2410c', wash: '#fff1e8', ok: '#2f7a5b', 'ok-ink': '#ffffff' },
  dark: { card: '#0b1020', line: '#252e4b', ink: '#e8ecf8', bar: '#252e4b', orange: '#e8611a', 'orange-ink': '#f2803f', wash: '#1a1626', ok: '#5fc79c', 'ok-ink': '#05070d' },
};
const SCENE_STYLE = `
  .card { fill: var(--card); stroke: var(--line); stroke-width: 1.5; }
  .bar { fill: var(--bar); } .wash { fill: var(--wash); } .orange { fill: var(--orange); } .ok { fill: var(--ok); }
  .pending { fill: none; stroke: var(--orange); stroke-width: 2.5; stroke-dasharray: 5 4.2; }
  .tick { fill: none; stroke: var(--ok-ink); stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
  .rule { stroke: var(--line); stroke-width: 1.5; }
  .trail { fill: none; stroke: var(--orange); stroke-width: 2.5; stroke-dasharray: 2 10; stroke-linecap: round; }
  text { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 20px; fill: var(--ink); }
  .number { font-weight: 700; } .add { fill: var(--ok); } .del { fill: var(--orange-ink); }
  .in { animation: in 8s cubic-bezier(.2, 0, 0, 1) infinite; }
  .out { animation: out 8s cubic-bezier(.2, 0, 0, 1) infinite; }
  .trail { animation: flow 1.2s linear infinite; }
  .done { animation: done 8s steps(1) infinite; }
  .c1 .done { animation-name: done1; } .c2 .done { animation-name: done2; }
  @keyframes in { 0% { opacity: 0; transform: translateX(-24px) } 8%, 90% { opacity: 1; transform: none } 100% { opacity: 0 } }
  @keyframes out { 0%, 14% { opacity: 0; transform: translateX(-24px) } 24%, 90% { opacity: 1; transform: none } 100% { opacity: 0 } }
  @keyframes flow { to { stroke-dashoffset: -12 } }
  @keyframes done { 0%, 32% { opacity: 0 } 33%, 100% { opacity: 1 } }
  @keyframes done1 { 0%, 42% { opacity: 0 } 43%, 100% { opacity: 1 } }
  @keyframes done2 { 0%, 52% { opacity: 0 } 53%, 100% { opacity: 1 } }
  @media (prefers-reduced-motion: reduce) { svg, svg * { animation: none !important; } }`;

function scene(theme, { title = 'Ponos takes a ticket and hands back a pull request: its diff, and three checks turning green' } = {}) {
  const head = standalone({ state: 'success', theme, title: 'Ponos' })
    .replace(/(^|[\s,}(>])svg(?=[\s.[:{,])/g, '$1svg.head')
    .replace('<svg xmlns="http://www.w3.org/2000/svg"', '<svg class="head" x="460" y="215" width="200" height="200"')
    .replace(/<title>.*?<\/title>\n?/, '')
    .trim();
  const colours = Object.entries(SCENE_COLOURS[theme]).map(([k, v]) => `--${k}: ${v};`).join(' ');
  const check = (n) => `<g class="c${n}" transform="translate(${28 + n * 120} 278)">
    <circle class="pending" cx="14" cy="14" r="12"/>
    <g class="done"><circle class="ok" cx="14" cy="14" r="14"/><path class="tick" d="M7.5 14.5l4.5 4.5 9-9.5"/></g>
    <rect class="bar" x="36" y="9" width="58" height="10" rx="5"/></g>`;
  const diff = [['add', 230], ['add', 300], ['del', 180], ['add', 260]].map(([kind, w], n) =>
    `<text class="${kind}" x="28" y="${132 + n * 28}">${kind === 'add' ? '+' : '−'}</text><rect class="bar" x="52" y="${121 + n * 28}" width="${w}" height="12" rx="6"/>`).join('\n    ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="70 115 1060 400" width="1060" height="400" role="img" aria-labelledby="scene-title">
<title id="scene-title">${title}</title>
<style>
  svg:not(.head) { ${colours} }${SCENE_STYLE}
</style>
<g class="in"><g transform="translate(100 250)">
  <rect class="card" width="270" height="130" rx="16"/>
  <circle class="orange" cx="28" cy="30" r="7"/>
  <rect class="bar" x="46" y="23" width="170" height="14" rx="7"/>
  <rect class="bar" x="28" y="58" width="214" height="10" rx="5"/>
  <rect class="bar" x="28" y="78" width="160" height="10" rx="5"/>
  <rect class="wash" x="28" y="100" width="70" height="16" rx="8"/>
</g></g>
<path class="trail" d="M382 315H448"/>
<circle class="wash" cx="560" cy="315" r="128"/>
${head}
<path class="trail" d="M672 315H698"/>
<g class="out"><g transform="translate(700 145)">
  <rect class="card" width="400" height="340" rx="18"/>
  <g transform="translate(28 30)"><circle class="ok" cx="14" cy="14" r="14"/>
    <path fill="none" stroke="var(--ok-ink)" stroke-width="2.4" stroke-linecap="round" d="M9 8v12M19 8v6M19 14c0 4-4 4-6 4"/><circle fill="var(--ok-ink)" cx="9" cy="8" r="2.4"/><circle fill="var(--ok-ink)" cx="19" cy="8" r="2.4"/><circle fill="var(--ok-ink)" cx="9" cy="20" r="2.4"/></g>
  <text class="number" x="72" y="51">#788</text>
  <rect class="bar" x="140" y="38" width="220" height="14" rx="7"/>
  <line class="rule" x1="0" y1="90" x2="400" y2="90"/>
  ${diff}
  <line class="rule" x1="0" y1="252" x2="400" y2="252"/>
  ${[0, 1, 2].map(check).join('\n  ')}
</g></g>
</svg>
`;
}

for (const theme of ['light', 'dark']) {
  writeFileSync(join(out, theme === 'light' ? 'scene.svg' : 'scene-dark.svg'), scene(theme));
}

/* The cards are drawn in the product's own tokens — the two files the console
   reads, less their imports of npm packages — rather than in colours written here a third time. */
const css = (name) => readFileSync(join(root, 'frontend', 'src', name), 'utf8').replace(/^@import "[^.].*$/gm, '');
const tokens = `<style>${css('theme.css')}\n${css('tokens.css')}</style>`;
// The heading's face is the theme's (Space Grotesk), from the copy the site loads.
const fonts = `<link href="https://cdn.jsdelivr.net/npm/@fontsource-variable/space-grotesk@5/index.css" rel="stylesheet"><link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;600;700&family=JetBrains+Mono&display=swap" rel="stylesheet">${tokens}`;

/* The share cards: the promise above the scene, the name and the address
   below — dark, as the console opens. One per language the site shares in,
   and the repository's own at the size GitHub asks for. The scene is inlined
   and held still: a screenshot can only show its last pose. */
const card = (width, height, { promise, done, says }) => `<!doctype html><html class="dark"><meta charset="utf-8">${fonts}
<style>
  html, body { margin: 0; width: ${width}px; height: ${height}px; overflow: hidden; }
  .dark body { box-sizing: border-box; padding: 50px 72px 42px; display: flex; flex-direction: column; gap: 14px;
         background: radial-gradient(560px 300px at 50% 60%, color-mix(in srgb, var(--primary) 11%, transparent), transparent 72%),
           linear-gradient(118deg, transparent 30%, color-mix(in srgb, var(--info) 12%, transparent) 52%, transparent 72%), var(--background);
         color: var(--foreground); font-family: var(--typeface-body); }
  h1 { font: var(--heading-weight) 58px/1.05 var(--typeface-heading); letter-spacing: var(--heading-tracking); margin: 0; text-align: center; }
  h1 span { color: var(--primary); }
  .art { flex: 1; min-height: 0; } .art > svg { display: block; width: 100%; height: 100%; }
  .art *, .art { animation: none !important; }
  footer { display: flex; align-items: baseline; gap: 18px; font-size: 24px; color: var(--muted-foreground); }
  footer b { font: var(--heading-weight) 34px var(--typeface-heading); letter-spacing: var(--heading-tracking); color: var(--foreground); }
  footer code { margin-left: auto; font: 22px var(--typeface-mono); color: var(--primary); }
</style>
<h1>${promise} <span>${done}</span></h1>
<div class="art">${scene('dark')}</div>
<footer><b>Ponos</b><span>${says}</span><code>the-ponos.app</code></footer>`;
const english = { promise: 'Write the ticket.', done: 'It comes back done.', says: 'Claude Code on your tickets, on your machine' };
const french = { promise: 'Écris le ticket.', done: 'Il revient fait.', says: 'Claude Code sur tes tickets, sur ta machine' };

const cells = (theme) => Object.entries(STATES).map(([name, s]) => `
  <figure><div class="bot">${standalone({ state: name, theme })}</div><figcaption><b>${name}</b>${s.means}</figcaption></figure>`).join('');
const sizes = [18, 24, 32, 48, 96, 160].map((px) => `<div class="box" style="width:${px}px">${standalone({ theme: 'dark' })}</div>`).join('');
const faces = Object.keys(STATES).map((name) => `<div class="box" style="width:20px">${standalone({ state: name, theme: 'dark' })}</div>`).join('');

const sheet = `<!doctype html><meta charset="utf-8">${fonts}
<style>
  html, body { margin: 0; width: 1200px; }
  body { font-family: var(--typeface-body); }
  .row { display: grid; grid-template-columns: repeat(${Object.keys(STATES).length}, 1fr); gap: 12px; padding: 28px 28px 20px; }
  .light, .dark { background: var(--background); color: var(--foreground); }
  figure { margin: 0; text-align: center; }
  .bot { width: min(150px, 100%); margin: 0 auto; }
  figcaption { font-size: 13px; opacity: .75; margin-top: 8px; }
  figcaption b { display: block; font: 600 15px var(--typeface-mono); opacity: 1; margin-bottom: 2px; }
  .sizes { display: flex; align-items: flex-end; gap: 28px; padding: 16px 28px 32px; }
  .sizes span { font: 12px/1.5 var(--typeface-mono); opacity: .6; align-self: center; max-width: 150px; }
  .sizes .faces { display: flex; gap: 14px; margin-left: auto; align-self: center; }
  .box { container-type: inline-size; flex: none; }
</style>
<div class="row light">${cells('light')}</div>
<div class="dark"><div class="row">${cells('dark')}</div>
<div class="sizes">${sizes}<span>Ponos at 18 · 24 · 32 · 48 · 96 · 160 px, one SVG</span><div class="faces">${faces}</div><span>every state at 20 px</span></div></div>`;

const chrome = process.env.CHROME || 'google-chrome';
const scratch = mkdtempSync(join(tmpdir(), 'mascot-'));
function shoot(html, target, width, height, { clear = false } = {}) {
  const page = join(scratch, `${basename(target)}.html`);
  writeFileSync(page, html);
  execFileSync(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--window-size=${width},${height}`, '--virtual-time-budget=4000',
    ...(clear ? ['--default-background-color=00000000'] : []),
    `--screenshot=${target}`, pathToFileURL(page).href,
  ], { stdio: 'ignore' });
}

/* An .ico is a directory of PNGs: six bytes of header, sixteen per image,
   then the images as they are — every browser since Vista reads it so. */
function ico(pngs) {
  const header = Buffer.alloc(6 + 16 * pngs.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = header.length;
  pngs.forEach(([px, data], n) => {
    const at = 6 + 16 * n;
    header.writeUInt8(px % 256, at);
    header.writeUInt8(px % 256, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...pngs.map(([, data]) => data)]);
}

/* An app icon is the appliance in matter (`icon()` of ponos-logo.js), which is
   its own square: no tile under it. Each platform rounds an icon its own way.
   The "any" ones (the install dialog, the launcher, the taskbar) are drawn as
   they are, so the appliance is cut out, with the room its shadow takes around
   it; the two that the platform crops or fills stand on a ground of stone, the
   console's darkest, to the edge: the maskable one (a round or squircle mask,
   so the appliance stays inside the safe zone, the circle of 80 % of the side)
   and iOS's (which rounds it itself). The manifest's background_color and
   theme_color say the same stone. */
const pwa = join(root, 'frontend', 'public', 'pwa');
const GROUND = '#1c1917';
/* `ground`: whether the stone goes to every edge; `fill`: the appliance's
   share of the side; `flat`: the logo instead, for a tab. At 64 px and under
   the icon is its simple one, like the logo under SMALL. */
const icon = (px, fill, { ground = false, flat = false } = {}) => `<!doctype html><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${px}px; height: ${px}px; overflow: hidden; display: grid; place-items: center;
               background: ${ground ? GROUND : 'transparent'}; }
  svg { display: block; width: ${fill}%; height: auto; }
</style>${flat ? logo({ small: px <= 32 }) : appIcon({ small: px * fill <= 6400 })}`;

/* A desktop icon has no ground: the appliance, on a transparent square that a
   dock or a notification draws on its own colour. The tab's icon is the flat
   logo, the simple head at 16 and 32 px. */
const desktop = join(root, 'src', 'ponos', 'icons');
/* The desktop app's tray (desktop/tauri): the head alone, cut out, in the
   face of the state the icon says — the app's four, said by four of the
   robot's. At 24 px a panel draws, and 48 for a HiDPI one: the simple head
   both times, as the robot draws itself at 24 px and under, and the dark
   theme, a panel's. Still, the frame a screenshot catches being the pose. */
const tauri = join(root, 'desktop', 'tauri', 'src-tauri', 'icons');
const TRAY = { idle: 'idle', working: 'working', blocked: 'error', stopped: 'sleep' };
const tray = (px, state) => `<!doctype html><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${px}px; height: ${px}px; overflow: hidden; background: transparent; }
  svg { display: block; width: 100%; height: auto; } *, ::before, ::after { animation: none !important; }
</style>${standalone({ state, theme: 'dark', small: true })}`;
try {
  shoot(card(1200, 630, english), join(out, 'og.png'), 1200, 630);
  shoot(card(1200, 630, french), join(out, 'og-fr.png'), 1200, 630);
  shoot(card(1280, 640, english), join(out, 'social-preview.png'), 1280, 640);
  shoot(sheet, join(out, 'states.png'), 1200, 700);
  shoot(icon(512, 100), join(pwa, 'icon-512.png'), 512, 512, { clear: true });
  shoot(icon(192, 100), join(pwa, 'icon-192.png'), 192, 192, { clear: true });
  shoot(icon(180, 78, { ground: true }), join(pwa, 'apple-touch-icon.png'), 180, 180);
  shoot(icon(512, 68, { ground: true }), join(pwa, 'icon-maskable-512.png'), 512, 512);
  for (const px of [48, 64, 128, 256]) {
    shoot(icon(px, 100), join(desktop, `ponos-${px}.png`), px, px, { clear: true });
  }
  const tabs = [16, 32, 48].map((px) => {
    const target = join(scratch, `favicon-${px}.png`);
    shoot(icon(px, 100, { flat: true }), target, px, px, { clear: true });
    return [px, readFileSync(target)];
  });
  writeFileSync(join(out, 'favicon.ico'), ico(tabs));
  shoot(icon(512, 100), join(tauri, 'icon.png'), 512, 512, { clear: true });
  for (const [px, name] of [[32, '32x32'], [128, '128x128'], [256, '128x128@2x']]) {
    shoot(icon(px, 100), join(tauri, `${name}.png`), px, px, { clear: true });
  }
  for (const [name, state] of Object.entries(TRAY)) {
    shoot(tray(24, state), join(tauri, 'tray', `${name}.png`), 24, 24, { clear: true });
    shoot(tray(48, state), join(tauri, 'tray', `${name}@2x.png`), 48, 48, { clear: true });
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
execFileSync('python3', [join(root, 'scripts', 'build_blog.py'), '--offline'], { stdio: 'inherit' });
console.log('mascot: robot.svg, logo.svg, favicon.svg, icon.svg, scene.svg, scene-dark.svg, og.png, og-fr.png, social-preview.png, states.png, favicon.ico; frontend/public/pwa: the app icons; docs: the site\'s copies; src/ponos/icons: the desktop icons; desktop/tauri/src-tauri/icons: the desktop app\'s; docker/dokploy: ponos.svg');
