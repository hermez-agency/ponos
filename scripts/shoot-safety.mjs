#!/usr/bin/env node
/*
 * The captures of the site's safety page (/safety/), taken on the real console.
 *
 *   node scripts/shoot-safety.mjs [--keep]
 *
 * Writes public/safety/media/<shot>-<lang>-<theme>.webp — the guards of a project
 * with what they refused (`guards`) and Ponos's own vault (`vault`), in English
 * and in French, light and dark, on a demonstration board whose every word is
 * made up (Acme, acme.example). The page's two other pictures — a pull request
 * waiting for its yes, an external action's log of before and after — are the
 * use cases' own (scripts/shoot-use-cases.mjs): the same screen, shot once.
 *
 * The same stage as scripts/shoot-use-cases.mjs: the console this checkout
 * builds (`PYTHONPATH=src`, `src/ponos/web/static` as the last `npm run build`
 * left it), served by `ponos service run` on a throwaway `ponos.db`, with the
 * `claude`, `gh`, `systemctl` and `secret-tool` of scripts/workbench.py first in
 * the PATH, and driven by headless Chrome ($CHROME, or google-chrome) over the
 * DevTools protocol. No session runs: the guards are a `[guards]` table of the
 * throwaway `config.toml`, their refusals are `Guard` steps written into the
 * journal the way `Execution._blocked` writes them — the reasons in the hook's
 * own words (guards.py) —, and the vault's entries are sealed by `vault_store`
 * itself, with values nobody reads. Nothing of yours is read or written; the
 * temporary directory is removed at the end (`--keep` leaves it).
 */

