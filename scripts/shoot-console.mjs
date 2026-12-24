#!/usr/bin/env node
/*
 * The captures of the console the landing page, the README, the blog and the
 * guide show, taken on the real console.
 *
 *   node scripts/shoot-console.mjs [--theme light|dark] [--only <shot>] [--keep] [--look]
 *
 * Writes docs/console/<shot>-{light,dark}.webp — the board, a ticket, the
 * statistics, the ideas, the goals, the schedules, the conversations side by
 * side, all 1440 × 900, and what was spent (`costs`, 1440 × 1100) — and
 * docs/media/first-connection/5-first-ticket-played.webp, the first
 * connection's first ticket, which the guide shows. The board also gives the two
 * small pictures of the first connection's theme, apps/console/src/assets/theme-*.webp
 * (run `pnpm run build` after). `--look` writes them into
 * the temporary directory instead, to look at first (with `--keep`).
 *
 * The board is scripts/demo.py's, built by its own `build`: eight projects,
 * sixty-odd tickets in every column, weeks of sessions, ideas, goals,
 * recurrences, conversations — every word of it made up. The same stage as
 * scripts/film-console.mjs: the console this checkout builds (`PYTHONPATH=src`,
 * `src/ponos/web/static` as the last `pnpm run build` left it), served by
 * `ponos service run` on a throwaway `ponos.db`, with the `gh`, `systemctl` and
 * `secret-tool` of scripts/workbench.py first in the PATH, and driven by
 * headless Chrome ($CHROME, or google-chrome) over the DevTools protocol.
 *
 * No session runs, and nothing is paid for. The `claude` of the PATH is a
 * stand-in (CLAUDE below) that answers a conversation the way a session does:
 * it writes a ticket through the console's HTTP API, naming its conversation
 * as the console asks it to, so that the ticket comes back as a card under the
 * answer. Nothing of yours is read or written; the temporary directory is
 * removed at the end (`--keep` leaves it).
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const keep = argv.includes('--keep');
const look = argv.includes('--look');
const themes = argv.includes('--theme') ? [argv[argv.indexOf('--theme') + 1]] : ['light', 'dark'];
const only = argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : '';

const WIDTH = 1440;
const HEIGHT = 900;
const TOKEN = 'shoot-console';

process.umask(0o077);
const scratch = mkdtempSync(join(tmpdir(), 'ponos-console-'));
const children = [];
const stop = () => {
  for (const child of children) child.kill('SIGTERM');
  if (!keep) rmSync(scratch, { recursive: true, force: true });
};
process.on('exit', stop);
process.on('SIGINT', () => process.exit(130));

/* -- the board -------------------------------------------------------------------- */

// scripts/demo.py's board, and the environment that points at it. Its token is
// the demo's; the shots sign in with that one.
const venv = join(root, '.venv', 'bin', 'python');
const python = existsSync(venv) ? venv : 'python3';
const STAGE = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import demo
demo.build(Path(sys.argv[2]))
print(json.dumps({"token": demo.TOKEN, **{k: os.environ[k] for k in ("PATH", "HOME", "PONOS_CONFIG", "XDG_STATE_HOME", "PYTHONPATH")}}))
`;

// The first connection's demonstration ticket, as it stands once played: its
// answer back, in Done. The setup page reads it from the board.
const PLAYED = `
from ponos import config, ledger, pages, tickets
from ponos.web import setup

settings = config.BoardNames()
board = ledger.Ledger(pages.Pages(settings), settings)
title, body = setup.DEMO["en"]
page = board.create_row("tickets", title, {settings.prop("status"): "ready", settings.prop("type"): "Rédaction"})
board.replace_markdown(page, body)
tickets.update(page, status="done")
print(page)
`;

// The session a message to the workspace starts, played: it reads the board,
// writes a ticket through the console's HTTP API with the conversation's id in
// \`X-Ponos-Chat\` — the card under the answer — and says what it did.
const CLAUDE = `#!${python}
import json, os, pathlib, re, sys, time, urllib.request

