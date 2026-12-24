#!/usr/bin/env node
/*
 * The pictures and the films of the site's product pages, guides, help and
 * changelog (/product/, /guides/, /help/<question>/, /changelog/), taken on the
 * real console and in a real terminal.
 *
 *   node scripts/shoot-product.mjs [--only <name>[,<name>…]] [--lang en|fr] [--theme light|dark]
 *                                  [--no-films] [--no-terminal] [--keep] [--look]
 *
 * Writes into the site's public/product/media/ (PONOS_SITE):
 *   - <shot>-<lang>-<theme>.webp — every screen of SHOTS below, in English and
 *     in French (the console's own language switch), light and dark;
 *   - card-<page>-<lang>-<theme>.webp — the detail of CARDS below, a small part
 *     of a screen at twice its size, which the product index shows for a
 *     feature (card-cli-<theme>.webp is a terminal, English only);
 *   - <film>-<lang>-<theme>.mp4, .gif and -poster.webp — every gesture of FILMS:
 *     a short loop, without sound, with a GIF for where a video does not play
 *     and a poster for who asked for no motion;
 *   - terminal-<name>-<theme>.mp4, .gif and -poster.webp — the installation and
 *     the command line, from TERMINAL: what was typed and what came back, played
 *     again in a terminal drawn in the page's colours. English only: the
 *     command line speaks English.
 * `--look` writes them into the temporary directory instead (with `--keep`),
 * and `--only` takes a comma-separated list of names.
 *
 * The board is scripts/demo.py's, built by its own `build`: eight projects,
 * sixty-odd tickets in every column, weeks of sessions, recurrences, ideas,
 * goals, conversations — every word of it made up. The same stage as
 * scripts/shoot-console.mjs: the console this checkout builds (`PYTHONPATH=src`,
 * `src/ponos/web/static` as the last `pnpm run build` left it), served by
 * `ponos service run` on a throwaway `ponos.db`, with the `claude`, `gh`,
 * `systemctl` and `secret-tool` of scripts/workbench.py first in the PATH, and
 * driven by headless Chrome ($CHROME, or google-chrome) over the DevTools
 * protocol. ffmpeg writes the WebP, the MP4 and the GIF.
 *
 * No session runs, and nothing is paid for. A film's run is played by a
 * stand-in (RUN below, the one of scripts/film-console.mjs) that writes what a
 * pass leaves behind it with the runner's own pieces: the session's log in
 * Claude Code's stream-json, the ticket's status, its cost and its report. The
 * terminal's commands are real ones — install.sh from a clone of this checkout
 * served as github.com/hermez-agency/ponos, then `ponos` on the demonstration
 * board — and only their timing is replayed.
 *
 * Nothing of yours is read or written, and nothing of the machine is shown:
 * HOME, the configuration, the state and the board live in a temporary
 * directory, removed at the end (`--keep` leaves it), whose path is written `~`
 * wherever a screen or a terminal would print it; before each picture the page
 * is read, and a picture that would show this machine's user name or home
 * stops the script.
 */

import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { siteClone } from './site-clone.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : '');
const keep = argv.includes('--keep');
const look = argv.includes('--look');
const only = option('--only') ? new Set(option('--only').split(',')) : null;
const langs = option('--lang') ? [option('--lang')] : ['en', 'fr'];
const themes = option('--theme') ? [option('--theme')] : ['light', 'dark'];
const withFilms = !argv.includes('--no-films');
const withTerminal = !argv.includes('--no-terminal');

const WIDTH = 1280;
const HEIGHT = 800;
const PHONE = { width: 390, height: 844 };

process.umask(0o077);
const scratch = mkdtempSync(join(tmpdir(), 'ponos-product-'));
const out = look ? join(scratch, 'out') : join(siteClone(), 'public', 'product', 'media');
mkdirSync(out, { recursive: true });
const children = [];
const stop = () => {
  for (const child of children) child.kill('SIGTERM');
  if (!keep) rmSync(scratch, { recursive: true, force: true });
};
process.on('exit', stop);
process.on('SIGINT', () => process.exit(130));
const wanted = (name) => !only || only.has(name);

/* -- what must never be seen -------------------------------------------------------- */

// The temporary directory is written `~` on screen; this machine's user and home
// must not appear at all.
const FORBIDDEN = [userInfo().username, homedir()].filter((word) => word && word.length > 2);
function clean(text, where) {
  const said = text.split(scratch).join('~');
  for (const word of FORBIDDEN) {
    if (said.includes(word)) throw new Error(`${where} would show “${word}”, which belongs to this machine`);
  }
  return said;
}

/* -- the console's words ------------------------------------------------------------ */

