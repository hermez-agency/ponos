#!/usr/bin/env node
/*
 * What a card of a crowded board costs to point at and to open.
 *
 *   node scripts/measure-board.mjs [--runs 5] [--throttle 4] [--whole] [--keep]
 *
 * The board of `measure-console.mjs` is mostly Done, which draws thirty cards
 * whatever it holds. This one is the other kind: 1 800 tickets in flight —
 * drafts, ready, blocked, in review — plus a done of 300, which is
 * the board the audit of November 2026 measured. Each column draws its first
 * page; `--whole` opens every one of them to its last card first, the way
 * "Show more" does, for what a board drawn whole costs. The same throwaway
 * set-up (a throwaway `ponos.db`, `ponos service run` as the last `pnpm run
 * build` of this checkout left it, headless Chrome over the DevTools protocol), the same promise: nothing of yours is read or
 * written.
 *
 * The mouse is the protocol's (`Input.dispatchMouseEvent`), not a script's
 * `click()`: a pointer the browser moves is what sets `:hover` and fires
 * `pointerenter`, and what Event Timing reports on.
 *
 * What a line says, each the median of the runs, at 1440 px:
 *   hover         the longest Event Timing entry of moving onto a card — from
 *                 the event to the next frame painted after it
 *   click         the longest entry of pressing and releasing on the first
 *                 card of the draft column (pointerdown, pointerup, click)
 *   window drawn  from the press to the ticket's window in the page
 */

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { writeMany } from '../apps/console/demo/boards.ts';
import { openStage } from '../apps/console/demo/stage.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const runs = Number(argv[argv.indexOf('--runs') + 1]) || 5;
const keep = argv.includes('--keep');
const throttle = argv.includes('--throttle') ? Number(argv[argv.indexOf('--throttle') + 1]) : 1;
const whole = argv.includes('--whole');

// In flight, by column; and Done, of which the board draws thirty.
const SPREAD = { draft: 700, ready: 500, blocked: 400, review: 200 };
const DONE = 300;
const TOTAL = Object.values(SPREAD).reduce((a, b) => a + b, DONE);
const SERVER_PORT = 8790 + Math.floor(Math.random() * 100);
const CHROME_PORT = 9290 + Math.floor(Math.random() * 100);
const TOKEN = 'measure-board';
// How long a press may take to draw the ticket's window before the run gives up.
const WINDOW_TIMEOUT = 15_000;

const scratch = mkdtempSync(join(tmpdir(), 'ponos-measure-'));

/* -- the board -------------------------------------------------------------- */

const write = (seed) => writeMany(seed, Object.entries({ ...SPREAD, done: DONE }).flatMap(([status, count]) => Array(count).fill(status)));
const { base, server } = await openStage(join(scratch, 'stage'), { port: SERVER_PORT, token: TOKEN, write });

/* -- the server and the browser --------------------------------------------- */

const children = [];
const stop = () => {
  for (const child of children) child.kill('SIGTERM');
  // Chrome may still be writing its profile as it goes: tried again a few times.
  if (!keep) rmSync(scratch, { recursive: true, force: true, maxRetries: 10 });
};
process.on('exit', stop);

children.push(server);

const chrome = spawn(
  process.env.CHROME || 'google-chrome',
  [
    '--headless=new',
    `--remote-debugging-port=${CHROME_PORT}`,
    `--user-data-dir=${join(scratch, 'chrome')}`,
    '--window-size=1440,900',
    '--no-first-run',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
children.push(chrome);

async function until(check, what, timeout = 30_000) {
  const start = Date.now();
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch {
      // Not up yet.
    }
    if (Date.now() - start > timeout) throw new Error(`gave up waiting for ${what}`);
    await sleep(100);
  }
}

const target = await until(
  () =>
    fetch(`http://127.0.0.1:${CHROME_PORT}/json/list`)
      .then((answer) => answer.json())
      .then((list) => list.find((item) => item.type === 'page')),
  'headless Chrome',
);

/* -- the protocol ----------------------------------------------------------- */

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
let next = 0;
const pending = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++next;
    pending.set(id, (message) => (message.error ? reject(new Error(message.error.message)) : resolve(message.result)));
    socket.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
const mouse = (type, x, y) =>
  send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
const key = async (name, code) => {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: code });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: code });
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
if (throttle > 1) await send('Emulation.setCPUThrottlingRate', { rate: throttle });
// Every event that took 16 ms or more from its arrival to the next paint.
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `window.__events = [];
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) window.__events.push([entry.name, entry.startTime, entry.duration]) })
      .observe({ type: "event", durationThreshold: 16, buffered: true });`,
});

