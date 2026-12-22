#!/usr/bin/env node
/*
 * The captures of the site's use-case pages (/use-cases/<kind>/), taken on the real console.
 *
 *   node scripts/shoot-use-cases.mjs [--keep]
 *
 * Writes public/use-cases/media/<kind>-<lang>-<theme>.webp — four kinds of task
 * (code, writing, external-action, publication), in English and in French, light
 * and dark: the ticket's window as it stands once Ponos has handed it back, on a
 * demonstration board whose every word is made up (Acme, acme.example).
 *
 * The same stage as scripts/film-console.mjs: the console this checkout builds
 * (`PYTHONPATH=src`, `src/ponos/web/static` as the last `npm run build` left it),
 * served by `ponos service run` on a throwaway `ponos.db`, with the `claude`, `gh`
 * and `systemctl` of scripts/workbench.py first in the PATH, and driven by headless
 * Chrome ($CHROME, or google-chrome) over the DevTools protocol. No session runs:
 * each ticket is written as a pass leaves it — its status, its result, its journal,
 * its cost — through `ponos`'s own `tickets` module. Nothing of yours is read or
 * written; the temporary directory is removed at the end (`--keep` leaves it).
 *
 * What a ticket says lives in TICKETS below, beside the page that shows it
 * (use-cases/content/<lang>/<kind>.md quotes its mission): change one, shoot
 * again, and commit the pictures with it.
 */

import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { siteClone } from './site-clone.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keep = process.argv.includes('--keep');
const out = join(siteClone(), 'public', 'use-cases', 'media');
mkdirSync(out, { recursive: true });

const WIDTH = 1280;
const HEIGHT = 800;
const TOKEN = 'shoot-use-cases';

process.umask(0o077);
const scratch = mkdtempSync(join(tmpdir(), 'ponos-use-cases-'));
const children = [];
const stop = () => {
  for (const child of children) child.kill('SIGTERM');
  if (!keep) rmSync(scratch, { recursive: true, force: true });
};
process.on('exit', stop);
process.on('SIGINT', () => process.exit(130));

/* -- the tickets ------------------------------------------------------------------ */

