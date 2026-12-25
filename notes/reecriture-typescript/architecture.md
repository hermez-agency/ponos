# Réécriture TypeScript : l'architecture

Décidé le 24/12/2026 (PON-866), sur le Python de `01a0b70ed`. Ce qui est porté, et par quel
ticket, est dans [parite.md](parite.md). Une décision d'ici qui ne tient plus se corrige ici,
avec sa raison.

## En bref

- Deux processus, comme aujourd'hui : la **console** (TanStack Start) et le **démon** (Node).
  `ponos.db` reste la vérité entre les deux.
- **Node 24.15 ou plus**, SQLite par `node:sqlite`, sans module natif à compiler.
- `core` et `chat` sont partagés avec Ponos Chat par une **dépendance git figée sur un commit**,
  sans npm ni release.
- Le Python reste le produit livré jusqu'à la bascule. Le nouveau code refuse son état.

## Le découpage

| Paquet | Ce qu'il tient | Il n'importe jamais |
| --- | --- | --- |
| `packages/core` | le domaine : types et schémas, contexte, langue, identifiants, dates, expurgation | un module `node:`, le réseau, `db` |
| `packages/db` | `ponos.db` et `vault.db`, les migrations, l'état sur le disque | `chat`, une app |
| `packages/chat` | la conversation en composants React | `node:`, `db`, une notion de ticket ou de solde |
| `apps/console` | les pages, l'API HTTP, le flux, MCP et OAuth | `apps/daemon` |
| `apps/daemon` | le planificateur, les sessions, git et GitHub, les canaux | React |
| `apps/cli` | la commande `ponos` | React |

- **Les règles métier vivent dans `core` et `db`, jamais dans une page ni une route.** Une route
  valide, appelle, répond.
- **`core` a deux entrées** (PON-869) : `@ponos/core`, qui s'importe dans un navigateur, et
  `@ponos/core/agent`, qui lit la configuration et les chemins de l'installation et que Ponos
  Chat n'importe pas. Le code de la seconde va dans `packages/core/src/agent/`, avec son propre
  `tsconfig.agent.json`, le seul des deux à connaître les types de Node.
- Ces frontières se vérifient : `.oxlintrc.json` refuse `node:*`, `process` et `fetch` dans
  `core` et `chat`, et leur `tsconfig` n'a pas les types de Node. Un test construit `core` avec Vite
  et l'exécute là où rien de Node n'existe.
- **`packages/*` et les deux apps Node se compilent avec `tsc -b`** vers `dist/` ; les apps
  importent ce `dist`, le même que reçoit un projet extérieur. La console se construit avec Vite.
- **`frontend/` n'est plus que la coquille de la console livrée** (PON-873) : ses pages sont dans
  `apps/console`, et il les construit pour Python. Il part à la bascule.

## Ce qui remplace les bibliothèques Python

| Python | TypeScript | Pourquoi |
| --- | --- | --- |
| FastAPI | les routes serveur de TanStack Start | décidé pour toute la réécriture ; les adresses et les réponses ne changent pas |
| uvicorn | `apps/console/server.js`, un serveur HTTP Node à nous (`srvx`) | la garde doit passer avant toute route, et Start ne sert pas de WebSocket |
| wsproto | `ws`, branché sur l'`upgrade` de ce serveur | seuls le bureau et le terminal en ont besoin ; le refus se dit en HTTP, avant l'ouverture |
| playwright | `playwright-core` | le même navigateur ; il ne télécharge rien à l'installation, et ne se charge que pour s'en servir |
| pydantic | Zod 4 | une déclaration donne le type, la validation et le JSON Schema (`z.toJSONSchema`), dont `/openapi.json` et les outils MCP ont besoin ; `config.toml` fait exception, voir plus bas |
| httpx | le `fetch` de Node, derrière un seul module | la politique de `http.py` se porte : ce qui se rejoue, et ce qui ne se rejoue jamais |
| cryptography | `node:crypto` | AES-256-GCM pour le coffre, ECDH, HKDF et ECDSA pour Web Push |
| `hashlib.scrypt` | `node:crypto` | le même digest, `scrypt:n:r:p:sel:empreinte` |
| `tomllib` | `smol-toml` | sans dépendance |
| `sqlite3` | `node:sqlite` et Drizzle | voir plus bas |
| `argparse` | `apps/cli/src/arguments.ts`, un lecteur à nous | `parseArgs` de Node n'a ni sous-commandes, ni aides, ni abréviations ; des scripts lisent ces mots et ces codes de sortie, comparés un à un au Python |
| `zoneinfo` | `Intl` | compris dans Node |
| pytest et nos lanceurs | Vitest | un seul lancement pour tout le nouveau code |

Vérifié le 24/12/2026 : Node ouvre une entrée du coffre scellée par `vault_store.py`, retrouve un
digest de `passwords.py`, et `smol-toml` lit `config.example.toml` comme `tomllib`, toutes ses
clés décommentées comprises. Le format du coffre de Python colle l'étiquette GCM (16 octets) à la
fin du texte chiffré ; Node la demande à part.

Une bibliothèque de ce tableau entre avec le ticket qui s'en sert, pas avant.

## Lire la configuration

