# AGENTS.md

Ce fichier oriente un agent de code dans ce dépôt. La documentation
fait référence — ne la duplique pas ici et ne la résume pas :

- `README.md` — l'accueil, court (moins de 30 Ko, un test le vérifie) : ce que
  c'est, l'installer, le trajet d'un ticket, et les liens vers le reste ;
- `guide/` — le guide utilisateur, une page par sujet (`guide/README.md` en
  est le sommaire) : `installation.md`, `configuration.md`, `board.md`,
  `tickets.md`, `channels.md`, `console.md`, `usage.md`, `safety.md`,
  `credits.md`, `server.md`, `troubleshooting.md` — sers-t'en pour toute
  question de comportement ou de configuration ;
- `CONTRIBUTING.md` — travailler sur Ponos lui-même : l'architecture et sa
  régénération, le code de la console, la mascotte, les tests, les releases.

Un comportement qui change se documente dans la page du guide qui en parle.
Une section déplacée d'une page à l'autre emporte ses liens : le site
(`docs/index.html`, le blog, les comparatifs) et `docs/llms.txt` pointent sur
`the-ponos.app/docs/<page>/#<ancre>` — la page que `scripts/build_blog.py` construit
depuis `guide/<page>.md` —, le template Dokploy sur
`github.com/hermez-agency/ponos/blob/main/<page>#<ancre>`, et deux tests de
`tests/test_release.py` vérifient que chaque lien, entrant ou interne, tombe
sur une page et un titre qui existent. Un guide modifié se reconstruit :
`python3 scripts/build_blog.py`, et ses pages se commitent avec lui.

## Le projet, en deux phrases

`ponos` exécute des tickets avec Claude Code : un ticket passé
en *Ready* devient une session Claude, sur un `git worktree` jetable propre à
ce ticket, et revient en pull request ou en page du ticket rédigée. Le board —
la console et `ponos.db` — est la source de vérité. Le cœur tourne
en continu sur la machine de l'utilisateur ; un console web optionnelle et des
canaux (Telegram, Slack) permettent de suivre le travail ou d'y répondre.

## Stack et versions qui comptent

Deux mondes séparés, à ne pas mélanger :

- **Cœur** — Python 3.11+, la bibliothèque standard et six dépendances
  d'exécution : **httpx** et **pydantic** pour le runner, **cryptography** pour
  les push (`push.py`), **FastAPI** servi par
  **uvicorn** pour la console (`web/app.py`, `web/routes.py`), et **wsproto**, par
  lequel uvicorn parle WebSocket (le bureau et le terminal de la page Machine) — `dependencies` dans
  `pyproject.toml`, exportées avec leurs sommes dans `requirements.txt`. Le
  groupe `dev` porte l'outillage (ruff, mypy, pytest, pytest-cov), le tout figé
  dans `uv.lock`. Chaque version installée a son `.venv` (`environment.py`), qui
  reçoit `requirements.txt` avant la bascule ; l'image l'installe au build. Les
  suites de tests tournent dans le `.venv` de `uv sync`, ou avec un `python3` où
  `requirements.txt` est installé ; `python3 tests/run.py` se relance dans le
  `.venv` du dépôt quand `python3` n'a pas FastAPI.
- **`frontend/`** — sous-projet séparé : React 19, TypeScript, Vite 8,
  shadcn/ui sur Tailwind 4. Géré par npm (`package-lock.json`). Node n'est
  nécessaire que pour *modifier* la console, jamais pour l'installer ou
  l'exécuter.

## Commandes réelles

Cœur Python — pas de build :

```sh
uv sync                      # httpx et l'outillage, aux versions de uv.lock, dans .venv
uv run python tests/run.py         # la partie pure : ne touche ni git, ni le réseau (-j 1 : en série)
uv run python tests/functional.py  # le parcours complet, sur des doublures locales
uv run pytest                # les deux suites sous pytest, un worker par cœur (-n 0 : en série ; -m "not functional" : la partie pure)
uv run pytest tests/test_update.py  # les cas d'un seul module
uv run ruff check .          # le lint de la CI
uv run ruff format .         # le format, que la CI vérifie aussi (--check)
uv run mypy                  # les types du cœur, de tests/ et de scripts/, comme la CI : strict partout
uv run pre-commit install    # une fois par clone : ruff, format, uv.lock, requirements.txt et web/static avant chaque commit
uv run --frozen pre-commit run --all-files  # les mêmes hooks sur tout l'arbre (--frozen : sinon uv met uv.lock à jour avant le hook)
```

