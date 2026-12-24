#!/usr/bin/env node
/*
 * The loop the landing page shows in its hero, filmed on the real console.
 *
 *   node scripts/film-console.mjs [--theme light|dark] [--lang en|fr] [--keep] [--look]
 *
 * Writes into the site's clone (PONOS_SITE)
 * public/media/console-loop-{en,fr}-{light,dark}.mp4, 960 × 600, and a
 * poster for each (-poster.webp) — one film per language the console speaks, so
 * that a page shows the console in its own, or in English — and, from the
 * English ones, here, the GIFs the README opens on (docs/media/console-loop-{light,dark}.gif,
 * 720 wide: GitHub plays no video kept in the repository). One ticket, about
 * fourteen seconds: Ready, taken by Ponos, back In review with what it cost,
 * its decision opened — the yes is the visitor's — and the last picture fading
 * into the first so that the loop has no seam. Then it writes into
 * the site's home/film.json the second at which each of the three states begins,
 * for Ponos under the film to follow it. `--look` films without writing anything, and leaves a
 * contact sheet of the frames to look at instead (with `--keep`).
 *
 * The console is filmed at the width of a narrow window, its own layout there,
 * and only the 400 × 250 around the card is kept: its text stays readable in
 * the hero, on a laptop as on a phone, with no zooming left to the page.
 *
 * What is filmed is the console as this checkout builds it (`PYTHONPATH=src`,
 * `src/ponos/web/static` as the last `pnpm run build` left it), served
 * by `ponos service run` on a throwaway board in a `ponos.db` holding one
 * invented ticket, and driven by headless Chrome ($CHROME, or google-chrome)
 * over the DevTools protocol, as scripts/measure-console.mjs does. Nothing of
 * yours is read or written: the configuration, the state directory, HOME and
 * the board all live in a temporary directory, removed at the end (`--keep`
 * leaves it, and prints where). ffmpeg turns the frames into the videos.
 *
 * No Claude Code session runs, and nothing is paid for. The run is played by a
 * stand-in (RUN below) that does what a pass leaves behind it, with the
 * runner's own pieces: it holds the scheduler's place (`state.scheduling`), writes the session
 * log where a session writes it (`state.log_file`), in Claude Code's
 * stream-json — the console tails it into the card's live line and Ponos's
 * face, as it does for a real session — and moves the ticket and writes its
 * cost with the board's own writer. Then it asks the console to read the board
 * again (`/api/refresh`, the bar's "Resynchronise now") rather
 * than wait the fifteen seconds of its poll. What the visitor sees of the
 * console is the console, untouched. The one thing laid over it is a pointer,
 * since a headless browser draws none, and a click nobody sees made is a panel
 * that opens on its own.
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { siteClone } from './site-clone.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const keep = argv.includes('--keep');
const look = argv.includes('--look');
const themes = argv.includes('--theme') ? [argv[argv.indexOf('--theme') + 1]] : ['light', 'dark'];
const languages = argv.includes('--lang') ? [argv[argv.indexOf('--lang') + 1]] : ['en', 'fr'];
const site = look ? '' : siteClone();
const out = look ? join(root, 'docs', 'media') : join(site, 'public', 'media');
const gifs = join(root, 'docs', 'media');

// A narrow window — the narrowest where the console still lays its columns side
// by side — and the part of it that is filmed: below its sticky bar, the size of
// the frame on the page, taken around the column in sight.
const WIDTH = 800;
const HEIGHT = 720;
const SCALE = 2.4;
const FRAME = { top: 96, width: 400, height: 250 };
const TOKEN = 'film-console';

// The one ticket of the board, and what its run says, in each language.
const WORDS = {
  en: {
    project: 'Landing page',
    title: 'Add a FAQ to the pricing page',
    report: 'Adds a FAQ under the pricing table: six questions, one accordion.',
    done: 'Done',
    showEmpty: 'Show them',
    decide: 'Decide',
  },
  fr: {
    project: 'Site vitrine',
    title: 'Ajouter une FAQ à la page des tarifs',
    report: 'Ajoute une FAQ sous le tableau des tarifs : six questions, en accordéon.',
    done: 'Terminé',
    showEmpty: 'Les afficher',
    decide: 'Décider',
  },
};

// What the console writes is kept to its owner, as the health band checks.
process.umask(0o077);
const scratch = mkdtempSync(join(tmpdir(), 'ponos-film-'));
const children = [];
const stop = () => {
  for (const child of children) child.kill('SIGTERM');
  if (!keep) rmSync(scratch, { recursive: true, force: true, maxRetries: 10 });
};
process.on('exit', stop);
process.on('SIGINT', () => process.exit(130));

/* -- the board -------------------------------------------------------------- */