- **`config.toml` se lit avec des lecteurs à nous, pas avec Zod** (`packages/core/src/agent/`). Ce
  fichier a ses propres règles : des valeurs hors bornes ramenées à la borne, des mots tolérés,
  des clés retirées nommées avec leur remplaçante, et une ligne citée dans chaque erreur. Zod n'y
  aurait gardé que la forme, et chaque règle aurait été une exception.
- **`load` reçoit les secrets, il ne va pas les chercher.** Le coffre est dans `packages/db`, que
  `core` n'importe pas. L'argument est obligatoire, pour que personne ne lise une configuration
  sans clés en croyant les avoir. Dans l'ordre : ce que le coffre donne, puis l'environnement.
- **L'écriture est dans `packages/db`** (`config-file.ts`, `conversion.ts`) : un secret part au coffre,
  et les chemins des projets dans la base. Le verrou est celui du Python, sur le même fichier : deux
  enregistrements faits de chaque côté s'attendent. Le texte est chargé pour de vrai avant de
  prendre la place du fichier.
- Les clés de la configuration et les champs lus de la base gardent leur orthographe
  (`max_concurrent`) : ce sont les mots du fichier, de l'API et de la base, et les traduire ferait
  deux vocabulaires.

## Node et SQLite

**Node 24.15 au minimum** : c'est la version de la CI et de la machine de développement, elle lit
le TypeScript tel quel et `node:sqlite` y est sans drapeau. Node 26 est la LTS active depuis
octobre 2026, mais ses binaires veulent `libatomic`, absente d'un Ubuntu nu : l'installation embarque
**Node 24.24.0** (`packaging/node.txt`), maintenu jusqu'en avril 2028.

**`node:sqlite` plutôt que `better-sqlite3`** : le second est un module natif, à télécharger ou à
compiler pour chaque version de Node et chaque machine. L'installation de Ponos ne demande aucun
compilateur, et ne doit pas commencer. Le prix : l'API est encore « release candidate » dans
Node 24, et seul Drizzle 1.0 la connaît, lui aussi en version candidate (`1.0.0-rc.6`). Tout passe
par `packages/db` : en changer ne toucherait que lui.

Ce que `db.py` impose et que `packages/db` garde :

- WAL, `busy_timeout` à 5 s, `synchronous = NORMAL`, clés étrangères, et `BEGIN IMMEDIATE` pour
  toute transaction qui écrit ;
- les migrations connues par leur nom dans la table `migrations`, et `user_version` ;
- une transaction dans une autre en fait partie, et aucune ne contient d'`await` ;
- un fichier créé en `0600` avant que SQLite ne l'ouvre, pour que `-wal` et `-shm` le soient aussi.

`node:sqlite` est synchrone : une requête lente bloque tout le processus, là où le Python servait
chaque route dans son fil. Le démon et la console étant séparés, ils ne se bloquent pas entre eux.

