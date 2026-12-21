# Sortir le bundle de la console du dépôt Git

Étude du 22/12/2026 sur `origin/main` (987a21752), PON-820. Rien n'est changé ici : ni le
bundle, ni l'installation, ni l'historique.

## La recommandation

**Construire le bundle en CI et le publier dans Git, mais hors de `main`** : une branche
`built`, réécrite à chaque commit de `main`, et des tags de release posés sur un commit
« bâti » (solution B). Personne n'a besoin de Node pour installer, l'updater déjà installé
sait suivre un tag bâti sans modification, et le retour arrière tient en un revert.

Trois choses à savoir avant de décider :

1. **Rien ne rétrécit.** Le dépôt cesse de grossir d'environ 20 à 27 Mio par mois ; les
   110 Mio de bundles déjà dans l'historique y restent tant qu'on ne le réécrit pas.
2. **Le canal `main` demande une version de transition.** L'updater installé refuse un
   commit sans `index.html`. C'est le canal de la machine de l'utilisateur.
3. **Le tag automatique des releases est cassé** (voir plus bas). Il faut le réparer
   d'abord, quelle que soit la solution : toutes passent par la publication.

## Les constats du ticket, revérifiés

| Constat | Mesure du 22/12/2026 |
| --- | --- |
| 59 commits sur le bundle en 30 jours | **63**, sur 114 commits de `main` |
| Dépôt d'environ 380 Mo | **385 Mio** dans le dépôt local, qui porte les branches et les restes de tous les worktrees ; un clone neuf de `main` en télécharge **209** |

Où est le poids, dans l'historique de `main` (taille compressée, 224 Mio) :

| Chemin | Mio | Part |
| --- | --- | --- |
| Bundle, sous ses deux noms (`src/ponos/web/static`, `src/ticket_runner/…`) | 110 | 49 % |
| `docs/product`, `docs/media` | 61 | 27 % |
| `notes/design` | 15 | 7 % |
| `.github/screenshots` | 9,5 | 4 % |
| Tout le reste, code compris | 29 | 13 % |

Bundles ajoutés par mois : 43 Mio en octobre, 19 en novembre, 19 du 1er au 21 décembre.

Un bundle seul pèse 5,2 Mio sur disque, **1,9 Mo** compressé. L'archive du dépôt sans lui
fait encore 87 Mo au lieu de 89 : **la première installation n'est pas lourde à cause du
bundle**, mais à cause des médias du site et des maquettes. Le bundle pèse sur
l'historique, que le canal release télécharge à sa première vérification (`--unshallow`).

L'autre coût, quotidien, est dans les pull requests : des fichiers au nom haché qui
changent à chaque build, donc un conflit entre deux PR de la console. `generated.py` et
`.ponos.toml` existent en grande partie pour ça.

La build est **reproductible** : `npm ci` (6 s, cache chaud) puis `npm run build` (11 s) sous Node
24.15 redonnent exactement les fichiers commités, `docs/tokens.css` compris.

## Ce qui dépend du bundle commité

### Installer et mettre à jour

| Quoi | Dépendance | Sans bundle |
| --- | --- | --- |
| `install.sh` (release, `TR_REF=main`, branche, tag) | `git clone --depth 1`, rien n'est construit | s'installe **sans rien dire**, puis la console répond 404 : le script ne vérifie pas `index.html` |
| `install.sh` avec `TR_SRC` | copie le dossier par `tar`, sans lire `.gitignore` | marche si le dossier a été construit, muet sinon |
| `update.install`, canal `release` | `git reset --hard` sur le tag, puis `verify()` | refusé, l'ancienne version reste |
| `update.install`, canal `main` | le même, sur `origin/main` | refusé, à chaque vérification |
| Retour à la version d'avant | dossier `app-<commit>` gardé entier | sans effet |
| `web/server.py`, `web/app.py` | servent `web/static` depuis le disque | `404 no such file: index.html` |
| `scripts/fresh-install.sh`, `install.yml` | font du commit testé une release | à adapter : le commit testé doit être bâti |

`verify()` est dans la version **déjà installée** : c'est elle qui juge la nouvelle. Le
contrôle existe déjà dans v0.2.0.

