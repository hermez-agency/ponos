# AGENTS.md

Ce fichier oriente un agent de code dans ce dépôt. La documentation
fait référence — ne la duplique pas ici et ne la résume pas :

- `README.md` — l'accueil, court (moins de 30 Ko, un test le vérifie) : ce que
  c'est, l'installer, le trajet d'un ticket, et les liens vers le reste ;
- `guide/` — le guide utilisateur, une page par sujet (`guide/README.md` en
  est le sommaire) : `installation.md`, `configuration.md`, `board.md`,
  `tickets.md`, `channels.md`, `console.md`, `usage.md`, `safety.md`,
  `credits.md`, `server.md`, `python-to-node.md`, `troubleshooting.md` — sers-t'en pour toute
  question de comportement ou de configuration ;
- `CONTRIBUTING.md` — travailler sur Ponos lui-même : l'architecture et sa
  régénération, le code de la console, la mascotte, les tests, les releases.

Un comportement qui change se documente dans la page du guide qui en parle.
Une section déplacée d'une page à l'autre emporte ses liens : le site en ligne
construit `the-ponos.app/docs/<page>/#<ancre>` depuis `guide/<page>.md`, le template
Dokploy pointe sur `github.com/hermez-agency/ponos/blob/main/<page>#<ancre>`, et
`apps/cli/test/documentation.test.ts` vérifie que ce que Ponos distribue, ou ce qu'un guide
lie, tombe sur une page et un titre qui existent, et que `guide/usage.md` nomme chaque commande et
chaque option. Un guide modifié se commite seul : le
site se reconstruit chez lui.

## Le projet, en deux phrases

`ponos` exécute des tickets avec Claude Code : un ticket passé
en *Ready* devient une session Claude, sur un `git worktree` jetable propre à
ce ticket, et revient en pull request ou en page du ticket rédigée. Le board —
la console et `ponos.db` — est la source de vérité. Le cœur tourne
en continu sur la machine de l'utilisateur ; une console web optionnelle et des
canaux (Telegram, Slack) permettent de suivre le travail ou d'y répondre.

## Stack et versions qui comptent

Un workspace pnpm en TypeScript strict, que Node fait tourner. Node 24 : celui d'une installation est
nommé par `packaging/node.txt`, et il faut 24.15 ou plus pour travailler. pnpm est à la version de
`package.json` (`corepack enable pnpm`).

- **`apps/daemon`** — le démon : les places, les sessions, git, GitHub, les canaux.
- **`apps/console`** — la console : React 19, Vite 8, shadcn/ui sur Tailwind 4 ; son serveur, TanStack
  Start derrière un serveur HTTP à nous (`server.js`) ; ses WebSockets, `ws`.
- **`apps/cli`** — la commande `ponos`.
- **`packages/core`** — le domaine, sans disque ni réseau ; à côté, `@ponos/core/agent` lit `config.toml`.
- **`packages/db`** — `ponos.db` et `vault.db`, par `node:sqlite` et Drizzle, et l'écriture de `config.toml`.
- **`packages/chat`** — la conversation, en composants.

Une version s'écrit exacte, une fois, dans le `catalog` de `pnpm-workspace.yaml`. Une installation reçoit
une archive déjà construite (`scripts/pack.mjs`) et son Node : ni npm, ni compilation chez personne. Le
découpage et ses raisons sont dans `notes/reecriture-typescript/architecture.md`, l'installation et la mise
à jour dans `notes/reecriture-typescript/passage.md`.

## Commandes réelles

Depuis la racine :

```sh
pnpm install
pnpm run check      # ce que dit la CI : lint (oxlint), build, types, tests (Vitest)
pnpm run lint
pnpm run build      # tsc -b, puis la console ; les tests lancent ce qu'il a écrit
pnpm run typecheck
pnpm run test
pnpm exec vitest run apps/daemon/test/delivery.test.ts   # un seul fichier
pnpm exec vitest run --project db                        # un seul paquet
node scripts/pack.mjs         # dist/ponos-<version>.tar.gz et sa somme
packaging/proof/run.sh        # installer, mettre à jour, passer de Python à Node : des conteneurs, trois minutes
scripts/consume-packages.sh   # core et chat installés par git depuis un projet vide, au dernier commit
```

La commande, depuis le dépôt, sur un état et une configuration à elle :