// The console is shot in both its languages, and its buttons are found by what
// they say: the French of each English sentence comes from the console's own
// dictionaries (apps/console/src/lib/*french.ts), so that a translation changed
// there is followed here.
const FRENCH = {};
for (const file of readdirSync(join(root, 'apps/console/src/lib')).filter((f) => f.endsWith('french.ts'))) {
  const text = readFileSync(join(root, 'apps/console/src/lib', file), 'utf-8');
  for (const [, key, value] of text.matchAll(/^\s*("(?:[^"\\]|\\.)*"|[A-Za-z]\w*):\s*"((?:[^"\\]|\\.)*)",?\s*$/gm)) {
    FRENCH[key.startsWith('"') ? JSON.parse(key) : key] ??= JSON.parse(`"${value}"`);
  }
}
let lang = 'en';
const say = (english) => (lang === 'fr' ? (FRENCH[english] ?? english) : english);

/* -- the board ---------------------------------------------------------------------- */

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

// The session a message to the workspace starts, played (scripts/shoot-console.mjs):
// it reads a file, writes a ticket through the console's HTTP API with the
// conversation's id — the card under the answer — and says what it did.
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
    time.sleep(0.5)

if prompt.startswith("Give a title to the conversation"):
    say({"type": "result", "result": "A dark mode for the pricing page", "session_id": session, "total_cost_usd": 0.001, "num_turns": 1})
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
say({"type": "assistant", "message": {"content": [{"type": "text", "text": "Done: the ticket is on the board, in **Ready**. "
     "The pricing page follows the system's setting, with a toggle in the footer — Ponos takes it as soon as a place is free."}]}})
say({"type": "result", "result": "Done: the ticket is on the board, in **Ready**. The pricing page follows the system's setting, "
     "with a toggle in the footer — Ponos takes it as soon as a place is free.", "session_id": session, "total_cost_usd": 0.04, "num_turns": 3})
`;

// A pass, played (scripts/film-console.mjs): one line on stdin, one thing it does.
// \`claim\` takes the place and moves the ticket to In progress; \`use\` is a tool
// call in the session's log; \`deliver\` ends the session with its cost, moves the
// ticket to In review with its pull request and its report; \`merge\` is what
// Validated sets off — the pull request merged, the ticket Done.
const RUN = `
import json, sys, urllib.request
from ponos import config, ledger, pages, state
from ponos.ticket import short_id

settings = config.BoardNames()
board = ledger.Ledger(pages.Pages(settings), settings)
board.workspace(settings)
prop = settings.prop
base, token = sys.argv[1], sys.argv[2]
lock = None
log = None
page = ""

def refresh():
    request = urllib.request.Request(base + "/api/refresh", data=b"{}", method="POST", headers={
        "Content-Type": "application/json", "X-Ponos": "1", "Cookie": "ponos_token=" + token})
    urllib.request.urlopen(request).read()

def write(event):
    with log.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(event) + "\\n")

for line in sys.stdin:
    command, _, rest = line.strip().partition(" ")
    if command == "claim":
        page = next(row.id for row in board.query("tickets") if row.title == rest)
        lock = state.scheduling()
        lock.__enter__()
        log = state.log_file(short_id(page))
        write({"type": "system", "subtype": "init"})
        board.update("tickets", page, {prop("status"): "progress"})
        refresh()
    elif command == "say":
        write({"type": "assistant", "message": {"content": [{"type": "text", "text": json.loads(rest)}]}})
    elif command == "use":
        name, given = json.loads(rest)
        write({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": name, "input": given}]}})
    elif command == "deliver":
        cost = float(rest)
        write({"type": "result", "result": "Done.", "total_cost_usd": cost, "duration_ms": 372000, "num_turns": 27})
        board.update("tickets", page, {prop("status"): "review", prop("cost"): cost})
        board.comment(page, "\\u2705 Done \\u2014 6 min, $%.2f\\nAdds a dark mode to the pricing page: the system's setting, and a toggle in the footer.\\nhttps://github.com/acme/website/pull/128" % cost)
        lock.__exit__(None, None, None)
        refresh()
    print("ok", flush=True)
`;

async function until(check, what, timeout = 20_000) {
  const start = Date.now();
  for (;;) {
    try {
      const value = await check();
      if (value) return value;
    } catch {
      // Not there yet.
    }
    if (Date.now() - start > timeout) throw new Error(`gave up waiting for ${what}`);
    await sleep(100);
  }
}

async function stage(name) {
  const here = join(scratch, name);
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
  const server = spawn(python, ['-m', 'ponos', 'service', 'run', '--port', String(port)], { cwd: root, env, stdio: 'ignore' });
  children.push(server);
  await until(() => fetch(`${base}/`).then((answer) => answer.status < 500), 'the console');
  const board = await fetch(`${base}/api/board`, { headers: { Cookie: `ponos_token=${token}`, 'X-Ponos': '1' } }).then((a) => a.json());
  const ids = Object.fromEntries(board.tickets.map((ticket) => [ticket.title, ticket.id]));
  let run = null;
  let answered = () => {};
  const play = (line) => {
    if (!run) {
      run = spawn(python, ['-c', RUN, base, token], { env, stdio: ['pipe', 'pipe', 'inherit'] });
      children.push(run);
      run.stdout.on('data', () => answered());
    }
    return new Promise((resolve) => {
      answered = resolve;
      run.stdin.write(`${line}\n`);
    });
  };
  const close = () => {
    run?.kill('SIGTERM');
    server.kill('SIGTERM');
  };
  return { base, token, env, here, ids, play, close };
}

/* -- the browser and its protocol --------------------------------------------------- */

// One browser per language, started in it: a date field and a number are drawn
// in the browser's language, which the page cannot change.
let chrome = null;
let socket = null;
let next = 0;
const pending = new Map();
const listeners = new Map();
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

async function browse(language) {
  if (chrome) {
    socket.close();
    chrome.kill('SIGTERM');
    await sleep(500);
  }
  const port = 9790 + Math.floor(Math.random() * 100);
  chrome = spawn(
    process.env.CHROME || 'google-chrome',
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${join(scratch, `chrome-${language}`)}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      `--lang=${language === 'fr' ? 'fr-FR' : 'en-US'}`,
      '--hide-scrollbars',
      '--no-first-run',
      'about:blank',
    ],
    { stdio: 'ignore', env: { ...process.env, LANGUAGE: language === 'fr' ? 'fr_FR' : 'en_US' } },
  );
  children.push(chrome);
  const target = await until(
    () =>
      fetch(`http://127.0.0.1:${port}/json/list`)
        .then((answer) => answer.json())
        .then((list) => list.find((item) => item.type === 'page')),
    'headless Chrome',
  );
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => socket.addEventListener('open', resolve, { once: true }));
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    } else if (message.method && listeners.has(message.method)) {
      listeners.get(message.method)(message.params);
    }
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
}

/* -- in the page -------------------------------------------------------------------- */

const named = (selector, name, scope = 'document') =>
  `[...${scope}.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.innerText.trim() === ${JSON.stringify(say(name))})`;
const starting = (selector, name, scope = 'document') =>
  `[...${scope}.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.innerText.trim().startsWith(${JSON.stringify(say(name))}))`;
const card = (title) => `[...document.querySelectorAll('[draggable="true"]')].find((c) => c.innerText.includes(${JSON.stringify(title)}))`;
const has = (text) => `document.body.innerText.includes(${JSON.stringify(say(text))})`;
// A word of the demo board, never translated — even when the console has the same sentence.
const shows = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;

// The centre of what the expression finds, once it is there and drawn.
async function where(expression, what) {
  return until(
    () =>
      evaluate(`(() => {
        const element = ${expression};
        if (!element) return null;
        element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        const box = element.getBoundingClientRect();
        return box.width ? { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) } : null;
      })()`),
    what,
  );
}

// The pointer a headless browser does not draw: shown in the films, so that a
// card does not move on its own.
let pointer = false;
const POINTER = `
  (() => {
    const pointer = document.createElement("div");
    pointer.id = "__pointer";
    pointer.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 3l14 8-6.5 1.5L10 19z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    pointer.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 1px 2px rgb(0 0 0 / .35));transition:transform .5s cubic-bezier(.4,0,.2,1);transform:translate(1000px,720px)";
    document.body.appendChild(pointer);
  })()
`;
async function pointAt({ x, y }) {
  if (pointer) {
    await evaluate(`document.getElementById("__pointer").style.transform = "translate(${x - 5}px, ${y - 3}px)"`);
    await sleep(520);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
}
async function click(expression, what) {
  const at = await where(expression, what);
  await pointAt(at);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1 });
  await sleep(60);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', clickCount: 1 });
  // What a click opens takes its time to come: the next one waits for it, as a person would.
  await sleep(400);
  if (process.env.SHOOT_DEBUG) {
    await sleep(500);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(process.env.SHOOT_DEBUG, `${Date.now()}-${what.replace(/\W+/g, '-')}.png`), Buffer.from(data, 'base64'));
  }
}
async function type(text, pace = 1) {
  for (const character of text) {
    await send('Input.insertText', { text: character });
    await sleep((22 + Math.random() * 28) * pace);
  }
}
async function key(name, code, modifiers = 0) {
  const pressed = { key: name, code: name, windowsVirtualKeyCode: code, modifiers };
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...pressed });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...pressed });
}
// The page as it opens: a reload of the same address keeps where the console's scroller stood.
const top = () => evaluate(`document.querySelectorAll('*').forEach((element) => { if (element.scrollTop) element.scrollTop = 0; })`);
// What a shot brings to the top of the window, under the console's bar.
const under = (expression, margin = 80) =>
  evaluate(`(() => { const element = ${expression}; element.style.scrollMarginTop = '${margin}px'; element.scrollIntoView({ block: 'start' }); return true; })()`);