### Publier et empaqueter

| Quoi | Dépendance |
| --- | --- |
| `Dockerfile` | `COPY src` ; Node 22 y est, mais pour Claude Code. `.dockerignore` exclut `frontend` et `docs`, dont la build a besoin (`docs/mascot`) |
| `compose.yaml`, `compose.local.yaml` | `build: .` : quelqu'un peut construire l'image depuis son clone |
| `release.yml` | lance les suites et construit l'image depuis le tag, sans Node |
| `ci.yml`, job `release` | pose le tag sur le commit de `main` |
| Dokploy | tire l'image publiée : aucune dépendance directe |
| Paquets | **il n'y en a pas** : ni PyPI (`package = false`), ni fichier joint aux releases |
| Application de bureau (`desktop/tauri`) | **aucune** : elle ouvre la console servie par Python et n'embarque que sa propre page d'attente |

### Tester et développer

- **`tests/run.py` : 19 cas** tombent sans bundle, dans `test_release.py`, `test_update.py`
  et les tests de la console, et **un** de `tests/functional.py` (le démon qui redémarre sur
  une nouvelle version) ; les mêmes passent avec. Les jobs `core`, `quality` et `image`
  lancent ces suites sans build.
- `npm test` lit la feuille de style construite (`stylesheet.test.ts`), et la CI le lance
  **avant** la build : l'ordre est à inverser.
- Les e2e, `scripts/demo.py` et les scripts de captures (`shoot-*.mjs`,
  `film-console.mjs`, `measure-board.mjs`) servent le dernier bundle construit.
- La CI compare bundle et build ; `scripts/check-static.py` et son hook refusent un bundle
  modifié seul ; `.ponos.toml` le déclare généré ; `pyproject.toml` l'exclut de ruff.
- À dire autrement : `AGENTS.md`, `CONTRIBUTING.md`, `guide/installation.md`, l'exemple de
  `guide/tickets.md`, les docstrings de `vite.config.ts` et `update.py`.

`docs/tokens.css` et `api-types.d.ts` sont générés aussi, mais petits et lisibles en
revue : ils restent commités.

## Les solutions

### A. Une archive jointe à la release, téléchargée

La CI joint `console.tar.gz` et sa somme à chaque release ; `install.sh` et `update.py` la
téléchargent. Pour le canal `main`, une prérelease permanente reçoit une archive par commit.

- **Pour** : plus aucun bundle dans Git, même sur une branche.
- **Contre** : un second chemin de téléchargement à écrire deux fois (shell et Python),
  avec ses pannes, ses reprises et sa vérification. Une somme rangée à côté de l'archive ne
  protège que d'un fichier abîmé. Un fork (`TR_REPO`) doit publier les siennes, et les
  archives du canal `main` sont à purger.
- **Migration** : version de transition pour les **deux** canaux, puisque l'updater
  installé ne télécharge rien. Une installation restée en arrière saute droit à la dernière
  release, est refusée, et doit être réinstallée.
- **Retour arrière** : recommiter le bundle ; les updaters de transition l'acceptent si on
  leur a appris à préférer celui du dépôt.

### B. Un commit bâti, à côté de `main` (recommandée)

`main` ne contient que les sources. La CI construit, puis crée un commit enfant de celui de
`main`, qui n'ajoute que le bundle :

```text
main   ── M1 ── M2 ── M3
                 │     └── B3   ← branche built (réécrite, un seul commit bâti)
                 └── B2         ← tag v0.4.0 (gardé)
```

- **Pour** : installer reste un `git clone`, mettre à jour un `git fetch`, et l'intégrité
  est celle de Git. Un tag bâti s'installe avec l'updater actuel. Les archives « Source
  code » des releases restent complètes. Un contributeur sans Node prend le bundle du jour
  par `git restore --source=origin/built --worktree -- src/ponos/web/static`.
- **Contre** : chaque release garde son bundle (1,9 Mo au plus) ; la branche `built` se
  réécrit en force ; un job de CI obtient le droit d'écrire ; le commit installé n'est plus
  un commit de `main`, ce que trois fonctions de `update.py` doivent apprendre.
- **Migration** : version de transition pour le canal `main` seulement.
- **Retour arrière** : voir plus bas.