args = sys.argv[1:]
if args == ["--version"]:
    print("2.1.0 (Claude Code)")
    sys.exit(0)
if args[:2] == ["auth", "status"]:
    print(json.dumps({"loggedIn": True, "authMethod": "claude.ai", "email": "ada@example.com"}))
    sys.exit(0)
resumed = "--resume" in args
session = args[args.index("--resume" if resumed else "--session-id") + 1]
filed = pathlib.Path.home() / ".claude" / "projects" / "-shots" / f"{session}.jsonl"
filed.parent.mkdir(parents=True, exist_ok=True)
filed.touch()
prompt = sys.stdin.read()

def say(event):
    print(json.dumps(event), flush=True)
    time.sleep(0.3)

def result(text):
    say({"type": "result", "result": text, "session_id": session, "total_cost_usd": 0.04, "num_turns": 3})
    sys.exit(0)

def use(name, call, **given):
    say({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": call, "name": name, "input": given}]}})

def answered(call, content):
    say({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": call, "content": content}]}})

chat = re.search(r"conversation's id is (\\w+)", prompt)
use("Read", "toolu_read", file_path="src/pages/pricing.astro")
answered("toolu_read", "---\\nimport Layout from '../layouts/Layout.astro'\\n---")
request = urllib.request.Request(
    os.environ["PONOS_SHOTS_URL"] + "/api/tickets",
    data=json.dumps({
        "title": "Add a dark mode to the pricing page",
        "body": "Follow the system's setting, with a toggle in the footer.",
        "project": "Acme Website",
        "ready": True,
    }).encode(),
    headers={"Authorization": "Bearer " + os.environ["PONOS_SHOTS_TOKEN"], "X-Ponos": "1",
             "X-Ponos-Chat": chat.group(1) if chat else "", "Content-Type": "application/json"},
)
use("Bash", "toolu_post", command="curl -X POST $PONOS_URL/api/tickets", description="Writes the ticket")
answered("toolu_post", urllib.request.urlopen(request).read().decode())
result("Done: the ticket is on the board, in **Ready**. The pricing page follows the system's setting, "
       "with a toggle in the footer — Ponos takes it as soon as a place is free.")
`;

async function until(check, what, timeout = 20_000) {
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

async function stage(theme) {
  const here = join(scratch, theme);
  const port = 8890 + Math.floor(Math.random() * 100);
  mkdirSync(here, { recursive: true });
  const { token, ...staged } = JSON.parse(
    execFileSync(python, ['-c', STAGE, join(root, 'scripts'), here], { encoding: 'utf-8' }),
  );
  const base = `http://127.0.0.1:${port}`;
  const env = { ...process.env, ...staged, PONOS_SHOTS_URL: base, PONOS_SHOTS_TOKEN: token };
  // The workspace folder the health band looks for, and a state nobody else may read.
  mkdirSync(join(env.HOME, 'workspace'), { recursive: true });
  execFileSync('chmod', ['-R', 'go-rwx', join(env.XDG_STATE_HOME, 'ponos')]);
  writeFileSync(join(here, 'bin', 'claude'), CLAUDE, { mode: 0o755 });
  const played = execFileSync(python, ['-c', PLAYED], { env, encoding: 'utf-8' }).trim();
  const server = spawn(python, ['-m', 'ponos', 'service', 'run', '--port', String(port)], {
    cwd: root,
    env,
    stdio: 'ignore',
  });
  children.push(server);
  await until(() => fetch(`${base}/`).then((answer) => answer.status < 500), 'the console');
  const board = await fetch(`${base}/api/board`, { headers: { Cookie: `ponos_token=${token}`, 'X-Ponos': '1' } }).then(
    (answer) => answer.json(),
  );
  const id = (title) => board.tickets.find((ticket) => ticket.title === title).id;
  return { base, token, ids: { review: id('Rate limit the search endpoint'), played }, close: () => server.kill('SIGTERM') };
}

/* -- the browser ------------------------------------------------------------------ */

const CHROME_PORT = 9590 + Math.floor(Math.random() * 100);
const chrome = spawn(
  process.env.CHROME || 'google-chrome',
  [
    '--headless=new',
    `--remote-debugging-port=${CHROME_PORT}`,
    `--user-data-dir=${join(scratch, 'chrome')}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    '--hide-scrollbars',
    '--no-first-run',
    'about:blank',
  ],
  { stdio: 'ignore' },
);
children.push(chrome);
const target = await until(
  () =>
    fetch(`http://127.0.0.1:${CHROME_PORT}/json/list`)
      .then((answer) => answer.json())
      .then((list) => list.find((item) => item.type === 'page')),
  'headless Chrome',
);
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
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
};
await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Emulation.setLocaleOverride', { locale: 'en-US' });

// A click where a person would make it: on the centre of what the expression finds.
async function click(expression, what) {
  const at = await until(
    () =>
      evaluate(`(() => {
        const element = ${expression};
        if (!element) return null;
        const box = element.getBoundingClientRect();
        return box.width ? { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) } : null;
      })()`),
    what,
  );
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
  }
}
const named = (selector, name, scope = 'document') =>
  `[...${scope}.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.innerText.trim() === ${JSON.stringify(name)})`;
const labelled = (label) => `document.querySelector(${JSON.stringify(`[aria-label="${label}"]`)})`;
// The page as it opens: a reload of the same address keeps where the console's
// scroller stood.
const top = () => evaluate(`document.querySelectorAll('*').forEach((element) => { if (element.scrollTop) element.scrollTop = 0; })`);
// What a shot brings to the top of the window, under the console's bar.
const under = (expression) =>
  evaluate(`(() => { const element = ${expression}; element.style.scrollMarginTop = '80px'; element.scrollIntoView({ block: 'start' }); return true; })()`);

/* -- the pictures ----------------------------------------------------------------- */

// Each shot: the address it opens, what says the page is drawn, and what is
// done before the picture — a scroll, a few clicks.
const SHOTS = {
  // First: a page opened again at the same address finds the console's
  // scroller where the last one left it, and the board scrolls it.
  statistics: {
    url: () => '/',
    ready: `document.body.innerText.includes('Created, by project')`,
    then: top,
  },
  board: {
    url: () => '/',
    ready: `!!document.querySelector('[data-board-column] [draggable="true"]')`,
    // Ready first, then the tickets Ponos is working on.
    then: async () => {
      await under(named('h1, h2, h3', 'Board'));
      await evaluate(`document.querySelector('[data-board-column="ready"]').scrollIntoView({ block: 'nearest', inline: 'start' })`);
      await sleep(600);
    },
  },
  // In review, opened on its mission: the brief, what to do and when it is done.
  ticket: {
    url: ({ review }) => `/?view=console/tickets/read/${review}`,
    ready: `!!${named('[role="tab"]', 'Mission')}`,
    then: async () => {
      await click(named('[role="tab"]', 'Mission'), 'the Mission tab');
      await until(() => evaluate(`document.body.innerText.includes('Done when')`), 'the mission');
    },
  },
  ideas: {
    url: () => '/?view=console/ideas/list',
    ready: `document.querySelectorAll('[data-idea], [data-slot="idea-card"]').length > 2 || document.body.innerText.includes('Turn into a ticket')`,
  },
  goals: {
    url: () => '/?view=console/goals/list',
    ready: `document.body.innerText.includes('Late')`,
  },
  // The month's calendar: the passes made, and the ones to come.
  schedules: {
    url: () => '/?view=console/schedules/list',
    ready: `document.body.innerText.includes('Weekly digest')`,
    then: async () => {
      await click(named('button, a', 'Calendar'), 'the calendar');
      await sleep(1500);
    },
  },
  // Two conversations side by side, each begun anew: one on the ways in it
  // suggests, the other having written a ticket — the card under its answer.
  conversations: {
    url: () => '/?view=console/sessions/list',
    ready: `!!${labelled('Grid 1x2')}`,
    then: async () => {
      for (const panel of [1, 2]) {
        await click(named('a, button', 'New conversation'), 'New conversation');
        await until(() => evaluate(`document.querySelectorAll('[data-slot="suggestions"]').length >= ${panel}`), `panel ${panel}`);
      }
      await click(`[...document.querySelectorAll('textarea')].at(-1)`, 'the second message bar');
      await until(() => evaluate(`document.activeElement === [...document.querySelectorAll('textarea')].at(-1)`), 'the message bar in focus');
      await send('Input.insertText', { text: 'Write a ticket for a dark mode on the pricing page' });
      await sleep(300);
      const enter = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...enter });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter });
      await until(() => evaluate(`!!document.querySelector('[data-slot="touched-card"]')`), 'the card of the ticket written', 30_000);
      await evaluate('document.activeElement?.blur()');
      await top();
    },
  },
  costs: {
    url: () => '/',
    height: 1100,
    ready: `document.body.innerText.includes('Created, by project')`,
    then: async () => {
      await click(named('button, a', 'List'), 'the list');
      await sleep(1200);
      // The tickets that cost something: in review, and done.
      await click(named('button', 'Status'), 'the status filter');
      for (const status of ['In review', 'Done']) {
        await click(`[...document.querySelectorAll('[role="option"], [role="menuitemcheckbox"], [role="checkbox"], label')].find((e) => e.innerText.trim().startsWith(${JSON.stringify(status)}))`, status);
        await sleep(400);
      }
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(800);
      await evaluate('document.activeElement?.blur()');
      await top();
    },
  },
  'first-connection': {
    url: () => '/setup?step=demo',
    width: 1100,
    themes: ['light'],
    before: ({ played }) => `localStorage.setItem("ponos-setup-demo", ${JSON.stringify(played)})`,
    ready: `!!document.querySelector('[data-testid="setup-demo"]') && document.body.innerText.includes('Ponos is ready')`,
    file: () => join(root, 'docs', 'media', 'first-connection', '5-first-ticket-played.webp'),
  },
};