// One ticket, Ready, written through the board's own store — invented, as is
// its project: nothing of a real board is in the picture.
const SEED = `
import sys
from ponos import config, ledger, pages

settings = config.BoardNames()
board = ledger.Ledger(pages.Pages(settings), settings)
board.workspace(settings)
prop = settings.prop
project, title = sys.argv[1], sys.argv[2]
row = board.create_row("projects", project, {"Repository": "acme/landing"})
page = board.create_row("tickets", title, {
    prop("status"): "ready", prop("project"): [row], prop("type"): "Code",
    prop("subtype"): "Feature", prop("priority"): 75,
})
board.replace_markdown(page, title)
`;

/* -- the run, played ---------------------------------------------------------- */

// One line on stdin, one thing a pass does. `claim` takes the lock and moves
// the ticket to In progress; `use` is a tool call in the session's log;
// `deliver` ends the session — its result, with its cost —, writes the cost
// and moves the ticket to In review, and lets the lock go.
const RUN = `
import json, sys, time, urllib.request
from ponos import config, ledger, pages, state, tickets
from ponos.ticket import short_id

settings = config.BoardNames()
board = ledger.Ledger(pages.Pages(settings), settings)
board.workspace(settings)
prop = settings.prop
base, token, done, report = sys.argv[1:5]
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
    elif command == "use":
        name, given = json.loads(rest)
        write({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": name, "input": given}]}})
    elif command == "deliver":
        cost = float(rest)
        write({"type": "result", "result": "Done.", "total_cost_usd": cost, "duration_ms": 372000, "num_turns": 27})
        # The result and the pull request, kept on the ticket as a run keeps
        # them: without them its window says nothing has come back yet.
        pull_request = "https://github.com/acme/landing/pull/42"
        tickets.set_result(page, report, source="session")
        board.update("tickets", page, {prop("status"): "review", prop("cost"): cost, prop("pull_request"): pull_request})
        # The report a run leaves on the page, which the Decide tab reads back.
        board.comment(page, "\u2705 %s \u2014 6 min, $%.2f\\n%s\\n%s" % (done, cost, report, pull_request))
        lock.__exit__(None, None, None)
        refresh()
    print("ok", flush=True)
`;

/* -- a stage per film ------------------------------------------------------------ */

// Each theme is filmed on a board of its own, fresh: the ticket the first
// film validated is not on the second one's board.
const CHROME_PORT = 9390 + Math.floor(Math.random() * 100);
// The console's own checks need a `claude`, a `gh` and a `systemctl` that
// answer for themselves, or the health band opens the dashboard on a thing to
// fix: scripts/workbench.py writes them, with a configuration, a state
// directory and a HOME of their own, and says which environment points there.
// The `python3` of the machine may not have FastAPI: the checkout's `.venv` does.
const venv = join(root, '.venv', 'bin', 'python');
const python = existsSync(venv) ? venv : 'python3';
const STAGE = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import workbench
workbench.stage(Path(sys.argv[2]), token=sys.argv[3])
print(json.dumps({k: os.environ[k] for k in ("PATH", "HOME", "PONOS_CONFIG", "XDG_STATE_HOME", "PYTHONPATH")}))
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