const tab = async (name) => {
  await click(named('[role="tab"]', name), `the ${name} tab`);
  await sleep(600);
};
// A section of the settings, as its menu opens it: the pointer goes to the entry, and the
// address the entry leads to is opened.
const SECTIONS = { GitHub: 'github-app', Communication: 'communication', 'Models and costs': 'models', MCP: 'mcp' };
const settingsSection = async (name) => {
  const menu = `[...document.querySelectorAll('[role="tablist"]')].find((list) => list.innerText.includes('MCP') && list.innerText.includes(${JSON.stringify(say('Execution'))}))`;
  const entry = `[...(${menu}).querySelectorAll('[role="tab"]')].find((tab) => tab.innerText.trim() === ${JSON.stringify(say(name))})`;
  await pointAt(await where(entry, `the ${name} section`));
  await evaluate(`history.pushState(null, '', '?view=console/settings/read/config/${SECTIONS[name]}'); dispatchEvent(new PopStateEvent('popstate'))`);
  await sleep(1400);
};
// Every text of the page that holds the temporary directory says `~` instead.
// What a page shows of the temporary directory says what it says on a real
// installation instead: the configuration where install.sh writes it, the rest `~`.
const SCRUB = (here) => {
  const pairs = JSON.stringify([[`${here}/config.toml`, '~/.config/ponos/config.toml'], [here, '~/.local/state'], [scratch, '~']]);
  return `(() => {
  const pairs = ${pairs};
  const fix = (text) => pairs.reduce((said, [from, to]) => said.split(from).join(to), text);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeValue.includes(${JSON.stringify(scratch)})) node.nodeValue = fix(node.nodeValue);
  }
  for (const input of document.querySelectorAll('input, textarea')) {
    if (input.value.includes(${JSON.stringify(scratch)})) input.value = fix(input.value);
  }
  return document.body.innerText + [...document.querySelectorAll('input, textarea')].map((i) => i.value).join(' ');
})()`;
};

/* -- the screens -------------------------------------------------------------------- */