Un nouveau cas s'écrit toujours avec `@case`, dans le `tests/test_<module>.py`
du module qu'il teste (ou dans `tests/functional.py`) : `tests/run.py` importe
tous les `tests/test_*.py`, et `tests/conftest.py` donne les mêmes cas à pytest.
Ce qu'un cas met en place autour de lui se demande par un paramètre — une
fixture écrite avec `@fixture` dans `tests/support.py` (`state_home`,
`installation`) ou `tests/functional.py` (`machine`) — que les deux lanceurs
ouvrent. Les deux scripts répartissent les cas sur un processus par cœur, comme
`pytest -n auto` : aucun cas ne doit dépendre d'un autre lancé avant lui.

Frontend, depuis `frontend/` :

```sh
npm install
npm run build   # tsc -b && vite build — écrit dans ../src/ponos/web/static
npm run lint    # tsc -b --noEmit
npm run lint:hooks  # oxlint, rules-of-hooks et exhaustive-deps seulement (.oxlintrc.json)
npm run types   # src/lib/api-types.d.ts, depuis le schéma OpenAPI de la console (scripts/openapi.py)
npm run test:e2e  # Playwright dans le Chrome installé, sur un vrai `serve` et un board jetable
npm run test:e2e:ci  # le même, avec les deux workers de la CI : c’est lui qui montre une dépendance à l’ordre
npm test        # node --test src/lib/*.test.ts — la logique de la barre de message, sans navigateur
npm run test:components  # Vitest + Testing Library dans jsdom : src/**/*.test.tsx, un composant à la fois
npm run dev     # serveur de dev avec hot reload, proxy /api vers un console déjà lancé
npm run dev:demo  # le même, sur la console de démo (ci-dessous) : fausses données, sans réseau
```

En session, lance les specs que le changement touche
(`npx playwright test sessions.spec.ts`), pas toute la suite : la suite e2e
complète revient à la CI, qui la passe sur la PR dès que `frontend/**` ou
`src/ponos/web/**` change — en quatre shards ; en local, une dizaine de minutes
avec deux workers, davantage avec un seul.