### C. Garder le bundle, alléger le téléchargement

Rien ne sort du dépôt ; la première vérification demande l'historique sans ses fichiers
(`git fetch --unshallow --filter=blob:none`).

- **Pour** : une option à ajouter, aucune migration. Mesuré : 2 s au lieu de 26, un `.git` de
  167 Mio au lieu de 238.
- **Contre** : le dépôt continue de grossir, les conflits et les diffs illisibles restent.
  Git va chercher les fichiers manquants au moment de changer de version : il faut alors
  être en ligne.

### Comparaison

| | A. Archive | B. Commit bâti | C. Statu quo allégé |
| --- | --- | --- | --- |
| Node chez l'utilisateur | non | non | non |
| Croissance de `main` due au bundle | nulle | nulle | 20 à 27 Mio/mois |
| Ajouté par release | rien dans Git | 1,9 Mo au plus | – |
| Conflits de bundle entre PR | finis | finis | restent |
| Nouveau code d'installation | téléchargement, somme, reprise, ×2 | choix de la branche, ascendance | une option |
| Updater installé, canal release | bloqué sans transition | **marche** | marche |
| Updater installé, canal `main` | bloqué sans transition | bloqué sans transition | marche |
| Fork ou miroir Git | doit publier ses archives | doit lancer la CI | marche |