// Each shot: the address it opens (given the tickets' ids by title), what says
// the page is drawn, and what is done before the picture. `phone` is a phone's
// screen; `before` is put in localStorage before the page loads.
const FOLDED = 'localStorage.setItem("ponos-dashboard-statistics", "folded");';
const SHOTS = {
  board: {
    url: () => '/',
    before: FOLDED,
    ready: () => `!!document.querySelector('[data-board-column] [draggable="true"]')`,
    then: async () => {
      await under(named('h1, h2, h3', 'Board'));
      await evaluate(`document.querySelector('[data-board-column="ready"]').scrollIntoView({ block: 'nearest', inline: 'start' })`);
    },
  },
  // The columns past Ready: what is blocked, in review, validated.
  'board-review': {
    url: () => '/',
    before: FOLDED,
    ready: () => `!!document.querySelector('[data-board-column="review"] [draggable="true"]')`,
    then: async () => {
      await under(named('h1, h2, h3', 'Board'));
      await evaluate(`document.querySelector('[data-board-column="blocked"]').scrollIntoView({ block: 'nearest', inline: 'start' })`);
    },
  },
  dashboard: {
    url: () => '/',
    ready: () => has('Created, by project'),
    then: top,
  },
  'new-ticket': {
    url: () => '/',
    before: FOLDED,
    ready: () => `!!document.querySelector('[data-board-column] [draggable="true"]')`,
    then: async () => {
      await click(named('a, button', 'New ticket'), 'New ticket');
      await click(`document.querySelector('[role="dialog"] [role="combobox"]')`, 'the project field');
      await click(`[...document.querySelectorAll('[role="option"]')].find((o) => o.innerText.includes("Acme Website"))`, 'the project');
      await click(`document.querySelector('[role="dialog"] input:not([type])')`, 'the title');
      await type('Add a dark mode to the pricing page', 0);
      const body = `document.querySelector('[role="dialog"] textarea, [role="dialog"] [contenteditable="true"]')`;
      if (await evaluate(`!!(${body})`)) {
        await click(body, 'the mission');
        await type("Follow the system's setting, with a toggle in the footer. Done when both themes pass the contrast checks.", 0);
      }
      await evaluate(`document.querySelectorAll('[role="dialog"] [data-slot="scroll-area-viewport"]').forEach((v) => { v.scrollTop = 0; })`);
      await sleep(400);
    },
  },
  'ticket-mission': {
    url: (ids) => `/?view=console/tickets/read/${ids['Rate limit the search endpoint']}`,
    ready: () => `!!${named('[role="tab"]', 'Mission')}`,
    then: () => tab('Mission'),
  },
  // The decision is the foot of the result now, unfolded by `&tab=decide`: brought under the console's bar.
  'ticket-decide': {
    url: (ids) => `/?view=console/tickets/read/${ids['Rate limit the search endpoint']}&tab=decide`,
    ready: () => `!!document.querySelector('[data-slot="decision-choices"]')`,
    then: async () => {
      await under(`document.querySelector('[data-slot="ticket-decide-block"]')`);
      await sleep(600);
    },
  },
  'ticket-discussion': {
    url: (ids) => `/?view=console/tickets/read/${ids['Rate limit the search endpoint']}`,
    ready: () => `!!${starting('[role="tab"]', 'Discussion')}`,
    then: async () => {
      await click(starting('[role="tab"]', 'Discussion'), 'the Discussion tab');
      await sleep(800);
    },
  },
  // A session at work: its steps unfolded, the last one being written.
  'ticket-live': {
    url: (ids) => `/?view=console/tickets/read/${ids['Migrate the blog to MDX']}`,
    ready: () => `!!${starting('[role="tab"]', 'Activity')}`,
    then: async () => {
      await click(starting('[role="tab"]', 'Activity'), 'the Activity tab');
      await sleep(800);
      const unfold = named('button', 'Unfold everything');
      if (await evaluate(`!!(${unfold})`)) await click(unfold, 'Unfold everything');
      await sleep(800);
    },
  },
  // What a finished ticket keeps: its sessions, its journal, what it cost.
  'ticket-journal': {
    url: (ids) => `/?view=console/tickets/read/${ids['Add a FAQ to the pricing page']}`,
    ready: () => `!!${starting('[role="tab"]', 'Activity')}`,
    then: async () => {
      await click(starting('[role="tab"]', 'Activity'), 'the Activity tab');
      await sleep(1000);
    },
  },
  'ticket-result': {
    url: (ids) => `/?view=console/tickets/read/${ids['Add a FAQ to the pricing page']}`,
    ready: () => `!!${named('[role="tab"]', 'Result')}`,
    then: () => tab('Result'),
  },
  // A ticket stopped on a merge conflict: what stopped it, and what to do.
  blocked: {
    url: (ids) => `/?view=console/tickets/read/${ids['Merge conflict on the config schema']}`,
    ready: () => `document.querySelectorAll('[role="tab"]').length > 1`,
  },
  schedules: {
    url: () => '/?view=console/schedules/list',
    ready: () => has('Weekly digest'),
  },
  'schedules-calendar': {
    url: () => '/?view=console/schedules/list',
    ready: () => has('Weekly digest'),
    then: async () => {
      await click(named('button, a', 'Calendar'), 'the calendar');
      await sleep(1500);
    },
  },
  schedule: {
    url: () => '/?view=console/schedules/list',
    ready: () => shows('Weekly dependency review'),
    then: async () => {
      await click(`[...document.querySelectorAll('a, button, [role="row"], tr')].find((e) => e.innerText.trim().startsWith('🤖') || e.innerText.includes('Weekly dependency review'))`, 'the schedule');
      await sleep(1500);
    },
  },
  conversations: {
    url: () => '/?view=console/sessions/list',
    ready: () => `!!${named('a, button', 'New conversation')} && document.querySelectorAll('[data-slot="suggestions"], [data-panel], [role="tabpanel"], h2, h3').length > 0`,
    then: async () => {
      for (const panel of [1, 2]) {
        await click(named('a, button', 'New conversation'), 'New conversation');
        await until(() => evaluate(`document.querySelectorAll('[data-slot="suggestions"]').length >= ${panel}`), `panel ${panel}`);
      }
      await click(`[...document.querySelectorAll('textarea')].at(-1)`, 'the second message bar');
      await until(() => evaluate(`document.activeElement === [...document.querySelectorAll('textarea')].at(-1)`), 'the message bar in focus');
      await send('Input.insertText', { text: lang === 'fr' ? 'Écris un ticket pour un mode sombre sur la page tarifs' : 'Write a ticket for a dark mode on the pricing page' });
      await sleep(300);
      await key('Enter', 13);
      await until(() => evaluate(`!!document.querySelector('[data-slot="touched-card"]')`), 'the card of the ticket written', 30_000);
      await evaluate('document.activeElement?.blur()');
      await top();
    },
  },
  projects: {
    url: () => '/?view=console/projects/list',
    ready: () => has('Acme Website'),
  },
  project: {
    url: () => '/?view=console/projects/list',
    ready: () => has('Acme Website'),
    then: async () => {
      await click(`[...document.querySelectorAll('a, [role="link"], [data-slot="card"], button')].find((e) => e.innerText.includes('Acme Website') && e.getBoundingClientRect().height < 300)`, 'the project');
      await sleep(2000);
    },
  },
  context: {
    url: () => '/?view=console/context/read',
    ready: () => `document.querySelectorAll('main h1, main h2').length > 0`,
    then: async () => {
      await click(named('a', 'Context'), 'the Context page');
      await sleep(1500);
    },
  },
  ideas: {
    url: () => '/?view=console/ideas/list',
    ready: () => `document.querySelectorAll('main [draggable], main article, main li').length > 2`,
  },
  goals: {
    url: () => '/?view=console/goals/list',
    ready: () => has('Late'),
  },
  journal: {
    url: () => '/',
    ready: () => `!!${named('a, button', 'Journal')}`,
    then: async () => {
      await click(named('a, button', 'Journal'), 'the Journal');
      await sleep(1500);
      await top();
    },
  },
  bell: {
    url: () => '/',
    before: FOLDED,
    ready: () => `!!document.querySelector('[data-board-column] [draggable="true"]')`,
    then: async () => {
      await click(`[...document.querySelectorAll('header button')].find((b) => /\\d/.test(b.innerText) && b.querySelector('svg'))`, 'the bell');
      await sleep(1000);
    },
  },
  'settings-execution': {
    url: () => '/?view=console/settings/read/config/execution',
    ready: () => `document.body.innerText.includes('GitHub') && document.body.innerText.includes('MCP')`,
  },
  'settings-models': {
    url: () => '/?view=console/settings/read/config/models',
    ready: () => `document.body.innerText.includes('GitHub') && document.body.innerText.includes('MCP')`,
  },
  'settings-communication': {
    url: () => '/?view=console/settings/read/config/communication',
    ready: () => `document.body.innerText.includes('GitHub') && document.body.innerText.includes('MCP')`,
  },
  'settings-github': {
    url: () => '/?view=console/settings/read/config/github-app',
    ready: () => `document.body.innerText.includes('GitHub') && document.body.innerText.includes('MCP')`,
  },
  'settings-triggers': {
    url: () => '/?view=console/settings/read/config/triggers',
    ready: () => `document.body.innerText.includes('GitHub') && document.body.innerText.includes('MCP')`,
  },
  'settings-mcp': {
    url: () => '/?view=console/settings/read/config/mcp',
    ready: () => `document.body.innerText.includes('GitHub') && document.body.innerText.includes('MCP')`,
  },
  'phone-board': {
    phone: true,
    url: () => '/',
    before: FOLDED,
    ready: () => `!!document.querySelector('[draggable="true"], [data-board-column]')`,
    then: async () => {
      await under(named('h1, h2, h3', 'Board'), 60).catch(() => {});
    },
  },
  'phone-ticket': {
    phone: true,
    url: (ids) => `/?view=console/tickets/read/${ids['Rate limit the search endpoint']}`,
    ready: () => `document.querySelectorAll('[role="tab"]').length > 1`,
  },
  'phone-schedules': {
    phone: true,
    url: () => '/?view=console/schedules/list',
    ready: () => has('Weekly digest'),
  },
};

/* -- the details -------------------------------------------------------------------- */

// The card of each feature on the product index: a part of one screen, near
// enough to be read at the card's size. `detail` is the element the frame starts
// at, `frame` the width of the frame in CSS pixels (its height follows, 16:10),
// `pad` what is left around the element.
const leaf = (text) =>
  `[...document.querySelectorAll('main *')].find((e) => e.children.length === 0 && e.textContent.trim() === ${JSON.stringify(say(text))} && e.getBoundingClientRect().width > 0)`;