Travailler la console sans rien de réel, en trois lignes : `python3 scripts/demo.py`
(un vrai `ponos service run` sur un board jetable, port 8791, jeton `demo`, état temporaire effacé à
l'arrêt) ; `cd frontend && npm run dev:demo` ; ouvrir une fois
`http://127.0.0.1:8791/?token=demo` (le cookie), puis `http://127.0.0.1:5173`. Ses données
(`scripts/demo.py`) ne sont pas celles des e2e (`frontend/e2e/console.py`) : les deux ne
partagent que `scripts/workbench.py`, le harnais (faux `claude`, `gh`, `systemctl`, état à part).

## CI

`.github/workflows/ci.yml` tourne sur chaque pull request et sur chaque push
vers `main` — chaque vérification une fois par variante, son en-tête dit ce que
chaque job prouve seul : le job cœur installe `requirements.txt` (et rien d'autre), puis
relance `python3 tests/run.py` et `python3 tests/functional.py` sous Python 3.11,
et sous 3.13 seulement `tests/run.py` avec `TZ=Australia/Sydney` ; le job qualité fait `uv sync --locked`, `ruff check`, `ruff format --check`, `mypy`, vérifie que
`requirements.txt` est l'export de `uv.lock`, puis `pytest --cov --cov-fail-under=80`
sous 3.13 (réparti par pytest-xdist, sous-processus Python compris dans la couverture,
sauf les doublures de `functional.py`, lancées en `python -S`). La console a ses
jobs, qui sur une PR ne se déclenchent que si `frontend/**` ou `src/ponos/web/**`
a changé (le job `changes`) : `console` fait `npm ci`, échoue si `npm run types`
change `src/lib/api-types.d.ts`, puis `npm run lint`, `npm run lint:hooks`,
`npm test`, `npm run test:components` et `npm run build` (sous Node 24), et
échoue si `src/ponos/web/static` diffère de ce que le build vient d'écrire ;
`e2e`, à côté, lance `npm run test:e2e:ci` sur ce `requirements.txt` installé,
partagé en quatre shards (`--shard`). `frontend` n'en est que le verdict : c'est
le nom que la protection de `main` exige, avec `core (3.11)`, `core (3.13)`,
`quality` et `image` — un job renommé se reporte là, et dans le `needs` du job
`release`, qui les nomme tous.
Un job `image` construit le `Dockerfile` et relance `tests/functional.py`
dedans. `release.yml` reste séparé, ne se déclenche que sur un tag, relance les
deux suites, puis publie l'image sur `ghcr.io`. `audit.yml` (`npm audit
--omit=dev`, `pip-audit`) tourne chaque nuit et sur les PR qui changent une
dépendance, pas dans `ci.yml` ; `.github/dependabot.yml` ouvre les mises à jour
le lundi — CONTRIBUTING.md, « Dependencies ».

## Arborescence utile

- `src/ponos/` — le cœur. Un run reste **un seul objet**, découpé par
  responsabilité : `base.py` porte son état (le board, caches, voix) et
  son docstring explique la forme choisie ; `scheduler.py` est la boucle du
  démon (`serve` : les places, remplies dès qu'elles se libèrent, et l'entretien
  à côté), `adoption.py` reprend les sessions d'un démon précédent, `runner.py`
  ne garde que le passage sans démon de `ponos run` (`tick`, `_work`) ; autour,
  `daemon.py` (le processus : verrou, signaux, `exec` de mise à jour) et
  `tether.py` (ce qui tient une session détachée) ; chaque chapitre a son module — `board.py` (lire le
  tableau, le remettre d'aplomb), `preparation.py` (localiser le projet,
  réclamer le ticket), `execution.py` (la session, et ce qu'un ticket en
  rapporte), `delivery.py` (la colonne validée : fusionner, publier),
  `recurrence.py` (les tickets qui reviennent seuls), `replies.py` (répondre
  aux commentaires), `transitions.py` (la colonne `On` : le prompt d'un ticket
  à chaque changement de statut), `reports.py` (ce qui s'écrit sur un ticket et ce qui
  atteint ton téléphone), `ticket.py` (`Ticket` et `Job`, sans dépendance).
- `src/ponos/` — autour du run : `config.py` (et `schema.py`, ce que chaque table de
  `config.toml` peut dire, en modèles pydantic — une clé ou une table inconnue y est refusée, avec sa ligne ; `conversion.py`, ce que `ponos config` réécrit une fois d'un fichier d'avant ; `project_settings.py`, ce qu'un
  projet décide pour lui-même par-dessus, gardé dans `ponos.db`), `store.py` (le vocabulaire
  du board, sa forme et son ouverture), `ledger.py` (les tickets de `ponos.db` vus comme
  des pages) et `pages.py` (les pages des projets, agents, objectifs, récurrences et
  contexte, dans `ponos.db`), `health/` (les vérifications, une section par module, que le dashboard et `ponos doctor` partagent, et les corrections qu'il propose), `git.py`, `github_checks.py` (ce que GitHub dit des checks d'une PR, et la fusion qui les attend), `github_app.py` (la GitHub App créée depuis la console,
  ses jetons d'installation, devant `gh`), `session.py`, `provider.py` (qui répond aux sessions :
  le CLI connecté, une clé Anthropic ou OpenRouter), `voice.py` (les mots et la langue),
  `vault.py` (les clés que `[vault]` donne aux sessions d'un projet, et leur masquage partout où le runner écrit),
  `vault_store.py` (le coffre de Ponos, Réglages → Coffre-fort : `vault.db` chiffré entrée par entrée, sa clé maîtresse, son journal),
  `passwords.py` (le mot de passe de la console, gardé en digest scrypt),
  `http.py` (le seul client HTTP : un `httpx.Client` par service et la
  politique de réessai pour tous — les tests y branchent un
  `httpx.MockTransport`),
  `log.py` (le journal `ponos.log` : un logger par module, la trace de chaque
  erreur rattrapée, le masquage des secrets avant l'écriture),
  `channels/` (Telegram, Slack), `web/` (la console : `server.py` la porte —
  jeton, connexion, pages d'avant, `serve` —, `app.py` l'application FastAPI —
  la garde en middleware, le flux SSE, MCP et OAuth —, `routes.py` l'API,
  `answers/` les formes de ce qu'elle répond, un module par domaine, d'où viennent les types de la page ;
  `web/attempts.py` compte les tentatives ratées par adresse, `web/sessions.py` date et
  révoque les connexions, `web/accounts.py` tient les comptes, leurs rôles (la garde de
  `web/app.py` les applique, `frontend/src/lib/role.ts` cache ce qu'un rôle ne peut pas faire)
  et le journal de qui a fait quoi sur un ticket ;
  `web/console.py` tient les conversations avec l'espace de travail (`Chats` : le registre, la liste et la limite de tours simultanés, la constante `Web.chat_max_turns` ; `Chat` : une conversation et son propre tour, sa file, son Stop — le serveur n'en garde aucune « ouverte », chaque onglet suit la sienne, `frontend/src/lib/open-chat.ts`),
  `web/agui.py` la traduit en AG-UI pour le `useChat` de la page, et
  `web/attachments.py` les fichiers qu'un message y emporte).
- `src/ponos/commands/` — les commandes de `ponos`, un module par domaine
  (`actions.py`, `board.py`, `status.py`, `upkeep.py`…). `__main__.py` garde le
  parseur et le point d'entrée : une commande nouvelle s'écrit dans le module de
  son domaine et se déclare là.
- `src/ponos/web/static/` — **généré**, pas du code source à modifier
  à la main (voir Pièges connus).
- `frontend/` — sous-projet React/TypeScript/Vite de la console web. La
  conversation est `useChat` de TanStack AI (`src/lib/agui.ts` : la connexion,
  abonnée aux événements AG-UI de `/api/events`), dessinée par le kit de chat
  de Brand Assets, repris et adapté dans `src/components/chat/`. La barre
  de message est un composant réutilisable,
  `frontend/src/components/console/composer.tsx` ; ses décisions sans DOM
  (fichiers acceptés, collage, bouton d'envoi, autocomplétion `>`) vivent dans
  `frontend/src/lib/composer.ts`, qui n'importe rien pour que `node --test` le
  lise tel quel.
- `bin/ponos.in` — gabarit du script installé par `install.sh`
  (`@APP_DIR@` et `@PYTHON@` y sont substitués).
- `tests/test_<module>.py` — la suite du cœur, un fichier par module, sans
  framework ; `tests/support.py` porte ce que plusieurs fichiers partagent
  (doublures, fixtures, `@case`) et `tests/run.py` les lance tous.
- `tests/functional.py` — les tests du parcours complet, avec leurs doublures :
  un état jetable (son propre `ponos.db`), un dépôt git et son remote bare, un
  `claude` et un `gh` en tête du `PATH`.
- `Dockerfile`, `compose.yaml` (avec `.env.example` et `DEPLOY.md` : Ponos, dind et
  Tailscale), `docker/entrypoint.sh` — l'image : une
  autre façon d'installer, pas un autre programme. `PONOS_CONTAINER` y dit au
  cœur qu'il n'y a ni systemd ni mise à jour automatique (`config.in_container`).
- `systemd/` — gabarits des unités (`.service.in`) posées par `install.sh` pour
  le démon et la console ; `ponos.timer.in` n'est plus qu'une cale, lue par une
  version d'avant le démon quand elle installe la mise à jour qui l'apporte.
- `mascot/` — la mascotte et le logo : les deux sources (`ponos-robot.js`, `ponos-logo.js`)
  et ce que `scripts/mascot.mjs` en dessine. `docs/mascot/` n'en est que la copie servie.
- `site.toml`, `scripts/website/` et `scripts/build_blog.py` — ce que Ponos fournit au site,
  et le générateur du site (« La frontière avec le site »).
- `desktop/` — gabarit du handler `ponos://` enregistré sur le bureau.
- `diagrams/` — `ponos.architecture.json` est la source du diagramme ;
  `architecture.html` et `ponos.png` en sont générés, voir `CONTRIBUTING.md`
  ("Regenerating it").

## Conventions de code et de commit

- `from __future__ import annotations` en tête de chaque module du cœur, et
  des annotations de type partout.
- Le cœur n'importe que la bibliothèque standard, ses propres modules,
  httpx, pydantic et cryptography — httpx seulement dans `http.py` : une requête passe par
  `http.send`, jamais par `urllib.request` ; cryptography seulement dans `push.py`,
  au moment d'envoyer, et dans `vault_store.py`, au moment de sceller ou d'ouvrir une entrée ; pydantic seulement dans
  `schema.py`, que `config.load` importe en lisant le fichier, pour qu'une
  passe sur le `python3` de la machine fabrique encore le `.venv`. FastAPI (et ce qu'il tire) n'entre
  que dans `web/app.py`, `web/routes.py` et `web/answers/` — un test le vérifie. Un autre
  paquet tiers n'entre que par le ticket qui le décide (voir l'audit), déclaré
  dans `pyproject.toml` et exporté dans `requirements.txt` — jamais au détour
  d'un autre changement.
- Les docstrings de module expliquent le *pourquoi* d'un choix (souvent non
  évident), pas ce que fait le fichier — voir `naming.py` ou `tests/run.py`
  pour le ton attendu. Continue dans ce style plutôt que d'ajouter des
  docstrings passe-partout.
- Messages de commit : une phrase descriptive au fil, sans préfixe imposé
  (`feat:`/`fix:`/`docs:` apparaissent parfois mais ne sont pas systématiques).
  Le dépôt mélange anglais et français selon qui a écrit le commit — reste
  cohérent avec le ticket que tu traites plutôt que de forcer une langue.
- Le frontend suit la configuration TypeScript stricte du dépôt
  (`tsc -b --noEmit`), les deux règles des hooks React en erreur
  (`npm run lint:hooks`, oxlint : une dépendance laissée hors d'un tableau se
  justifie par un `// eslint-disable-next-line react-hooks/exhaustive-deps`
  sous le commentaire qui dit pourquoi) et les sentences affichées passent par
  `t("...")` de `react-mini-i18n` — la phrase anglaise est la clé, la
  traduction française vit dans `frontend/src/lib/french.ts` — sauf celles des
  vérifications de `health/`, dans `frontend/src/lib/health-french.ts`, que la
  bande de santé charge quand elle s'affiche (budget du premier chargement), et
  celles que seules les pages des réglages ou la première connexion disent,
  dans `settings-french.ts` et `setup-french.ts`, chargées de même — comme
  celles que seule la vue d'un ticket ouvert dit, dans `ticket-french.ts`.

## Le thème Brand Assets

Les couleurs (clair et sombre), les polices, les rayons et les ombres de la
console sont ceux de Brand Assets, la charte Hermez, et viennent de son registry
shadcn dans `frontend/src/theme.css` (`tailwind.css` de `components.json`) —
jamais édité à la main. Quand Brand Assets change, depuis `frontend/` :

```sh
npx shadcn@latest add https://hermez.dev/brand-assets/r/hermez.json --yes --overwrite
npx shadcn@latest add https://hermez.dev/brand-assets/r/hermez-sky.json --yes --overwrite
npm run build   # réécrit aussi docs/tokens.css, la copie du site (comme build_blog.py)
```

`hermez.json` tire `hermez-theme.json` (les tokens) et `cn.json`
(`src/components/ui/cn.ts`, que `src/lib/utils.ts` réexporte) ; relancée sans
changement, la commande ne réécrit rien. `hermez-sky.json`, le ciel « Orbite »
(en sombre, des halos que le défilement déplace en parallaxe), écrit
`src/styles/hermez-sky.css`, que `src/index.css` importe juste après
`theme.css` — lui non plus ne s'édite pas. Commite `theme.css`, `styles/`, `package.json`,
`package-lock.json`, `docs/tokens.css` et `src/ponos/web/static`, puis reporte
les valeurs changées dans `_STYLE` de `web/server.py` (la page de connexion,
qui ne charge pas le bundle). `frontend/src/tokens.css` ne garde que ce que
Ponos construit par-dessus, chaque token un `var()` d'un token Brand Assets — un
test refuse une valeur à lui.

## La frontière avec le site

Le site vitrine part vers `hermez-agency/ponos-website` ; le code et les sources de la
documentation restent ici. L'inventaire et la liste des fichiers de chaque côté sont dans
`notes/site-separe-2026-12.md`. D'ici là, les deux vivent dans ce dépôt, déjà coupés :

- **Au site** : `home/`, `blog/`, `compare/`, `use-cases/`, `product/`, `guides/`, `help/`,
  `safety/`, `chat/`, `docs/` et le générateur, `scripts/build_blog.py` et `scripts/website/` — le
  commun (`common.py`), la vitrine (`showcase.py`), la documentation (`documentation.py`)
  et le changelog (`changelog.py`), qui ne se lisent pas entre eux.
- **À Ponos** : `guide/`, `CONTRIBUTING.md`, `README.md`, `CHANGELOG.md`, `changelog/`,
  `mascot/` et les jetons (`frontend/src/theme.css`, `tokens.css`).
- **Entre les deux, une seule porte : `site.toml`**, qui nomme chaque fichier que Ponos
  fournit. `scripts/website/source.py` est seul à le lire, dans ce dépôt ou dans le clone
  que nomme `PONOS_SOURCE`. Un fichier nommé là se déplace avec sa ligne ; le site qui a
  besoin d'un fichier de plus l'y ajoute, et n'écrit jamais un chemin de Ponos ailleurs.
- Le générateur n'importe pas `ponos`, ni rien hors de la bibliothèque standard, et
  n'écrit pas dans un clone. `tests/test_site_source.py` rejoue la séparation : le site
  d'un côté, les seuls fichiers de `site.toml` de l'autre, et les mêmes pages au bout.
- Le code de Ponos (`src/`, `frontend/`) ne lit rien sous `docs/`. La console prend la
  mascotte dans `mascot/` ; `docs/mascot/`, `docs/tokens.css`, `docs/favicon.ico` et
  `docs/apple-touch-icon.png` sont des copies que `python3 scripts/build_blog.py` réécrit :
  un dessin changé dans `docs/mascot/` est perdu au build suivant.

## Pièges connus

- **`src/ponos/web/static/` est un artefact commité, pas du code à
  éditer à la main.** Il est réécrit intégralement par `npm run build` depuis
  `frontend/` — le runner s'installe avec `python3` et `git` seulement, donc ce
  répertoire doit rester dans le dépôt et à jour à chaque changement de la
  console.
- **Les types de l'API ne s'écrivent pas dans le frontend.** Une clé que
  l'API ajoute, renomme ou retire se dit dans `web/answers/` (le module de son domaine, et la route
  la nomme par `response_model=`), puis `npm run types` réécrit
  `frontend/src/lib/api-types.d.ts`, généré et commité ; `types.ts` n'en
  garde que les noms. La CI régénère le fichier et refuse un écart.