// One per kind of task and per language: the project, the type, the column it
// stands in once handed back, the mission as somebody wrote it, the result, the
// journal, the pull request when there is one, and what it cost.
const TICKETS = {
  en: {
    code: {
      project: ['Landing page', 'acme/landing'],
      type: 'Code', subtype: 'Feature', status: 'review', cost: 0.84, minutes: 6,
      title: 'Pricing page: add a FAQ under the table',
      pull: 'https://github.com/acme/landing/pull/42',
      mission: 'Under the pricing table, add a FAQ of six questions: trial, cancellation, invoices, VAT, seats, refunds. One accordion, closed by default. The answers are in `docs/billing.md`.',
      result: 'A FAQ of six questions now sits under the pricing table, one accordion closed by default, its answers taken from `docs/billing.md`.\n\n- `src/pages/pricing.tsx` — the section and its heading\n- `src/components/faq.tsx` — the accordion, keyboard included\n- `src/components/faq.test.tsx` — six questions rendered, one open at a time\n\nPull request [#42](https://github.com/acme/landing/pull/42) · CI green',
      journal: '**Result**: ✅ To review — PR #42 · 3 commits · 6 minutes\n\nTo check: the wording of the VAT answer, copied as it stands in `docs/billing.md`.',
    },
    writing: {
      project: ['Newsletter', ''],
      type: 'Rédaction', status: 'done', cost: 0.52, minutes: 4,
      title: 'Draft the December newsletter',
      mission: 'The December newsletter for our customers: the three changes of the month (dark mode, CSV export, faster search), one sentence each, and a word for the holidays. 150 words at most, our usual tone.',
      result: '**Subject: Three things that got better in December**\n\nHello,\n\nThree changes landed this month, each asked for by some of you.\n\n- **Dark mode**: every page follows your system, or the switch at the top right.\n- **CSV export**: any list, the columns you see, in one click.\n- **Faster search**: results as you type, twice as fast on large accounts.\n\nThe team takes a short break from 24 to 26 December; support answers as usual the rest of the month.\n\nHappy holidays — the Acme team',
      journal: '**Result**: ✅ newsletter written — 112 words\n\nI kept the three changes in the order of the changelog. Not checked: how the subject line shows on mobile.',
    },
    external: {
      project: ['Infrastructure', ''],
      type: 'Action externe', status: 'done', cost: 0.61, minutes: 7,
      title: 'Add the DNS records for mail.acme.example',
      mission: 'Our mail provider asks for three records on acme.example: the MX, the SPF and the DKIM key given in their dashboard. In the registrar\'s DNS zone, nothing else changes. Check that they answer.',
      result: '| Record | Before | After | Checked |\n| --- | --- | --- | --- |\n| `MX acme.example` | — | `10 mx1.mailhost.example` | `dig MX` ✓ |\n| `TXT acme.example` (SPF) | `v=spf1 -all` | `v=spf1 include:mailhost.example -all` | `dig TXT` ✓ |\n| `TXT mh._domainkey` (DKIM) | — | `v=DKIM1; k=rsa; p=MIIB…` | `dig TXT` ✓ |\n\nThe other 9 records of the zone are as they were. Left to a person: nothing.',
      journal: '**Result**: ✅ 3 records added, every one answering\n\nThe SPF record existed (`-all` only): I replaced it rather than adding a second one, which would have broken both.',
    },
    publication: {
      project: ['Acme', ''],
      type: 'Publication', status: 'review', cost: 0.73, minutes: 5,
      title: 'Post the 2.4 release on LinkedIn',
      mission: 'A post on the Acme company page about release 2.4: dark mode, CSV export, faster search. Short, no hashtag soup, the link to the changelog at the end.',
      result: 'Acme 2.4 is out.\n\nThree things you asked for, now in your account:\n→ Dark mode, on every page\n→ CSV export, from any list\n→ Search twice as fast on large accounts\n\nThank you to everyone who wrote to us about them.\n\nWhat changed, line by line: acme.example/changelog',
      journal: '**Result**: ✅ post ready — nothing published\n\nWhere: the Acme company page, as the page. When: on your yes. Move the ticket to *Validated* and it goes out word for word.',
    },
  },
  fr: {
    code: {
      project: ['Site vitrine', 'acme/landing'],
      type: 'Code', subtype: 'Feature', status: 'review', cost: 0.84, minutes: 6,
      title: 'Page tarifs : ajouter une FAQ sous le tableau',
      pull: 'https://github.com/acme/landing/pull/42',
      mission: 'Sous le tableau des tarifs, ajoute une FAQ de six questions : essai, résiliation, factures, TVA, sièges, remboursements. Un accordéon, fermé par défaut. Les réponses sont dans `docs/billing.md`.',
      result: 'Une FAQ de six questions se trouve maintenant sous le tableau des tarifs, un accordéon fermé par défaut, ses réponses reprises de `docs/billing.md`.\n\n- `src/pages/pricing.tsx` — la section et son titre\n- `src/components/faq.tsx` — l\'accordéon, clavier compris\n- `src/components/faq.test.tsx` — six questions rendues, une seule ouverte à la fois\n\nPull request [#42](https://github.com/acme/landing/pull/42) · CI verte',
      journal: '**Résultat** : ✅ À relire — PR #42 · 3 commits · 6 minutes\n\nÀ vérifier : la formulation de la réponse sur la TVA, reprise telle quelle de `docs/billing.md`.',
    },
    writing: {
      project: ['Newsletter', ''],
      type: 'Rédaction', status: 'done', cost: 0.52, minutes: 4,
      title: 'Rédiger la newsletter de décembre',
      mission: 'La newsletter de décembre pour nos clients : les trois nouveautés du mois (mode sombre, export CSV, recherche plus rapide), une phrase chacune, et un mot pour les fêtes. 150 mots au plus, notre ton habituel.',
      result: '**Objet : Trois choses qui vont mieux en décembre**\n\nBonjour,\n\nTrois nouveautés sont arrivées ce mois-ci, chacune demandée par certains d\'entre vous.\n\n- **Mode sombre** : chaque page suit votre système, ou le bouton en haut à droite.\n- **Export CSV** : n\'importe quelle liste, les colonnes affichées, en un clic.\n- **Recherche plus rapide** : les résultats à la frappe, deux fois plus vite sur les gros comptes.\n\nL\'équipe fait une courte pause du 24 au 26 décembre ; le support répond comme d\'habitude le reste du mois.\n\nBonnes fêtes — l\'équipe Acme',
      journal: '**Résultat** : ✅ newsletter rédigée — 118 mots\n\nJ\'ai gardé les trois nouveautés dans l\'ordre du changelog. Pas vérifié : l\'affichage de l\'objet sur mobile.',
    },
    external: {
      project: ['Infrastructure', ''],
      type: 'Action externe', status: 'done', cost: 0.61, minutes: 7,
      title: 'Ajouter les enregistrements DNS de mail.acme.example',
      mission: 'Notre fournisseur de mail demande trois enregistrements sur acme.example : le MX, le SPF et la clé DKIM donnée dans son tableau de bord. Dans la zone DNS du registrar, rien d\'autre ne change. Vérifie qu\'ils répondent.',
      result: '| Enregistrement | Avant | Après | Vérifié |\n| --- | --- | --- | --- |\n| `MX acme.example` | — | `10 mx1.mailhost.example` | `dig MX` ✓ |\n| `TXT acme.example` (SPF) | `v=spf1 -all` | `v=spf1 include:mailhost.example -all` | `dig TXT` ✓ |\n| `TXT mh._domainkey` (DKIM) | — | `v=DKIM1; k=rsa; p=MIIB…` | `dig TXT` ✓ |\n\nLes 9 autres enregistrements de la zone sont inchangés. Reste à faire par une personne : rien.',
      journal: '**Résultat** : ✅ 3 enregistrements ajoutés, tous répondent\n\nL\'enregistrement SPF existait (`-all` seul) : je l\'ai remplacé plutôt que d\'en ajouter un second, qui les aurait cassés tous les deux.',
    },
    publication: {
      project: ['Acme', ''],
      type: 'Publication', status: 'review', cost: 0.73, minutes: 5,
      title: 'Annoncer la version 2.4 sur LinkedIn',
      mission: 'Un post sur la page entreprise Acme pour la version 2.4 : mode sombre, export CSV, recherche plus rapide. Court, sans avalanche de hashtags, le lien du changelog à la fin.',
      result: 'Acme 2.4 est sortie.\n\nTrois choses que vous nous aviez demandées, maintenant dans votre compte :\n→ Le mode sombre, sur chaque page\n→ L\'export CSV, depuis n\'importe quelle liste\n→ Une recherche deux fois plus rapide sur les gros comptes\n\nMerci à tous ceux qui nous en ont parlé.\n\nCe qui a changé, ligne par ligne : acme.example/changelog',
      journal: '**Résultat** : ✅ post prêt — rien n\'est publié\n\nOù : la page entreprise Acme, en tant que page. Quand : à ton oui. Passe le ticket en *Validé* et il part mot pour mot.',
    },
  },
};