async function stage(shot, words) {
  const here = join(scratch, shot);
  const config = join(here, 'config.toml');
  const port = 8890 + Math.floor(Math.random() * 100);
  mkdirSync(here, { recursive: true });
  const env = {
    ...process.env,
    ...JSON.parse(execFileSync(python, ['-c', STAGE, join(root, 'scripts'), here, TOKEN], { encoding: 'utf-8' })),
  };
  // The workspace folder the health band looks for, and a state nobody else may read.
  mkdirSync(join(env.HOME, 'workspace'));
  execFileSync('chmod', ['-R', 'go-rwx', join(env.XDG_STATE_HOME, 'ponos')]);
  execFileSync(python, ['-c', SEED, words.project, words.title], { env });
  const server = spawn(python, ['-m', 'ponos', 'service', 'run', '--port', String(port)], {
    cwd: root,
    env,
    stdio: 'ignore',
  });
  children.push(server);
  const base = `http://127.0.0.1:${port}`;
  await until(() => fetch(`${base}/`).then((answer) => answer.status < 500), 'the console');

  const run = spawn(python, ['-c', RUN, base, TOKEN, words.done, words.report], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  children.push(run);
  let answered = () => {};
  run.stdout.on('data', () => answered());
  const play = (line) =>
    new Promise((resolve) => {
      answered = resolve;
      run.stdin.write(`${line}\n`);
    });
  const close = () => {
    run.kill('SIGTERM');
    server.kill('SIGTERM');
  };
  return { base, play, close };
}

/* -- the browser and its protocol ------------------------------------------------- */

const chrome = spawn(
  process.env.CHROME || 'google-chrome',
  [
    '--headless=new',
    `--remote-debugging-port=${CHROME_PORT}`,
    `--user-data-dir=${join(scratch, 'chrome')}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    '--hide-scrollbars',
    `--force-device-scale-factor=${SCALE}`,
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
const listeners = new Map();
socket.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) {
    pending.get(message.id)(message);
    pending.delete(message.id);
  } else if (message.method && listeners.has(message.method)) {
    listeners.get(message.method)(message.params);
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

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false });

/* -- in the page ---------------------------------------------------------------- */

// Where the pointer waits between two gestures.
// Set on the column once the board is in place.
let REST = { x: WIDTH / 2, y: FRAME.top + FRAME.height - 36 };

// The pointer: drawn over the page, moved where the next click lands, and
// the click itself dispatched by the protocol as a real one.
const pointer = (at) => `
  (() => {
    const pointer = document.createElement("div");
    pointer.id = "__pointer";
    pointer.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 3l14 8-6.5 1.5L10 19z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    pointer.style.cssText = "position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;filter:drop-shadow(0 1px 2px rgb(0 0 0 / .35));transition:transform .5s cubic-bezier(.4,0,.2,1);transform:translate(${at.x}px,${at.y}px)";
    document.body.appendChild(pointer);
  })()
`;

async function pointAt({ x, y }) {
  await evaluate(`document.getElementById("__pointer").style.transform = "translate(${x - 5}px, ${y - 3}px)"`);
  await sleep(520);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
}

async function click(at) {
  await pointAt(at);
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', clickCount: 1 });
  await sleep(90);
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at, button: 'left', clickCount: 1 });
}

// The centre of the element the expression finds, once it is there.
async function where(expression, what) {
  return until(
    () =>
      evaluate(`(() => {
        const element = ${expression};
        if (!element) return null;
        const box = element.getBoundingClientRect();
        return box.width ? { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) } : null;
      })()`),
    what,
  );
}

const named = (selector, name, scope = 'document') =>
  `[...${scope}.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.innerText.trim() === ${JSON.stringify(name)})`;
// The card of the one ticket, and the column it stands in: the board draws each
// in a `data-board-column`.
const card = (title) =>
  `[...document.querySelectorAll('[draggable="true"]')].find((c) => c.innerText.includes(${JSON.stringify(title)}))`;
const inColumn = (title, column) => `${card(title)}?.closest('[data-board-column]')?.dataset.boardColumn === ${JSON.stringify(column)}`;
const columnOf = (column) => `document.querySelector('[data-board-column=${JSON.stringify(column)}]')`;
// The column brought into the frame: the board scrolls sideways to it, and the
// page down to it, as a person following the card would.
const frameOn = (column, behavior) =>
  evaluate(`(() => {
    const column = ${columnOf(column)};
    column.style.scrollMarginTop = "${FRAME.top + 10}px";
    column.scrollIntoView({ behavior: "${behavior}", block: "start", inline: "center" });
  })()`);
// A column out of sight draws no card: once it has left the one in sight, the
// board is scrolled to the one it went to, and the card is waited for there.
async function follow(title, from, to) {
  await until(() => evaluate(`!(${inColumn(title, from)})`), `the card leaving ${from}`);
  await until(() => evaluate(`!!${columnOf(to)}`), `the ${to} column`);
  await frameOn(to, 'smooth');
  await until(() => evaluate(inColumn(title, to)), `the card in ${to}`);
}

/* -- the film ------------------------------------------------------------------- */

// The frames, as the screencast hands them over: only when the page changes,
// each with its time. ffmpeg is told how long each one stays.
let frames = [];
let recording = '';
listeners.set('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  send('Page.screencastFrameAck', { sessionId });
  if (!recording) return;
  const file = join(recording, `${String(frames.length).padStart(5, '0')}.png`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  frames.push({ file, at: metadata.timestamp });
});

async function film(language, theme) {
  const shot = `${language}-${theme}`;
  const words = WORDS[language];
  const { base, play, close } = await stage(shot, words);
  await send('Emulation.setLocaleOverride', {});
  await send('Emulation.setLocaleOverride', { locale: language === 'fr' ? 'fr-FR' : 'en-US' });
  await send('Network.setCookie', { name: 'ponos_token', value: TOKEN, url: base });
  // The menu folded to its icons: room for the columns.
  await send('Network.setCookie', { name: 'sidebar_state', value: 'false', url: base });
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `localStorage.setItem("ponos-theme", ${JSON.stringify(theme)}); localStorage.setItem("ponos-language", ${JSON.stringify(language)}); localStorage.setItem("ponos-dashboard-statistics", "folded");`,
  });
  await send('Page.navigate', { url: `${base}/` });
  await until(() => evaluate(`!!(${named('button', words.showEmpty)})`), 'the board');
  // Room to scroll the board up into the frame, on a page one card short.
  await evaluate(`document.body.style.paddingBottom = "${HEIGHT}px"`);
  // Empty columns are folded away, and the two the card goes to are empty: they
  // are asked for, or the board would reshape under the camera.
  await evaluate(`${named('button', words.showEmpty)}.click()`);
  await until(() => evaluate(`!!${columnOf('review')}`), 'the empty columns');
  await frameOn('ready', 'instant');
  await until(() => evaluate(inColumn(words.title, 'ready')), 'the card in Ready');
  await sleep(600);
  await frameOn('ready', 'instant');
  await sleep(200);
  // The frame's left edge, the column in its middle: every column the board is
  // scrolled to stands there.
  const left = await evaluate(`(() => {
    const box = ${columnOf('ready')}.getBoundingClientRect();
    return Math.round(box.x + box.width / 2 - ${FRAME.width / 2});
  })()`);
  REST = { ...REST, x: left + FRAME.width - 56 };
  // The ticket's window opens as wide as the frame, over the column: at its own
  // width its lines would run out of the picture.
  await evaluate(`document.head.insertAdjacentHTML("beforeend", "<style>[data-ticket-window]{left:${left}px!important;right:auto!important;width:${FRAME.width}px!important;max-width:${FRAME.width}px!important}[data-ticket-window] [data-slot=ticket-decision]{padding-bottom:${HEIGHT}px}</style>")`);
  await evaluate(pointer(REST));
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...REST });
  await sleep(1400);

  recording = join(scratch, shot, 'frames');
  mkdirSync(recording);
  frames = [];
  await send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await sleep(300);
  // On the screencast's clock — seconds since the epoch, as each frame's
  // timestamp — so that a cue is a time in the film.
  const cues = [];
  const cue = () => cues.push(Date.now() / 1000);

  // Ready.
  cue();
  await sleep(1500);

  // At work.
  cue();
  await play(`claim ${words.title}`);
  await follow(words.title, 'ready', 'running');
  for (const [name, given] of [
    ['Read', { file_path: 'src/pages/pricing.tsx' }],
    ['Edit', { file_path: 'src/pages/pricing.tsx' }],
    ['Write', { file_path: 'src/components/faq.tsx' }],
    ['Bash', { command: 'npm test' }],
  ]) {
    await sleep(800);
    await play(`use ${JSON.stringify([name, given])}`);
  }
  await sleep(1000);

  // Back for your yes: In review, with what it cost, and then its decision.
  cue();
  await play('deliver 0.84');
  await follow(words.title, 'running', 'review');
  await sleep(2200);
  const posterAt = Date.now() / 1000 - 0.2;
  await click(await where(named('button', words.decide, card(words.title)), 'Decide'));
  await until(() => evaluate(`!!document.querySelector('[data-solution]')`), 'the decision');
  await sleep(300);
  // Down to the three choices, the last of them at the foot of the frame.
  await evaluate(`(() => {
    const last = [...document.querySelectorAll('[data-solution]')].at(-1);
    last.style.scrollMarginBottom = "${HEIGHT - FRAME.top - FRAME.height + 14}px";
    last.scrollIntoView({ behavior: "instant", block: "end" });
  })()`);
  await sleep(900);
  // The pointer comes to Validate and stays there: the yes is the visitor's.
  const validate = await where(`document.querySelector('[data-solution]')`, 'Validate');
  await pointAt({ x: left + FRAME.width - 90, y: validate.y });
  // The camera hands over a picture when the page changes: one more change, so
  // that the pointer's last one is not the one of it still on its way.
  await evaluate(`document.getElementById("__pointer").style.opacity = "0.99"`);
  await sleep(1500);

  const end = Date.now() / 1000;
  await send('Page.stopScreencast');
  recording = '';
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  close();
  const first = frames[0].at;
  // The film opens on the first state, whatever the frames before it.
  return { frames: [...frames], cues: cues.map((at, i) => (i ? at - first : 0)), poster: posterAt - first, length: end - first, left };
}

/* -- the videos ------------------------------------------------------------------- */

const FADE = 0.6;

// The part of a picture that is kept.
const crop = (shot) => `crop=${FRAME.width * SCALE}:${FRAME.height * SCALE}:${Math.round(shot.left * SCALE)}:${FRAME.top * SCALE}`;

function encode(name, shot, into = out) {
  const here = join(scratch, name);
  const first = shot.frames[0].at;
  const length = shot.length;
  // Each frame until the next one, the last until the camera stopped.
  const list = shot.frames
    .map((frame, i) => {
      const until = i + 1 < shot.frames.length ? shot.frames[i + 1].at : first + length;
      return `file '${frame.file}'\nduration ${(until - frame.at).toFixed(4)}`;
    })
    .join('\n');
  writeFileSync(join(here, 'frames.txt'), `ffconcat version 1.0\n${list}\nfile '${shot.frames.at(-1).file}'\n`);
  const video = join(into, `console-loop-${name}.mp4`);
  // The last picture fades into the first, so that the loop has no seam.
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', join(here, 'frames.txt'),
    '-loop', '1', '-t', String(FADE + 0.1), '-i', shot.frames[0].file,
    '-filter_complex',
    `[0:v]fps=30,setpts=PTS-STARTPTS,${crop(shot)},format=yuv420p[a];[1:v]${crop(shot)},fps=30,format=yuv420p[b];[a][b]xfade=transition=fade:duration=${FADE}:offset=${(length - FADE).toFixed(3)},format=yuv420p[v]`,
    '-map', '[v]', '-an',
    '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '26', '-tune', 'animation', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    video,
  ]);
  return video;
}

function poster(name, shot) {
  const first = shot.frames[0].at;
  const frame = [...shot.frames].reverse().find((f) => f.at - first <= shot.poster) ?? shot.frames[0];
  const file = join(out, `console-loop-${name}-poster.webp`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', frame.file, '-vf', crop(shot), '-c:v', 'libwebp', '-quality', '82', file]);
  return file;
}

// The README's film: GitHub shows a GIF from the repository where it would only
// link a video. Ten pictures a second and 128 colours keep it under two and a half megabytes.
function gif(theme, video) {
  const file = join(gifs, `console-loop-${theme}.gif`);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', video,
    '-vf', 'fps=10,scale=720:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
    file,
  ]);
  return file;
}

const size = (file) => `${(statSync(file).size / 1024).toFixed(0)} kB`;
const said = {};
for (const language of languages) {
  for (const theme of themes) {
    const name = `${language}-${theme}`;
    const shot = await film(language, theme).catch(async (error) => {
      // What the page looked like when the film stopped, to see why.
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(scratch, 'failed.png'), Buffer.from(data, 'base64'));
      console.error(`${error.message} — the page as it was: ${join(scratch, 'failed.png')}${keep ? '' : ' (with --keep)'}`);
      process.exit(1);
    });
    if (look) {
      const sheet = join(scratch, name, 'sheet.png');
      // Sixteen moments of the film as it will be cut, evenly spread.
      const video = encode(name, shot, join(scratch, name));
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vf', `fps=16/${shot.length.toFixed(2)},scale=400:-1,tile=4x4:padding=6`, '-frames:v', '1', sheet]);
      console.log(`${name}: ${sheet}, ${shot.frames.length} frames, ${shot.length.toFixed(1)} s, cues ${shot.cues.map((c) => c.toFixed(1)).join(' ')}`);
      continue;
    }
    const video = encode(name, shot);
    // The poster is the moment that tells the most: In review, Decide in sight —
    // the picture a visitor who asked for no motion sees.
    const still = poster(name, shot);
    const made = [video, still];
    if (language === 'en') made.push(gif(theme, video));
    (said[language] ??= {})[theme] = shot.cues.map((c) => c.toFixed(1)).join(' ');
    console.log(`${name}: ${made.map((file) => `${file} (${size(file)})`).join(', ')}, ${shot.length.toFixed(1)} s, states at ${said[language][theme]} s`);
  }
}
// Ponos, under the film, takes each state as the film reaches it: the times go
// into home/film.json, film by film — the board is read again a second or so
// after each move, and no two films wait the same.
if (!look) {
  const file = join(site, 'home', 'film.json');
  const cues = existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : {};
  for (const [language, byTheme] of Object.entries(said)) cues[language] = { ...cues[language], ...byTheme };
  writeFileSync(file, `${JSON.stringify(cues, null, 2)}\n`);
  console.log('home/film.json: the cues written');
}
if (keep) console.log(`\nKept: ${scratch}`);

socket.close();
process.exit(0);