- **`web/server.py` reste en bibliothèque standard.** Une installation encore
  en v0.1.0 vérifie une nouvelle version en important `ponos.web.server` avec le
  `python3` de la machine (`update.verify`) : y importer FastAPI bloquerait
  pour de bon la mise à jour qui l'apporte. Ce qui en a besoin va dans
  `web/app.py`, que `serve` importe au moment de servir.
- **`docs/` est le site public, pas une documentation interne.** `docs/CNAME` en
  fait la racine GitHub Pages de the-ponos.app : tout fichier posé là est servi,
  lié ou non. Audits, notes et plans vont dans `notes/` ; un
  test de `tests/test_release.py` refuse un `.md` sous `docs/` et toute entrée
  de sa racine qui n'est pas dans la liste du site.
- **L'accueil du site — `docs/index.html`, `docs/fr/`, `docs/de/`, `docs/es/` et `docs/pt-br/` — est généré** par `scripts/build_blog.py` depuis un gabarit, `home/index.html` (la page anglaise, chaque phrase entre `{{` et `}}`), et un fichier de chaînes par langue, `home/<code>.json`, où la phrase anglaise est la clé : une phrase changée dans le gabarit fait échouer le build tant qu'une langue ne la porte pas — CONTRIBUTING.md, « The site's landing page, in five languages ».
- **`docs/blog/`, `docs/fr/blog/`, `docs/compare/`, `docs/fr/compare/`, `docs/use-cases/`, `docs/fr/use-cases/`, `docs/safety/` et `docs/fr/safety/` (sauf `media/`), `docs/chat/` et `docs/fr/chat/`, `docs/help/` et `docs/fr/help/`, `docs/product/`, `docs/guides/` et `docs/changelog/` (et leurs pages `fr/`, sauf `docs/product/media/`), `docs/docs/` (sauf `search.js`), les pages légales (`docs/legal/`, `docs/privacy/`, `docs/fr/mentions-legales/`, `docs/fr/confidentialite/`), `docs/sitemap.xml` et les blocs Blog, Docs, Compare, Use cases, Safety et Product de `docs/llms.txt` sont générés** par `scripts/build_blog.py` depuis `blog/content/`, `compare/content/`, `use-cases/content/`, `safety/content/`, `chat/content/`, `help/content/`, `help/questions/`, `product/content/`, `guides/content/`, `CHANGELOG.md` (avec `changelog/highlights.json`), `blog/legal/`, `guide/` et `CONTRIBUTING.md` — les captures de `docs/use-cases/media/` par `scripts/shoot-use-cases.mjs`, celles de `docs/safety/media/` par `scripts/shoot-safety.mjs`, captures et films de `docs/product/media/` par `scripts/shoot-product.mjs` ; une release reconstruit le site (`/changelog/`) ; un article, un comparatif ou un cas d'usage s'ajoute là, pas dans `docs/`, et un guide modifié se reconstruit avant le commit — CONTRIBUTING.md, « The site's blog » et « The documentation on the site ».
- **`frontend/src/theme.css` ne s'édite jamais directement** : c'est le thème de
  Brand Assets, réécrit par son registry (voir « Le thème Brand Assets »). Une
  couleur qui manque se construit dans `tokens.css` à partir de ses tokens.