**Les migrations du Python ne sont pas réécrites.** Une base déjà à jour s'ouvre sans être touchée,
une base neuve reçoit le schéma d'arrivée d'un coup (`baseline.ts`) avec le nom de toutes les
migrations passées, et les migrations du TypeScript (`MIGRATIONS`, vide jusqu'à la bascule) prennent
la suite, une copie du fichier faite avant. Une base plus ancienne est refusée : c'est au Python de
la mettre à jour avant la bascule. Porter 72 migrations que toutes les installations ont passées
aurait été du code écrit pour ne jamais servir.

**Jusqu'à la bascule, une table change dans `db.py`.** `python3 scripts/db_schema.py` réécrit ensuite
`baseline.ts` et `schema.ts` ; un test échoue si on l'oublie.

**Piège de Drizzle** : un nombre calculé par un fragment `sql` revient en `BigInt`. Toujours
`.mapWith(Number)`.

**Les deux programmes sur une même base** : `test/interop.test.ts` écrit chaque table avec l'un et la
relit avec l'autre, coffre compris. Il lance le Python du dépôt, et reste tant que le Python est livré.

## La console et le démon

| Ce qui passe | Par où | Pourquoi |
| --- | --- | --- |
| les tickets, les statuts, les réglages d'un projet, la cloche | `ponos.db` | un ordre écrit pendant que le démon est arrêté n'est pas perdu |
| « regarde maintenant », « redémarre » | HTTP sur un socket Unix, `daemon.sock`, dans l'état, en `0600` | une réponse dit que le démon a entendu |
| arrêter une session, lui parler | des fichiers de l'état (`stops/`, `steering/`) | la session survit au démon, et ses hooks les lisent sans lui |
| ce que fait une session | son journal, suivi par la console | déjà écrit, dix fois par seconde |

**Le socket remplace `SIGUSR1`.** Node réserve ce signal à son débogueur : reçu avant que le démon
n'ait posé son écouteur, il ouvre un port de débogage sur `127.0.0.1:9229`, par lequel tout
compte de la machine peut exécuter du code. Constaté ici. `--disable-sigusr1` évite cela mais
rend aussi le signal inutilisable. `SIGTERM` et `SIGINT` gardent leur sens. Le socket est écrit et
testé (`apps/daemon/src/control.ts`).

## La porte de la console

`apps/console/src/server/` tient la porte, `src/routes/` les adresses (PON-871).

- **La garde passe avant tout**, fichiers construits compris : `server.js` lance notre serveur HTTP,
  `guard.ts` décide, puis Start sert la route. Une route est protégée parce qu’elle est une route,
  sans rien avoir à demander. La console, et qui demande, lui arrivent par le `context` de Start.
- **Le routeur lit l’adresse que la garde a lue.** Elle est décodée une fois, puis rendue écrite
  d’une seule façon ; une adresse qui se lirait de deux façons (`//`, un `..` derrière un `%2F`) ne
  mène nulle part. Le routeur est aussi sensible à la casse, ce que TanStack Router n’est pas de
  lui-même : `/API/accounts` aurait sinon contourné le rôle demandé pour `/api/accounts`.
- **Une route s’écrit avec `answered`** (`answers.ts`) : il traduit les erreurs en réponses, et
  répond 404 aux méthodes que l’adresse ne prend pas. Sans lui, Start dessinerait une page.
- **Un seul bundle pour les routes et la porte**, `src/server.ts` : `serve` en sort. Construits à
  part, une erreur levée par l’un ne serait pas de la classe que l’autre attend.
- **Le contrat** (`test/contract.test.ts`) lance la console Python et la console construite sur un
  même tableau jetable, leur pose les mêmes questions et compare statut, en-têtes et corps. Une
  route portée y ajoute sa ligne, avec le statut attendu : deux consoles qui refusent tout se
  ressemblent aussi. `test/door.test.ts` porte les cas qui demandent d’avancer l’horloge.

## Écrire depuis la console, et le direct

Toujours dans `apps/console/src/server/` (PON-872).

- **Une route valide, appelle et répond.** La règle est dans `core` ou `db`. Un refus est un
  `Invalid` (400, avec son champ), une absence un `NotFound` (404) : `answered` en fait la réponse.
- **Un déplacement passe par une file** (`outbox.ts`), gardée sur le disque, une ligne par ticket :
  la route répond tout de suite, l’écriture se réessaie, et une carte que quelqu’un d’autre a
  déplacée entre-temps n’est pas écrasée. Le reste s’écrit sur-le-champ.
- **Le démon est une interface** (`daemon.ts`), sur son socket : `wake` ; ce qui prend une session ou
  un compte GitHub (`findIdeas`, `scoreIdeas`, `pullRequest`), qu’il est seul à lancer ; et `stop`,
  qui ne répond qu’une fois la session arrêtée et son travail gardé ou jeté. Sans démon, `stop` est
  refusé et le ticket reste où il est. Les tests en donnent une doublure à `serve`.
- **Une conversation est à la console, son tour au démon** (PON-890). La console tient la liste, la file, Stop, les places et
  l’historique (`server/chat/`) ; le démon lance la session (`conversation.ts`) sans lui donner de place sur le tableau. Il
  la raconte en répondant à `POST /chat/turn` : une ligne de JSON par événement, puis `done` ou `failed`. L’en-tête part
  tout de suite, pour que Stop (`/chat/stop`) ne puisse pas arriver avant le tour ; une connexion fermée l’interrompt.
- **D’où vient une écriture se lit dans la requête** (`origin.ts`, un `AsyncLocalStorage` ouvert par `answers.ts`) : la règle
  qui écrit n’a pas à le savoir, `touching` en fait une carte sous la réponse qui l’a demandée.
- **Ce que la machine sait passe aussi par lui** (PON-889) : où est un projet, l’`origin` d’un dossier, les
  worktrees à retirer, le Chromium de Ponos, le reste de l’abonnement. Pour une lecture, `orWithout` laisse le
  champ vide quand il est arrêté : la page s’ouvre. Ce que les deux programmes lisent eux-mêmes est dans les
  paquets : Docker et Chrome (`core/src/agent/`), les règles de garde (`@ponos/core/guard-rules`), la version
  installée et la dernière trouvée (`@ponos/db/versions`).
- **Une mise à jour lancée de la page** (`upgrade.ts`) : le démon regarde et installe (`update/look`,
  `update/install`), sous le verrou de ses propres mises à jour ; la console attend, raconte et se relance la
  dernière. Rien de ce que la page envoie ne choisit ce qui est installé.
- **GitHub, le disque, Orca, les notifications et la première connexion** (PON-891) lui demandent de même :
  `asks-github.ts`, `asks-machine.ts` et `asks-setup.ts`, réunis par `asks.ts`. Les clés et les comptes restent chez lui.
- **Les formes de l’API** (`shapes/`, en Zod) font `/openapi.json` (`openapi.ts`). Jusqu’à la bascule, une forme
  change dans `web/answers/`, et `python3 scripts/api_shapes.py` les réécrit ; un test échoue si on l’oublie.
- **Les champs des réglages** (`settings-fields.ts`) sont une description, comme `web/settings.py` : un réglage
  ajouté à `config.toml` et absent de là fait échouer `test/settings.test.ts`.
- **Le flux** : `hub.ts` numérote et garde de quoi rattraper une coupure, `watch.ts` regarde les
  journaux, la cloche et la pause chaque seconde tant que quelqu’un écoute, `events.ts` en fait une
  réponse, masquée. Un état (le tableau, les sessions, la pause) est rendu tel qu’il est
  maintenant ; seules les étapes sont rejouées.
- **Le tableau** (`board.ts`) est lu en entier dans `ponos.db` : ce qu’une carte dit et qui n’est pas
  dans sa ligne (blocage, checks, durée, estimation) se demande à la base une fois pour toutes les
  cartes, jamais carte par carte. `GET /api/board` et le flux partagent la même lecture, par
  `BoardSource`.
- **Décider** (`decisions.ts`) lit la carte et applique le choix : la consigne est écrite avant que le ticket
  ne bouge, pour que la session suivante la lise. **`ideas.ts` et `idea-plan.ts`** trient les idées et règlent
  leur passage, **`schedules.ts`** lit et écrit les récurrences (PON-887, `test/deciding.test.ts`).
- **Le contrat des écritures** (`test/writes.test.ts`) donne à chaque console sa copie du même
  tableau, leur dit la même chose, puis compare les réponses et **toutes les tables**. Un identifiant
  tiré au hasard est apparié avec celui d’en face (`test/twins.ts`). `test/stream.test.ts` coupe le
  flux et le reprend, des deux côtés.

## Les pages : une source, deux builds

Écrit par PON-873. Les pages, leurs tests et leurs outils sont dans `apps/console` ; deux builds en
sortent, et `bundle.ts` tient ce qu’ils partagent (alias, service worker, découpage).

| | Le livré | Le nouveau |
| --- | --- | --- |
| Build | `frontend/`, vers `src/ponos/web/static` | `apps/console`, vers `dist/` |
| Entrée | `src/main.tsx` | TanStack Start : `src/routes/`, `src/router.tsx` |
| Serveur | `web/app.py` | `src/server/` |
| Ce qui est dessiné | `Page`, dans `src/page.tsx` | la même |

- **Le serveur n’envoie que le document.** Tout ce qu’une page montre dépend du navigateur (langue,
  thème, colonnes) et du flux : les routes sont en `ssr: false`, et `drawn.tsx` retire les pages du
  bundle du serveur.
- **La racine dessine la page, pas les routes.** La première connexion réécrit son adresse de `/` à
  `/setup` ; une page dessinée par une route repartirait de zéro à ce moment-là.
- **Une page se lit dans la chaîne de requête** (`?view=…`), comme avant : React Resource View résout
  l’adresse, TanStack Router tient l’historique. Côté serveur, le routeur ignore la requête : Start
  la réécrit à sa façon, et redirigerait l’adresse vers elle-même sans fin.
- **`marks.ts` écrit sur `<html>`** ce que le Python y écrivait : le rôle, la langue, la première
  connexion, une adresse inconnue. Le demander par l’API ferait clignoter la page.
- **Mêmes adresses pour les fichiers** : `/static/…` et `/sw.js`. Une application installée les
  retrouve le jour de la bascule. Le manifeste, le service worker et la page hors ligne se lisent sans
  être connecté : le navigateur les demande sans le cookie.
- **Deux `tsconfig`.** Les pages gardent `strict`, avec lequel elles ont été écrites ;
  `noUncheckedIndexedAccess` et `exactOptionalPropertyTypes` y feraient 331 erreurs, à corriger pour
  elles-mêmes et non au détour d’un déménagement. Le serveur a les deux (`tsconfig.server.json`).
- **Tailwind et le dédoublonnage partent de la racine du build**, qui n’est pas la même des deux
  côtés. `index.css` nomme donc sa source, et `frontend/package.json` déclare les paquets de `DEDUPE`.
  Sans cela, la feuille livrée perd 680 classes et les icônes viennent en double.
- **Les tests e2e se passent devant les deux** : `PONOS_E2E_CONSOLE=python` pour la livrée, la
  nouvelle sinon. Tant qu’il manque des routes, `e2e/bridge.ts` met la console Python derrière la
  nouvelle : une adresse de l’API pour laquelle celle-ci n’a pas de route est demandée à l’autre, sur le même
  tableau jetable. Une route portée est donc testée le jour où elle arrive. Il joint aussi les deux flux,
  et `behind.py` fait relire la base à la console Python à chaque fois : elle n’est plus seule à
  écrire. Ce que la nouvelle console demande au démon (trouver des idées, répondre à une conversation), le pont y répond avec
  le code du démon, sur son socket et sans planificateur : aucun ticket de ces tableaux n’est lancé.
  Ce pont ne sert qu’aux tests, et disparaît avec la dernière route.

**Le poids du premier chargement** (JavaScript et CSS, compressés) : 507,8 ko pour la console livrée,
comme avant le déménagement, et 522,0 ko pour la nouvelle. Les 14 ko de plus sont la partie de
TanStack Start qui tourne dans le navigateur (`router` 35,1 → 46,5 ko, `start` 0,4 → 2,8 ko) ; les pages
pèsent pareil.

## Ce que Node ne sait pas faire seul

À lire avant PON-875, PON-876 et PON-878 :

- **Le verrou du planificateur.** `state.scheduling` tient un `flock` sur `scheduler.lock`, et Node
  n'a pas `flock`. Le processus ouvre donc lui-même le fichier, et `flock(1)` (`util-linux`) pose le
  verrou sur ce descripteur puis s'en va (`packages/db/src/lock.ts`) : aucun lanceur n'est nécessaire.
  C'est le même fichier : un démon Python et un démon TypeScript s'excluent, dans les deux sens, ce que
  `daemon.test.ts` vérifie avec le vrai `ponos daemon`.
- **Se remplacer sur place.** `process.execve` garde le pid, comme `os.execv` ; encore expérimental dans
  Node, il est essayé par `daemon.test.ts`.
- **Les sessions adoptées.** Après un `execve`, Node ne connaît plus les enfants de l'image
  précédente et ne les récoltera pas : `kill(pid, 0)` répond « vivant » pour un zombie. L'adoption
  se fie au fichier `<journal>.code` et à `/proc/<pid>/stat`, pas au seul pid.
- **Le terminal.** Il n'y a pas d'`openpty` dans Node, et `node-pty` est un module natif, à compiler ou à
  télécharger pour chaque machine. `script(1)` (`util-linux`, comme `flock`) en ouvre un et le tient ;
  `stty -F` lui donne sa taille (`apps/console/src/server/machine/shell.ts`).

## Git, GitHub et la livraison

Écrit par PON-874, dans `apps/daemon/src/` :

- **Aucun processus lancé ne bloque le démon.** git, `gh` et Docker passent par `run` (`shell.ts`),
  asynchrone. Ce que l'attente permet se paie : entre une question à GitHub et l'écriture qui la
  suit, le tableau a pu changer, et il est relu.
- **Une file par dépôt, `writing`** (`git/repository.ts`) : tout ce qui écrit dans un `.git` la
  prend, et une écriture dans une autre en fait partie.
- **`GitHub`** (`github/github.ts`) sait par quel accès un dépôt se travaille : l'App, un jeton ou un
  compte de `gh`. On le passe à qui en a besoin, il n'est pas un état du module.
- **Un chapitre dit ce qu'il attend du run par une interface**, là où le Python partageait `self` :
  `Desk` (`desk.ts`), et `DeliveryDesk`, `ReviewDesk` et `CleanupDesk` par-dessus. PON-875 fournit
  les sessions, PON-876 le reste. `ReviewDesk` suppose que la relecture ne peut rien écrire, que la sortie
  de la CI est masquée et que ses deux sessions sont comptées. `MergeLine` vit aussi longtemps que le
  démon, un `Resolver` le temps d'une passe.
- **Le hook des garde-fous est un programme à part** (`guards/main.ts`), qui charge le moins possible :
  il démarre avant chaque outil d'une session. Il passe par `@ponos/db/disk`, l'écriture privée sans
  SQLite. L'assistant qui donne un jeton à `git` et `gh` (`github/helper.ts`) en est un autre.
- **Aucun test ne joint GitHub.** Le faux `gh` (`test/fake-gh.ts`) fusionne pour de vrai, dans un
  dépôt nu du dossier du test. `journey.test.ts` suit un travail du worktree au nettoyage.

## Les sessions

Écrit par PON-875, dans `apps/daemon/src/` :

- **`session/` est la session elle-même**, un module par moment : la ligne de commande
  (`arguments.ts`), l'environnement (`environment.ts`), le départ (`launch.ts`), la lecture du flux
  (`stream.ts`, `follow.ts`), la fin et ce qu'elle veut dire (`ending.ts`, `refusals.ts`). `runSession`
  (`run.ts`) les enchaîne.
- **Une session survit au démon qui l'a lancée.** `tether/main.ts` la tient, écrit son journal et son
  code de sortie ; son `Handle` (`handle.ts`), gardé dans la base, suffit au démon suivant pour
  reprendre la lecture depuis le début du journal. Il n'importe rien de Ponos : une mise à jour ne
  peut pas le casser en vol.
- **Le prompt ne passe jamais par la ligne de commande**, et un secret est masqué avant d'être écrit
  dans le journal, par `tether` lui-même.
- **Lire n'est pas décider.** Ce qui comprend un texte (étapes, question, plan, résultat, fils de
  commentaires) est dans `core`, sans disque ; ce qui se garde (mémoire, notes, skills, réponses) est
  dans `db`.