const CARDS = {
  board: { from: 'board', detail: () => `document.querySelector('[data-board-column="running"] [draggable="true"]')`, frame: 290, pad: 8 },
  // The ticket's side panel: its project, type, priority and cost.
  tickets: { from: 'ticket-mission', detail: () => leaf('Project'), frame: 280, pad: 14 },
  sessions: { from: 'ticket-live', detail: () => `[...document.querySelectorAll('main *')].find((e) => e.children.length === 0 && /^Read$/.test(e.textContent.trim()))`, frame: 270, pad: 34 },
  review: { from: 'ticket-decide', detail: () => `document.querySelector('[data-slot="decision-choices"]')`, frame: 340, pad: 8 },
  conversations: { from: 'conversations', detail: () => `document.querySelector('[data-slot="touched-card"]')`, frame: 300, pad: 10, top: 4 },
  recurrences: { from: 'schedules', detail: () => `[...document.querySelectorAll('main *')].find((e) => e.children.length === 0 && e.textContent.includes('Weekly dependency review'))`, frame: 290, pad: 60 },
  // A prompt typed in (and not saved), in a box narrow enough for the frame.
  'on-prompt': {
    from: 'ticket-mission',
    then: async () => {
      await tab('Mission');
      const prompt = `document.querySelector('textarea[aria-label="${say('Prompt on status change')}"]')`;
      await click(prompt, 'the prompt');
      await send('Input.insertText', {
        text: lang === 'fr' ? 'Quand il est validé, crée le ticket de déploiement.' : 'When it is validated, create the deployment ticket.',
      });
      // The heading and the prompt: the explanation between them would not be read at this size.
      await evaluate(`(() => {
        const section = document.querySelector('[data-slot="ticket-on"]');
        section.querySelector('p').style.display = 'none';
        section.style.width = '270px';
        document.activeElement.blur();
      })()`);
    },
    detail: () => `document.querySelector('[data-slot="ticket-on"]')`,
    frame: 290,
    pad: 10,
  },
  phone: { from: 'phone-ticket', detail: () => `${named('button', 'Decide')}?.parentElement?.parentElement`, frame: 320, pad: 26 },
};
for (const [name, { from, ...card }] of Object.entries(CARDS)) SHOTS[`card-${name}`] = { ...SHOTS[from], ...card };

/* -- the gestures ------------------------------------------------------------------- */

const TITLE = 'Add a dark mode to the pricing page';
const STEPS = [
  ['say', "I'll read the pricing page and the theme tokens first."],
  ['use', ['Read', { file_path: 'src/pages/pricing.astro' }]],
  ['use', ['Grep', { pattern: 'prefers-color-scheme', path: 'src/styles' }]],
  ['use', ['Edit', { file_path: 'src/styles/tokens.css' }]],
  ['use', ['Write', { file_path: 'src/components/ThemeToggle.astro' }]],
  ['use', ['Edit', { file_path: 'src/layouts/Footer.astro' }]],
  ['use', ['Bash', { command: 'npm test -- theme' }]],
  ['say', 'Both themes pass the contrast checks. Opening the pull request.'],
  ['use', ['Bash', { command: 'gh pr create --fill' }]],
];
const inColumn = (title, column) => `${card(title)}?.closest('[data-board-column]')?.dataset.boardColumn === ${JSON.stringify(column)}`;
async function follow(title, from, to, what) {
  await until(() => evaluate(`!(${inColumn(title, from)})`), `the card leaving ${from}`);
  await until(() => evaluate(`!!document.querySelector('[data-board-column=${JSON.stringify(to)}]')`), `the ${to} column`);
  await sleep(300);
  await evaluate(`document.querySelector('[data-board-column=${JSON.stringify(to)}]').scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })`);
  await until(() => evaluate(inColumn(title, to)), what);
}
async function writeTicket(project) {
  await click(named('a, button', 'New ticket'), 'New ticket');
  await sleep(400);
  await click(`document.querySelector('[role="dialog"] [role="combobox"]')`, 'the project field');
  await click(`[...document.querySelectorAll('[role="option"]')].find((o) => o.innerText.includes(${JSON.stringify(project)}))`, 'the project');
  await click(`document.querySelector('[role="dialog"] input:not([type])')`, 'the title');
  await type(TITLE);
  await sleep(300);
  await key('Enter', 13, 2);
}
async function closeWindow() {
  await click(`document.querySelector('[data-ticket-window] button[aria-label="${say('Close')}"], [role="dialog"] button[aria-label="${say('Close')}"]')`, 'the close button');
}