Écartés d'emblée : construire à l'installation (impose Node) ; un paquet PyPI (change la
façon d'installer, et le publier est une décision à part) ; un bot qui recommite le bundle
sur `main` (le dépôt grossit pareil).

C n'exclut pas B : son option vaut d'être prise de toute façon, dans un ticket à part.

## Ce qui a été essayé

Avec le vrai `update.py` de `main`, sur un dépôt jetable (environnement Python et systemd
neutralisés) :

| Scénario | Résultat |
| --- | --- |
| Canal `main`, commit sans bundle | refusé : « the new version has no console page », l'ancienne version reste |
| Canal release, tag sur un commit bâti | installé, `index.html` présent |
| Release bâtie suivante, qui ne descend pas de la première | installée |
| Canal `main` suivant une branche bâtie réécrite en force | installé |
| Clone de `main` plus récent que la release, passé au canal release | **propose de revenir en arrière** : `_release` compare au commit bâti, qui n'est pas un ancêtre. Il faut comparer à son parent |
| Reprendre le bundle depuis la branche bâtie, puis supprimer le worktree | marche, `git status` reste vide |

## Le chemin de migration (solution B)

Chaque étape se livre seule et laisse Ponos installable.

1. **Réparer le tag automatique.** Le job `release` a échoué sur les 98 dernières CI
   terminées de `main` : il appelle `release.py tag --branch HEAD`, alors que
   `actions/checkout` se place sur `main` (« on main, not HEAD »). v0.3.0, écrite le
   19 novembre, n'a donc jamais eu de tag, et le canal release en est resté à v0.2.0.
   **Attention** : corriger la seule option poserait v0.3.0 sur le commit du jour, un mois
   de changements non annoncés compris. Choisir d'abord entre taguer `9f76db3ae` et couper
   une 0.4.0.
2. **Publier `built`, bundle toujours commité.** Un job construit une fois et partage le
   résultat ; un second pousse le commit bâti.
3. **La version de transition.** Pour `main`, l'updater suit `built` quand elle existe sur
   le dépôt distant, `main` sinon. `install.sh` fait de même et refuse une version sans
   `index.html`, avec la commande à lancer. Le clone reste sur sa branche locale `main`.
4. **Attendre** que les installations du canal `main` aient pris cette version. La seule
   connue est la machine de l'utilisateur ; `ponos --version` le dit.
5. **Retirer le bundle de `main`** : `git rm`, `.gitignore`, image Docker, CI, docs. Les
   tags se posent désormais sur le commit bâti.
6. **Vérifier** une installation neuve, une mise à jour sur chaque canal, l'image.

Une installation du canal `main` qui aurait sauté l'étape 3 garde sa version et affiche le
refus à chaque vérification. Elle se répare en relançant `install.sh` avec `TR_REF=main`,
sans perdre sa configuration.

### Le retour arrière

- **Avant l'étape 5** : supprimer la branche `built`. L'updater de transition reprend
  `main`, qui porte encore le bundle.
- **Après** : lancer `npm run build` sur `main`, recommiter le résultat et rétablir les
  contrôles de CI, **puis** supprimer `built`. Dans cet ordre, aucune installation ne voit
  un `main` nu. Les tags déjà bâtis restent valables.
- **Sur une machine** : la version précédente est toujours sur le disque, comme aujourd'hui.

## Le découpage en tickets

L'ordre est celui des dépendances ; 1 et 2 valent même si le reste ne se fait pas.

1. **Réparer le tag automatique des releases** (Bug). La correction de `ci.yml`, et la
   décision sur v0.3.0. *Fini quand* une version fusionnée sur `main` a son tag et sa
   release sans intervention.
2. **Alléger la première vérification du canal release** (Chore). `--filter=blob:none` dans
   `update._release`. *Fini quand* une mise à jour marche depuis un clone partiel, et
   qu'une coupure réseau laisse l'ancienne version en place avec un message clair.
3. **CI : construire la console une fois et publier `built`** (Chore, après 1). Un job
   `console` dépose le bundle en artefact ; un job de push, seul à avoir `contents: write`,
   crée le commit bâti. Un à la fois (`concurrency`), et jamais pour un commit plus ancien
   que celui déjà publié : relancer une vieille CI ne doit pas faire reculer la branche.
   *Fini quand* `built` contient le commit de `main` plus le seul bundle.
4. **La version de transition** (Feature, après 3). `update.py` : suivre `built`, comparer
   les parents dans `_release`, `_between` et `notes`, montrer le commit de `main` plutôt
   que le commit bâti dans `running`. `install.sh` : suivre `built`, refuser l'absence
   d'`index.html`. *Fini quand* les six scénarios ci-dessus sont des tests, y compris le
   retour en arrière qui ne doit plus être proposé, et que la machine de l'utilisateur
   tourne dessus.
5. **Retirer le bundle de `main`** (Chore, après 4).
   - `core`, `quality` et `image` reçoivent l'artefact. `console` devient un **check
     requis** : un job sauté parce que sa dépendance a échoué ne bloque pas une fusion.
   - Le filtre de chemins ne peut plus sauter la build. Il ignore d'ailleurs `docs/mascot`,
     que le bundle embarque.
   - `npm test` passe après la build ; `check-static.py`, son hook, la ligne de
     `.ponos.toml` et la comparaison du bundle partent. Celle de `docs/tokens.css` reste.
   - Le `Dockerfile` construit la console dans une étape Node 24, pour que `build: .`
     marche depuis un clone ; `.dockerignore` rouvre `frontend` et `docs/mascot`.
   - Le tag se pose sur le commit bâti ; `fresh-install.sh` bâtit le sien.
   - Sans bundle, la console et les tests disent les deux façons d'en avoir un (`npm run
     build` ou `git restore` depuis `built`) au lieu d'un 404.
   - `AGENTS.md`, `CONTRIBUTING.md` et les pages du guide suivent.

   *Fini quand* une PR de la console ne contient plus un fichier de `static/`, et que
   l'installation neuve, les deux canaux et l'image sont verts.

Le ticket 5 est le plus gros, mais ne se coupe pas : entre deux moitiés, `main` ne serait
ni installable ni testable. Le `Dockerfile` seul peut passer avant, avec le ticket 3.

## À décider

- **Le canal `main` attend-il une CI verte ?** Aujourd'hui, chaque commit part tout de
  suite. Conseil : publier `built` dès que la build passe, pour garder ce comportement, et
  traiter l'attente d'une CI verte à part. Le délai minimal devient de toute façon celui
  du job de build.
- **Que faire de v0.3.0 ?** Conseil : couper une 0.4.0. v0.3.0 a un mois, et personne ne l'a
  reçue par le canal release.
- **Les 110 Mio déjà dans l'historique.** Les retirer change tous les identifiants de
  commit et casse les clones, les tags et les PR ouvertes. Conseil : ne pas le faire ; le
  ticket 2 règle l'essentiel du téléchargement.
