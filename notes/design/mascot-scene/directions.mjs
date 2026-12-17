#!/usr/bin/env node
/*
 * The three directions of PON-782 — a scene around the robot's head instead
 * of a head alone in a grey card — written as three SVGs and one sheet:
 *
 *   node notes/design/mascot-scene/directions.mjs
 *
 * The head is not drawn here: it is `standalone()` from docs/mascot/ponos-robot.js,
 * nested as it is, so a direction can only place it, never redraw it. Its
 * stylesheet is scoped to `svg.head` first — left as it is, its `svg { width:
 * 100% }` would size the scene too. Everything around it is drawn in the
 * tokens of docs/tokens.css (the stone, the orange, the success green), light
 * by default and dark under prefers-color-scheme, and every movement stops
 * under prefers-reduced-motion, the head's included.
 *
 * These are sketches for a choice, not the deliverable: the chosen one moves
 * to scripts/mascot.mjs, which writes og.png and the rest.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const source = readFileSync(join(root, 'docs', 'mascot', 'ponos-robot.js'));
const { standalone } = await import(`data:text/javascript;base64,${source.toString('base64')}`);

/* The head, as a nested <svg> placed at (x, y) and `size` wide. */
function head(state, x, y, size) {
  const svg = standalone({ state, theme: 'light', title: 'Ponos' })
    .replace(/(^|[\s,}(>])svg(?=[\s.[:{,])/g, '$1svg.head')
    .replace('<svg xmlns="http://www.w3.org/2000/svg"', `<svg class="head" x="${x}" y="${y}" width="${size}" height="${size}" style="width:${size}px;height:${size}px"`)
    .replace(/<title>.*?<\/title>/, '');
  return svg.trim();
}

const STYLE = `
  .scene { --ground: #fafaf9; --card: #ffffff; --line: #e7e5e4; --ink: #1c1917; --muted: #57534e;
           --bar: #e7e5e4; --orange: #e8611a; --orange-ink: #bf4a02; --wash: #fff6ee; --ok: #4a7049; --ok-ink: #ffffff; }
  @media (prefers-color-scheme: dark) {
    .scene:not(.light) { --ground: #0c0a09; --card: #1c1917; --line: #44403c; --ink: #fafaf9; --muted: #a8a29e;
                         --bar: #292524; --orange: #e8611a; --orange-ink: #f2803f; --wash: #2b1c12; --ok: #7fa876; --ok-ink: #141414; }
  }
  .scene.dark { --ground: #0c0a09; --card: #1c1917; --line: #44403c; --ink: #fafaf9; --muted: #a8a29e;
                --bar: #292524; --orange: #e8611a; --orange-ink: #f2803f; --wash: #2b1c12; --ok: #7fa876; --ok-ink: #141414; }
  .ground { fill: var(--ground); }
  .card { fill: var(--card); stroke: var(--line); stroke-width: 1.5; }
  .bar { fill: var(--bar); }
  .wash { fill: var(--wash); }
  .orange { fill: var(--orange); }
  .ok { fill: var(--ok); }
  .tick { fill: none; stroke: var(--ok-ink); stroke-width: 3.2; stroke-linecap: round; stroke-linejoin: round; }
  .rule { stroke: var(--line); stroke-width: 1.5; }
  .trail { fill: none; stroke: var(--orange); stroke-width: 2; stroke-dasharray: 2 9; stroke-linecap: round; opacity: .7; }
  text { font-family: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; fill: var(--muted); }
  .label { font-size: 22px; font-weight: 600; letter-spacing: .01em; }
  .mono { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 20px; }
  .strong { fill: var(--ink); font-weight: 600; }
  .add { fill: var(--ok); } .del { fill: var(--orange-ink); }
  @media (prefers-reduced-motion: reduce) { .scene, .scene * { animation: none !important; transition: none !important; } }
`;

const frame = (name, title, body, keyframes) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" class="scene" role="img" aria-labelledby="t-${name}">
<title id="t-${name}">${title}</title>
<style>${STYLE}${keyframes}</style>
<rect class="ground" width="1200" height="630"/>
${body}
</svg>
`;

/* A ticket card: a coloured dot, two grey lines for its title, maybe a check. */
const ticket = (x, y, w, { dot = 'bar', done = false, cls = '' } = {}) => `<g class="${cls}" transform="translate(${x} ${y})">
  <rect class="card" width="${w}" height="64" rx="12"/>
  <circle class="${dot}" cx="22" cy="24" r="6"/>
  <rect class="bar" x="38" y="18" width="${w * 0.55}" height="12" rx="6"/>
  <rect class="bar" x="38" y="38" width="${w * 0.32}" height="10" rx="5"/>
  ${done ? `<g transform="translate(${w - 40} 18)"><circle class="ok" cx="14" cy="14" r="14"/><path class="tick" d="M7.5 14.5l4.5 4.5 9-9.5"/></g>` : ''}
</g>`;

/* A — the board: the head above three columns, a card crossing to Done. */
function board() {
  const col = (x, name) => `<text class="label" x="${x}" y="300">${name}</text><line class="rule" x1="${x}" y1="314" x2="${x + 300}" y2="314"/>`;
  const body = `
${head('working', 510, 40, 180)}
<path class="trail" d="M600 228 C 600 262, 600 262, 600 290"/>
${col(150, 'Ready')}${col(450, 'In progress')}${col(750, 'Done')}
${ticket(150, 334, 300 - 24)}
${ticket(150, 412, 300 - 24)}
${ticket(150, 490, 300 - 24)}
${ticket(450, 412, 300 - 24, { dot: 'orange' })}
<g class="mover">${ticket(450, 334, 300 - 24, { dot: 'orange' })}</g>
${ticket(750, 334, 300 - 24, { done: true })}
${ticket(750, 412, 300 - 24, { done: true })}
<g class="landed">${ticket(750, 490, 300 - 24, { done: true })}</g>`;
  const keyframes = `
  .mover { animation: cross 7s cubic-bezier(.2,0,0,1) infinite; }
  .landed { opacity: 0; animation: land 7s steps(1) infinite; }
  @keyframes cross { 0%, 45% { transform: translateX(0); opacity: 1 } 62% { transform: translate(300px, 156px); opacity: 1 } 63%, 92% { opacity: 0; transform: translate(300px, 156px) } 100% { opacity: 1; transform: translateX(0) } }
  @keyframes land { 0%, 62% { opacity: 0 } 63%, 92% { opacity: 1 } 93%, 100% { opacity: 0 } }
  `;
  return frame('a', 'Ponos above a board of tickets: Ready, In progress, Done — a card crosses to Done and gets its check', body, keyframes);
}

/* B — the pull request: a ticket goes in, a pull request comes out. */
function pullRequest() {
  const pr = `<g class="pr" transform="translate(690 150)">
  <rect class="card" width="400" height="330" rx="18"/>
  <g transform="translate(28 30)"><circle class="ok" cx="14" cy="14" r="14"/>
    <path fill="none" stroke="var(--ok-ink)" stroke-width="2.4" stroke-linecap="round" d="M9 8v12M19 8v6M19 14c0 4-4 4-6 4"/><circle fill="var(--ok-ink)" cx="9" cy="8" r="2.4"/><circle fill="var(--ok-ink)" cx="19" cy="8" r="2.4"/><circle fill="var(--ok-ink)" cx="9" cy="20" r="2.4"/></g>
  <text class="mono strong" x="72" y="50">#788</text>
  <rect class="bar" x="134" y="38" width="226" height="14" rx="7"/>
  <line class="rule" x1="0" y1="86" x2="400" y2="86"/>
  <text class="mono add" x="28" y="122">+</text><rect class="bar" x="52" y="111" width="230" height="12" rx="6"/>
  <text class="mono add" x="28" y="150">+</text><rect class="bar" x="52" y="139" width="300" height="12" rx="6"/>
  <text class="mono del" x="28" y="178">−</text><rect class="bar" x="52" y="167" width="180" height="12" rx="6"/>
  <text class="mono add" x="28" y="206">+</text><rect class="bar" x="52" y="195" width="260" height="12" rx="6"/>
  <line class="rule" x1="0" y1="236" x2="400" y2="236"/>
  ${[0, 1, 2].map((n) => `<g class="check c${n}" transform="translate(${28 + n * 120} 260)"><circle class="ok" cx="14" cy="14" r="14"/><path class="tick" d="M7.5 14.5l4.5 4.5 9-9.5"/><rect class="bar" x="36" y="9" width="58" height="10" rx="5"/></g>`).join('')}
</g>`;
  const body = `
${ticket(110, 280, 250, { dot: 'orange', cls: 'in' })}
<path class="trail" d="M370 312 C 410 312, 420 312, 450 312"/>
<rect class="wash" x="440" y="185" width="240" height="260" rx="120"/>
${head('success', 460, 215, 200)}
<path class="trail" d="M670 312 C 680 312, 682 312, 690 312"/>
${pr}`;
  const keyframes = `
  .pr { animation: rise 8s cubic-bezier(.2,0,0,1) infinite; }
  .check { opacity: 1; animation: tick 8s steps(1) infinite; }
  .c1 { animation-name: tick1 } .c2 { animation-name: tick2 }
  @keyframes rise { 0% { transform: translate(690px, 162px); opacity: 0 } 10%, 100% { transform: translate(690px, 150px); opacity: 1 } }
  @keyframes tick { 0%, 20% { opacity: .25 } 21%, 100% { opacity: 1 } }
  @keyframes tick1 { 0%, 32% { opacity: .25 } 33%, 100% { opacity: 1 } }
  @keyframes tick2 { 0%, 44% { opacity: .25 } 45%, 100% { opacity: 1 } }`;
  return frame('b', 'Ponos between a ticket and the pull request it hands back: the diff, and three checks turning green', body, keyframes);
}

/* C — the pile: the head sits on the tickets it finished; one more drops in. */
function pile() {
  const tilt = [-2.5, 1.5, -1, 2, -1.5, 0.5, -0.5];
  const rows = tilt.map((deg, n) => `<g transform="rotate(${deg} 600 ${540 - n * 34})">${ticket(420, 508 - n * 34, 360, { done: true })}</g>`).join('\n');
  const body = `
${rows}
<g class="drop">${ticket(420, 270, 360, { done: true })}</g>
${head('success', 510, 92, 180)}
<g transform="translate(150 360)"><text class="label" x="0" y="0">Ready</text><text class="mono strong" x="0" y="64" style="font-size:56px">0</text></g>
<g transform="translate(900 360)"><text class="label" x="0" y="0">Done</text><text class="mono strong" x="0" y="64" style="font-size:56px">728</text></g>`;
  const keyframes = `
  .drop { animation: drop 6s cubic-bezier(.2,0,0,1) infinite; }
  @keyframes drop { 0%, 30% { transform: translateY(-40px); opacity: 0 } 45%, 100% { transform: translateY(0); opacity: 1 } }`;
  return frame('c', 'Ponos sitting on a pile of finished tickets, each with its check; one more lands under it', body, keyframes);
}

const scenes = { 'a-board': board(), 'b-pull-request': pullRequest(), 'c-pile': pile() };
for (const [name, svg] of Object.entries(scenes)) writeFileSync(join(here, `${name}.svg`), svg);

/* The sheet the pull request shows: each direction in light and in dark, as
   the reduced-motion pose (the one a still image can only show). */
const cell = (svg, theme) => svg.replace('class="scene"', `class="scene ${theme}"`);
const captions = { 'a-board': 'A — Le tableau', 'b-pull-request': 'B — La pull request', 'c-pile': 'C — La pile' };
const sheet = `<!doctype html><meta charset="utf-8"><style>
  html, body { margin: 0; width: 1240px; background: #e7e5e4; font: 600 22px ui-sans-serif, system-ui, sans-serif; color: #1c1917; }
  section { padding: 24px 20px 8px; } h2 { margin: 0 0 12px; font-size: 22px; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; } svg { display: block; width: 100%; height: auto; border-radius: 10px; }
  @media all { .scene, .scene * { animation: none !important; } }
</style>${Object.entries(scenes).map(([name, svg]) => `<section><h2>${captions[name]}</h2><div class="pair">${cell(svg, 'light')}${cell(svg, 'dark')}</div></section>`).join('')}`;

const scratch = mkdtempSync(join(tmpdir(), 'scene-'));
try {
  const page = join(scratch, 'sheet.html');
  writeFileSync(page, sheet);
  execFileSync(process.env.CHROME || 'google-chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--window-size=1240,1250', '--virtual-time-budget=2000', `--screenshot=${join(here, 'directions.png')}`, pathToFileURL(page).href], { stdio: 'ignore' });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