- **`diagrams/architecture.html` ne s'édite jamais directement.** Il est
  généré par l'outil `archify` à partir de
  `diagrams/ponos.architecture.json`, qui est le fichier à modifier.
- **Ne jamais toucher au dépôt principal de l'utilisateur.** Chaque ticket
  travaille sur un `git worktree` jetable et sa propre branche ; le code du
  runner qui manipule des worktrees (`git.py`, `execution.py`) doit préserver
  cette isolation.
- **Une mise à jour s'essaie sans toucher à l'installation réelle.** D'abord par
  un cas de `tests/test_update.py` avec la fixture `installation` : un clone, son
  remote, un `HOME` et un `PATH` à elle, sans `systemctl` (un faux, qui note ses
  appels, se pose dans son `bin/`). À la main, sur une copie jetable, isoler
  `HOME` ne suffit pas : `PATH` retrouve le vrai lanceur, `XDG_CONFIG_HOME` les
  vraies unités et `XDG_STATE_HOME` le vrai `ponos.db`, et `systemctl --user`
  parle au vrai systemd quel que soit `HOME`. Donc `env -i`, avec un `HOME` jetable et un `PATH`
  réduit à un dossier de liens vers les outils voulus (`git`, `python3`, `bash`),
  sans `ponos` ni `systemctl` ; puis vérifier que `~/.local/bin/ponos` et
  `~/.config/systemd/user/ponos*.service` n'ont pas changé (`sha256sum` avant et
  après). `update.py` n'écrit que le lanceur et les unités de l'installation
  qu'il met à jour (`launcher`, `owns_units`) : c'est le filet, pas la méthode.