- **Les consignes (`prompts/`) sont celles du Python, au caractère près.** `prompts.test.ts` demande les
  mêmes au Python du dépôt et compare : une phrase changée d'un seul côté fait échouer la CI.
- **Des flux enregistrés servent de référence** (`test/streams/`) : de vraies sessions, dont chaque lettre
  et chaque chiffre ont été tirés au sort. Les deux programmes en lisent les mêmes étapes, le même coût et
  la même fin. Le faux `claude` (`test/fake-claude.ts`) joue le reste.

## La préparation et les comptes rendus

Écrit par PON-886, dans `apps/daemon/src/` :

- **`preparation.ts` va d'un ticket prêt à un ticket pris** : son projet, son texte, son titre, son type,
  son modèle, ses accès, son plan, puis la réclamation. Chaque décision a son module dans `preparation/`.
  Un ticket inutilisable s'arrête là, avec sa question ; un ticket déplacé entre-temps est laissé où il est.
- **`reports/` est tout ce qui s'écrit autour d'une session** : les colonnes, les commentaires, les fins, les
  attentes de crédit, la connexion, la place qui reste. `reporting()` en donne à la livraison ce que
  `DeliveryDesk` attendait.
- **Ce qui vit hors du run se demande** : `CreditDesk` (attentes, usage, dépense du jour), `Outward` (cloche,
  écran, téléphones : `outside.ts`), `AccessDesk` et `PreparationDesk`. `Runner` les fournit ; un test
  y met des listes (`test/run-support.ts`).