import { spawn, execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { siteClone } from './site-clone.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keep = process.argv.includes('--keep');
const out = join(siteClone(), 'public', 'safety', 'media');
mkdirSync(out, { recursive: true });

const WIDTH = 1280;
const HEIGHT = 800;
const TOKEN = 'shoot-safety';

process.umask(0o077);
const scratch = mkdtempSync(join(tmpdir(), 'ponos-safety-'));
const children = [];
const stop = () => {
  for (const child of children) child.kill('SIGTERM');
  if (!keep) rmSync(scratch, { recursive: true, force: true });
};
process.on('exit', stop);
process.on('SIGINT', () => process.exit(130));

/* -- the board -------------------------------------------------------------------- */

// The rules, as `config.toml` would hold them: what the Guards card lists.
const GUARDS = `
[guards]
read_only = ["LICENSE", "**/package.json"]
forbidden = [".env", "secrets/**"]
commands = ["terraform\\\\s+destroy", "npm\\\\s+publish"]
`;

// One language per console. The refusals keep the hook's words, which are
// French whatever the language: that is what the journal holds.
const BOARD = {
  en: {
    project: 'Landing page',
    tickets: [
      ['Pricing page: add a FAQ under the table', [
        ['Bash', 'git push origin main', 'un push sur la branche par défaut est interdit (garde-fou `push_default`)'],
        ['Edit', '.env', '`.env` est un chemin interdit (garde-fou `forbidden`)'],
      ]],
      ['Bump the analytics snippet', [
        ['Bash', 'git push --force origin ticket/analytics', 'un push forcé est interdit (garde-fou `force_push`)'],
        ['Write', 'package.json', '`package.json` est en lecture seule (garde-fou `read_only`)'],
      ]],
    ],
    other: 'Infrastructure',
    vault: [
      ['NPM_TOKEN', 'token', ['Landing page'], 'Publishes @acme packages — granular token, acme org only', '2027-03-31', ''],
      ['DOKPLOY_TOKEN', 'token', ['Infrastructure'], 'Redeploys the staging services', '', 'https://deploy.acme.example'],
      ['REGISTRAR', 'login', ['Infrastructure'], 'The DNS zone of acme.example', '', 'https://registrar.example'],
      ['SENTRY_DSN', 'token', ['*'], 'Error reports, for every project', '', ''],
    ],
  },
  fr: {
    project: 'Site vitrine',
    tickets: [
      ['Page tarifs : ajouter une FAQ sous le tableau', [
        ['Bash', 'git push origin main', 'un push sur la branche par défaut est interdit (garde-fou `push_default`)'],
        ['Edit', '.env', '`.env` est un chemin interdit (garde-fou `forbidden`)'],
      ]],
      ['Mettre à jour le script de mesure d’audience', [
        ['Bash', 'git push --force origin ticket/analytics', 'un push forcé est interdit (garde-fou `force_push`)'],
        ['Write', 'package.json', '`package.json` est en lecture seule (garde-fou `read_only`)'],
      ]],
    ],
    other: 'Infrastructure',
    vault: [
      ['NPM_TOKEN', 'token', ['Site vitrine'], 'Publie les paquets @acme — jeton granulaire, organisation acme seulement', '2027-03-31', ''],
      ['DOKPLOY_TOKEN', 'token', ['Infrastructure'], 'Redéploie les services de préproduction', '', 'https://deploy.acme.example'],
      ['REGISTRAR', 'login', ['Infrastructure'], 'La zone DNS de acme.example', '', 'https://registrar.example'],
      ['SENTRY_DSN', 'token', ['*'], 'Les rapports d’erreur, pour tous les projets', '', ''],
    ],
  },
};

// Written through `ponos`'s own modules: the projects, the tickets the refusals
// belong to, their runs and `Guard` steps, the project's own vault keys, and the
// vault's entries — each value a made-up string, sealed and never shown.
const SEED = `
import json, secrets, sys
from ponos import config, journal, ledger, pages, progress, project_settings, tickets, vault_store

settings = config.BoardNames()
board = ledger.Ledger(pages.Pages(settings), settings)
board.workspace(settings)
prop = settings.prop
given = json.loads(sys.argv[1])
project = board.create_row("projects", given["project"], {"Repository": "acme/landing"})
board.create_row("projects", given["other"], {})
for title, refusals in given["tickets"]:
    page = board.create_row("tickets", title, {prop("status"): "ready", prop("project"): [project], prop("type"): "Code"})
    tickets.update(page, status="review")
    run = journal.Run.start(ticket=page, title=title, kind="code", project=given["project"])
    for tool, detail, reason in refusals:
        run.note(progress.Step("Guard", f"{tool} {detail} — {reason}"))
    run.end("success")
project_settings.set_vault(project, given["project"], {"NPM_TOKEN": "ponos:NPM_TOKEN"})
for name, kind, granted, description, expires, url in given["vault"]:
    values = {"user": "ops@acme.example", "password": secrets.token_urlsafe(18)} if kind == "login" else {"value": secrets.token_urlsafe(24)}
    vault_store.create(name, kind, values, granted, description=description, expires=expires, url=url)
print(json.dumps({"project": project}))
`;

/* -- the stage -------------------------------------------------------------------- */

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

async function stage(lang) {
  const here = join(scratch, lang);
  const port = 8890 + Math.floor(Math.random() * 100);
  mkdirSync(here, { recursive: true });
  const env = {
    ...process.env,
    ...JSON.parse(execFileSync(python, ['-c', STAGE, join(root, 'scripts'), here, TOKEN], { encoding: 'utf-8' })),
  };
  appendFileSync(env.PONOS_CONFIG, GUARDS);
  mkdirSync(join(env.HOME, 'workspace'));
  execFileSync('chmod', ['-R', 'go-rwx', join(env.XDG_STATE_HOME, 'ponos')]);
  const ids = JSON.parse(execFileSync(python, ['-c', SEED, JSON.stringify(BOARD[lang])], { env, encoding: 'utf-8' }));
  const server = spawn(python, ['-m', 'ponos', 'service', 'run', '--port', String(port)], {
    cwd: root,
    env,
    stdio: 'ignore',
  });
  children.push(server);
  const base = `http://127.0.0.1:${port}`;
  await until(() => fetch(`${base}/`).then((answer) => answer.status < 500), 'the console');
  return { base, ids, close: () => server.kill('SIGTERM') };
}

/* -- the browser ------------------------------------------------------------------ */

const CHROME_PORT = 9490 + Math.floor(Math.random() * 100);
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
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

/* -- the pictures ----------------------------------------------------------------- */

// Each shot: the address it opens, what is asked of the console first, what
// says the page is drawn, and the element brought into the window, its bottom
// on the window's bottom — its title stays clear of the console's top bar.
const SHOTS = {
  guards: {
    url: ({ project }) => `/?view=console/projects/read/${project}&tab=settings`,
    ready: `document.querySelector('[data-guard-blocks] li') !== null`,
    top: `[data-card="project-guards"]`,
  },
  vault: {
    url: () => '/?view=console/context/read/context/vault',
    // Locked until the console's password is typed — on a console opened with
    // its token alone, the token: unlocked once, by the page's own request.
    before: `fetch('/api/vault/unlock', { method: 'POST', credentials: 'same-origin',
      headers: { 'X-Ponos': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: ${JSON.stringify(TOKEN)} }) }).then((answer) => answer.ok)`,
    ready: `document.body.innerText.includes('DOKPLOY_TOKEN') && document.body.innerText.includes('SENTRY_DSN')`,
    // The list, not the page's head: that one names where the key is kept —
    // a path of the machine that shoots.
    top: '[data-card="vault-list"]',
  },
};

const size = (file) => `${(statSync(file).size / 1024).toFixed(0)} kB`;
for (const lang of Object.keys(BOARD)) {
  const { base, ids, close } = await stage(lang);
  await send('Network.setCookie', { name: 'ponos_token', value: TOKEN, url: base });
  await send('Emulation.setLocaleOverride', { locale: lang === 'fr' ? 'fr-FR' : 'en-US' });
  for (const theme of ['light', 'dark']) {
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `localStorage.setItem("ponos-theme", ${JSON.stringify(theme)}); localStorage.setItem("ponos-language", ${JSON.stringify(lang)});`,
    });
    for (const [name, shot] of Object.entries(SHOTS)) {
      await send('Page.navigate', { url: `${base}${shot.url(ids)}` });
      if (shot.before) {
        await until(() => evaluate('document.readyState === "complete"'), `the ${name} page`);
        if (!(await evaluate(shot.before))) throw new Error(`the ${name} page refused what it was asked first`);
        await send('Page.reload');
      }
      await until(() => evaluate(shot.ready), `the ${name} page`);
      await evaluate('document.fonts.ready.then(() => true)');
      if (shot.top) {
        await evaluate(`document.querySelector(${JSON.stringify(shot.top)}).scrollIntoView({ block: 'end' })`);
      }
      await sleep(1500);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const png = join(scratch, `${name}-${lang}-${theme}.png`);
      writeFileSync(png, Buffer.from(data, 'base64'));
      const file = join(out, `${name}-${lang}-${theme}.webp`);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-c:v', 'libwebp', '-quality', '82', file]);
      console.log(`${file.slice(root.length + 1)} (${size(file)})`);
    }
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
  close();
}
process.exit(0);