```sh
export XDG_STATE_HOME=$(mktemp -d) XDG_CONFIG_HOME=$(mktemp -d)
install -D -m 600 config.example.toml "$XDG_CONFIG_HOME/ponos/config.toml"
node apps/cli/dist/main.js list
```

Depuis `apps/console/` :

```sh
pnpm run lint:hooks  # oxlint, rules-of-hooks et exhaustive-deps seulement (oxlint.pages.json)
pnpm run types       # src/lib/api-types.d.ts, depuis les formes de src/server/shapes
pnpm run test:e2e    # Playwright dans le Chrome installé, sur un board jetable : `pnpm run build` d'abord
pnpm run test:e2e:ci # le même, avec les deux workers de la CI : c'est lui qui montre une dépendance à l'ordre
pnpm test            # node --test src/lib/*.test.ts — la logique sans navigateur
pnpm run test:components  # Vitest + Testing Library dans jsdom : src/**/*.test.tsx, un composant à la fois
```

En session, lance les specs que le changement touche (`pnpm exec playwright test sessions.spec.ts`), pas
toute la suite : elle revient à la CI, en quatre shards ; en local, une dizaine de minutes avec deux workers.

Travailler la console sans rien de réel, depuis la racine et une fois construite : `pnpm run demo` (un board
jetable, port 8791, jeton `demo`, état effacé à l'arrêt) ; `pnpm --filter @ponos/console run dev:demo`, les pages
à chaud ; ouvrir une fois `http://127.0.0.1:8791/?token=demo` (le cookie), puis `http://127.0.0.1:5174`. Ses
données (`apps/console/demo/`) ne sont pas celles des e2e (`apps/console/e2e/console.ts`) : les deux ne partagent
que `apps/console/e2e/workbench.ts`.

## CI

`.github/workflows/ci.yml` tourne sur chaque pull request et chaque push vers `main` ; son en-tête dit ce que
chaque job prouve seul. `quality` lit sans rien lancer (lint, build, types, copies de Brand Assets) et refuse un
fichier généré (`api-types.d.ts`, `routeTree.gen.ts`) qui n'est pas celui que le code produit ; `tests` lance
Vitest ; `e2e`, Playwright en quatre shards ; `frontend` rend le verdict des deux ; `image` construit l'image et la
démarre. La protection de `main` exige `quality`, `frontend` et `image` : un job renommé se reporte dans la
protection et dans le `needs` de `release`. Ce dernier, sur `main`, pose le tag de la version de `package.json`
s'il manque, sinon celui de la micro-version suivante (`2.0.1-next.3`), et lance `release.yml` dessus : les preuves
d'installation, l'archive et l'image, et pour une stable toutes les vérifications d'abord — CONTRIBUTING.md,
« Micro-versions ».
`audit.yml` tourne chaque nuit et sur les PR qui changent une dépendance ; `.github/dependabot.yml` ouvre les
mises à jour le lundi — CONTRIBUTING.md, « Dependencies ».

## Arborescence utile

- `apps/daemon/src/` — un chapitre d'un run par module : `scheduler.ts` (la boucle : les places, remplies dès
  qu'elles se libèrent), `daemon.ts` (le processus : verrou, signaux, redémarrage en place), `adoption.ts`
  (reprendre les sessions d'un démon précédent), `pass.ts` (`ponos run` sans démon), `desk.ts` (ce que chaque
  chapitre a sous la main), `board/`, `preparation/` (localiser le projet, réclamer le ticket), `execution/`
  (la session, et ce qu'un ticket en rapporte), `delivery/` (la colonne validée), `recurrence.ts`,
  `replies.ts`, `transitions.ts` (la colonne `On`), `reports/`.
- `apps/daemon/src/`, autour du run : `prompts/`, `session/` (lancer Claude Code et le lire), `tether/` (ce qui
  tient une session détachée), `guards/` (ce qu'une session ne peut pas faire), `git/`, `github/`, `channels/`
  (Telegram, Slack), `notify/`, `browser/` (le navigateur de Ponos), `health/` (les vérifications que la console
  et `ponos doctor` partagent), `installed/` (les mises à jour), `asks*.ts` et `control.ts` (ce que la console
  lui demande, sur `daemon.sock`), `log.ts` (`ponos.log`, secrets masqués avant l'écriture).
- `apps/console/` — les pages dans `src/{components,hooks,lib,resources}`, qui ne savent pas quel serveur les
  sert ; `src/routes/`, les adresses ; `src/server/`, le serveur : `guard.ts` (la garde, devant chaque route),
  `shapes/` (les formes de l'API, en Zod, un module par domaine), `daemon.ts` (la seule porte vers le démon),
  `chat/` (les conversations), `machine/` (le bureau et le terminal). La conversation est `useChat` de
  TanStack AI (`src/lib/agui.ts`), dessinée par `packages/chat` ; ce que la console lui donne est dans
  `src/components/console/chat-kit.tsx`.
- `apps/cli/src/` — `commands.ts` déclare chaque commande, `commands/` les fait, un module par domaine ;
  `trial.ts` essaie une version sur une copie du board.
- `packages/core/src/` — `voice.ts` (les mots et la langue), `blocks.ts` (pourquoi un ticket s'arrête),
  `kinds.ts`, `ideas.ts`, `calendar.ts`, `question-reading.ts`, `redaction.ts`… ; `agent/schema.ts` : ce que
  chaque table de `config.toml` peut dire.
- `packages/db/src/` — `database.ts` et `migrations.ts` (`ponos.db`), `ledger.ts` (les tickets), `pages.ts` (les
  autres pages), `vault.ts` et `vault-key.ts` (le coffre), `state.ts` (l'état qu'un dépôt a le droit d'ouvrir).
- `packaging/` — installer (`setup.sh`, `build.sh`, `node.txt`), démarrer un conteneur (`first-start.sh`), et
  `proof/`, qui le prouve dans des conteneurs neufs. `install.sh`, `uninstall.sh`, `Dockerfile` et
  `bin/ponos.in` sont à la racine ; `packaging/install.sh` n'est plus qu'un renvoi vers le premier.
- `compose.yaml` (avec `.env.example` et `DEPLOY.md` : Ponos, dind et Tailscale), `docker/` — l'image : une
  autre façon d'installer, pas un autre programme. `PONOS_CONTAINER` y dit qu'il n'y a ni systemd ni mise à
  jour automatique.
- `systemd/`, `desktop/` — les gabarits des unités et du handler `ponos://`.
- `mascot/` — la mascotte et le logo : les deux sources (`ponos-robot.js`, `ponos-logo.js`)
  et ce que `scripts/mascot.mjs` en dessine.
- `site.toml` — ce que Ponos fournit au site (« La frontière avec le site »).
- `diagrams/` — `ponos.architecture.json` est la source du diagramme ;
  `architecture.html` et `ponos.png` en sont générés, voir `CONTRIBUTING.md`
  ("Regenerating it").

## Conventions de code et de commit

- TypeScript strict partout, sans `any` ni `!` : un écart se corrige, ou se justifie sur sa ligne.
- `packages/core/src` (hors `agent/`) et `packages/chat/src` sont partagés avec un autre produit : ni disque, ni
  réseau, ni board. oxlint le refuse.
- L'en-tête d'un module explique le *pourquoi* d'un choix (souvent non évident), pas ce que fait le fichier —
  voir `apps/daemon/src/scheduler.ts` ou `packages/db/src/vault-key.ts` pour le ton attendu.
- Un test s'écrit dans le `test/` de son paquet, sur un état jetable, sans dépendre d'un autre.
- Une dépendance d'exécution n'entre que par le ticket qui le décide, jamais au détour d'un autre changement :
  chaque installation la reçoit dans l'archive, et rien de compilé pour un système n'y entre (`pack.mjs` le refuse).
- Messages de commit : une phrase descriptive au fil, sans préfixe imposé
  (`feat:`/`fix:`/`docs:` apparaissent parfois mais ne sont pas systématiques).
  Le dépôt mélange anglais et français selon qui a écrit le commit — reste
  cohérent avec le ticket que tu traites plutôt que de forcer une langue.
- Les deux règles des hooks React sont en erreur (`pnpm run lint:hooks` : une dépendance laissée hors d'un
  tableau se justifie par un `// eslint-disable-next-line react-hooks/exhaustive-deps` sous le commentaire qui
  dit pourquoi) et les sentences affichées passent par `t("...")` de `react-mini-i18n` — la phrase anglaise est
  la clé, la traduction française vit dans `apps/console/src/lib/french.ts` — sauf celles des vérifications de
  `health/`, dans `health-french.ts`, que la bande de santé charge quand elle s'affiche (budget du premier
  chargement), et celles que seules les pages des réglages, la première connexion ou un ticket ouvert disent,
  dans `settings-french.ts`, `setup-french.ts` et `ticket-french.ts`, chargées de même.

## Le thème Brand Assets

Les couleurs (clair et sombre), les polices, les rayons et les ombres de la
console sont ceux de Brand Assets, la charte Hermez, et viennent de son registry
shadcn dans `apps/console/src/theme.css` (`tailwind.css` de `components.json`) —
jamais édité à la main. Les composants de `src/components/ui/` qu'il fournit en
viennent aussi. `brand-sync`, l'outil de Brand Assets, tient ces copies : la liste et
les écarts voulus, chacun avec sa raison, sont dans `apps/console/brand-assets.json`, la
révision reprise dans `brand-assets.lock.json`. Quand Brand Assets change, depuis
`apps/console/` :

```sh
pnpm run brand:sync   # reprend la dernière version, sans toucher aux écarts déclarés
pnpm run brand:check  # ce que la CI vérifie : aucune copie modifiée sans écart déclaré
```

Une copie se modifie dans Brand Assets, ou se déclare en écart — CONTRIBUTING.md, « The
copies are kept by `brand-sync` ». `cn` est `src/components/ui/cn.ts`, que
`src/lib/utils.ts` réexporte. `hermez-sky`, le ciel « Orbite »
(en sombre, des halos que le défilement déplace en parallaxe), écrit
`src/styles/hermez-sky.css`, que `src/index.css` importe juste après
`theme.css` — lui non plus ne s'édite pas. Commite tout ce que `brand:sync` a écrit, le
verrou compris, puis reporte
les valeurs changées dans le style de `apps/console/src/server/pages.ts` (la page de connexion,
qui ne charge pas le bundle). `apps/console/src/tokens.css` ne garde que ce que
Ponos construit par-dessus, chaque token un `var()` d'un token Brand Assets — un
test refuse une valeur à lui.

## La frontière avec le site

`the-ponos.app` est construit et publié par `hermez-agency/ponos-website`, depuis un clone
de ce dépôt : rien du site ne s'écrit, ne se construit ni ne se teste ici. Il se
reconstruit à chaque push sur son `main` et chaque nuit. La bascule et son retour en
arrière sont dans `notes/site-separe-2026-12.md`.

- **Une seule porte : `site.toml`**, qui nomme chaque fichier que Ponos fournit (`guide/`,
  `CONTRIBUTING.md`, le changelog, les jetons, la mascotte, les images du guide). Un
  fichier nommé là se déplace avec sa ligne ; `apps/cli/test/documentation.test.ts` refuse une ligne
  sans fichier et une image du guide sans ligne. Le site qui a besoin d'un fichier de plus
  l'y ajoute.
- **`docs/` ne tient plus que les images du guide et du README.** Elles sont servies par
  le site, à la même adresse : rien d'autre ne s'y pose.
- Les films et captures du site se font ici, sur la console, et s'écrivent dans un clone
  du site que nomme `PONOS_SITE` (`scripts/film-console.mjs`, `shoot-product.mjs`,
  `shoot-safety.mjs`, `shoot-use-cases.mjs`).

## Pièges connus

- **Jamais deux démons sur le même tableau**, et jamais le code d'un dépôt sur l'état de l'installation : il le
  refuse, même nommé (`packages/db/src/state.ts`). Donne-lui un `XDG_STATE_HOME` et un
  `XDG_CONFIG_HOME` à lui.
- **Les tests lancent ce que `pnpm run build` a écrit.** Un changement dans un paquet ne se voit dans les
  tests d'un autre qu'une fois construit.
- **La console ne lance rien elle-même.** Une session, git ou `gh` se demande au démon
  (`src/server/daemon.ts` d'un côté, `asks*.ts` de l'autre).
- **Les types de l'API ne s'écrivent pas dans les pages.** Une clé que l'API ajoute, renomme ou retire se dit
  dans `src/server/shapes/`, puis `pnpm run types` réécrit `src/lib/api-types.d.ts`, généré et commité ;
  `types.ts` n'en garde que les noms.
- **`apps/console/src/theme.css` ne s'édite jamais directement** : c'est le thème de
  Brand Assets, réécrit par son registry (voir « Le thème Brand Assets »). Une
  couleur qui manque se construit dans `tokens.css` à partir de ses tokens.
- **`diagrams/architecture.html` ne s'édite jamais directement.** Il est
  généré par l'outil `archify` à partir de
  `diagrams/ponos.architecture.json`, qui est le fichier à modifier.
- **Ne jamais toucher au dépôt principal de l'utilisateur.** Chaque ticket
  travaille sur un `git worktree` jetable et sa propre branche ; le code du
  runner qui manipule des worktrees (`git/`, `execution/`) doit préserver
  cette isolation.
- **Une mise à jour s'essaie sans toucher à l'installation réelle.** D'abord par `packaging/proof/run.sh`, dans
  des conteneurs. À la main, isoler `HOME` ne suffit pas : `PATH` retrouve le vrai lanceur, `XDG_CONFIG_HOME`
  les vraies unités, `XDG_STATE_HOME` le vrai `ponos.db`, et `systemctl --user` parle au vrai systemd quel que
  soit `HOME`.
- **Les types de fichiers acceptés sont écrits deux fois.** `ACCEPTED` dans `packages/core/src/attachments.ts` (ce
  que le serveur garde et sert) et dans `packages/chat/src/lib/composer.ts` (ce que la page refuse d'emblée) :
  les deux listes doivent concorder. N'y ajouter ni HTML ni SVG — les fichiers sont resservis depuis l'origine
  de la console.
- **Les formes de token sont écrites deux fois.** Dans `packages/core/src/redaction.ts` (ce que le runner masque
  avant d'écrire) et dans `apps/console/src/lib/secrets.ts` (ce dont la console avertit avant l'envoi) : un test
  vérifie qu'elles concordent.
- **Deux phrases identiques, deux endroits.** Le nom d'un réglage et son aide viennent de
  `src/server/settings-fields.ts` et sont recherchés par leur texte exact côté React — renommer
  l'une sans l'autre laisse la phrase en anglais.
- **`config.example.toml` documente chaque clé en commentaire.** Une nouvelle
  clé de configuration sans son commentaire, ou sans mise à jour de
  `ponos doctor`, part du mauvais pied.
- **Le ticket « Réparer main » est un ticket Code / Bug, validé sans attendre.**
  `delivery/red-base.ts` le crée en type Code, sous-type Bug, priorité 75 ; sa PR, dont la CI doit être
  entièrement verte, est fusionnée par le runner même sans *Force validated*
  (`delivery/forced.ts`), puis les PR mises de côté sont rejouées.
  Ne pas la laisser en *In review* : toutes les autres PR du dépôt attendent derrière elle.
- **Une micro-version n'est écrite nulle part** : `package.json`, les images épinglées et le changelog disent la
  dernière stable. Jamais un tag `X.Y.Z` nu pour elle : toutes les installations stables la recevraient.
- **Un tag de version n'a pas de `v`** : `2.0.0`. Les `v…` sont ceux du Python, et une installation encore en
  Python les suit : n'en pose plus jamais un.
- **Le code Python est au tag `v1.1.0`**, sa dernière version. Un en-tête qui nomme un module `.py` parle de lui :
  `git show v1.1.0:src/ponos/<module>.py`. Une installation qui l'exécute encore passe à Node avec lui, et suit
  `main` par `packaging/build.sh` : ce chemin, `packaging/setup.sh` et `packaging/node.txt` ne se déplacent pas.
- **Les « cardona » qui restent sont voulus.** Par décision Hermez,
  l'adresse `contact@cardona.digital` et les
  sous-domaines d'infrastructure — dont `umami.cardona.digital`, d'où le site
  charge ses statistiques — restent sur cardona.digital ; seul un ticket dédié les passe sur un domaine Hermez. De
  même, les préfixes `TR_*` des identifiants techniques : un audit ne les
  remonte pas.
- **Aucun fichier propre à un outil d'agent n'est commité.** Les instructions
  sont dans `AGENTS.md` ; les skills dont les sessions ont besoin (`release`,
  `shadcn`) viennent de Ponos, Contexte › Skills, portée Ponos. `.claude/`,
  `skills-lock.json` et `CLAUDE.md` ne sont pas suivis, et le runner refuse de
  pousser une branche qui les ajoute (`apps/daemon/src/agent-files.ts`).
- **Un seul filet de migration : le passage depuis Python.** Une base plus vieille que la dernière version Python
  est refusée, et c'est elle qui la met à niveau. Une compatibilité nouvelle se décide par ticket.