- **Toute session se paie par `paid`** (`session/paid.ts`) : son coût, sa part des cœurs, son arrêt demandé, et
  les messages qu'elle n'a pas lus. Les deux sessions de la relecture (`review-sessions.ts`) y passent aussi.
- **Le même ticket est joué des deux côtés.** `ticket-journey.test.ts` prépare, joue et rend un ticket ici, puis
  par le Python, chacun sur sa machine jetable, et compare tout : statut, texte, commentaires, notifications.

## Les places, la file et le démon

Écrit par PON-876, dans `apps/daemon/src/` :

- **`daemon.ts` est le processus** : le verrou, le socket des ordres, les signaux, la configuration suivie.
  `main.ts` le lance et se remplace sur place (`process.execve`) quand on lui demande de redémarrer.
- **`scheduler.ts` est la boucle, une seule, asynchrone.** Une place est une promesse. Une place qui se libère,
  un ticket devenu prêt ou un ordre la réveillent ; l'entretien et la connexion vont à côté, sans rien retenir.
  Après chaque `await`, ce qui a pu bouger est relu : c'est ce qui tient lieu des verrous entre fils du Python.
- **`runner.ts` réunit ce qu'un run a sous la main**, sous les interfaces que chaque chapitre demande ;
  `pass.ts` est le passage sans démon de `ponos run`.