const size = (file) => `${(statSync(file).size / 1024).toFixed(0)} kB`;
for (const theme of themes) {
  const { base, token, ids, close } = await stage(theme);
  await send('Network.setCookie', { name: 'ponos_token', value: token, url: base });
  for (const [name, shot] of Object.entries(SHOTS)) {
    if ((only && name !== only) || (shot.themes && !shot.themes.includes(theme))) continue;
    const height = shot.height ?? HEIGHT;
    await send('Emulation.setDeviceMetricsOverride', { width: shot.width ?? WIDTH, height, deviceScaleFactor: 1, mobile: false });
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `localStorage.setItem("ponos-theme", ${JSON.stringify(theme)}); localStorage.setItem("ponos-language", "en"); ${shot.before ? shot.before(ids) : ''}`,
    });
    await send('Page.navigate', { url: `${base}${shot.url(ids)}` });
    try {
      await until(() => evaluate(shot.ready), `the ${name} page`);
      await evaluate('document.fonts.ready.then(() => true)');
      if (shot.then) await shot.then();
    } catch (error) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(scratch, 'failed.png'), Buffer.from(data, 'base64'));
      console.error(`${error.message} — the page as it was: ${join(scratch, 'failed.png')}${keep ? '' : ' (with --keep)'}`);
      process.exit(1);
    }
    await sleep(1500);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    const png = join(scratch, `${name}-${theme}.png`);
    writeFileSync(png, Buffer.from(data, 'base64'));
    if (look) {
      console.log(png);
      continue;
    }
    const file = shot.file ? shot.file() : join(root, 'docs', 'console', `${name}-${theme}.webp`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-c:v', 'libwebp', '-quality', '82', file]);
    console.log(`${file.slice(root.length + 1)} (${size(file)})`);
    if (name === 'board') {
      const small = join(root, 'apps/console/src/assets', `theme-${theme}.webp`);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', 'scale=640:-2:flags=lanczos', '-c:v', 'libwebp', '-quality', '78', small]);
      console.log(`${small.slice(root.length + 1)} (${size(small)})`);
    }
  }
  close();
}
if (keep) console.log(`\nKept: ${scratch}`);
socket.close();
process.exit(0);