// Each film: the address it opens, what says the page is drawn, and the
// gestures, played while the screen is filmed.
const FILMS = {
  // The whole way: written, taken, worked on, back with its pull request, validated.
  flow: {
    url: () => '/',
    before: FOLDED,
    ready: () => `!!document.querySelector('[data-board-column] [draggable="true"]')`,
    prepare: async () => {
      await under(named('h1, h2, h3', 'Board'));
      await evaluate(`document.querySelector('[data-board-column="ready"]').scrollIntoView({ block: 'nearest', inline: 'start' })`);
    },
    play: async ({ play }) => {
      await writeTicket('Acme Website');
      await until(() => evaluate(`${card(TITLE)}?.getBoundingClientRect().bottom < innerHeight`), 'the new card');
      await sleep(600);
      await play(`claim ${TITLE}`);
      await follow(TITLE, 'ready', 'running', 'In progress');
      for (const [kind, given] of STEPS.slice(0, 6)) {
        await sleep(700);
        await play(`${kind} ${JSON.stringify(given)}`);
      }
      await sleep(800);
      await play('deliver 1.12');
      await follow(TITLE, 'running', 'review', 'In review');
      await sleep(1500);
      await click(named('button', 'Decide', card(TITLE)), 'Decide');
      await sleep(1800);
      await click(`[...document.querySelectorAll('[data-solution]')].find((e) => e.innerText.includes(${JSON.stringify(say('Validate'))}))`, 'Validate');
      await until(() => evaluate(`!!document.querySelector('[data-slot="ticket-status"][data-column="validated"]')`), 'Validated');
      await sleep(1500);
      await closeWindow();
      await follow(TITLE, 'review', 'validated', 'Validated on the board');
      await sleep(1500);
    },
  },
  // A session's journal, written as it works: the steps come one after the other.
  live: {
    url: (ids) => `/?view=console/tickets/read/${ids['Rewrite the onboarding copy']}`,
    ready: () => `document.querySelectorAll('[role="tab"]').length > 1`,
    prepare: async ({ play }) => {
      await play('claim Rewrite the onboarding copy');
      await sleep(1200);
      await click(starting('[role="tab"]', 'Activity'), 'the Activity tab');
      await sleep(800);
    },
    play: async ({ play }) => {
      for (const [kind, given] of STEPS) {
        await play(`${kind} ${JSON.stringify(given)}`);
        await sleep(1100);
        const unfold = named('button', 'Unfold everything');
        if (await evaluate(`!!(${unfold})`)) await click(unfold, 'Unfold everything');
      }
      await sleep(1500);
    },
  },
  // A message to the workspace, and the ticket it writes, under its answer.
  chat: {
    url: () => '/?view=console/sessions/list',
    ready: () => `!!${named('a, button', 'New conversation')}`,
    prepare: async () => {
      await click(named('a, button', 'New conversation'), 'New conversation');
      await until(() => evaluate(`document.querySelectorAll('[data-slot="suggestions"]').length >= 1`), 'the panel');
    },
    play: async () => {
      await click(`[...document.querySelectorAll('textarea')].at(-1)`, 'the message bar');
      await type(lang === 'fr' ? 'Écris un ticket pour un mode sombre sur la page tarifs' : 'Write a ticket for a dark mode on the pricing page');
      await sleep(400);
      await key('Enter', 13);
      await until(() => evaluate(`!!document.querySelector('[data-slot="touched-card"]')`), 'the card of the ticket written', 30_000);
      await sleep(2500);
    },
  },
  // What comes back on its own: the list, then the month.
  schedules: {
    url: () => '/?view=console/schedules/list',
    ready: () => has('Weekly digest'),
    play: async () => {
      await sleep(1200);
      await click(named('button, a', 'Calendar'), 'the calendar');
      await sleep(2500);
      await click(named('button, a', 'List'), 'the list');
      await sleep(1500);
    },
  },
  // The settings of the integrations, one after the other.
  settings: {
    url: () => '/?view=console/settings/read',
    ready: () => `document.body.innerText.includes('GitHub') && document.body.innerText.includes('MCP')`,
    play: async () => {
      for (const section of ['GitHub', 'Communication', 'Models and costs', 'MCP']) {
        await settingsSection(section);
        await sleep(1600);
      }
    },
  },
  // On a phone: the board, a ticket in review, its decision.
  phone: {
    phone: true,
    url: () => '/',
    before: FOLDED,
    ready: () => `!!document.querySelector('[draggable="true"], [data-board-column]')`,
    prepare: async () => {
      await under(named('h1, h2, h3', 'Board'), 60).catch(() => {});
    },
    play: async () => {
      await sleep(1000);
      // A phone shows one status at a time, behind a row of chips: In review is further along it.
      const chip = `[...document.querySelectorAll('button, [role="tab"], [role="radio"]')].find((e) => e.innerText.trim().startsWith(${JSON.stringify(say('In review'))}))`;
      await evaluate(`${chip}?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })`);
      await sleep(900);
      await click(chip, 'the In review chip');
      await sleep(1500);
      const title = `[...document.querySelectorAll('main *')].find((e) => e.children.length === 0 && e.textContent.trim() === 'Rate limit the search endpoint')`;
      await evaluate(`${title}?.scrollIntoView({ behavior: 'smooth', block: 'center' })`);
      await sleep(1200);
      await click(title, 'the card in review');
      await sleep(2000);
      // On a phone, Decide is the button under the status, not a tab.
      const decide = `[...document.querySelectorAll('button, [role="tab"]')].find((e) => e.innerText.trim() === ${JSON.stringify(say('Decide'))} && e.getBoundingClientRect().width > 0)`;
      await click(decide, 'Decide');
      await sleep(2500);
    },
  },
};

/* -- pictures and films ------------------------------------------------------------- */

const size = (file) => `${(statSync(file).size / 1024).toFixed(0)} kB`;
const said = (file) => `${file.startsWith(root) ? file.slice(root.length + 1) : file} (${size(file)})`;

async function open(base, view, ids, theme, here) {
  const { width, height } = view.phone ? PHONE : { width: WIDTH, height: HEIGHT };
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: view.phone || view.detail ? 2 : 1, mobile: !!view.phone });
  await send('Emulation.setTouchEmulationEnabled', { enabled: !!view.phone });
  await send('Emulation.setLocaleOverride', { locale: lang === 'fr' ? 'fr-FR' : 'en-US' }).catch(() => {});
  // The menu open, as on a laptop's first visit; folded to its icons on a phone.
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `localStorage.clear(); localStorage.setItem("ponos-theme", ${JSON.stringify(theme)}); localStorage.setItem("ponos-language", ${JSON.stringify(lang)}); ${view.before ?? ''}`,
  });
  await send('Page.navigate', { url: `${base}${view.url(ids)}` });
  // Read at the time of the shot: what it looks for is said in the language being shot.
  await until(() => evaluate(view.ready()), 'the page', 25_000);
  await evaluate('document.fonts.ready.then(() => true)');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  return { width, height, scrub: () => evaluate(SCRUB(here)) };
}

async function failed(error) {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(scratch, 'failed.png'), Buffer.from(data, 'base64'));
  console.error(`${error.message} — the page as it was: ${join(scratch, 'failed.png')}${keep ? '' : ' (with --keep)'}`);
  process.exit(1);
}

// The frame of a detail, on the page as it is now.
async function frame(name, view) {
  const at = await until(
    () =>
      evaluate(`(() => {
        const element = ${view.detail()};
        if (!element) return null;
        element.scrollIntoView({ block: 'center', inline: 'nearest' });
        const box = element.getBoundingClientRect();
        return box.width ? { x: box.x + scrollX, y: box.y + scrollY } : null;
      })()`),
    `the detail of ${name}`,
  );
  await sleep(300);
  return {
    x: Math.max(0, at.x - view.pad),
    y: Math.max(0, at.y - (view.top ?? view.pad)),
    width: view.frame,
    height: (view.frame * 10) / 16,
    scale: 1,
  };
}

async function shoot(name, view, staged, theme) {
  const page = await open(staged.base, view, staged.ids, theme, staged.here);
  // The board is read once more just after it is drawn: a dialog opened before that is closed by it.
  await sleep(1500);
  if (view.then) await view.then(staged);
  await sleep(1200);
  clean(await page.scrub(), `${name} (${lang}, ${theme})`);
  await sleep(200);
  const clip = view.detail ? await frame(name, view) : undefined;
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip });
  const png = join(scratch, `${name}-${lang}-${theme}.png`);
  writeFileSync(png, Buffer.from(data, 'base64'));
  const file = join(out, `${name}-${lang}-${theme}.webp`);
  // A phone's picture is taken at twice its size, and kept at it: it is shown small.
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-c:v', 'libwebp', '-quality', '80', '-compression_level', '6', file]);
  console.log(said(file));
}