- **`execution/` va d'un ticket pris à son résultat** : ce que la session reçoit (`given.ts`, `told.ts`), la
  session et ses reprises (`session.ts`), ce qu'elle a répondu (`answer.ts`), puis le code (`code.ts`, `ci.ts`)
  ou le texte (`text.ts`), et ce qu'on garde d'un arrêt (`kept.ts`).
- **Rien n'est perdu ni lancé deux fois.** Une session écrit son travail dans la base (`record.ts`, aux clés du
  Python) avant de commencer ; le démon suivant la reprend (`adoption.ts`). Une réclamation relit le statut. Une
  publication interrompue est une question, jamais une seconde publication.
- **Les tests le prouvent sur le vrai processus** : `daemon.test.ts` tue, arrête, relance et double le démon en
  pleine session, et vérifie une session, une pull request, un run. Le banc est `test/bench.ts`.

## À côté des places

Écrit par PON-887, dans `apps/daemon/src/`. L'entretien de `scheduler.ts` les lance, `pass.ts` aussi :

- **`aside.ts` est ce qu'ils ont en commun** : une session qui n'est pas celle d'un ticket. Elle ne prend pas de
  place, mais demande la mémoire de la machine, s'arrête à la pause et se paie par `paid`.
- **`replies.ts` répond aux commentaires** (la relance par une relecture ou une mention est dans `board/upkeep.ts`) ; **`unblocking.ts`** relit ce qui est
  bloqué ; **`transitions.ts`** joue « On » ; **`workflow-runs.ts`** avance les exécutions ; **`ideas.ts`** propose.
- **Aucun prompt ne part deux fois.** Ce qui va partir est écrit avant de partir : le changement de statut avec
  son exécution, l'identifiant du ticket d'une étape avant ce ticket, la date du passage suivant avant le
  passage. Ce qu'un démon tué a laissé ouvert est clos ou repris, jamais rejoué. `on.test.ts` et
  `workflow-runs.test.ts` tuent le démon pour le vérifier.
- **`ending.ts` arrête une session pour la console** (`POST /stop/<ticket>/<pause|abandon>`, sur le socket des
  ordres) : la demander, attendre qu'elle rende la main, puis garder son travail ou le jeter.
- **`asks.ts` est ce que la console demande et attend** (`POST /ideas/find`, `/ideas/score`, `/pull-request`,
  `/health`, `/health/fix`) :
  du JSON dans les deux sens, un refus avec le statut de sa raison.
- **Les règles sans disque sont dans `core`** (`decisions.ts`, `ideas.ts`, `idea-schedule.ts`), pour que la
  console les partage.

## La santé et les archives

Écrit par PON-888.

- **La santé est au démon** (`apps/daemon/src/health/`, une section par module) : il tient les jetons, les dépôts et les
  sessions que les vérifications lisent. La console la demande par le socket, `ponos doctor` la fait dans son propre
  processus. La forme d'une vérification, et celle qui dit que le démon ne tourne pas, sont dans `core/agent`, où la console
  les prend sans importer le démon ; `http.ts` et `messaging.ts` (le chat Telegram) y sont pour la même raison.
- **Une archive est à la base** (`packages/db/src/transfer.ts`, `zip.ts`) : la console et la commande l'écrivent et la
  relisent. **Un déménagement est au démon** (`migration.ts`, `tar.ts`) : il emporte l'état, le coffre et les profils.

## La Machine

Écrit par PON-878. Les deux portes sont à la console (`apps/console/src/server/machine/`), les navigateurs des
sessions au démon (`apps/daemon/src/browser/`), et ce qu'ils partagent à `packages/db` et à `core/agent`.

- **Une porte se passe trois fois.** La garde de la console d'abord (un compte qui administre, jamais par
  Funnel) ; puis l'adresse, qui doit être celle de la machine, du tailnet ou d'un réseau que le
  fichier nomme ; puis un passe, tiré par `POST /api/machine/open` après le second facteur, valable une
  minute, une fois, pour une seule porte. `doors.ts` refuse tout le reste par un 403, avant d'ouvrir.