// Written through `ponos`'s own modules, as a pass leaves a ticket: its row, its
// result (a version of `ticket_results`), its journal, and the status it ends in.
const SEED = `
import datetime, json, sys
from ponos import config, db, ledger, pages, tickets

settings = config.BoardNames()
board = ledger.Ledger(pages.Pages(settings), settings)
board.workspace(settings)
prop = settings.prop
given = json.loads(sys.argv[1])
projects = {}
now = datetime.datetime.now(datetime.timezone.utc)
found = {}
for n, (kind, t) in enumerate(given.items()):
    name, repository = t["project"]
    if name not in projects:
        projects[name] = board.create_row("projects", name, {"Repository": repository} if repository else {})
    values = {prop("status"): "ready", prop("project"): [projects[name]], prop("type"): t["type"], prop("priority"): 50}
    if t.get("subtype"):
        values[prop("subtype")] = t["subtype"]
    page = board.create_row("tickets", t["title"], values)
    board.replace_markdown(page, t["mission"])
    tickets.update(page, status="progress")
    tickets.set_result(page, t["result"])
    fields = dict(status=t["status"], journal=t["journal"], cost=t["cost"], duration=t["minutes"], model="sonnet")
    if t.get("pull"):
        fields["pull_request"] = t["pull"]
    tickets.update(page, **fields)
    moment = (now - datetime.timedelta(hours=2 + n)).isoformat(timespec="seconds")
    with db.transaction() as connection:
        connection.execute("UPDATE tickets SET created_at = ? WHERE id = ?", (moment, page))
    found[kind] = page
print(json.dumps(found))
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
  mkdirSync(join(env.HOME, 'workspace'));
  execFileSync('chmod', ['-R', 'go-rwx', join(env.XDG_STATE_HOME, 'ponos')]);
  const ids = JSON.parse(execFileSync(python, ['-c', SEED, JSON.stringify(TICKETS[lang])], { env, encoding: 'utf-8' }));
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

const size = (file) => `${(statSync(file).size / 1024).toFixed(0)} kB`;
for (const lang of Object.keys(TICKETS)) {
  const { base, ids, close } = await stage(lang);
  await send('Network.setCookie', { name: 'ponos_token', value: TOKEN, url: base });
  await send('Emulation.setLocaleOverride', { locale: lang === 'fr' ? 'fr-FR' : 'en-US' });
  for (const theme of ['light', 'dark']) {
    const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `localStorage.setItem("ponos-theme", ${JSON.stringify(theme)}); localStorage.setItem("ponos-language", ${JSON.stringify(lang)});`,
    });
    for (const [kind, id] of Object.entries(ids)) {
      const title = TICKETS[lang][kind].title;
      await send('Page.navigate', { url: `${base}/?view=console/tickets/read/${id}` });
      await until(
        () => evaluate(`[...document.querySelectorAll('h1, h2, [role="dialog"] *')].some((e) => e.innerText?.trim() === ${JSON.stringify(title)})`),
        `the window of ${kind}`,
      );
      // The fonts, the result's Markdown and the cost settle after the title.
      await evaluate('document.fonts.ready.then(() => true)');
      await sleep(1500);
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      const png = join(scratch, `${kind}-${lang}-${theme}.png`);
      writeFileSync(png, Buffer.from(data, 'base64'));
      const file = join(out, `${kind.replace('external', 'external-action')}-${lang}-${theme}.webp`);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-c:v', 'libwebp', '-quality', '82', file]);
      console.log(`${file.slice(root.length + 1)} (${size(file)})`);
    }
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
  close();
}
process.exit(0);