// The frames, as the screencast hands them over: only when the page changes,
// each with its time; ffmpeg is told how long each one stays.
let frames = [];
let recording = '';
listeners.set('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  send('Page.screencastFrameAck', { sessionId });
  if (!recording) return;
  const file = join(recording, `${String(frames.length).padStart(5, '0')}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  frames.push({ file, at: metadata.timestamp });
});

async function film(name, view, staged, theme) {
  const page = await open(staged.base, view, staged.ids, theme, staged.here);
  if (view.prepare) await view.prepare(staged);
  await evaluate(POINTER);
  pointer = true;
  await sleep(1200);
  recording = join(scratch, `${name}-${lang}-${theme}`);
  mkdirSync(recording, { recursive: true });
  frames = [];
  const scrubbing = setInterval(() => page.scrub().catch(() => {}), 200);
  await send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await sleep(400);
  await view.play(staged);
  clean(await page.scrub(), `${name} (${lang}, ${theme})`);
  const end = Date.now() / 1000;
  await send('Page.stopScreencast');
  clearInterval(scrubbing);
  recording = '';
  pointer = false;
  encode(`${name}-${lang}-${theme}`, [...frames], end, page.width);
}

const FADE = 0.5;
// A loop of the frames: each until the next, the last until the camera stopped,
// fading into the first so that the loop has no seam; then its poster (the
// middle of the gesture) and its GIF, smaller and slower.
function encode(stem, shot, end, width) {
  const first = shot[0].at;
  const length = end - first;
  const list = shot
    .map((frame, i) => `file '${frame.file}'\nduration ${((i + 1 < shot.length ? shot[i + 1].at : end) - frame.at).toFixed(4)}`)
    .join('\n');
  const listed = join(scratch, `${stem}.txt`);
  writeFileSync(listed, `ffconcat version 1.0\n${list}\nfile '${shot.at(-1).file}'\n`);
  const scale = width > 600 ? 'scale=1280:-2' : 'scale=390:-2';
  const video = join(out, `${stem}.mp4`);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', listed,
    '-loop', '1', '-t', String(FADE + 0.1), '-i', shot[0].file,
    '-filter_complex',
    `[0:v]fps=25,${scale},format=yuv420p,setpts=PTS-STARTPTS[a];[1:v]fps=25,${scale},format=yuv420p[b];[a][b]xfade=transition=fade:duration=${FADE}:offset=${(length - FADE).toFixed(3)},format=yuv420p[v]`,
    '-map', '[v]', '-an',
    '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '28', '-tune', 'animation', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    video,
  ]);
  const middle = [...shot].reverse().find((f) => f.at - first <= length * 0.6) ?? shot[0];
  const poster = join(out, `${stem}-poster.webp`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', middle.file, '-vf', scale, '-c:v', 'libwebp', '-quality', '78', poster]);
  const gif = join(out, `${stem}.gif`);
  const small = width > 600 ? 'scale=720:-1:flags=lanczos' : 'scale=300:-1:flags=lanczos';
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', video,
    '-vf', `fps=8,${small},split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`,
    gif,
  ]);
  console.log(`${said(video)}, ${said(poster)}, ${said(gif)}`);
}

/* -- the terminal ------------------------------------------------------------------- */

// What was typed and what came back, each line with the second it came at:
// install.sh as `curl … | sh` runs it, on a clone of this checkout that git is
// told is github.com/hermez-agency/ponos (as scripts/fresh-install.sh does),
// in a HOME of its own; then the command line on the demonstration board.
function record(command, env, cwd, home = null) {
  const started = Date.now();
  const lines = [];
  const result = spawnSync('sh', ['-c', `${command} 2>&1`], { env, cwd, encoding: 'utf-8', maxBuffer: 1 << 24 });
  const took = (Date.now() - started) / 1000;
  const raw = (result.stdout ?? '').replace(/\x1b\[[0-9;]*m/g, '');
  // The scratch HOME the installer ran in is the viewer's own `~`.
  const text = clean(home ? raw.split(home).join('~') : raw, command);
  const all = text.replace(/\n+$/, '').split('\n');
  // The real duration, spread over the lines, and never longer than a few seconds on screen.
  const pace = Math.min(took, 6) / Math.max(all.length, 1);
  all.forEach((line, i) => lines.push({ at: i * pace, line }));
  return lines;
}

function installTranscript() {
  const here = join(scratch, 'install');
  const home = join(here, 'home');
  mkdirSync(home, { recursive: true });
  const bare = join(here, 'ponos.git');
  const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf-8' }).trim();
  const version = readFileSync(join(root, 'src', 'ponos', '__init__.py'), 'utf-8').match(/__version__ = "(.+)"/)[1];
  execFileSync('git', ['clone', '--quiet', '--bare', '--no-local', root, bare]);
  execFileSync('git', ['-C', bare, 'update-ref', 'refs/heads/main', commit]);
  execFileSync('git', ['-C', bare, 'symbolic-ref', 'HEAD', 'refs/heads/main']);
  execFileSync('git', ['-C', bare, 'tag', '--force', `v${version}`, commit], { stdio: 'ignore' });
  writeFileSync(join(here, 'gitconfig'), `[url "file://${bare}"]\n\tinsteadOf = https://github.com/hermez-agency/ponos.git\n`);
  // The stand-ins of the demonstration's PATH: a Claude Code that is there, a gh signed in.
  const bin = join(scratch, 'terminal', 'bin');
  const env = {
    PATH: `${join(home, '.local', 'bin')}:${bin}:/usr/local/bin:/usr/bin:/bin`,
    HOME: home, LANG: 'C.UTF-8', GIT_CONFIG_GLOBAL: join(here, 'gitconfig'), TR_NO_SERVICE: '1', TR_NO_OPEN: '1',
  };
  // TR_NO_SERVICE keeps the installer off this machine's systemd: the one line saying so is
  // not what an installation prints, where the units are installed.
  const lines = record(`sh < ${JSON.stringify(join(root, 'install.sh'))}`, env, here, home).filter(({ line }) => !line.includes('no unit installed'));
  return [{ command: 'curl -LsSf https://the-ponos.app/install | sh', lines }, { command: 'ponos --version', lines: record('ponos --version', env, home, home) }];
}

function cliTranscript(staged) {
  const env = { ...staged.env, LANG: 'C.UTF-8', COLUMNS: '96' };
  const ponos = `${python} -m ponos`;
  const pick = (title) => staged.ids[title].slice(0, 8);
  const steps = [
    ['ponos status', `${ponos} status`],
    ['ponos list', `${ponos} list`],
    [`ponos show ${pick('Rate limit the search endpoint')}`, `${ponos} show ${staged.ids['Rate limit the search endpoint']}`],
    ['ponos schedules', `${ponos} schedules`],
    [`ponos on ${pick('Rewrite the onboarding copy')} "When it is in review, post the summary to #product"`, `${ponos} on ${staged.ids['Rewrite the onboarding copy']} "When it is in review, post the summary to #product"`],
    ['ponos mcp list', `${ponos} mcp list`],
  ];
  return steps.map(([shown, run]) => ({ command: shown, lines: record(run, env, root) }));
}

// The two files of the console's tokens, as the site joins them.
const TOKENS = ['theme.css', 'tokens.css']
  .map((name) => `<link rel="stylesheet" href="file://${join(root, 'apps/console/src', name)}">`)
  .join('\n');

// The terminal, drawn in the site's own colours (the console's tokens) and played
// line by line: the command typed, then its lines as they came.
const TERMINAL = (theme, script) => `<!doctype html><html class="${theme}"><head><meta charset="utf-8">
${TOKENS}
<style>
  html, body { margin: 0; height: 100%; background: var(--background); }
  body { display: grid; place-items: center; font-family: "JetBrains Mono", "DejaVu Sans Mono", ui-monospace, monospace; }
  .term { width: 1180px; height: 720px; border-radius: 14px; border: 1px solid var(--border); background: var(--card); color: var(--foreground); box-shadow: 0 18px 50px rgb(0 0 0 / .18); overflow: hidden; display: flex; flex-direction: column; }
  .bar { height: 40px; display: flex; align-items: center; gap: 8px; padding: 0 16px; border-bottom: 1px solid var(--border); color: var(--muted-foreground); font-size: 13px; }
  .bar i { width: 12px; height: 12px; border-radius: 50%; background: var(--muted); display: inline-block; }
  .bar span { margin-left: 10px; }
  .screen { flex: 1; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-end; }
  pre { margin: 0; padding: 18px 22px; font: inherit; font-size: 15px; line-height: 1.55; white-space: pre-wrap; }
  .p { color: var(--primary); }
  .ok { color: var(--chart-2, var(--primary)); }
  .warn { color: var(--destructive); }
  .cursor { display: inline-block; width: .6em; height: 1.1em; vertical-align: text-bottom; background: var(--foreground); }
</style></head><body><div class="term"><div class="bar"><i></i><i></i><i></i><span>ada@laptop: ~</span></div><div class="screen"><pre id="screen"></pre></div></div>
<script>
  const script = ${JSON.stringify(script)};
  const screen = document.getElementById('screen');
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const paint = (line) => esc(line).replace(/(✓)/g, '<span class="ok">$1</span>').replace(/^(\\s*)(!)/, '$1<span class="warn">$2</span>').replace(/^(==&gt;)/, '<span class="p">$1</span>');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  window.done = false;
  (async () => {
    let shown = '';
    const draw = (cursor) => { screen.innerHTML = shown + (cursor ? '<span class="cursor"></span>' : ''); };
    await sleep(600);
    for (const step of script) {
      shown += '<span class="p">$</span> ';
      for (const c of step.command) { shown += esc(c); draw(true); await sleep(28 + Math.random() * 40); }
      shown += '\\n'; draw(false); await sleep(350);
      let last = 0;
      for (const { at, line } of step.lines) { await sleep(Math.max(0, (at - last) * 1000)); last = at; shown += paint(line) + '\\n'; draw(false); }
      await sleep(1400);
    }
    shown += '<span class="p">$</span> '; draw(true); await sleep(1500);
    window.done = true;
  })();
</script></body></html>`;

async function filmTerminal(name, script, theme) {
  const file = join(scratch, `terminal-${name}-${theme}.html`);
  writeFileSync(file, TERMINAL(theme, script));
  await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  recording = join(scratch, `terminal-${name}-${theme}`);
  mkdirSync(recording, { recursive: true });
  frames = [];
  await send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await send('Page.navigate', { url: `file://${file}` });
  await until(() => evaluate('window.done === true'), `the ${name} terminal`, 120_000);
  const end = Date.now() / 1000;
  await send('Page.stopScreencast');
  recording = '';
  encode(`terminal-${name}-${theme}`, [...frames], end, WIDTH);
}

// The command line's card: the start of what `ponos schedules` really printed, in
// the terminal of the films, at a size a card can be read at.
async function cardTerminal(step, theme) {
  const width = 280;
  const height = 175;
  const file = join(scratch, `card-cli-${theme}.html`);
  const lines = [`$ ${step.command}`, ...step.lines.map((line) => line.line)].join('\n');
  const escaped = lines.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  writeFileSync(file, `<!doctype html><html class="${theme}"><head><meta charset="utf-8">
${TOKENS}
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: var(--card); color: var(--foreground); }
  pre { margin: 0; padding: 14px 16px; font: 13px/1.6 "JetBrains Mono", "DejaVu Sans Mono", ui-monospace, monospace; white-space: pre; }
  pre::first-line { color: var(--primary); }
</style></head><body><pre>${escaped}</pre></body></html>`);
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false });
  await send('Page.navigate', { url: `file://${file}` });
  await until(() => evaluate(`!!document.querySelector('pre')`), 'the terminal of the card');
  await evaluate('document.fonts.ready.then(() => true)');
  await sleep(300);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  const png = join(scratch, `card-cli-${theme}.png`);
  writeFileSync(png, Buffer.from(data, 'base64'));
  const webp = join(out, `card-cli-${theme}.webp`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-c:v', 'libwebp', '-quality', '85', '-compression_level', '6', webp]);
  console.log(said(webp));
}