await send('Page.navigate', { url: `${base}/?token=${TOKEN}&view=console/tickets/list` });
const cards = `document.querySelectorAll('[data-ticket-card]').length`;
// The draft column, found by its heading, in either language.
const drafts = `[...document.querySelectorAll('[data-slot="board-column-cards"]')]
  .find((cards) => /^(Draft|Brouillon)\\s/.test(cards.parentElement.querySelector("header")?.innerText ?? ""))`;
await until(() => evaluate(`!!${drafts}?.querySelector("[data-record-card]")`), 'the board', 60_000);
// The stream's first board, and the page quiet, before anything is timed.
await sleep(3000);

// Every column opened to its last card, the way "Show more" does it.
if (whole) {
  await evaluate(`(async () => {
    for (;;) {
      const button = [...document.querySelectorAll("button")].find((b) => /^(Show more|Voir plus) \\(/.test(b.innerText));
      if (!button) return;
      button.click();
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  })()`);
  await sleep(3000);
}

// A spot on the title of a card, by its index among the draft column's: the
// title is what opens the ticket, the rest of the card opens nothing. Its first
// line box, not the box around both lines of a long one, whose middle may be
// between two words.
const spot = (index) =>
  evaluate(`(() => {
    const card = ${drafts}.querySelectorAll("[data-record-card]")[${index}];
    card.scrollIntoView({ block: "center" });
    const box = card.querySelector('[data-slot="card-title"] a').getClientRects()[0];
    return { x: box.left + Math.min(box.width / 2, 40), y: box.top + box.height / 2 };
  })()`);
const since = (from, names) =>
  evaluate(
    `Math.max(0, ...__events.filter(([name, start]) => start >= ${from} && ${JSON.stringify(names)}.includes(name)).map(([, , duration]) => duration))`,
  );

const samples = { hover: [], click: [], drawn: [] };
for (let run = 0; run < runs; run += 1) {
  // Onto a card from beside the column, twice: nothing clicked.
  for (const index of [2 + run * 2, 3 + run * 2]) {
    const { x, y } = await spot(index);
    await mouse('mouseMoved', x - 200, y);
    await sleep(300);
    const from = await evaluate('performance.now()');
    await mouse('mouseMoved', x, y);
    await sleep(500);
    samples.hover.push(await since(from, ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove']));
  }

  // The first draft, pressed and released, until its window is in the page.
  const { x, y } = await spot(0);
  await mouse('mouseMoved', x, y);
  await sleep(500);
  const from = await evaluate('performance.now()');
  await mouse('mousePressed', x, y);
  await mouse('mouseReleased', x, y);
  samples.drawn.push(
    await evaluate(`new Promise((resolve, reject) => {
      const tick = () => {
        if (document.querySelector('[role="dialog"]')) resolve(performance.now() - ${from});
        else if (performance.now() - ${from} > ${WINDOW_TIMEOUT})
          reject(new Error("no ticket window ${WINDOW_TIMEOUT / 1000} s after pressing the title of the first draft card"));
        else setTimeout(tick, 2);
      };
      tick();
    })`),
  );
  await sleep(800);
  samples.click.push(await since(from, ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']));
  await key('Escape', 27);
  await until(() => evaluate(`!document.querySelector('[role="dialog"]')`), 'the window to close');
  await sleep(800);
}

/* -- what it says ----------------------------------------------------------- */

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const ms = (value) => `${Math.round(value)} ms`;

console.log(`${TOTAL} tickets, ${await evaluate(cards)} cards drawn — ${runs} run(s), CPU ×${throttle}, median\n`);
console.log('| | |');
console.log('|---|---|');
console.log(`| Hover: longest event | ${ms(median(samples.hover))} |`);
console.log(`| Click: longest event | ${ms(median(samples.click))} |`);
console.log(`| Click: window drawn | ${ms(median(samples.drawn))} |`);
if (keep) console.log(`\nKept: ${scratch}`);

socket.close();
process.exit(0);