- **L'adresse est celle que dit un relais déclaré**, et de lui seul. Un relais qui ne nomme personne ne donne
  pas la sienne : elle ferait passer n'importe qui pour la machine.
- **Un profil est à une session ou à une personne** (`browser-holds.ts`), dans la base : le démon et la console
  sont deux processus. Il est pris avec la place du ticket et rendu avec elle, par `InHand`.
- **`ponos-browser` est un programme à part** (`browser/main.ts`), lancé par Claude Code, un par session. Il lit
  lui-même les valeurs du coffre ; ni son environnement, ni ses réponses n'en portent une.
- **Les tests ouvrent un vrai Chromium**, sur un profil jetable et un site local (`test/site.ts`). Sans Chromium
  téléchargé ils se sautent ; la CI le télécharge. Le faux Tailscale, le faux systemd et le faux Orca sont
  des doublures : aucun test ne touche ceux de la machine.
- **L'application de bureau ne change pas** : même adresse, même jeton, même réponse de `/api/desktop`.
- **Débloquer un ticket passe par les mêmes serrures que le bureau** (`machine/unblocking.ts`), puisqu'il le
  montre. Le profil est à la personne, pour ce ticket, tant que son panneau bat ; muet pendant
  `[machine] unblock_minutes`, il est rendu et le ticket reste bloqué.
- **Les captures avant/après sont prises par le démon avant le push** (`execution/previews.ts`), jamais une
  raison d'échouer. Leur dossier est connu de `packages/db`, où la console les lit.

## La commande, et ce qui atteint quelqu'un

Écrit par PON-877. La commande est `apps/cli` ; les canaux et les notifications sont au démon.

- **Une commande ne réécrit aucune règle.** Déplacer un ticket est la même fonction que le bouton de la console,
  servie sans son serveur (`@ponos/console/alone/…`) ; lancer un passage est celle du démon.
- **`commands.ts` décrit les lignes, `command.ts` les mène à leur code.** Une commande qu'un autre ticket apporte
  figure dans l'aide, dit lequel et rend 1 ; un test refuse une ligne qui ne mène nulle part.
- **La comparaison est le test** : `test/lines.ts` tape la même ligne dans les deux `ponos`, sur deux copies d'un
  tableau, et compare le code, les deux sorties et chaque table.
- **`outside.ts` est la seule sortie** : la cloche, le bureau, les téléphones, Telegram et Slack. Ce qui part y est
  mis à la suite et n'attend personne ; `settled()` attend le dernier envoi avant que le processus finisse. Un
  service en panne coûte un message, jamais un ticket.
- **`channels/` ne connaît que le service** (dire, lire, qui parle) ; ce qu'une réponse fait d'un ticket est dans
  `answers.ts`. Seuls la conversation et les gens que la configuration nomme sont lus.
- **Une notification du bureau est suivie par un processus détaché** (`notify/main.ts`), pour que le clic ouvre le
  ticket une heure plus tard, le run fini depuis longtemps.
- **Un diagnostic finit dans `execution/diagnosis.ts`** : ses tickets de correction naissent tous, ou aucun.
- **Aucun test n'envoie rien** : le réseau est une doublure passée à `Runner`, et le `PATH` n'a pas de bureau.

## Partager `core` et `chat` sans npm

Un projet extérieur déclare un commit et un sous-dossier :

```json
{
  "dependencies": {
    "@ponos/core": "github:hermez-agency/ponos#<commit complet>&path:/packages/core",
    "@ponos/chat": "github:hermez-agency/ponos#<commit complet>&path:/packages/chat"
  }
}
```

```yaml
# pnpm-workspace.yaml du projet : pnpm ne lance le build d'une dépendance git que nommée ici.
onlyBuiltDependencies:
  - "@ponos/core"
  - "@ponos/chat"
```

- **pnpm est obligatoire** pour cette forme. npm ignore le sous-dossier et tente d'installer la
  racine du dépôt — essayé avec npm 11.
- pnpm télécharge l'archive du commit chez GitHub (36 Mo, sans `git`), installe le workspace, lance
  `prepack` (`tsc -b`) et ne garde que `dist/` : une dizaine de secondes la première fois, puis son
  cache. Le commit est dans le lockfile.
- **Monter de version**, c'est changer le commit. Toujours un commit de `main` : celui d'une
  branche supprimée finit par disparaître.
- Un projet resté sous npm prend une archive : `pnpm --filter @ponos/core pack` ici, le `.tgz`
  commité là-bas et `"@ponos/core": "file:vendor/ponos-core-0.0.0.tgz"`. Essayé aussi.
- **Rien n'est publié** : les paquets sont `private`, sans tag ni release. La mise à jour de Ponos
  suit les tags `vX.Y.Z` ; aucun n'est créé pour eux.

Ce que cela impose à `core` et `chat` : aucune dépendance `workspace:*` ni `catalog:` hors des
`devDependencies` (elles n'existent pas chez le consommateur : `core` écrit donc ses versions de
`zod` et de `smol-toml` en toutes lettres), React en `peerDependencies` pour n'en
avoir qu'un, et `chat` n'importe pas `core`. `scripts/consume-packages.sh` refait la preuve depuis
un projet vide, à chaque PR qui touche la réécriture.

## La conversation : `packages/chat`