- **Une méthode nouvelle va dans son chapitre, pas dans `runner.py`.** Les
  classes de `board.py`, `execution.py` et consorts s'assemblent sur `Base` et
  partagent le `self` d'un run : ajouter une méthode, c'est l'écrire dans le
  module dont elle relève. `runner.py` n'a que la passe, et tient sous
  300 lignes pour cette raison.
- **Les types de fichiers acceptés sont écrits deux fois.** `ACCEPTED` dans
  `web/attachments.py` (ce que le serveur garde et sert) et dans
  `frontend/src/lib/composer.ts` (ce que la page refuse d'emblée) : un test
  vérifie qu'ils concordent. N'y ajouter ni HTML ni SVG — les fichiers sont
  resservis depuis l'origine de la console.
- **Les formes de token sont écrites deux fois.** `TOKENS` dans `redaction.py`
  (ce que le runner masque avant d'écrire un commentaire) et dans
  `frontend/src/lib/secrets.ts` (ce dont la console avertit avant l'envoi) :
  un test vérifie qu'elles concordent.
- **Deux phrases identiques, deux endroits.** Certaines chaînes affichées par
  la console (nom d'un réglage, texte d'aide) viennent de `web/settings.py`
  côté Python et sont recherchées par leur texte exact côté React — renommer
  l'une sans l'autre casse un test.
- **`config.example.toml` documente chaque clé en commentaire.** Une nouvelle
  clé de configuration sans son commentaire, ou sans mise à jour de
  `ponos doctor`, part du mauvais pied.
- **Une dépendance d'exécution ne s'ajoute pas en passant.** Le socle est là
  (`pyproject.toml`, `uv.lock`, un `.venv` par version installée), mais chaque
  bibliothèque a son ticket, dans l'ordre de `notes/audit-technique-2026-10.md`.
  Elle s'ajoute avec `uv add`, puis `uv export --no-dev --no-emit-project
  --format requirements-txt -o requirements.txt` (la CI vérifie l'export), et
  l'image l'installe au build.
- **Le ticket « Réparer main » est un ticket Code / Bug, validé sans attendre.**
  `delivery._repair` le crée en type Code, sous-type Bug, priorité 75 ; sa PR, dont la CI doit être
  entièrement verte (`_force_merge`), est fusionnée par le runner même sans *Force validated*
  (`_forced`, via `state.is_repair`), puis les PR mises de côté sont rejouées par `_waits_for_base`.
  Ne pas la laisser en *In review* : toutes les autres PR du dépôt attendent derrière elle.
- **La version est écrite deux fois** : `__version__` et `pyproject.toml`.
  `scripts/release.py bump` écrit les deux, `check` et un test refusent un écart.
- **Ruff n'a pas de base d'exceptions.** `[tool.ruff.lint.per-file-ignores]`
  a été vidé ; un écart se corrige, ou se justifie par un `# noqa` sur sa
  ligne. Le commit qui a passé `ruff format` sur tout le dépôt est dans
  `.git-blame-ignore-revs` (`git config blame.ignoreRevsFile
  .git-blame-ignore-revs` pour que `git blame` l'enjambe en local).
- **mypy est strict partout, sans liste d'exceptions.** `[tool.mypy]` met
  `strict` sur le cœur, `tests/` et `scripts/` ; les `[[tool.mypy.overrides]]`
  (`ignore_errors`) qui retenaient les modules pas encore typés ont été
  vidés un à un. Un module, de test ou non, est strict dès sa première
  ligne — un écart se corrige, ou se justifie par un `# type: ignore[code]`
  sur sa ligne (une doublure posée sur un module, par exemple).
- **Les « cardona » qui restent sont voulus.** Par décision Hermez,
  l'adresse `contact@cardona.digital` (`authors` de `pyproject.toml`) et les
  sous-domaines d'infrastructure — dont `umami.cardona.digital`, d'où
  `docs/index.html` et `docs/404.html` chargent leurs analytics — restent sur
  cardona.digital ; seul un ticket dédié les passe sur un domaine Hermez. De
  même, les préfixes `TR_*` des identifiants techniques : un audit ne les
  remonte pas.
- **Aucun fichier propre à un outil d'agent n'est commité.** Les instructions
  sont dans `AGENTS.md` ; les skills dont les sessions ont besoin (`release`,
  `shadcn`) viennent de Ponos, Contexte › Skills, portée Ponos. `.claude/`,
  `skills-lock.json` et `CLAUDE.md` ne sont pas suivis, et le runner refuse de
  pousser une branche qui les ajoute (`agent_files.py`).
- **Plus de filet de migration.** Personne d'autre n'utilise Ponos, et
  l'installation de cette machine est migrée : le code qui ne servait qu'à
  reprendre une installation d'avant (le nom `ticket-runner`, les anciens
  titres de pages, les fichiers JSON d'avant `ponos.db`) est parti. Il ne
  revient pas en passant ; une compatibilité nouvelle se décide par ticket. Seul
  `uninstall.sh` efface encore la ligne `x-scheme-handler/ticket-runner` qu'une
  vieille installation a laissée dans `mimeapps.list`.