/* -- the passes --------------------------------------------------------------------- */

try {
  const shots = Object.entries(SHOTS).filter(([name]) => wanted(name));
  const films = withFilms ? Object.entries(FILMS).filter(([name]) => wanted(name)) : [];
  for (const current of langs) {
    lang = current;
    await browse(lang);
    for (const theme of themes) {
      if (shots.length) {
        const staged = await stage(`shots-${lang}-${theme}`);
        await send('Network.setCookie', { name: 'ponos_token', value: staged.token, url: staged.base });
        for (const [name, view] of shots) await shoot(name, view, staged, theme).catch(failed);
        staged.close();
      }
      // A film changes its board: each one has a board of its own.
      for (const [name, view] of films) {
        const staged = await stage(`${name}-${lang}-${theme}`);
        await send('Network.setCookie', { name: 'ponos_token', value: staged.token, url: staged.base });
        await film(name, view, staged, theme).catch(failed);
        staged.close();
      }
    }
  }
  const terminalFilms = !only || only.has('terminal');
  if (withTerminal && (terminalFilms || only.has('card-cli'))) {
    lang = 'en';
    await browse(lang);
    // Its bin/ holds the demonstration's stand-ins, which install.sh finds too.
    const staged = await stage('terminal');
    const cli = cliTranscript(staged);
    const scripts = terminalFilms ? { install: installTranscript(), cli } : {};
    staged.close();
    for (const theme of themes) {
      if (wanted('card-cli') || terminalFilms) await cardTerminal(cli[3], theme).catch(failed);
      for (const [name, script] of Object.entries(scripts)) await filmTerminal(name, script, theme).catch(failed);
    }
  }
} catch (error) {
  await failed(error);
}
if (keep) console.log(`\nKept: ${scratch}`);
socket?.close();
process.exit(0);