Écrit par PON-868 à partir de la console, qui l'utilise déjà. C'est le seul paquet de la
réécriture qui sert au produit livré.

- **Il montre, il ne décide pas.** Aucun texte, aucune requête, aucun mot propre à un produit.
  Tout ce qu'il dit vient de `ChatWords`, sans valeur par défaut : un mot oublié est une erreur de
  type, pas une phrase anglaise dans une page française.
- **Deux façons de lui donner ce qu'il lui faut.** Ce qui sert au fond d'un message passe par
  `ChatProvider` (`kit` : textes, copie, avertissements, titre d'un outil, ligne propre à
  l'application) ; le reste est une prop du composant. Le `kit` doit rester le même objet d'un
  rendu à l'autre, sinon tous les messages se redessinent.
- **Ce qu'un produit ajoute entre par un emplacement** : `tools` dans la barre, `action` sur un
  fichier, `mark` et `footer` dans l'historique, `footer`, `detail` et `warning` dans le choix du
  modèle. Le prix d'un modèle, le lien d'un ticket ou la bibliothèque restent dans la console.
- **Les messages sont ceux de TanStack AI**, par leurs types seulement : `@tanstack/ai` est une
  `peerDependency` dont rien n'arrive dans le code livré.
- **Les composants de base sont ceux de Brand Assets**, avec les retouches que la console leur
  avait faites. Ceux que la conversation utilise vivent dans `packages/chat/src/ui`, exportés par
  `@ponos/chat/ui/<nom>` ; `apps/console/src/components/ui/<nom>` les réexporte. Seul `cn.ts` existe
  deux fois, parce que le registry de Brand Assets réécrit celui de la console.
- **La console lit les sources, pas `dist/`** (alias dans `apps/console/bundle.ts` et son
  `tsconfig.json`) : rien à construire avant elle, et un build identique partout. `DEDUPE` y
  garantit un seul React, un seul Base UI et un seul jeu d'icônes.
- **Un autre projet** importe `@ponos/chat/styles.css` après Tailwind 4, `tw-animate-css` et le
  thème Brand Assets : le fichier dit à Tailwind où lire les classes.
- L'exemple (`packages/chat/example`) montre le paquet seul, en français et en anglais ; un test
  le dessine dans les deux langues.

## L'installation et les mises à jour

[passage.md](passage.md) dit le passage depuis le Python, l'image et ce que la bascule déplace.

- **Une version est une archive**, faite par `scripts/pack.mjs`, avec son Node. Une seule pour tous les
  systèmes, puisque rien n'y est compilé.
- **`apps/daemon/src/installed/`** la tient à jour : ce qui est sorti (`remote.ts`), le lanceur et les unités, écrits
  seulement s'ils sont à cette installation (`files.ts`), la mise en service (`update.ts`).
- **Un seul essai pour tous les chemins** : `apps/cli/src/trial.ts`, sur une copie de l'état, avant `install.sh`, une
  mise à jour, le passage et le premier démarrage d'une image.
- `apps/console/server.js` est en JavaScript : Node ne lit pas le TypeScript sous un `node_modules`, où une version
  installée l'a.

## Versions, lint, tests, CI

- pnpm est à la version de `package.json` (`packageManager`), avec un seul `pnpm-lock.yaml`. Les
  versions sont exactes, écrites une fois dans le `catalog`, pour les deux builds de la console :
  deux React dans une page ne marchent pas.
- TypeScript strict, avec `noUncheckedIndexedAccess` et `exactOptionalPropertyTypes`, sauf pour les
  pages de la console (« Les pages : une source, deux builds »).
- `pnpm run check` dit ce que dit la CI. Le job `typescript` ne tourne que si la réécriture a
  changé, à côté des jobs Python, dont aucun n'a été rallongé.
- Un changement du lockfile lance aussi les tests de la console livrée : le lockfile est commun, et
  c'est elle qu'il pourrait changer.

## Le passage de `frontend/` à pnpm

Les 1 396 modules de la console construite sont les mêmes avec npm et avec pnpm. Le bundle n'est
pas identique à l'octet : npm installait deux copies de `lucide-react@0.577.0`, une par paquet qui
la demande, et pnpm une seule. Le premier chargement y perd 1,3 ko d'icônes en double ; l'ordre de
quelques modules change, et avec lui les empreintes dans les noms de fichiers.

## Le garde-fou de l'état

`stateDir` (`packages/db/src/state.ts`) refuse `~/.local/state/ponos`, qu'il soit sous-entendu ou nommé, à
tout ce qui n'est pas la version installée : celle dont `release.json` est dans `~/.local/share/ponos`, ou dans
l'image, et qui n'est pas à l'essai (`isInstalled`, `packages/core/src/agent/release.ts`). Un clone n'en a pas : il faut un `XDG_STATE_HOME` à part. `refuseInstalled` le refuse aussi à qui
ouvre une base, un coffre ou une configuration par son chemin, liens suivis, `~/.config/ponos`
compris. `openReadOnly` ouvre une base sans pouvoir y écrire.

Le trousseau du système n'a pas de dossier à lui : quel que soit `XDG_STATE_HOME`, sa clé est celle
du coffre installé. `installedKeyring` la lit et ne l'écrit jamais ; une clé tirée ici va dans
`vault.key`. La version installée, elle, s'en sert comme le Python.
