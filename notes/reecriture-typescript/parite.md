# Parité : ce que le TypeScript doit savoir faire

L'inventaire de tout le Python de Ponos, et ce qu'est devenue chaque ligne. **Le portage est fini, et la page ne
bouge plus** : PON-883 a retiré le Python du dépôt, avec `scripts/parity.py`, qui la relisait dans le code.

**La dernière version Python** : `2509c964a0ee6d90d64f9944e6abdebe39511d96` (28/12/2026), le tag `v1.1.0`. Un chemin
de cette page s'y lit : `git show v1.1.0:src/ponos/<module>.py`. Un seul commit a encore touché le Python après elle, sans
être publié : `9cc2e10751096e402c15bcd48acaf8de319ec063` (#898, OpenRouter seul), fait aussi dans la version Node. L'inventaire de départ était celui de
`01a0b70ed855073d620c5946ea14898dae2f0a0c` (24/12/2026, PON-866).

- **État** : `porté`, ou `ne se porte pas` ;
- **Ticket** : celui qui l'a portée. Deux tickets, c'est un module partagé en deux — la lecture
  dans l'un, l'écriture dans l'autre ;
- **Commit** : le commit Python lu pour la porter ;
- **Écart** : ce qui ne se comporte pas pareil, et pourquoi. Vide veut dire « pareil ».

## Où on en est

| Liste | Lignes | Portées | Ne se portent pas |
| --- | --- | --- | --- |
| modules | 221 | 220 | 1 |
| scripts | 13 | 7 | 6 |
| routes | 223 | 223 | 0 |
| tools | 33 | 33 | 0 |
| commands | 55 | 55 | 0 |
| settings | 90 | 90 | 0 |
| variables | 31 | 30 | 1 |
| tables | 74 | 74 | 0 |
| suites | 135 | 128 | 7 |

## Ce que PON-883 a fait

**Retirés** : `src/ponos/`, `tests/`, `frontend/`, `pyproject.toml`, `uv.lock`, les scripts Python, leurs jobs de CI, le
pre-commit et `scripts/node-docs.mjs`. La bascule de [passage.md](passage.md) est faite dans le même mouvement :
l'installeur, le lanceur, l'image et la documentation de la version Node ont pris la place des autres.

**Gardé pour les installations qui tournent encore en Python** : `packaging/build.sh`, `setup.sh` et `node.txt`, que la
1.1.0 appelle à ces chemins ; `first-start.sh`, l'essai de l'image sur un volume du Python ; `ponos update --back` et
`crossing.json` ; les preuves de `packaging/proof/`, qui installent la vraie 1.1.0 depuis son tag et son image.

**Les tests qui lançaient le Python** pour comparer lisent maintenant ses réponses, gardées en instantanés
(`__snapshots__`) et en tableaux d'essai pendant que les deux versions disaient la même chose. Le contrat, les e2e et la
démo écrivent leurs tableaux en TypeScript.

**Les cas qui partaient avec lui** : `release.test.ts` (la release, le tag, le catalogue et le modèle Dokploy),
`pages.test.ts` (le poids du premier chargement, le thème, le français, les refus), `scripts.test.ts` (le coût d'un ticket).

**Ce qui n'a pas de cas à lui** : ceux de `test_release.py` qui lisaient le source d'un composant à la recherche d'un mot
(la bulle de conversation, le menu, le sélecteur de langue) — les tests de composant et les e2e regardent ce qui est
dessiné —, et ceux de la démo, dont les captures ouvrent le même tableau.

## Ce que l'inventaire a corrigé dans le découpage

- `schema.py` n'est pas le schéma de la base mais celui de `config.toml` : il va à PON-869
  avec `config.py`, et non à PON-870 qui le cite. Le schéma de la base est dans `db.py`.
- `disk.py` (écrire en privé, sans fichier à moitié écrit) est cité par PON-878, mais la base,
  le coffre et les journaux en ont besoin dès PON-870 : il y est attribué.
- `effort.py`, `kinds.py`, `subtypes.py`, `priority.py`, `blocks.py` et `ticket_page.py` sont
  du vocabulaire sans accès disque : ils vont dans `core` (PON-869), le reste s'en sert.
- `migration.py` n'est pas les migrations de la base mais `ponos migrate`, une installation
  déménagée d'une machine à l'autre : il va à PON-888 avec sa commande, et non à PON-870.
- Les modules qu'aucun ticket ne citait (`adoption.py`, `workflows.py`, `launches.py`,
  `orca.py`, `activity.py`, `environment.py`…) sont attribués au ticket dont ils dépendent.

## Ce que PON-872 a laissé, et qui le prend

PON-872 a hérité de PON-871 57 lectures, en plus de ses écritures, des conversations et des outils
MCP : trop pour une seule pull request sûre. Il a livré le tableau, le flux en direct, et les
écritures dont les règles étaient déjà portées. PON-880 a pris la page d’un ticket, les sessions et les
journaux. Le reste a ses tickets, à la suite l’un de l’autre, et **PON-881 les attend tous** :

1. **PON-889, les projets, l’état du runner et les réglages**, fait depuis : voir « Ce que PON-889 a pris ».
2. **PON-890, les conversations** et la dictée, fait depuis : voir « Ce que PON-890 a pris ».
3. **PON-891, les autres pages**, fait depuis : voir « Ce que PON-891 a pris ».
4. **PON-892, le serveur MCP**, fait depuis : voir « Ce que PON-892 a pris ».

Une lecture entre avec sa ligne dans `apps/console/test/contract.test.ts`, une écriture dans
`writes.test.ts`, qui compare aussi ce que les deux consoles laissent dans leur base.

## Ce que PON-873 laisse

Toutes les pages sont passées, et les e2e avec elles. Les listes et formulaires encore faits à la main ont
suivi dans le ticket T-88 : voir juste après.

TanStack Query et TanStack Form n’entrent pas : React Resource View lit et garde déjà ce qu’une page
montre, le flux le tient à jour, et react-data-form tient les formulaires. Une bibliothèque de plus
ferait deux caches pour les mêmes données.

L’écart écrit ici vaut pour les deux consoles : sur un téléphone, la liste sous laquelle un projet montre
ses tickets n’est plus retenue comme un choix, et le tableau auquel on revient garde ses colonnes.

## Ce que T-88 a passé, et ce qu’il laisse à la main

Une liste qui n’est qu’une partie de page est lue par React Resource View et dessinée par sa page
(`listed.tsx`) ; un petit formulaire est tenu par react-data-form et mis en page par elle (`held-form.tsx`).

- **Listes passées** : comptes et invitations (`accounts-page.tsx`), déclencheurs (`triggers-page.tsx`),
  coffre-fort (`vault-page.tsx`), mémoire (`memory-list.tsx`), skills et leurs dépôts (`skills-page.tsx`),
  bibliothèque (`library-page.tsx`), GitHub (`github-page.tsx`), clients MCP (`mcp-page.tsx`).
- **Formulaires passés** : ceux de ces pages, réglages, identité et notes d’un projet
  (`project-settings.tsx`, `project-identity.tsx`, `project-notes.tsx`), ce qu’un diagnostic peut lire et le
  navigateur du projet (`project-diagnostic.tsx`, `project-browser.tsx`), planification des idées
  (`ideas-plan.tsx`), export et import (`transfer-page.tsx`), et les étapes de la première connexion où l’on
  écrit : accès, clé du fournisseur, projet, contexte, canaux. Les réglages (`settings-bits.tsx`) et l’entrée
  neuve du coffre-fort l’étaient déjà.

Restent comme ils sont, chacun pour sa raison :

- **les réglages d’un ticket** (`ticket-settings.tsx`) : six faits écrits chacun par le geste qui le change et
  dessinés avant la réponse du serveur ; aucun n’en attend un autre pour partir ;
- **la langue, le choix du fournisseur, GitHub, la démonstration et le récapitulatif** de la première connexion :
  une carte ou un bouton qui agit aussitôt, rien à envoyer ensuite ;
- **le rôle d’une invitation** (`accounts-page.tsx`) : un choix et un bouton, que le serveur ne refuse pas ;
- **le mot de passe qui ouvre le coffre-fort, et ce que change une entrée déjà gardée** (`vault-page.tsx`) : un
  secret reste dans son champ, effacé dès l’envoi, là où un formulaire le garderait dans l’état de React ; les
  projets et le site d’une entrée se changent chacun dans sa fenêtre de confirmation, un fait à la fois.

**Deux manques des bibliothèques**, chacun avec son ticket chez elle et, d’ici là, un palliatif au grand jour :

- la vue liste de React Resource View (2.8.0) dessine toujours un en-tête et son filet, même vides, et garde
  l’espace d’une barre d’outils vide : [react-resource-view#295](https://github.com/hermez-agency/react-resource-view/issues/295).
  `Listed` les cache en CSS, sur leurs `data-slot` ; ces deux sélecteurs partent avec `header: null` ;
- react-data-form remonte le champ dont la page change la valeur, qui perd le focus :
  [react-data-form#104](https://github.com/hermez-agency/react-data-form/issues/104). `HeldForm` le lui rend
  (`refocus`), et cette fonction part avec le correctif.

## Ce que PON-887 a pris, et ce qu’il laisse

PON-876 livrait le démon qui sert un tableau ; PON-887 y ajoute ce qui parle, débloque, prolonge et propose :
les réponses aux commentaires, les relectures GitHub qui relancent, les déblocages, « On », les workflows et
les idées, plus l’arrêt d’une session depuis la console. Tout tourne à côté des places, sans en prendre.

De la console, il prend ce que ces règles demandent pour servir à quelqu’un :

- **décider** : ce qu’une carte propose, et ce que le choix fait (`apps/console/src/server/decisions.ts`) ;
- **les idées** : les trouver, les noter, les trier, en faire un ticket ou un projet, régler leur passage et le
  dessiner au calendrier (`ideas.ts`, `idea-plan.ts`) ;
- **lire et écrire une récurrence** (`schedules.ts`), que cinq cas de `test_ideas.py` jouent.

Ce qui prend une session ou un compte GitHub est demandé au démon, qui les lance et les compte
(`apps/daemon/src/asks.ts`) ; la console du Python le faisait elle-même. Sans démon, chercher des idées est
refusé en 503, une idée dit pourquoi elle n’a pas de note, et le panneau ne connaît pas les checks mais décide
quand même.

Il laisse, des mêmes pages, ce qu’aucune de ses suites ne demande : supprimer une récurrence, la lancer et lire
son activité (`web/lineage.py`), avec les autres pages (PON-891, fait depuis) ; parler sur un ticket et relancer avec une
consigne (`web/discussion.py`), fait depuis par PON-880.

## Ce que PON-878 a pris, et ce qu’il laisse

PON-878 porte la Machine : le bureau et le terminal derrière le nouveau serveur, les profils et le
navigateur de Ponos, un ticket débloqué sur la machine, les captures avant/après, Orca, l’unité de Cua
Driver, Tailscale et l’icône de l’application de bureau. Références Python :
`3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996`, et `2f3224429965dd1b44efa6bc748cfd9bee7aee3b` pour le déblocage et les captures.

Une erreur du portage est corrigée au passage : `kindOf` ne reconnaissait pas `external` tel que la base le
garde, et un ticket externe se faisait demander son type au lieu de partir.

Il laisse un cas de `functional.py`, à PON-879 : le navigateur conduit dans le conteneur, qui attend une
image où Node est installé.

## Ce que PON-877 a pris, et ce qu’il laisse

PON-877 porte la commande `ponos` (`apps/cli`), ce qui atteint quelqu’un — le bureau, les téléphones, Telegram,
Slack, la cloche, le bilan de la semaine — et la fin d’un diagnostic. Référence Python :
`9ae28dcdfd43187acbce65c39c6ef8265c525f34`.

**La comparaison** : chaque commande portée est tapée deux fois, dans le `ponos` du Python et dans celui-ci, sur
deux copies du même tableau jetable ; le code de sortie, les deux sorties et chaque table sont comparés
(`apps/cli/test/`). Les aides et les refus de lecture le sont pour toutes, portées ou non. Aucun test n’envoie de
message : Telegram, Slack et le service de push sont des doublures, et le `PATH` des tests n’a ni bureau ni systemd.
Trois choses ne sont pas comparées par la commande : la fin d’une session vivante (`ponos stop` l’est sur des
tickets sans session derrière ; la fin elle-même a ses tests dans le démon, PON-887) ; `open`, `computer`, `tailscale`
et `service` au-delà de ce qu’ils disent sur une machine sans bureau, sans tailnet et sans systemd ; `ponos daemon`
et `service run` une fois lancés, que `daemon.test.ts` et les tests de la console jouent.

**Les écarts qui se voient** :

- la ligne de commande est lue par un lecteur à nous et non par `parseArgs`, qui n’a ni sous-commandes, ni aides,
  ni abréviations : c’est ce qui donne les mêmes mots qu’`argparse` ;
- **là où les unités du Python sont posées, ce qui y toucherait est refusé** quand on les tape d’un clone : `service off`,
  `computer install`, `tailscale watch`, `disable` et `apply` ;
- un fichier TOML illisible est dit dans les mots de `smol-toml`, et des règles de garde illisibles dans ceux de Node ;
- une dictée légendée « /ticket ponos » trouve son projet, ce que le Python manque ;
- les envois ne retiennent plus un ticket : ils partent à côté, dans l’ordre, et sont attendus avant de finir.

**Il laisse**, chaque commande disant d’ici là quel ticket l’apporte :

- **PON-888**, fait depuis (ci-dessous) : la santé, les archives, le déménagement et le chat Telegram de la première connexion ;
- **PON-879**, fait depuis : `update`, `extras`, les unités systemd (`service on`, `tailscale enable`), la version vérifiée au
  départ d’un run et la ligne « mise à jour en attente » ;
- **avec les autres pages** (PON-891), fait depuis : les routes `/api/push`, où un téléphone s’abonne.

L’icône des notifications est encore lue dans `src/ponos/icons/`, que l’archive emporte : elle se déplace à la bascule.

## Ce que PON-888 a pris, et ce qu’il laisse

PON-888 porte la santé et `ponos doctor`, les archives (`export`, `import`), le déménagement (`migrate`), et le
chat Telegram relu auprès du bot à la première connexion. Python lu : `019ac211d3d321504f4c56cd2d2796bc743e359f`.

**La comparaison** : `doctor`, `export`, `import` et `migrate` sont tapés dans les deux programmes sur le même tableau
jetable (`apps/cli/test/doctor.test.ts`, `moving.test.ts`). Une archive écrite par l’un est relue par l’autre, dans
les deux sens, par la commande, par la console et par `packages/db`. Aucun test ne touche un vrai service : `gh`,
`claude` et `systemctl` sont des doublures, et git ne parle qu’à des dépôts locaux.

**Les écarts qui se voient** :

- **les vérifications d’un projet ont lieu** : son dossier, son dépôt distant, sa branche, les droits GitHub. Depuis
  `9fab7b89e` (#650), `health/board.py::_board` du Python ne rend plus l’espace de travail, et `doctor` les saute sans le
  dire ; GitHub absent n’y est donc plus qu’une information. Défaut à corriger là-bas aussi ;
- **la santé est faite par le démon**, qui tient déjà les jetons, les dépôts et les sessions ; la console la lui demande
  par le socket (`/health`, `/health/fix`) et la garde cinq minutes, ou jusqu’à un changement de configuration. Démon
  arrêté, elle ne dit que cela ; démon lancé mais muet, elle répond 503. `ponos doctor` s’en passe : il la fait lui-même ;
- une base écrite par un Ponos plus récent n’a qu’une ligne : l’erreur, et comment revenir en arrière ;
- rien sur l’environnement Python, qui n’existe plus ; Playwright vient avec Ponos, seul Chromium s’installe ; copier ou
  réparer la base se fait avec `node`, et non `python3` ;
- la place que Docker peut rendre se lit sans le pourcentage qui la suit, que le Python prend pour elle ;
- un déménagement dont le trousseau refuse la clé remet en place ce qui était là, et le dit.

**Il laisse** :

- **aux étapes suivantes de la première connexion** (PON-891), fait depuis : `/api/setup/doctor` et `/api/setup/summary`, seuls appelants de
  `prerequisites.ts` ; et la place sur le disque, `/api/disk` et `/api/disk/clean` ;
- **à PON-879**, fait depuis : `update`, `extras`, et la version demandée au dépôt.

## Ce que PON-879 a pris, et ce qu’il laisse

PON-879 porte l’installation neuve, les services, l’image, `update`, `extras`, `service on` et `tailscale enable`, et
donne au Python de quoi passer la main et la reprendre (`src/ponos/crossing.py`). Python lu :
`ec49861b1ef833e5412d07c3dddb29a7831e609d`. Le comment est dans [passage.md](passage.md).

**Les écarts qui se voient** :

- ni Python ni Node n’est demandé à la machine : une version apporte le sien ;
- une mise à jour est essayée sur une copie du tableau, et non seulement importée, avant de servir ;
- la console lancée sans systemd est relancée par une mise à jour : le Python la laissait sur l’ancien code, dont la
  version Node efface le dossier à la mise à jour suivante ;
- `ponos extras` n’installe plus que Chromium, le reste venant avec Ponos ;
- l’image n’a plus ni `pip` ni Python 3.13.

**Il laisse** :

- **à l’état du runner** (PON-889), fait depuis : le bouton de mise à jour de la console ;
- **à PON-882** : ce que la bascule déplace, `latest` compris (tableau de passage.md) ;
- **à PON-883** : `scripts/release.py`.

`crossing.py` et ses tests ne se portent pas : ils partent avec le Python.

## Ce que PON-881 a pris, et ce qu’il laisse

PON-881 écrit la documentation de la version Node : README, guide, `CONTRIBUTING.md`, `AGENTS.md`, `DEPLOY.md`, schéma, et la
page « Moving from Python to Node ». **Elle attend dans `packaging/docs/`**, pour ne pas décrire une version que personne ne
peut installer ; le comment est dans [passage.md](passage.md). Python lu : `95e9cf5eb345473025639517c6fa42e6ab49cff0`.

**Lancé** : chaque ligne de `guide/usage.md`, dans un conteneur ; installer, passer, revenir et mettre à jour
(`packaging/proof/run.sh`, `image.sh`) ; une image à soi ; les commandes de `CONTRIBUTING.md`, la suite e2e par une seule spec.
**Pas lancé** : macOS, WSL, Tailscale et Dokploy réels, l’import depuis Notion, et ce qui publie (tags, `docker push`, branches).

**Il laisse** :

- **à PON-892** : la documentation du serveur MCP reste celle du Python, ses outils n’étant pas portés. Elle est à relire
  avec eux ;
- **à PON-892 aussi**, avec `demo.py` : `film-console.mjs`, `measure-console.mjs` et les `shoot-*.mjs` n’aboutissent pas, sur la
  console Python de `main` déjà ;
- **à PON-882** : les lignes ajoutées au tableau de passage.md. Le `Dockerfile` de la racine attendra une archive : Dokploy ne
  pourra plus construire l’image depuis le dépôt, `DEPLOY.md` passe donc à l’image publiée ;
- **à PON-883** : `release.py`, qui ne connaît que les `v…`. D’ici là, une version Node se numérote et se tague à la main, et
  son modèle Dokploy se copie à la main ;
- **avant que `frontend/` parte** : `vite dev` d’`apps/console` répond 500 sur `/api`, que ses propres routes prennent avant le
  relais. Les pages se travaillent encore par `frontend/` ;
- `ponos doctor` nomme encore les versions `vX.Y.Z` (`apps/daemon/src/health/installation.ts`).

## Ce que PON-880 a pris, et ce qu’il laisse

PON-880 rattrape le Python jusqu’à `abc795dd5b8eefb3f34f31159ce47722035aa362` : `--moved` ne dit plus rien. Il porte
douze routes, la page d’un ticket, sa discussion, sa relance, ses sessions et leurs étapes, et les journaux ; et il
essaie le tout, de bout en bout, avec de vraies sessions. Le compte rendu de l’essai et les mesures sont dans
[essai.md](essai.md).

**Les écarts qui se voient** :

- **lancer un ticket, repartir d’une étape, parler à une session** passent par le démon (`/launch`, `/fork`, `/message`,
  `/branch` sur son socket). Sans lui, les deux premiers sont refusés avec leur raison : le Python lançait
  `ponos run --ticket`, un second processus sur le tableau. Le troisième devient le commentaire du ticket ;
- relancer avec une consigne un ticket qui n’existe pas répond 404, et non 502 ;
- repartir d’une étape lit le statut dans la base, et non sur le dernier tableau dessiné ;
- la récurrence dont vient un ticket est cherchée par une requête, au lieu de relire tout l’historique ;
- **une erreur survenue avant toute route** répond un 500 en JSON et s’écrit au journal : c’était un 500 vide et muet.

**Il laisse** les quatre tickets de la liste plus haut, avec deux essais à y refaire : la conversation avec dictée
(PON-890, fait depuis), et la colonne « On » qui crée un ticket (PON-892).

## Ce que PON-882 a rattrapé

PON-882 prépare la bascule. Python lu : `95e9cf5eb345473025639517c6fa42e6ab49cff0`, avec les pull requests de PON-892 et de
PON-881 : `--moved` ne dit rien, et il ne reste à porter que l’outillage de PON-883. La vraie base a fait l’aller et le retour
sur une copie ; le compte rendu et le mode d’emploi sont dans [bascule.md](bascule.md).

**Les écarts qui se voient** :

- **une session dont la ligne de commande n’est pas encore posée est une session qui commence**. Le Python la croit finie ;
  il est exposé au même hasard (défaut à corriger là-bas aussi, tant qu’il sert) ;
- les tickets de même rang dans la fiche d’un objectif ne sont pas toujours dans le même ordre.

## Ce que PON-889 a pris, et ce qu’il laisse

PON-889 porte les projets (liste, création, fiche, brief, images, notes, réglages, suppression), l’état du runner, une
commande tapée dans la page, les réglages, et la mise à jour lancée depuis la console. Python lu :
`88b79a23189fd65b5eee87e80a8a3645ef0698e2`.

**La comparaison** : chaque lecture est dans `contract.test.ts`, chaque écriture dans `writes.test.ts`, avec les tables et
`config.toml` laissés de chaque côté. Trois choses n’y sont pas comparées, faute d’être les mêmes : la version, l’offre
de mise à jour, et ce que seul un démon sait. Une mise à jour est jouée par `upgrade.test.ts` sur des doublures : rien n’y
est installé ni relancé. Le pont des e2e ne demande plus au Python qu’une adresse que cette console ne sert pas.

**Les écarts qui se voient** :

- **ce qui demande git, une installation ou un compte passe par le démon** : où est un projet, l’`origin` d’un dossier, les
  worktrees à retirer, le Chromium de Ponos, le reste de l’abonnement, la version à installer. Sans démon la page s’ouvre
  quand même, ces champs vides ; créer un projet d’un dossier sans nommer son dépôt et mettre à jour disent qu’il manque ;
- **un préfixe envoyé seul est enregistré**. Le Python répond « say whether the project has its own automatic
  validation » : sa fiche ne peut pas changer un préfixe (défaut à corriger là-bas aussi) ;
- **un SVG envoyé comme image est refusé**, au lieu de rester en attente ;
- **dans un dépôt cloné, la page ne propose pas de se mettre à jour** : il n’y a pas de version posée à remplacer ;
- `ponos sync` n’est plus dans la liste des commandes de la page : la nouvelle ligne de commande ne l’a pas.

**Il laisse** : le nombre de conversations en cours dans l’état (fait depuis par PON-890) ; les statistiques et la dépense de
`web/overview.py`, et l’abonnement d’un téléphone (PON-891, fait depuis).

## Ce que PON-891 a pris, et ce qu’il laisse

PON-891 porte les routes des autres pages : supprimer et lancer une récurrence et son activité, les objectifs, les
statistiques et `/api/spending.csv`, les skills, les étapes de la première connexion, GitHub, le navigateur, la place
sur le disque, Orca, les notifications poussées, et `/openapi.json`. Python lu :
`a7d98c0f0b8e4ac51918be3d5825a69d571cbafa`.

**La comparaison** : les lectures sont dans `contract.test.ts`, les écritures dans `writes.test.ts`. Ce qui regarde la
machine est dans `machine-side.test.ts`, où un vrai démon sans boucle est lancé à côté de chaque tableau jetable, avec un
GitHub, un `gh` et un `claude` de paille. Une clé Anthropic ou OpenRouter ne s’y essaie pas, l’adresse de ces services
n’étant pas un réglage : `apps/daemon/test/asks-setup.test.ts` le fait. Les e2e de ces pages ne demandaient plus au Python que
la conversation, portée depuis par PON-890.

**Les écarts qui se voient** :

- **ce qui regarde la machine ou un compte passe par le démon** : lancer une récurrence, la place sur le disque, Orca,
  l’essai d’une notification, ouvrir un navigateur, GitHub, les étapes de la première connexion. Sans lui, ces demandes
  sont refusées en 503 ; la page Navigateur s’ouvre et le dit, les skills des dépôts manquent à la liste, et un retour
  de GitHub tombe sur une page qui l’explique ;
- un aller vers GitHub commencé avant que le démon redémarre est à refaire : son code n’est tenu qu’en mémoire ;
- **un fournisseur qu’on ne peut pas essayer n’est pas gardé** : le Python écrit d’abord le choix du CLI ;
- **le ticket d’essai demande une place au démon**, au lieu de lancer `ponos run --ticket`, un second processus sur le
  tableau ; ce que la page en rapporte est le mot du démon ;
- les objectifs se comptent sur le tableau lu maintenant, et non sur le dernier dessiné ;
- le navigateur de Ponos s’installe par une commande, celle de Playwright, et non deux ;
- essayer une notification sur un téléphone qui n’est pas abonné le dit, au lieu de « no such route ».

**`/openapi.json`** nomme les mêmes adresses, les mêmes champs et les mêmes descriptions (`openapi.test.ts`), à ceci près :

- ni `operationId`, ni le 422 de FastAPI, que la console ne répond pas sous cette forme ;
- un champ qui peut être vide s’écrit `type: [x, "null"]`, et non `anyOf` ;
- la version est celle du paquet.

**Les formes ne sont pas recopiées à la main** : jusqu’à la bascule, `scripts/api_shapes.py` les écrit depuis
`web/answers/` et les routes dans `apps/console/src/server/shapes/`, et un test échoue si on l’oublie. Le jour où le Python
part, elles deviennent la source.

**Un défaut du Python, à corriger là-bas aussi** : la forme d’une entrée du journal d’un ticket (`AuditEntry.action`)
n’a ni `validation` ni `project`, que la route rend pourtant. Le schéma des deux consoles est donc incomplet là.

**Il laisse** les conversations (PON-890, fait depuis), et `/api/mcp/servers` et `/api/mcp/test` avec les outils MCP (PON-892).

## Ce que PON-890 a pris, et ce qu’il laisse

PON-890 porte les conversations avec l’espace de travail : les 23 routes `/api/chat*`, la file, Stop, le modèle, le projet,
les pièces jointes, le message redit, le titre, les cartes sous une réponse, la clé prêtée à un tour, et la dictée. Python
lu : `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa`.

**La comparaison** : chaque lecture est dans `contract.test.ts`, chaque écriture dans `writes.test.ts`. Un même faux `claude`
répond des deux côtés : ce qu’il reçoit est comparé aussi, le cadre de la conversation et sa ligne de commande compris. Une
vraie conversation dictée a été menée : voir [essai.md](essai.md).

**Les écarts qui se voient** :

- **il faut le démon pour envoyer un message** : c’est lui qui lance toutes les sessions. Sans lui, l’envoi est refusé (503)
  avant que rien ne soit écrit, avec la raison ; relire, renommer, chercher et supprimer marchent sans lui ;
- **un démon qu’on arrête finit les tours en cours**, comme Stop : ce qui était dit est gardé, la file attend. Un
  redémarrage, lui, attend la réponse. Tué net, il laisse un tour en erreur qui dit de renvoyer le message. La session tuée
  avec lui, si elle tourne encore, n’est reprise par personne : c’était déjà le cas d’une console Python tuée net ;
- **une console qu’on arrête interrompt aussi ses tours** : le démon voit la connexion se fermer ;
- le journal d’un tour porte l’identifiant de sa conversation : deux tours commencés dans la même seconde écrivaient dans le
  même fichier (défaut à corriger là-bas aussi).

**Il laissait** les outils de `/mcp`, leurs cartes sous une réponse et celle d’un ticket supprimé : faits depuis par PON-892.

## Ce que PON-892 a pris, et ce qu’il laisse

PON-892 porte le serveur MCP de la console (`/mcp`, ses 33 outils, mêmes noms, mêmes champs, mêmes mots) et les deux
routes de son onglet, `/api/mcp/servers` et `/api/mcp/test`. Python lu : `19add86dd417068e8887f545dffe8370cbef685a`. Les
outils appellent les règles que la console avait déjà ; ils n’en ont pas à eux.

**La comparaison** : la liste des outils, chaque lecture et chaque refus sont dans `contract.test.ts` ; chaque écriture est
dans `writes.test.ts`, avec les tables laissées de chaque côté. Ce qui touche la machine (cloner, déplacer un projet,
supprimer un ticket et ses worktrees, `claude mcp list`) est dans `machine-side.test.ts`, et chaque façon dont une adresse
essayée peut échouer dans `mcp-servers.test.ts`. L’essai de la colonne « On » est refait : [essai.md](essai.md).

**Les écarts qui se voient** :

- **cloner un dépôt passe par le démon** (`project/bring` sur son socket). Sans lui, `create_project` et `update_project`
  refusent un dépôt et disent pourquoi ; le reste marche ;
- les worktrees d’un ticket supprimé sans démon restent jusqu’au prochain ménage ;
- l’échéance d’un objectif s’écrit `AAAA-MM-JJ` et rien d’autre : Python lit aussi `20270601` ou une semaine ISO ;
- `1.0` est accepté là où un entier est demandé, et un nombre s’écrit `1`, non `1.0` : JSON n’a qu’une sorte de nombre ;
- la version que dit le serveur est celle du paquet.

**Les cartes sous une réponse** : ce qu’un outil MCP écrit pendant un tour y a la sienne, un ticket supprimé compris
(`chat.test.ts`).

**Les suites relues cas par cas.** Les fichiers `pass-endings`, `pass-texts`, `pass-checks`, `delivery-moving`, `loop`,
`upkeep` et `answer.test.ts` du démon, et `relay.test.ts` de `core`, portent les cas qu’aucun test ne disait encore. Ils ont
montré trois écarts, corrigés :

- une publication interrompue par un arrêt gardait sa dernière étape sur sa carte : la nouvelle version l’efface, comme le Python ;
- une branche qui porte le nom d’un dossier du dépôt faisait échouer la liste de ses commits (défaut à corriger dans le Python aussi) ;
- `ponos service run --print-token`, quand le jeton est hors de portée, dit « error: » et non « refused: ».

**Sans cas à eux**, vus en relisant et non démontrés par un test : l’effort d’une session reprise à un démon précédent, le
fichier de bibliothèque nommé dans l’invite d’un ticket, et la sauvegarde d’un worktree interrompu citée dans son commentaire.

**Ce qu’il laisse**, à PON-883 : les scripts et les tests qui écrivent leurs tableaux d’essai
avec le Python.

## Modules

| Module | Ce qu'il fait, dit par lui-même | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| `src/ponos/__init__.py` | ponos — tickets turned into Claude Code sessions. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | La version s’écrit sans le numéro du Python, qui reste celui du produit livré |
| `src/ponos/__main__.py` | The command line interface. | porté | PON-877 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | `apps/cli/src/command.ts` et `arguments.ts` : un lecteur de ligne à nous, voir plus haut. Une commande pas encore portée dit quel ticket l’apporte, et rend 1 |
| `src/ponos/access.py` | The access a ticket asks for, checked before a session is paid for to find it missing. | porté | PON-886 | `b681b0d14c74f74159c61de993e88a7fe32a1e41` | Découpé : lire les accès demandés dans `core`, les vérifier dans le démon. Le navigateur se demande à `AccessDesk` (PON-878) |
| `src/ponos/activity.py` | Le journal des activités : ce qui s'est passé dans Ponos, du plus récent au plus ancien. | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `src/ponos/adoption.py` | Taking back the sessions a runner before this one started. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Les règles de garde d’une session reprise ne sont pas réécrites : elle lit déjà les siennes |
| `src/ponos/agent_files.py` | Ce qu'un outil d'agent dépose dans un worktree, gardé hors des commits. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Un `CLAUDE.md` non suivi est retiré avant d’être réécrit : le Python écrit à travers un lien vers `AGENTS.md`, et écrase le fichier du dépôt. Laissé tel quel si git ne peut pas dire s’il est suivi |
| `src/ponos/agents.py` | The role a ticket is handled by. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `src/ponos/attempts.py` | « Tentatives » : un ticket essayé deux fois, côte à côte, sous deux tickets frères. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `src/ponos/base.py` | What every other piece of a run has under its hand. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Pas de classe commune : `Runner` réunit les interfaces (`…Desk`) que chaque chapitre demande |
| `src/ponos/blocks.py` | Why a ticket stopped, as a code rather than as a sentence. | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `src/ponos/board.py` | Reading the board, and the tidyings a pass does before reading it. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Le ménage ne ferme plus le run d’un ticket dont la session est finie et la livraison en cours : le Python le marque « failed » si l’entretien passe pendant une CI locale ou un rebase (défaut à corriger là-bas aussi). Un ticket qu’on vient de quitter n’est plus tenu à l’écart quinze secondes (`SETTLE`) : la base se relit à jour. Un tableau sans une colonne ou sans une option n’existe plus |
| `src/ponos/board_journal.py` | What the board's writes left behind: the journal of `ponos.db`, and a page's fingerprint. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | L’empreinte d’une page n’est comparée que dans un même processus : elle n’a pas la valeur de celle du Python |
| `src/ponos/browser.py` | Ponos's own browser: what the runner and the console know of it, without Playwright. | porté | PON-878, PON-872, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Quel navigateur, le site d’un identifiant, les profils gardés, la vue en direct, et le navigateur ouvert pour une personne depuis la console, que le démon lance. L’hôte se lit par `URL`, comme Chromium, et non par `urlsplit`. Plus d’extra : `playwright-core` est une dépendance, seul Chromium se télécharge |
| `src/ponos/browser_probe.py` | Whether the profiles' Chromium really starts here, asked by starting it. | porté | PON-878, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | `browser/check.ts`, que la santé et `ponos doctor` appellent |
| `src/ponos/browser_server.py` | `ponos-browser`: the MCP server a session drives Ponos's browser with. | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | `apps/daemon/src/browser/`. Mêmes outils, mêmes phrases, mêmes `PONOS_BROWSER_*` ; plus de `PYTHONPATH`, et `NODE_OPTIONS` vidé pour qu’un projet n’y charge rien |
| `src/ponos/budget.py` | What the spending limits should be, read off what was really spent. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Le calcul dans `core`, la lecture des trente jours dans `Spending` |
| `src/ponos/channels/__init__.py` | Where the runner reaches you, and where you answer it from. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | `apps/daemon/src/channels/` |
| `src/ponos/channels/capture.py` | A ticket written from a phone: « /ticket <project> <what to do> ». | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | Une dictée légendée « /ticket ponos » trouve son projet : le Python coupe la commande au premier espace, et le texte entendu, posé à la ligne, collait au nom (défaut à corriger là-bas aussi) |
| `src/ponos/channels/slack.py` | Slack: the same conversation, where the team already is. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/channels/telegram.py` | Telegram: the two-minute channel. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/ci.py` | The state of a pull request's checks, kept beside the ticket that waits on it. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Le ticket est relu et ses réservations revérifiées une fois que GitHub a répondu : la lecture est asynchrone |
| `src/ponos/cleanup.py` | What a run leaves on disk, and the day it stops being worth keeping. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Garde davantage : un dossier dont git ne peut rien dire, un ticket fini dont des commits ne sont sur aucune branche. Un dossier qui n’a pas pu partir est annoncé gardé. Les tickets en vol sont relus avant chaque dossier, un lien n’est jamais suivi, et sans rétention des journaux un dossier sans ticket attend `stale_worktree_days` |
| `src/ponos/commands/__init__.py` | The commands of `ponos`, one module per domain. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/commands/actions.py` | What acts on a ticket, or on the run of them all: the moves the console makes. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | Sur trois modules : `acting.ts`, `halting.ts`, `telling.ts` |
| `src/ponos/commands/board.py` | What reads the board: `list`, `subtypes`, `schedules`, `diagnose`, `projects`. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | `schedules --run` qui échoue dit pourquoi |
| `src/ponos/commands/cleaning.py` | `ponos clean`: what failures left behind. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/commands/connections.py` | What the machine is connected to: extras, links, MCP, vault, Tailscale and the rest. | porté | PON-877, PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | `extras` est dans `apps/cli/src/commands/upkeep.ts`. D’un clone, ce qui toucherait aux services de l’installation est refusé |
| `src/ponos/commands/diagnosis.py` | `doctor`, `config` and `notify`: whether the installation works. | porté | PON-877, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `src/ponos/commands/past.py` | What was done and said: `history` and the console's conversations. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/commands/reading.py` | What a ticket's sessions left: `logs` and `show`. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/commands/scheduling.py` | `ponos run` and `ponos daemon`: what starts sessions. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | « subscription usage unknown » ne se dit que lorsqu’une session va partir. Un ticket inconnu est refusé sans la ligne d’usage avant. La vérification de version au départ est à PON-879 |
| `src/ponos/commands/service.py` | `ponos service`: the daemon and the console, under systemd or in the foreground. | porté | PON-877, PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | D’un clone, `on` et `off` sont refusés là où des unités sont posées |
| `src/ponos/commands/status.py` | `ponos status`: the services, the places, the credits, the board. | porté | PON-877, PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | |
| `src/ponos/commands/terminal.py` | What every command says on a terminal, and reads the configuration with. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/commands/upkeep.py` | The installation as a whole: `update`, `export`, `import`, `migrate`. | porté | PON-879, PON-888 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | `upkeep.ts` et `moving.ts`. `--node` dit qu’on y est déjà, `--back` appelle le Python, `--environment` refait le Node |
| `src/ponos/computer.py` | Computer use: the desktop's applications, driven by Cua Driver, for a session that is given them. | porté | PON-874, PON-875, PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `src/ponos/config.py` | Reading and validating ~/.config/ponos/config.toml. | porté | PON-869, PON-870, PON-872, PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `load` reçoit les secrets au lieu d’ouvrir le coffre ; `~compte/` n’est pas résolu ; une adresse IPv6 avec `%zone` est refusée. La page des réglages est dans `settings.ts` |
| `src/ponos/conversation.py` | Talking to the runner in the comments, rather than only through the board. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | Découpé : les fils dans `core` (`threads.ts`), les réponses gardées dans `db` (`replies.ts`), les dossiers dans le démon (`talks.ts`) |
| `src/ponos/conversion.py` | Converting a `config.toml` an older version wrote — once, and only when asked. | porté | PON-869, PON-870, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/credits.py` | Waiting for the credits to come back, instead of failing on them. | porté | PON-875, PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `src/ponos/crossing.py` | Handing this installation over to the Ponos that runs on Node, and taking it back. | ne se porte pas | PON-879 | | Part avec le Python (PON-883) |
| `src/ponos/daemon.py` | `ponos daemon`: the process that holds the places, for as long as the machine is up. | porté | PON-876, PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | Un dossier d’état trop profond pour un socket le dit et sert quand même. Une mise à jour relance le démon par le lanceur |
| `src/ponos/db.py` | The runner's local memory, in one SQLite file: ~/.local/state/ponos/ponos.db. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | Les 72 migrations ne sont pas réécrites : une base plus ancienne est refusée (`TooOld`), une plus récente aussi (`TooNew`). La base est un objet passé à chaque appel, plus un état du module |
| `src/ponos/decisions.py` | What a card waiting on you offers to do about it, and what doing it says. | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `src/ponos/delivery.py` | The last column: carrying out the tickets you have validated. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Une fusion forcée que retient un job encore en route attend, au lieu de devenir une question. La fusion qui suit un conflit résolu passe par la file du dépôt, comme les autres. Le ticket « Réparer main » est écrit en une fois. La colonne validée existe toujours : ses statuts sont fixes |
| `src/ponos/dependencies.py` | What a ticket waits for before it may start: the tickets it names under « Après ». | porté | PON-872, PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `src/ponos/diagnosis.py` | A diagnostic that found its cause: its fix tickets created, its report written, closed. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | `execution/diagnosis.ts` |
| `src/ponos/diagnostic.py` | A diagnostic: what its session is told, what it may reach, and what it hands back. | porté | PON-870, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | `fixes.ts` et `prompts/diagnostic.ts`. Un type refusé donne la liste sans les parenthèses d’un tuple Python |
| `src/ponos/digest.py` | The week on one screen: what was delivered, what it cost, what is waiting for you. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/disk.py` | Writing what the runner keeps, so that neither a crash nor the umask shows. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `src/ponos/effort.py` | How hard a ticket's session thinks: the levels `claude --effort` takes, and who may ask for the last. | porté | PON-869 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `src/ponos/environment.py` | The virtual environment each installed version runs in. | porté | PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | `packaging/setup.sh` : le Node de la version, à la place de son `.venv`. Un seul extra, `browser`, dont il ne reste que Chromium |
| `src/ponos/estimates.py` | What a ticket is likely to cost, and how long it is likely to take, before it starts. | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `src/ponos/execution.py` | Running the session, and the two ways a ticket comes back from one. | porté | PON-876, PON-877, PON-878 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `src/ponos/forks.py` | « Relancer depuis ici »: a ticket's next session, started from one step of an earlier one. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `src/ponos/generated.py` | Conflicts nobody should pay a session for: generated files and the changelog. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `src/ponos/git.py` | The little bit of git and gh the runner needs. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Chaque commande est asynchrone ; une file par dépôt remplace le verrou. Un commit de sauvegarde qui échoue arrête le ticket, le Python l’ignorait. Une branche poussée entre-temps par quelqu’un est reconnue : le Python lit la dernière ligne de git, qui ne le dit jamais, et annonce « push refusé » |
| `src/ponos/github_app.py` | GitHub reached through an app of its own, rather than through a person's `gh`. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Des demandes simultanées ne tirent qu’un jeton. Un renouvellement qui échoue laisse le jeton en main. Le renouvellement en session ouvre le coffre de l’installation, donc refusé jusqu’à PON-882 |
| `src/ponos/github_checks.py` | What GitHub says of a pull request's checks, read through `gh`. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `src/ponos/github_token.py` | GitHub reached with a token, for whoever has no GitHub App to set up. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `src/ponos/goals.py` | The goal a ticket serves. | porté | PON-876, PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `src/ponos/guards.py` | Garde-fous appliqués avant l'outil, plutôt que demandés dans un prompt. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Un motif de `[guards]` s’écrit toujours comme en Python ; il est traduit pour JavaScript. Le hook est un programme Node à lui, lancé sans `NODE_OPTIONS` |
| `src/ponos/health/__init__.py` | Whether the installation can run a ticket — and what to do when it cannot. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | `apps/daemon/src/health/index.ts`. Faite par le démon, que la console interroge ; voir plus haut |
| `src/ponos/health/board.py` | The board group: `ponos.db` read, and what the runner does with a discussion. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | Les vérifications d’un projet ont lieu : le Python les saute (défaut à corriger là-bas aussi), voir plus haut |
| `src/ponos/health/check.py` | The shape every check shares, apart from the checks themselves. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | La forme est dans `packages/core/src/agent/health.ts`, que la console partage |
| `src/ponos/health/claude.py` | The Claude Code group: the binary, its version, who answers the sessions, the models. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `src/ponos/health/fixing.py` | The fixes a check offers, made once confirmed. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `src/ponos/health/github.py` | The GitHub group: whether a pull request can be opened, and on which repository. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `src/ponos/health/installation.py` | The machine group, continued: Ponos's own installation rather than the computer. | porté | PON-888, PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | Pas de vérification de l’environnement Python. La version est demandée au dépôt. Copier et réparer la base passe par `node:sqlite` |
| `src/ponos/health/machine.py` | The machine group: what this computer gives a session. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | La charge de la machine se lit toujours. La place à rendre de Docker se lit sans son pourcentage |
| `src/ponos/health/projects.py` | The projects group: each project of the board, found on this machine and reachable. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `src/ponos/health/settings.py` | The settings group: what `config.toml` says, read for what would surprise. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | La phrase qui dit que les idées passent dans la console et non dans le démon est partie : ici, c’est le démon |
| `src/ponos/http.py` | Every request the runner sends, and what it does when one goes unanswered. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Le `fetch` de Node, sans client par service : certificats et proxy valent pour tout le processus, et Node refuse quelques ports. Une erreur ne cite jamais l’adresse ni un en-tête. Un `POST` coupé par une erreur TLS n’est pas rejoué |
| `src/ponos/idea_schedule.py` | Finding ideas without being asked: when, for which projects, and what a pass remembers. | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Le passage est lancé par le démon, et non par la console : son coût compte dans la dépense du jour, une pause ou un crédit épuisé l’arrêtent. La raison d’un projet sauté est la phrase de l’erreur, sans le nom de l’exception Python |
| `src/ponos/ideas.py` | Ideas Ponos proposes, and what was decided about each of them. | porté | PON-887 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `src/ponos/ids.py` | One spelling of a page identifier, whoever wrote it. | porté | PON-866 | `01a0b70ed855073d620c5946ea14898dae2f0a0c` | |
| `src/ponos/images.py` | A project's picture, kept on this machine and kept in step with the board. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `apps/console/src/server/pictures.ts`. Le tableau est local : une image s’écrit aussitôt, sans attente ni conflit entre deux copies. Un SVG envoyé est refusé (400), que le Python gardait en attente pour toujours. L’image d’une autre adresse est copiée dans `images/`, sans la table `images` |
| `src/ponos/journal.py` | Every run, and every step of it, kept where the console can ask for them. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | Le nom d’un ticket « en vol » et le masquage sont donnés par l’appelant |
| `src/ponos/kinds.py` | What kind of work a ticket is, decided before any of it is done. | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `src/ponos/later.py` | When a ticket is to run: a moment as somebody types it, and whether it may hold a ticket. | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | Une heure tapée est une vraie heure de la machine, même de l’autre côté d’un changement d’heure : le Python garde le décalage d’aujourd’hui. Un décalage absurde est illisible, là où le Python répond 500 |
| `src/ponos/launches.py` | Asking the daemon to start one ticket now, and hearing what it did. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `src/ponos/ledger.py` | The board as `ponos.db` keeps it: tickets read and written there, the other pages beside them. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | Les propriétés sont des valeurs simples, sans l’enveloppe `{"type": …}` d’avant la base |
| `src/ponos/leftovers.py` | What a session starts and does not stop: its processes and its containers. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | N’attend plus une fois les processus partis, et n’envoie `SIGKILL` qu’à ceux qui restent. Un `..` dans un chemin est résolu |
| `src/ponos/library.py` | The files Ponos keeps for the sessions: a charter, a contract, a brief, screenshots. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | `save` est asynchrone : le corps d’une requête l’est dans Node |
| `src/ponos/local_ci.py` | The project's CI, run on this machine before the pull request is opened. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Seule la fin du journal est relue. Une place s’attend sans bloquer le démon |
| `src/ponos/log.py` | The runner's own journal: what it said, and every error it caught, with its trace. | porté | PON-876, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | `apps/daemon/src/log.ts` |
| `src/ponos/machine.py` | The Machine page's two doors: the container's desktop and a shell in it, from the console. | porté | PON-878 | `2f3224429965dd1b44efa6bc748cfd9bee7aee3b` | `script(1)` tient le terminal, là où Python ouvre un `openpty` ; un refus est toujours un 403 avant l’ouverture du WebSocket |
| `src/ponos/memory.py` | What Ponos remembers from one session to the next: short facts, in `ponos.db`. | porté | PON-871, PON-872, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `src/ponos/migration.py` | Ponos moved whole to another machine — a laptop to a server, and back. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | `apps/daemon/src/migration.ts` et `tar.ts`. Une clé du coffre que le trousseau refuse remet ce qui était là |
| `src/ponos/models.py` | Which model a ticket runs on when nobody said. | porté | PON-869, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `src/ponos/naming.py` | Naming a ticket that was written without a title. | porté | PON-872, PON-875 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `src/ponos/notes.py` | What a project has learned, kept as notes the next tickets read. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `src/ponos/notifications.py` | The bell: what asks for your attention, kept until you have seen it. | porté | PON-871, PON-872, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/notify.py` | Desktop notifications, for work that happens while you look elsewhere. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | Le processus détaché reçoit ce qu’il suit en argument, en JSON : pas de `PONOS_NOTIFY_KEY`. Un `notify-send` qui sort en erreur est dit comme un échec |
| `src/ponos/openrouter.py` | One key, and every model behind it. | porté | PON-875, PON-890 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | `packages/core/src/agent/openrouter.ts` : la console y lit le catalogue et y envoie la dictée |
| `src/ponos/orca.py` | Orca, the GNOME screen reader: given back as it was found after a session that drives the desktop. | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | Même `orca.json`, même verrou : les deux démons se comprennent |
| `src/ponos/page_files.py` | The files the pages carried, kept beside `ponos.db` under `page-files/`. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `src/ponos/pages.py` | The pages that are not tickets, as `ponos.db` keeps them: projects, agents, goals, schedules. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | Les mêmes valeurs simples que `ledger.py` |
| `src/ponos/passwords.py` | The console's password, kept as a scrypt digest rather than as itself. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | Venu de PON-871 : l’écriture de la configuration en a besoin |
| `src/ponos/pause.py` | Ponos told to stop working, as a whole: a file, so that it outlives the daemon. | porté | PON-871, PON-872, PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `src/ponos/planning.py` | « Plan d'abord » : a ticket that proposes how it will be done before doing it. | porté | PON-870, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `src/ponos/preparation.py` | Everything between a ticket coming off the board and a session starting. | porté | PON-886 | `b681b0d14c74f74159c61de993e88a7fe32a1e41` | Le tableau a toujours toutes ses colonnes : les replis pour une colonne absente n’ont plus d’objet. Les profils de navigateur, l’objectif et la seconde tentative se demandent à `PreparationDesk` (PON-876, PON-878) |
| `src/ponos/prerequisites.py` | What a machine needs before a ticket can run on it, and how to get each. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | Personne ne l’appelle encore : ce sont les étapes de la première connexion (PON-872) |
| `src/ponos/preview.py` | Before/after captures of a ticket for a user interface, taken from the running project. | porté | PON-870, PON-878 | `2f3224429965dd1b44efa6bc748cfd9bee7aee3b` | Le démon les prend (`previews.ts`, `execution/previews.ts`), la console les montre ; où elles sont est dans `packages/db` |
| `src/ponos/priority.py` | A ticket's priority: a score from 0 to 100, highest first. | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | Un infini ou une liste donnent 100 ou 50, là où Python lève une erreur ; les chiffres arabes ne se lisent pas |
| `src/ponos/profiles.py` | The browser profiles as resources: one user at a time each, a session or a person. | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | Les prises sont dans `packages/db` (`browser-holds.ts`) : la console et le démon les lisent toutes les deux |
| `src/ponos/progress.py` | What the session is doing, said on the board while it does it. | porté | PON-872, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | Pas de fil pour écrire à part : le journal d’une session est un fichier, rien ne retient le CLI. Un message dont le contenu est un simple texte ne coupe plus le suivi. |
| `src/ponos/project_settings.py` | What a project decides for itself, over what `config.toml` decides for all. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | Les trois formes qu’il lit (`planning.Rule`, `preview.Setting`, `diagnostic.Access`) sont dans `core`, `declared.ts` |
| `src/ponos/projectless.py` | « Sans projet »: the project of a ticket that has none, and a project named rather than pointed at. | porté | PON-869, PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | La migration qui a rangé les tickets sans projet ne se porte pas : elle est passée |
| `src/ponos/projects.py` | Matching a project of the board to a repository on disk. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | `bring` refuse deux clones d’un même dépôt, comme `resolve`, et accepte un dossier vide. Deux clonages dans le même dossier s’attendent. `clone` s’appelle `fetch` |
| `src/ponos/prompt.py` | The prompt handed to the Claude session. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | Mêmes textes, au caractère près : un test les compare à ceux du Python |
| `src/ponos/provider.py` | Who answers a session: the CLI signed in as you, an Anthropic key, or OpenRouter. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `src/ponos/public_ids.py` | The id a person says out loud: `PON-142`. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `src/ponos/push.py` | The bell, rung on a phone: Web Push from the console installed as an app. | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `src/ponos/question.py` | The question a blocked ticket asks, and what an answer to it means. | porté | PON-869, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `src/ponos/recurrence.py` | Tickets that come back on their own, from a row in the Schedules database. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `src/ponos/redaction.py` | Passwords and tokens, kept out of what a ticket says. | porté | PON-869 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `src/ponos/replies.py` | Talking rather than working: the comments that are waiting for an answer. | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Une réponse ne prend plus de place : elle va à côté, cinq à la fois. La mémoire de la machine, la pause et le crédit la retiennent toujours |
| `src/ponos/reports.py` | What a run writes down: on the ticket, on the board, on your phone. | porté | PON-886, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | `answers.ts` tient ce qui arrive d’un téléphone. Pas de cache des commentaires : la base est un fichier. Demander s’il reste du crédit est devenu asynchrone, puisque la réponse vient du CLI. Les envois ne retiennent pas le run : ils partent dans l’ordre, à côté, et le passage comme le démon les attendent avant de finir (`outside.ts`) |
| `src/ponos/resources.py` | What the machine has left, and whether it can still reach anybody. | porté | PON-875, PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `src/ponos/results.py` | A ticket's result: the deliverable, kept apart from the account of the session. | porté | PON-869, PON-872, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | `legacy` ne se porte pas : seule la migration de la base, faite par le Python, s’en sert |
| `src/ponos/review.py` | The self-review: a second reading of a branch, before anybody else's. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Les prompts et les sessions sont demandés à `ReviewDesk` (PON-875) |
| `src/ponos/reviews.py` | A pull request reviewed on GitHub, taken as work. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Statut et réservation revérifiés après la réponse de GitHub ; la ligne est relue après l’envoi des réponses |
| `src/ponos/rotation.py` | The session logs' ceiling: `logs/` never holds more than `log_max_mb`. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `src/ponos/runner.py` | A run with no daemon behind it: take the ready tickets, do them, report back. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `src/ponos/scheduler.py` | The daemon's loop: a place frees, the next ready ticket takes it. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Une boucle asynchrone au lieu de fils. Une publication qui attendait une place et dont on a retiré la validation entre-temps ne part pas. Réponses, déblocages, prompts « On », workflows et idées vont à côté des places (PON-887) |
| `src/ponos/schedules.py` | What comes back on its own: a recipe for a ticket, and how often it is born. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Le calendrier dans `core`, comparé au Python autour des changements d’heure |
| `src/ponos/schema.py` | What `config.toml` may say, table by table — pydantic models of the file. | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | Des lecteurs à nous plutôt que Zod (voir architecture.md). L’erreur d’un fichier qui n’est pas du TOML est dite dans les mots de `smol-toml` ; une date sans guillemets est citée telle qu’elle est écrite ; un entier au-delà de 2^53 perd ses derniers chiffres |
| `src/ponos/session.py` | Running a Claude Code session on a ticket, and knowing what it did. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | Un pid inférieur ou égal à 1 n’est jamais une session. Un processus se reconnaît vivant à sa ligne de commande et à son état dans `/proc`. Le partage des cœurs entre les places (`share`) vient avec PON-876 : la session reçoit le nombre |
| `src/ponos/skills.py` | Les skills Claude Code que Ponos donne à ses sessions : gardées dans `ponos.db`. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | Décoder les fichiers envoyés en base64 (`decode`) reste à la route qui les reçoit |
| `src/ponos/spending.py` | What the sessions cost, session by session, as a CSV to justify an invoice. | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Dans `core/invoice.ts` ; la route et la commande le demanderont |
| `src/ponos/state.py` | The scheduler's place, claims, sessions, logs and history, under ~/.local/state/ponos. | porté | PON-870, PON-877, PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | Les unités sont écrites par `installed/files.ts`. Le verrou passe par `flock(1)`, posé sur notre descripteur |
| `src/ponos/steering.py` | Talking to a session while it runs: a correction, or a message for after. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | Le hook est un programme Node à lui, comme celui des garde-fous |
| `src/ponos/stopping.py` | Asking the run that holds a ticket's session to let go of it. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `src/ponos/store.py` | Where the board lives, and the words every part of the runner reads it with. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `src/ponos/subtypes.py` | What kind of change a code ticket is: a bug, a feature, some upkeep. | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `src/ponos/systemd.py` | What the user's systemd says about the daemon — and the timer it replaced, taken down. | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | `migrate` ne se porte pas : plus de filet de migration |
| `src/ponos/tailscale.py` | Reaching the console from a phone, over Tailscale, without opening it. | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | La commande `ponos tailscale` est dans `apps/cli/src/commands/connections.ts` |
| `src/ponos/tether.py` | What holds a Claude session once the runner that started it has gone. | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | Un programme Node à lui, qui n’importe rien de Ponos, comme en Python |
| `src/ponos/ticket.py` | A ticket, and the work it becomes once a run has taken it on. | porté | PON-869, PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `src/ponos/ticket_page.py` | A ticket's page, in parts: the mission somebody wrote, its result, and what was done. | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `src/ponos/tickets.py` | The ticket as `ponos.db` keeps it: a row, and its comments. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `src/ponos/timestamps.py` | Reading an ISO timestamp, and what one without an offset means. | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | À la milliseconde, la précision de `Date`, et non à la microseconde ; l’an 1, que rien n’écrit, ne se lit qu’en UTC |
| `src/ponos/transfer.py` | A whole Ponos in one archive, and the same archive read back into another. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | `packages/db/src/transfer.ts` et `zip.ts` |
| `src/ponos/transitions.py` | A ticket that says what happens when its status changes: the « On » column. | porté | PON-872, PON-876, PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Le changement vu et l’exécution s’écrivent dans la même transaction. Une exécution qu’un démon tué a laissée ouverte est close, jamais relancée |
| `src/ponos/triggers.py` | Les déclencheurs entrants : une URL qu'un outil appelle, et un ticket qui naît. | porté | PON-871, PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | Dans un modèle, un nombre JSON écrit `1.0` donne « 1 » |
| `src/ponos/unblocking.py` | Looking again at what is blocked, and letting go of what no longer is. | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | À côté des places, comme les réponses |
| `src/ponos/update.py` | Keeping the installation on the latest version, with nobody asking for it. | porté | PON-879 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | `apps/daemon/src/installed/`. Une archive vérifiée au lieu d’un clone, essayée sur une copie avant de servir. Tags sans `v`. La console lancée sans systemd est relancée aussi |
| `src/ponos/vault.py` | The keys a ticket's session works with, and the one rule that goes with them. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | Le masquage cherche aussi une valeur accentuée telle que JSON l’échappe |
| `src/ponos/vault_store.py` | Ponos's own vault: the keys typed into Context → Vault, kept encrypted. | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | Le trousseau de la machine est lu, jamais écrit, jusqu’à PON-882. Une expiration s’écrit `AAAA-MM-JJ`, rien d’autre |
| `src/ponos/voice.py` | What the runner says on a ticket, and the language it says it in. | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | Un mot que personne n’a rempli lève une erreur ; `network-retry` sans résumé dit « ended » au lieu d’échouer |
| `src/ponos/web/__init__.py` | The web console: the board, the command line and the workspace chat, in one page. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | un nom de paquet |
| `src/ponos/web/accounts.py` | The people a console is shared with, what each may do, and what each did. | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `src/ponos/web/agui.py` | A turn of the workspace, said in AG-UI: the protocol the console's chat reads. | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `apps/console/src/server/chat/agui.ts` |
| `src/ponos/web/answers/__init__.py` | What the API answers, said once, for the OpenAPI schema the page's types come from. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `apps/console/src/server/openapi.ts`, et les formes générées par `scripts/api_shapes.py` : voir plus haut |
| `src/ponos/web/answers/accounts.py` | Signing in, and the people a console is shared with. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/base.py` | What every answer is made of: the base model, `omitted()` and the types several domains share. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/board.py` | The board: its tickets, their columns, and what moving one answers. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/context.py` | What the sessions are given to read: context, memories, library and skills. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/conversation.py` | The conversation with the workspace, its attachments, models and voice. | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py`, et comparée par `contract.test.ts` et `writes.test.ts` |
| `src/ponos/web/answers/decisions.py` | The decisions a ticket waits for. | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `src/ponos/web/answers/events.py` | What the stream carries. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/github.py` | The connection to GitHub. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/goals.py` | The goals. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/health.py` | The installation's health. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `src/ponos/web/answers/ideas.py` | The ideas. | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `src/ponos/web/answers/machine.py` | The Machine page and the MCP servers — see machine.py. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/notifications.py` | The bell, the push devices and Orca. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/projects.py` | The projects and what each one decides for itself. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | la forme est celle que rend chaque règle, comparée par `contract.test.ts` |
| `src/ponos/web/answers/runner.py` | The runner: its places, its upgrade, its runs, logs and activity. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | de même |
| `src/ponos/web/answers/schedules.py` | What repeats: the schedules and their runs. | porté | PON-872, PON-887, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/settings.py` | The settings pages: fields, disk, MCP clients, triggers, vault and browser. | porté | PON-889, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py`, celle des clients MCP comprise, dont la route vient avec PON-892 |
| `src/ponos/web/answers/setup.py` | The first connection. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/statistics.py` | The statistics. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/answers/transfer.py` | Export and import — see transfer.py. | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `src/ponos/web/answers/workflows.py` | The workflows and their executions. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Générée dans `src/server/shapes/` par `scripts/api_shapes.py` |
| `src/ponos/web/api.py` | What the console can ask for, and what it is allowed to change. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `console.ts`, `PonosConsole` : pas de classe assemblée, chaque chapitre reçoit la console |
| `src/ponos/web/app.py` | The console as an application: FastAPI, served by uvicorn, behind one guard. | porté | PON-871, PON-872, PON-873, PON-891, PON-890, PON-892 | `95e9cf5eb345473025639517c6fa42e6ab49cff0` | La garde, la connexion, OAuth et ses pages, le flux, l’envoi d’un fichier à la bibliothèque, les déclencheurs, les retours de GitHub, la première connexion, `/openapi.json`, la conversation en AG-UI et `/mcp` |
| `src/ponos/web/attachments.py` | What a message to the workspace carries besides its words. | porté | PON-870, PON-872, PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `chat/attachments.ts` |
| `src/ponos/web/attempts.py` | How many times an address got the console's door wrong, and how long it waits. | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `src/ponos/web/base.py` | What every chapter of the console has under its hand. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `console.ts`, de même |
| `src/ponos/web/board.py` | The board as the console holds it, between two answers from the board. | porté | PON-872, PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | La file des déplacements est dans `outbox.ts`, la lecture du tableau dans `board.ts`. `ponos.db` est relu en entier : ni fenêtres, ni dérive (`drift` vaut toujours 0), ni copie `web/board.json`, ni lecture derrière la réponse. Les refus définitifs d’une API distante ne se portent pas |
| `src/ponos/web/chats.py` | The conversations of the console, kept in `ponos.db` and not in a file. | porté | PON-877, PON-872, PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `packages/db/src/chats.ts`, que la console et `ponos chats` partagent |
| `src/ponos/web/configuration.py` | What the console lets you set: the file, a project's own settings, the standing context. | porté | PON-871, PON-872, PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `settings.ts` pour le fichier, `project-settings.ts` pour un projet. Un préfixe envoyé seul est enregistré : le Python le refuse (défaut à corriger là-bas aussi). Pourquoi le navigateur de Ponos ne démarre pas est demandé au démon, et vide sans lui |
| `src/ponos/web/console.py` | The two things you can type into the console: a command, or a sentence. | porté | PON-889, PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | La commande tapée est dans `commands.ts`. La conversation est coupée en deux : `chat/chat.ts` et `chat/chats.ts` la tiennent, `apps/daemon/src/conversation.ts` lance la session. Voir « Ce que PON-890 a pris » |
| `src/ponos/web/creation.py` | Creating a project from the console, and what is checked before the page exists. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `project-new.ts`. Le clone d’un dépôt et l’`origin` d’un dossier sont demandés au démon. Sans lui, la vérification les laisse vides, et un projet créé d’un dossier sans dire son dépôt est refusé (503) |
| `src/ponos/web/desktop.py` | What the desktop app's icon says, in one answer: `/api/desktop`. | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `src/ponos/web/discussion.py` | Talking: the discussion on a ticket, the decisions a card waits on, and the chat's frame. | porté | PON-872, PON-878, PON-887, PON-880, PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `apps/console/src/server/discussion.ts` ; le cadre d’une conversation est écrit par le démon (`prompts/conversation.ts`). Les checks et les fichiers d’une pull request sont demandés au démon : sans lui ils sont inconnus, et le choix marche quand même |
| `src/ponos/web/github.py` | The console's half of « Connect GitHub »: the trip out, and the two ways back. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `apps/console/src/server/github.ts` et `apps/daemon/src/asks-github.ts` : le démon tient les aller-retour en cours, et les oublie s’il redémarre |
| `src/ponos/web/goals.py` | The goals: what a ticket is done for, and how far each one has gone. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Les tickets d’un objectif sont comptés sur le tableau lu maintenant, et non sur le dernier dessiné |
| `src/ponos/web/halting.py` | Ponos paused and resumed from the console, the CLI and the MCP — one road for the three. | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | Arrêter les sessions en vol passe par l’interface `Daemon`, donc par le démon (PON-887). Sans démon, « maintenant » met en pause, laisse finir ce qui tourne et le dit dans le journal |
| `src/ponos/web/hooks.py` | Les déclencheurs entrants vus de la console : les gérer, et recevoir un appel. | porté | PON-871, PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `src/ponos/web/ideas.py` | Finding ideas from the console, and turning the kept ones into board pages. | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Trouver et noter sont demandés au démon, qui lance les sessions et compte leur coût. Sans lui : 503 pour trouver, et l’idée dit pourquoi elle n’a pas de note. Un prompt au-delà du plafond est refusé en 400, et non en 500 |
| `src/ponos/web/journals.py` | The journals: the runner's history, the session logs, and the runs of one ticket. | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | `apps/console/src/server/journals.ts`. Mêmes écarts que ses routes |
| `src/ponos/web/lineage.py` | Which tickets a schedule made, and what they came to — for a schedule's page in the console. | porté | PON-872, PON-887, PON-880, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Relier un ticket à sa récurrence et l’activité d’une récurrence sont dans `packages/core/src/lineage.ts` |
| `src/ponos/web/live.py` | What the console shows without being asked: the board, and the sessions. | porté | PON-872, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Le flux, sa reprise, le tableau, ce qui y change, les étapes, les sessions, la cloche et la pause. La dernière lecture n’est plus prêtée aux statistiques ni aux objectifs : ils relisent la base. `state` est nommé par le Python, qui ne l’émet nulle part. Rien n’est regardé quand aucun navigateur n’écoute |
| `src/ponos/web/mcp.py` | The console as an MCP server: the board, read and written from Claude. | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Un dossier, `apps/console/src/server/mcp/`, un fichier par sujet. Voir « Ce que PON-892 a pris » |
| `src/ponos/web/mcp_setup.py` | What the console's *MCP* tab needs to know, and the one thing it checks. | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | `apps/console/src/server/mcp-servers.ts` |
| `src/ponos/web/oauth.py` | Who may talk to the MCP server, and with which of its two keys. | porté | PON-871, PON-872, PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Les adresses de retour se lisent avec l’analyseur WHATWG, plus strict |
| `src/ponos/web/overview.py` | What the header and the statistics page say: the machine's state, and the figures. | porté | PON-889, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `runner-state.ts` et `statistics.ts`. `commands` n’a pas `sync`, que la nouvelle commande n’a plus |
| `src/ponos/web/planned.py` | Finding ideas on a schedule, from the console's own process. | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Le passage est au démon (`idea_schedule.py`). `running` est toujours faux, et la fin d’un passage planifié n’est pas annoncée aux pages ouvertes : elles la voient en se relisant |
| `src/ponos/web/projects.py` | The projects: their index, their pages, their pictures. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `projects.ts`. `losses` est toujours vide : un brief est gardé tel qu’il est écrit |
| `src/ponos/web/removal.py` | Deleting a project from the console, and what that does and does not reach. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `removal.ts`. Les worktrees sont retirés par le démon ; sans lui, ils attendent son ménage et le compte dit 0 |
| `src/ponos/web/routes.py` | The console's API: what the page reads and writes, once the door is passed. | porté | PON-871, PON-872, PON-880, PON-891, PON-890, PON-892 | `95e9cf5eb345473025639517c6fa42e6ab49cff0` | Une route, un fichier sous `src/routes/` |
| `src/ponos/web/schedules.py` | What comes back on its own: the schedules, as something you can change. | porté | PON-872, PON-887, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | La base est lue à chaque demande : plus de copie gardée, ni de `read` dans le flux. Une création refusée ne laisse pas de ligne à moitié écrite. Lancer passe par le démon |
| `src/ponos/web/server.py` | The console's door: who may come in, and the pages they are shown first. | porté | PON-871 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | Une console à prendre renvoie toute autre page vers `/`, au lieu de la dessiner sur place. Une adresse à `..` est refusée (400) par le serveur Node, avant la garde |
| `src/ponos/web/sessions.py` | How long a sign-in lasts, and how every one of them is taken back at once. | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `src/ponos/web/settings.py` | The configuration file, described well enough for a browser to draw it. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `settings-fields.ts` et `settings.ts`. Ce qui reste de l’abonnement est demandé au démon ; sans lui, aucune fenêtre n’est montrée |
| `src/ponos/web/setup.py` | The first connection: the console asking once for everything it needs. | porté | PON-871, PON-872, PON-888, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `apps/console/src/server/setup.ts` et `apps/daemon/src/asks-setup.ts`. Le chat Telegram est relu auprès du bot. Un fournisseur qu’on ne peut pas essayer n’est pas gardé ; le ticket d’essai demande une place au démon |
| `src/ponos/web/statistics.py` | How many tickets came in, how many went out, and when — for the console's statistics. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `packages/core/src/statistics.ts` compte, `apps/console/src/server/statistics.ts` lit |
| `src/ponos/web/tickets.py` | The board and its tickets: reading them, opening one, writing one, moving one. | porté | PON-872, PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | La page d’un ticket est dans `ticket.ts`, sa relance dans `tickets.ts`. L’icône d’un projet n’annonce ni attente ni erreur. Arrêter ou lancer une session est demandé au démon, qui la tient et connaît git. Sans démon c’est refusé (503) et le ticket ne bouge pas : la session peut tourner encore |
| `src/ponos/web/titling.py` | The title a conversation earns once it has been going for a while. | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `chat/titling.ts` ; le modèle léger est interrogé par le démon |
| `src/ponos/web/touches.py` | What a conversation's assistant touched on the board, told by the console and not guessed from its words. | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `touches.ts` et `origin.ts`. L’origine d’un outil MCP est posée dans `mcp/server.ts` |
| `src/ponos/web/upgrade.py` | Updating the installation from the console, without cutting anything short. | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `upgrade.ts`. Le démon regarde et installe, la console suit et redémarre la dernière. Elle n’attend qu’une commande en cours, ou une autre installation : le démon rend ses sessions à la version suivante. Dans un dépôt cloné, la page donne la commande au lieu du bouton |
| `src/ponos/web/upkeep.py` | The health of the installation, and the room it takes on this disk. | porté | PON-872, PON-888, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | La santé (`health.ts`), et la place sur le disque, que le démon mesure et range |
| `src/ponos/web/workflows.py` | The workflows: written here, advanced by the daemon — see workflows.py and workflow_runs.py. | porté | PON-871, PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `src/ponos/workflow_runs.py` | Advancing the executions of the workflows — see workflows.py. | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | L’identifiant du ticket d’une étape est écrit avant le ticket : un démon tué entre les deux crée celui-là, pas un second |
| `src/ponos/workflows.py` | Workflows: a graph of prompts, and the executions launched from it. | porté | PON-871, PON-872, PON-876, PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `src/ponos/workspace.py` | What the runner needs from the board: its collections, and the standing context. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Rien à écrire : `Workspace` et `Ledger` de `@ponos/db` le font déjà |
| `src/ponos/worktime.py` | How long Ponos worked on a ticket, with the clock stopped while it waited. | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | Même règle, y compris son défaut : la colonne est comparée à `progress`, que le tableau appelle `running`, et un run en cours n’est donc jamais montré comme tel |
| `src/ponos/worktree_setup.py` | The project's preparation of a fresh worktree, run before the session starts. | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | Seule la fin du journal est relue |

## Scripts et Python hors du paquet

| Script | Ce qu'il fait, dit par lui-même | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| `apps/console/e2e/behind.py` | The Python console behind the TypeScript one, for `bridge.ts`: `ponos`, reading the board each time. | ne se porte pas | PON-883 | | il n’existe que pour les routes pas encore portées, et part avec la console Python |
| `apps/console/e2e/console.py` | The console the browser tests open: a real `ponos service run`, on a board in a `ponos.db` of its own. | porté | PON-873, PON-892, PON-883 | `2509c964a0ee6d90d64f9944e6abdebe39511d96` | `apps/console/e2e/console.ts` : la console construite, sur un tableau écrit en TypeScript |
| `scripts/api_shapes.py` | The shapes of the API, read off the Python that still describes them. | ne se porte pas | PON-883 | | il lit les formes dans `web/answers/`, et part avec le Python |
| `scripts/check-links.py` | Ask every external link of the README and the guide whether it still answers. | porté | PON-881 | `95e9cf5eb345473025639517c6fa42e6ab49cff0` | `scripts/check-links.mjs`, qui lit aussi un autre dossier. `links.yml` lance encore le Python, jusqu’à la bascule |
| `scripts/check-static.py` | Refuse a commit that changes the console's build without changing its source. | ne se porte pas | PON-883 | | il garde le build commité de `frontend/`, qui part avec lui |
| `scripts/db_schema.py` | What the rewrite knows of `ponos.db`, read off the Python that still makes it. | ne se porte pas | PON-883 | | il lit le schéma dans `db.py`, et part avec le Python |
| `scripts/demo.py` | A console to work on the interface with: a real `ponos service run`, on a board made up. | porté | PON-892, PON-883 | `2509c964a0ee6d90d64f9944e6abdebe39511d96` | `apps/console/demo/demo.ts`, `pnpm run demo` : le même tableau, ticket par ticket ; les identifiants et les tirages diffèrent |
| `scripts/measure-rewrite.py` | The installed Ponos and the rewritten one, weighed on the same board: start, memory, answers. | ne se porte pas | PON-880, PON-883 | | il compare aux deux, et part avec le Python |
| `scripts/openapi.py` | Print the console's OpenAPI schema, without starting a console. | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `apps/console/scripts/openapi.ts`. `pnpm run types` lit encore celui-ci : les types de la page viennent du produit livré jusqu’à la bascule |
| `scripts/parity.py` | What the TypeScript rewrite has to match, read off the Python rather than remembered. | ne se porte pas | PON-883 | | l'outil de cette page, retiré avec le Python |
| `scripts/release.py` | Cutting a release, one gesture at a time. | porté | PON-879, PON-883 | `2509c964a0ee6d90d64f9944e6abdebe39511d96` | `scripts/release.mjs`. La version est celle du `package.json` de la racine, le tag n’a pas de `v`, et `publish` joint l’archive |
| `scripts/ticket_costs.py` | What a ticket costs in Claude, read off a `ponos.db` — the figure the site quotes. | porté | PON-883 | `2509c964a0ee6d90d64f9944e6abdebe39511d96` | `scripts/ticket-costs.mjs` |
| `scripts/workbench.py` | What the two consoles made of fixtures have in common: a real `ponos service run`, on nothing real. | porté | PON-873, PON-892, PON-883 | `2509c964a0ee6d90d64f9944e6abdebe39511d96` | `apps/console/e2e/workbench.ts` |

## Routes HTTP

`GET /openapi.json` compris : des clients externes la lisent. Les chemins qu'aucune route ne
sert ont aussi leur réponse (`READABLE`, `/tickets/PON-142`, la page introuvable) : voir
`unrouted` dans `web/app.py`.

| Route | Fonction → réponse | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| `GET /` | web.app.index | porté | PON-873 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Une console que personne n’a prise dessine la première connexion à `/` et à `/setup`, et y ramène les autres adresses ; le Python la dessine partout |
| `GET /.well-known/{rest:path}` | web.app.discovery | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/accounts` | web.routes.account_list → Accounts | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/accounts/{number:int}/delete` | web.routes.delete_account → Account | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/accounts/{number:int}/role` | web.routes.change_role → Account | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/activity` | web.routes.activity_journal → Activity | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/board` | web.routes.board → Board | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | Voir `web/board.py` et `web/tickets.py` |
| `GET /api/browser` | web.routes.browser_state → Browser | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/browser/live` | web.routes.browser_open → BrowserOpened | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `POST /api/browser/live/{identifier}` | web.routes.browser_act → Ok | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/browser/live/{identifier}/screen` | web.routes.browser_screen | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/browser/reset` | web.routes.browser_reset → Browser | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/chat` | web.routes.chat → Chat | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/chat/attachments/{identifier:attachment}` | web.app.attachment | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/chat/models` | web.routes.chat_models → ChatModels | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/new` | web.routes.new_chat → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/chat/sessions` | web.routes.chat_sessions → ChatSessions | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/transcribe` | web.app.transcribe → Transcribed | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/chat/{identifier:attachment}` | web.routes.conversation → Chat | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}` | web.routes.send_chat → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Refusé (503) sans démon, avant que rien ne soit gardé |
| `GET /api/chat/{identifier:attachment}/agui` | web.routes.chat_thread → ChatThread | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/agui` | web.routes.run_chat → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Refusé (503) sans démon, avant que rien ne soit gardé |
| `POST /api/chat/{identifier:attachment}/attachments` | web.app.upload → Attached | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/attachments/{file:attachment}/keep` | web.routes.keep_chat_attachment → LibraryKept | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/attachments/{file:attachment}/remove` | web.routes.remove_chat_attachment → Detached | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/delete` | web.routes.delete_chat_session → Deleted | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/model` | web.routes.choose_chat_model → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/project` | web.routes.link_chat_session → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/queue/discard` | web.routes.discard_queue → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/queue/send` | web.routes.send_queue → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/queue/{waiting:attachment}/edit` | web.routes.edit_queued → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/queue/{waiting:attachment}/remove` | web.routes.remove_queued → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/read` | web.routes.read_chat → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/rename` | web.routes.rename_chat_session → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/chat/{identifier:attachment}/stop` | web.routes.stop_chat → ChatState | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/command` | web.routes.command → CommandAccepted | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `GET /api/context` | web.routes.context → Context | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/context` | web.routes.save_context → ContextSaved | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/desktop` | web.routes.desktop → Desktop | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `GET /api/disk` | web.routes.disk → Disk | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `POST /api/disk/clean` | web.routes.clean_disk → Cleaned | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/estimate` | web.routes.estimate → Estimated | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/events` | web.app.events → Stream | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | `upgrade` n’y passe pas encore : voir `web/live.py` |
| `POST /api/export` | web.routes.export | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `GET /api/files/{file_id:page}` | web.routes.file | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/github` | web.routes.github_status → Github | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `POST /api/github/connect` | web.routes.github_connect → GithubManifest | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `POST /api/github/disconnect` | web.routes.github_disconnect → GithubDisconnected | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/github/installed` | web.app.github_installed | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon. Sans lui, une page le dit (502) |
| `GET /api/github/manifest/callback` | web.app.github_callback | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon. Sans lui, une page le dit (502) |
| `POST /api/github/token` | web.routes.github_token → GithubTokenSaved | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `POST /api/github/token/forget` | web.routes.github_token_forget → GithubTokenForgotten | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/goals` | web.routes.goals → Goals | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/goals` | web.routes.create_goal → GoalCreated | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/goals/{goal_id:page}` | web.routes.save_goal → GoalSaved | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/goals/{goal_id:page}/delete` | web.routes.delete_goal → GoalNamed | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/health` | web.routes.health → HealthReport | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | 503 quand le démon tourne sans répondre ; sans démon, sa seule vérification |
| `POST /api/health/fix` | web.routes.fix_health → HealthFixed | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | Demande le démon |
| `GET /api/history` | web.routes.history → History | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `POST /api/hooks/{key}` | web.app.hook | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/ideas` | web.routes.ideas → Ideas | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `POST /api/ideas` | web.routes.create_idea → Idea | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `GET /api/ideas/all` | web.routes.ideas_all → IdeaList | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `POST /api/ideas/generate` | web.routes.generate_ideas → Found | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/ideas.py` |
| `GET /api/ideas/schedule` | web.routes.ideas_schedule → IdeasPlan | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/planned.py` |
| `POST /api/ideas/schedule` | web.routes.save_ideas_schedule → IdeasPlan | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/planned.py` |
| `POST /api/ideas/score` | web.routes.score_ideas → Unscored | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/ideas.py` |
| `POST /api/ideas/undo` | web.routes.undo_idea → Undone | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `GET /api/ideas/unscored` | web.routes.ideas_unscored → Unscored | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `POST /api/ideas/{number:int}` | web.routes.edit_idea → Idea | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `POST /api/ideas/{number:int}/discard` | web.routes.discard_idea → Idea | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `POST /api/ideas/{number:int}/keep` | web.routes.keep_idea → Idea | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `POST /api/ideas/{number:int}/reopen` | web.routes.reopen_idea → Idea | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `POST /api/ideas/{number:int}/ticket` | web.routes.ticket_idea → Idea | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `POST /api/import` | web.app.import_archive → Imported | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `POST /api/invitations` | web.routes.invite → Invited | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/invitations/{number:int}/delete` | web.routes.withdraw_invitation → Ok | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/invite` | web.app.accept_invitation → Ok | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/library` | web.routes.library_files → Library | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/library/upload` | web.app.library_upload → LibraryKept | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `DELETE /api/library/{identifier}` | web.routes.library_delete → Library | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `PUT /api/library/{identifier}` | web.routes.library_change → Library | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/library/{identifier}/file` | web.app.library_file | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/login` | web.app.login → Ok | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/logs` | web.routes.logs → Logs | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `GET /api/logs/{name:log}` | web.routes.log → LogSteps | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `GET /api/machine` | web.app.machine_state → MachineState | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `WS /api/machine/desktop` | web.app.machine_desktop | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | À cette adresse exacte seulement. Un ping toutes les 20 s |
| `POST /api/machine/open` | web.app.machine_open → MachinePass | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `POST /api/machine/profiles/{name}/release` | web.app.machine_release → Ok | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `WS /api/machine/terminal` | web.app.machine_terminal | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | À cette adresse exacte seulement. Un ping toutes les 20 s |
| `POST /api/machine/unblock/{ticket_id:ticket}` | web.app.machine_unblock → MachineUnblocking | porté | PON-878 | `2f3224429965dd1b44efa6bc748cfd9bee7aee3b` | |
| `POST /api/machine/unblock/{ticket_id:ticket}/cancel` | web.app.machine_unblock_cancel → Ok | porté | PON-878 | `2f3224429965dd1b44efa6bc748cfd9bee7aee3b` | |
| `POST /api/machine/unblock/{ticket_id:ticket}/done` | web.app.machine_unblock_done → Decided | porté | PON-878 | `2f3224429965dd1b44efa6bc748cfd9bee7aee3b` | |
| `POST /api/machine/unblock/{ticket_id:ticket}/keep` | web.app.machine_unblock_keep → Ok | porté | PON-878 | `2f3224429965dd1b44efa6bc748cfd9bee7aee3b` | |
| `GET /api/mcp` | web.routes.mcp → McpOverview | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/mcp/servers` | web.routes.mcp_servers → McpServers | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `POST /api/mcp/test` | web.routes.test_mcp → McpTest | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `GET /api/me` | web.routes.me → Me | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/memories` | web.routes.memories → Memories | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/memories` | web.routes.memory_add → Memories | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/memories/import` | web.routes.memory_import → MemoriesImported | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/memories/options` | web.routes.memory_options → Memories | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `DELETE /api/memories/{identifier}` | web.routes.memory_delete → Memories | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `PUT /api/memories/{identifier}` | web.routes.memory_change → Memories | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/memories/{identifier}/{action}` | web.routes.memory_decide → Memories | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/notifications` | web.routes.recent_notifications → Bell | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/notifications/read` | web.routes.read_notifications → Bell | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/orca` | web.routes.orca_state → Orca | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `POST /api/orca` | web.routes.orca_switch → Orca | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/projects` | web.routes.projects → Projects | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `POST /api/projects` | web.routes.create_project → Project | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | Un dossier sans dépôt nommé demande le démon : sans lui, 503 |
| `GET /api/projects/check` | web.routes.projects_check → ProjectCheck | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `cloned` et `origin` vides sans démon |
| `GET /api/projects/{project_id:page}` | web.routes.project → ProjectDetail | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `POST /api/projects/{project_id:page}` | web.routes.save_project → ProjectDetail | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `GET /api/projects/{project_id:page}/brief` | web.routes.project_brief → ProjectBrief | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `POST /api/projects/{project_id:page}/delete` | web.routes.delete_project → ProjectDeleted | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | Worktrees laissés au ménage du démon quand il est arrêté |
| `GET /api/projects/{project_id:page}/image/{slot:slot}` | web.routes.project_image | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `POST /api/projects/{project_id:page}/image/{slot:slot}` | web.routes.set_project_image → Pictures | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | Un SVG est refusé |
| `GET /api/projects/{project_id:page}/notes` | web.routes.project_notes → ProjectNotes | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `POST /api/projects/{project_id:page}/notes` | web.routes.save_project_notes → ProjectNotes | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `GET /api/projects/{project_id:page}/settings` | web.routes.project_settings → ProjectSettings | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `browser.missing` vient du démon |
| `POST /api/projects/{project_id:page}/settings` | web.routes.save_project_settings → ProjectSettings | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | Un préfixe seul est enregistré |
| `GET /api/push` | web.routes.push_state → Push | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/push/subscribe` | web.routes.push_subscribe → Push | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/push/test` | web.routes.push_test → PushSent | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon. Un téléphone qui n’est pas abonné lit « This browser is not subscribed », là où le Python répond « no such route » |
| `POST /api/push/unsubscribe` | web.routes.push_unsubscribe → Push | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/refresh` | web.routes.refresh → Ok | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/runner` | web.routes.runner_pause → Halt | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/runner/pause` | web.routes.pause_runner → Halt | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | Voir `web/halting.py` |
| `POST /api/runner/resume` | web.routes.resume_runner → Halt | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/runs/{run:int}/fork` | web.routes.fork_run → Forked | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | C’est le démon qui copie la session : 503 sans lui. Le statut du ticket est lu dans la base, et non sur le dernier tableau dessiné |
| `GET /api/runs/{run:int}/steps` | web.routes.run_steps → RunSteps | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `GET /api/schedules` | web.routes.schedules → Schedules | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/schedules.py` |
| `POST /api/schedules` | web.routes.create_schedule → ScheduleNamed | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/schedules.py` |
| `GET /api/schedules/{schedule_id:page}` | web.routes.schedule → ScheduleDetail | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/schedules.py` |
| `POST /api/schedules/{schedule_id:page}` | web.routes.save_schedule → ScheduleSaved | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/schedules.py` |
| `GET /api/schedules/{schedule_id:page}/activity` | web.routes.schedule_activity → ScheduleActivity | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/schedules/{schedule_id:page}/delete` | web.routes.delete_schedule → ScheduleNamed | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/schedules/{schedule_id:page}/launch` | web.routes.launch_schedule → ScheduleLaunched | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/service-log` | web.routes.service_log → ServiceLog | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `GET /api/settings` | web.routes.settings → Settings | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `usage` vient du démon |
| `POST /api/settings` | web.routes.save_settings → Saved | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `GET /api/settings/folder` | web.routes.settings_folder → Folder | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/setup` | web.app.setup_state → SetupState | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | `version` est celle du paquet jusqu’à la bascule |
| `POST /api/setup` | web.app.claim → Claimed | porté | PON-871, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `POST /api/setup/channels` | web.routes.setup_channels → ChannelsProvisioned | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/setup/claude` | web.routes.setup_claude → ClaudeLogin | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/setup/demo` | web.routes.setup_demo → Demo | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/setup/demo` | web.routes.setup_start_demo → TicketCreated | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/setup/doctor` | web.routes.setup_doctor → Doctor | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `POST /api/setup/done` | web.routes.setup_done → Ok | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/setup/github` | web.routes.setup_github → SetupGithub | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/setup/projects` | web.routes.setup_projects → ProjectChoices | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `POST /api/setup/provider` | web.routes.setup_provider → ProviderChecked | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/setup/summary` | web.routes.setup_summary → SetupSummary | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Passe par le démon |
| `GET /api/skills` | web.routes.skills_list → Skills | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Les skills des dépôts sont lus par le démon : sans lui, leur liste est vide |
| `POST /api/skills` | web.routes.skill_add → SkillOpened | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/skills/import` | web.routes.skill_import → SkillOpened | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `DELETE /api/skills/{identifier}` | web.routes.skill_delete → Ok | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/skills/{identifier}` | web.routes.skill_open → SkillOpened | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `PUT /api/skills/{identifier}` | web.routes.skill_change → SkillOpened | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `DELETE /api/skills/{identifier}/file` | web.routes.skill_detach → SkillOpened | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/skills/{identifier}/files` | web.routes.skill_attach → SkillOpened | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/spending.csv` | web.routes.spending | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `GET /api/state` | web.routes.state → RunnerState | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | La version, `upgrade` et `commands` sont ceux du programme qui tourne |
| `GET /api/statistics` | web.routes.statistics → Statistics | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | |
| `POST /api/tickets` | web.routes.create_ticket → TicketCreated | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/tickets/{ticket_id:ticket}` | web.routes.ticket → TicketDetail | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | La récurrence d’un ticket est cherchée par une requête sur l’historique, au lieu de le relire en entier |
| `POST /api/tickets/{ticket_id:ticket}/after` | web.routes.set_ticket_after → TicketAfter | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/tickets/{ticket_id:ticket}/audit` | web.routes.ticket_audit → Audit | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/tickets/{ticket_id:ticket}/decision` | web.routes.ticket_decision → Decision | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/discussion.py` |
| `POST /api/tickets/{ticket_id:ticket}/decision` | web.routes.decide_ticket → Decided | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Voir `web/discussion.py` |
| `POST /api/tickets/{ticket_id:ticket}/effort` | web.routes.set_ticket_effort → TicketEffort | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/tickets/{ticket_id:ticket}/goal` | web.routes.set_ticket_goal → TicketGoal | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/tickets/{ticket_id:ticket}/launch` | web.routes.launch_ticket → Launched | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | C’est le démon qui lance. Sans lui, refusé avec sa raison : le Python lançait `ponos run --ticket` à côté, donc un second processus sur le tableau |
| `POST /api/tickets/{ticket_id:ticket}/model` | web.routes.set_ticket_model → TicketModel | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/tickets/{ticket_id:ticket}/on` | web.routes.set_ticket_on → TicketOn | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/tickets/{ticket_id:ticket}/previews/{name:log}` | web.routes.ticket_preview | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/tickets/{ticket_id:ticket}/priority` | web.routes.set_ticket_priority → TicketPriority | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/tickets/{ticket_id:ticket}/project` | web.routes.set_ticket_project → TicketProject | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/tickets/{ticket_id:ticket}/result` | web.routes.set_ticket_result → TicketResult | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/tickets/{ticket_id:ticket}/revise` | web.routes.revise_ticket → Decided | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | Un ticket qui n’existe pas répond 404 ; le Python répond 502 |
| `GET /api/tickets/{ticket_id:ticket}/runs` | web.routes.ticket_runs → Runs | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `POST /api/tickets/{ticket_id:ticket}/scheduled` | web.routes.set_ticket_scheduled → TicketScheduled | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/tickets/{ticket_id:ticket}/status` | web.routes.set_ticket_status → Moved | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | Mettre en pause ou abandonner un ticket en cours, sans démon : 503, voir `web/tickets.py` |
| `GET /api/tickets/{ticket_id:ticket}/talk` | web.routes.ticket_talk → Talk | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `POST /api/tickets/{ticket_id:ticket}/talk` | web.routes.tell_ticket → Message | porté | PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | Le mot dit à une session en vol passe par le démon ; sans lui, il devient le commentaire du ticket |
| `GET /api/tickets/{ticket_id:ticket}/transitions` | web.routes.ticket_transitions → Transitions | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/tickets/{ticket_id:ticket}/validation` | web.routes.set_ticket_validation → TicketValidation | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/tickets/{ticket_id:ticket}/workflows` | web.routes.launch_ticket_workflow → WorkflowLaunched | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/triggers` | web.routes.all_triggers → Triggers | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/triggers` | web.routes.create_trigger → TriggerCreated | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/triggers/{hook_id}/revoke` | web.routes.revoke_trigger → TriggerRevoked | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/update` | web.app.update → UpgradeProgress | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `POST /api/update/cancel` | web.app.cancel_update → UpgradeProgress | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | |
| `GET /api/vault` | web.routes.vault_entries → Vault | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/vault` | web.routes.vault_create → VaultEntry | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/vault/lock` | web.routes.vault_lock → VaultLock | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/vault/unlock` | web.routes.vault_unlock → VaultLock | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `DELETE /api/vault/{entry_id}` | web.routes.vault_revoke → VaultEntry | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `PUT /api/vault/{entry_id}` | web.routes.vault_change → VaultEntry | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/vault/{entry_id}/history` | web.routes.vault_history → VaultHistory | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /api/workflow-runs/{run_id:page}` | web.routes.workflow_run → WorkflowRun | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/workflow-runs/{run_id:page}/stop` | web.routes.stop_workflow_run → WorkflowRun | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/workflows` | web.routes.workflows → Workflows | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/workflows` | web.routes.create_workflow → WorkflowDetail | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /api/workflows/{workflow_id:page}` | web.routes.workflow → WorkflowDetail | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /api/workflows/{workflow_id:page}` | web.routes.save_workflow → WorkflowDetail | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/workflows/{workflow_id:page}/delete` | web.routes.delete_workflow → WorkflowNamed | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `POST /api/workflows/{workflow_id:page}/launch` | web.routes.launch_workflow → WorkflowLaunched | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `GET /healthz` | web.app.healthz | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /invite` | web.app.invitation | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /mcp` | web.app.mcp_stream | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `POST /mcp` | web.app.mcp_message | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `GET /oauth/authorize` | web.app.authorize_page | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | La page nomme l’adresse telle que WHATWG l’écrit : `[::1]:port`, sans le port par défaut |
| `POST /oauth/authorize` | web.app.consent | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /oauth/register` | web.app.register | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `POST /oauth/token` | web.app.exchange | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `GET /openapi.json` | le schéma, écrit par FastAPI | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Voir plus haut |
| `GET /setup` | web.app.first_steps | porté | PON-873 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `GET /static/{name:path}` | web.app.static | porté | PON-873 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `GET /sw.js` | web.app.worker | porté | PON-873 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |

## Outils MCP

| Outil | Champs (* : requis) | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| `whoami` | | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `list_projects` | | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `list_tasks` | project, status, waiting_for_you, limit | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `get_task` | task* | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `runner_status` | days | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `pause_runner` | mode, until | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `resume_runner` | | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `list_ideas` | project, status | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `list_goals` | | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `create_project` | name*, path, repository, icon, description, site, brief | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Un dépôt est cloné par le démon ; sans lui, refusé avec sa raison |
| `update_project` | project*, name, path, repository, icon, description, site, brief, archived | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Un dépôt est cloné par le démon ; sans lui, refusé avec sa raison |
| `create_goal` | name*, description, criterion, due, priority, projects, active | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | `due` ne se lit qu’en AAAA-MM-JJ |
| `update_goal` | goal*, name, description, criterion, due, priority, projects, active | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | `due` ne se lit qu’en AAAA-MM-JJ |
| `set_task_goal` | tasks*, goal | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `create_task` | title*, description, project, type, priority, goal, model, effort, on, validation, scheduled, after | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `update_task` | task*, title, description, on, priority, model, effort, validation, project, type, subtype, scheduled, after | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `move_task` | task*, status*, from | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `comment_task` | task*, text* | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `delete_task` | task*, confirm | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Les worktrees sont retirés par le démon, à son prochain ménage s’il ne tourne pas |
| `list_schedules` | project | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `create_schedule` | name*, cadence*, at, day, project, goal, description, type, model, effort, priority, on | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `update_schedule` | schedule*, name, cadence, at, day, project, goal, description, type, model, effort, priority, on | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `launch_task` | tasks*, confirm | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `answer_question` | task*, answer*, ready | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `list_solutions` | task* | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `apply_solution` | task*, solution*, number, text, model, titles | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `create_idea` | title*, description, project, kind, category | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `list_memories` | project, kind, status, search | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `propose_memory` | text*, kind, project | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `list_library` | project, tag, search | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `get_library_file` | id* | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `list_skills` | project | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |
| `set_idea_state` | idea*, state* | porté | PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | |

## Commandes

| Commande | Arguments | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| `ponos` | --version | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | La version s’écrit sans le numéro du Python |
| `ponos chat` | <conversation>, --tools | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos chats` | -n/--number, --search | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos clean` | --force, --days | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos comment` | <ticket>, <text> | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos computer` | <action>, <setting> | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | `install` est refusé là où les unités du Python sont posées |
| `ponos config` | --convert | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos daemon` | --dry-run | porté | PON-876, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos diagnose` | <symptom>, --project, --draft | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos doctor` | --tighten | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | Une base plus récente que le programme n’est dite que par sa propre ligne, avec le retour en arrière |
| `ponos edit` | <ticket>, --title, --body, --on, --priority, --model, --effort, --validation, --project, --type, --subtype, --at, --after | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos export` | --tickets/--no-tickets, --conversations, --skip, -o/--output | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `ponos extras` | <action>, <extra> | porté | PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | `remove` laisse Chromium, que d’autres outils partagent |
| `ponos fix` | <ticket>, --choice | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos history` | -n/--number, --csv, --project, --month, --since, --to | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos hook` | <event>, --rules | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | Des règles illisibles sont dites dans les mots de Node |
| `ponos import` | <archive>, --dry-run, --replace, --yes, --only | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `ponos list` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos logs` | <ticket>, -f/--follow, --raw, --runs, --service | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos machine` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos machine totp` | --label, --off | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos mcp` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos mcp list` | -n/--number | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos mcp revoke` | <client> | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos mcp token` | --name, --read-only | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos migrate` | | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `ponos migrate check` | | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `ponos migrate export` | -o/--output | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `ponos migrate import` | <archive>, --dry-run, --yes | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `ponos move` | <ticket>, <status>, --from, --at | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos notify` | <message>, --pair, --digest | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos on` | <ticket>, <prompt> | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos open` | <uri> | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos pause` | --now, --until, --yes | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos projects` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos resume` | <ticket> | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos run` | --ticket, --force, --limit, --dry-run | porté | PON-876, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | La réserve de l’abonnement ne se dit que lorsqu’une session va partir |
| `ponos schedule` | <ticket>, <when> | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos schedules` | --run, --force | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | `--run` qui échoue dit pourquoi |
| `ponos service` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos service off` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | Refusé là où les unités du Python sont posées |
| `ponos service on` | | porté | PON-877, PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | |
| `ponos service run` | --host, --port, --print-token, --sign-out-everywhere | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos service status` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos show` | <ticket>, --result | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos status` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos stop` | <ticket>, --abandon, --all, --yes | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos subtypes` | --backfill, --dry-run, --all | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos tailscale` | <action>, --interval | porté | PON-877, PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | D’un clone, refusé là où des unités sont posées |
| `ponos update` | --check, --environment, --node, --back | porté | PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | `--node` et `--back` : voir passage.md |
| `ponos vault` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos vault list` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos vault rm` | <name>, --yes | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos vault rotate` | | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `ponos vault set` | <name>, --project, --all-projects, --kind, --description, --expires, --url | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |

## Réglages

Les clés de `config.toml`, puis ce qu'un projet décide pour lui-même. `[notion]` est refusée
et `[speech]` (Piper, retiré) est ignorée : les deux comportements se portent, pas les tables.

| Clé | Type | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| `runner.workspace_root` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.interval_seconds` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.max_concurrent` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.timeout_minutes` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.log_max_mb` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.wait_for_credits` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.network_retries` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.reply_max_per_day` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.credit_reserve_percent` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.model` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.language` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.app_language` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.base_branch` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.force_validated` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.merge_method` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.local_ci` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.self_review` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.unblock` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_model` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_schedule` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_at` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_day` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_every_hours` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_cron` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_scope` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_projects` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_workspace` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_per_batch` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_skip_above` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_budget_usd` | float | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.ideas_notify` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.auto_update` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `runner.update_channel` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `web.host` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `web.port` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `web.url` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `web.email` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `web.library_max_mb` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `web.assistant_launches` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `notify.desktop` | bool \| None | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `notify.events` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `notify.digest` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `notify.telegram.chat` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `notify.telegram.allowed_users` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `notify.slack.channel` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `notify.slack.allowed_users` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `claude.provider` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `claude.attribution` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `budget.daily_usd` | float | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `budget.per_ticket_usd` | float | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `permissions.allowed` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `permissions.ask` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `guards.read_only` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `guards.forbidden` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `guards.commands` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `guards.allow_git` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `vault.provider` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `install.extras` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `browsers.<nom>.folder` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `browsers.<nom>.identity` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `machine.desktop` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `machine.networks` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `machine.unblock_minutes` | int | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `computer.enabled` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `computer.tickets` | bool | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `computer.command` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `computer.background` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `computer.foreground` | tuple[str, ...] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `github` | dict[str, str] | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `github_access.mode` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `github_access.token_item` | str | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `web.token` | secret : le coffre ou l'environnement, jamais le fichier | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `web.password` | secret : le coffre ou l'environnement, jamais le fichier | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `notify.telegram.token` | secret : le coffre ou l'environnement, jamais le fichier | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `notify.slack.token` | secret : le coffre ou l'environnement, jamais le fichier | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `claude.api_key` | secret : le coffre ou l'environnement, jamais le fichier | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `openrouter.key` | secret : le coffre ou l'environnement, jamais le fichier | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `github_access.token` | secret : le coffre ou l'environnement, jamais le fichier | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `machine.second_factor` | secret : le coffre ou l'environnement, jamais le fichier | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `projet : validation` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : ideas` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : local_ci` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : self_review` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : browser` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : path` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : vault` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : setup` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : preview` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : plan` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `projet : diagnostic` | `project_settings`, dans ponos.db | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |

## Variables d'environnement

| Variable | Lue par | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| `PONOS_BROWSER_DOWNLOADS` | src/ponos/browser.py | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `PONOS_BROWSER_HEADLESS` | src/ponos/browser.py | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `PONOS_BROWSER_LOGINS` | src/ponos/browser.py | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `PONOS_BROWSER_PROFILES` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_BROWSER_PROJECT` | src/ponos/browser.py | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `PONOS_BROWSER_SESSION` | src/ponos/browser.py | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `PONOS_BROWSER_TICKET` | src/ponos/browser.py | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `PONOS_CI_NAME` | src/ponos/local_ci.py | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `PONOS_CONFIG` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_CONTAINER` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_GITHUB_API` | src/ponos/github_app.py | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `PONOS_GITHUB_APPS` | src/ponos/github_app.py | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `PONOS_GITHUB_LAPSES` | src/ponos/github_app.py | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `PONOS_GITHUB_OWNER` | src/ponos/github_app.py | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `PONOS_GITHUB_TOKEN` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_GITHUB_WEB` | src/ponos/github_app.py | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `PONOS_LANGUAGE` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_MACHINE_TOTP` | src/ponos/commands/connections.py | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `PONOS_NOTIFY_KEY` | src/ponos/notify.py | ne se porte pas | PON-877 | | Le processus détaché reçoit ce qu’il suit en argument |
| `PONOS_PLAYWRIGHT_MCP` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_PROFILES` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_RELEASES` | src/ponos/crossing.py | porté | PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | |
| `PONOS_SETUP` | src/ponos/worktree_setup.py | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `PONOS_SLACK_TOKEN` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_TELEGRAM_TOKEN` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_TERMINAL` | src/ponos/session.py | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `PONOS_VAULT_KEY` | src/ponos/config.py | porté | PON-869, PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `PONOS_WEB_EMAIL` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_WEB_PASSWORD` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `PONOS_WEB_TOKEN` | src/ponos/commands/service.py | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `PONOS_WEB_TRUSTED_PROXIES` | src/ponos/config.py | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |

## Tables

Le schéma est celui qu'obtient une base neuve après toutes les migrations de `db.MIGRATIONS`,
nommées dans la table `migrations`. « Porté » veut dire ici : la table a son schéma, et un test
l'écrit d'un côté et la relit de l'autre, dans les deux sens. Ce qu'un module fait de sa table
vient avec le ticket de ce module.

**Essai sur une copie de la vraie base** (24/12/2026, PON-870, base à la dernière migration du
Python). La copie est faite par SQLite, l'original ouvert en lecture seule, puis effacée ; aucun
chiffre ni contenu n'en est gardé ici.

| Ce qui est comparé entre le Python et le TypeScript | Résultat |
| --- | --- |
| Le nombre de lignes et l'empreinte du contenu, table par table | identiques partout |
| Les tickets : texte, dépendances, commentaires, résultats | identiques |
| Les pages, l'historique, ses totaux et ses causes, les exécutions | identiques |
| Les réglages de chaque projet | identiques |
| Le fichier, octet par octet, après ouverture par le TypeScript | inchangé |
| Le schéma (`drift`) | aucun écart ; une table vide, `repairs`, laissée par une ancienne branche et inconnue des deux codes |

Deux limites : la bibliothèque de cette base est vide, et le vrai `vault.db` n'a pas été essayé, sa
clé étant dans le trousseau du système. Seuls les tests couvrent ces deux-là.

| Table | Colonnes | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| `ponos.db : accounts` | id, email, name, digest, role, created | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : audit` | id, ticket, at, who, email, action, detail | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : base_repairs` | repository, base, ticket | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : base_waits` | ticket, base, url, names | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : billing_holds` | account, name, reason, since, probed | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : billing_waits` | ticket, account, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : board_comments` | id, page, at, author, discussion, body | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : board_pages` | id, collection, title, properties, body, created, edited, cover, icon, trashed | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : browser_holds` | profile, holder, ticket, who, since | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : chats` | id, title, model, project, claude, turns, folder, created, updated, messages, renamed | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : ci` | ticket, url, head, state, checks, since, asked | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : claims` | ticket, status | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : digests` | period, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : forks` | ticket, run, position, session, anchor, message, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : held` | ticket, reason, detail | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : history` | id, at, ticket, status, kind, project, seconds, cost_usd, entry, code | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : hook_events` | hook, event, at, ticket | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : hooks` | id, digest, name, preset, project, kind, subtype, priority, status, title, brief, event, per_hour, created_at, revoked_at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : idea_batches` | id, scope, project, model, created_at, count, cost_usd, error | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : idea_passes` | id, at, found, cost_usd, projects, skipped, error | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : idea_plan` | signature, next_at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : ideas` | id, batch, scope, project, kind, title, description, detail, status, ticket, created, cost_usd, created_at, decided_at, origin, author, author_avatar, edited_by, edited_by_avatar, edited_at, changed_at, category, score | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : images` | key, entry | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : invitations` | id, digest, role, made_by, created, expires | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : kind_switches` | ticket, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : library_files` | id, name, description, tags, projects, stored, size, created, updated | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : machine_openings` | id, at, who, door, address, profile | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : mcp_calls` | id, at, client, name, tool, arguments, outcome | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : mcp_clients` | id, name, redirect_uris, secret, created_at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : mcp_tokens` | id, hash, kind, client, scope, detail, created_at, expires_at, revoked_at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : memories` | id, text, kind, scope, source, source_ref, status, mark, created, updated | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : memory_options` | name, value | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : mends` | ticket, head, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : migrations` | name, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : network_retries` | ticket, attempts | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : notifications` | id, kind, ticket, title, at, read_at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : occurrences` | id, schedule, at, outcome, ticket, title, reason, run | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : phases` | ticket, phase, detail, since | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : places` | id, snapshot, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : pr_reviews` | ticket, url, review_id, comment_id, asked, pending, brief | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : project_settings` | project, name, settings | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : push_subscriptions` | endpoint, p256dh, auth, label, who, created | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : rebases` | ticket, count | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : reply_log` | ticket, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : reply_stops` | ticket, at, after | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : reviewed_heads` | ticket, head, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : reworks` | ticket, count, base_said | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : runs` | id, ticket, title, kind, project, agent, session, log, started_at, ended_at, status, reason, cost_usd, model, chosen, escalated, reported, code, subtype, report, parent, parent_position, effort | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : schedule_slots` | schedule, due, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : schedules_to_review` | schedule, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : sessions` | session, ticket, handle, job, started | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : skill_files` | skill, path, content | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : skills` | id, name, description, enabled, scope, created, updated | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : spending` | id, at, ticket, cost_usd | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : steps` | id, run, position, at, kind, text, tool, cost_usd, anchor | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : sync_journal` | id, at, what, collection, page, title, detail | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : ticket_after` | ticket, after | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : ticket_comments` | id, ticket, discussion, author, text, at, session | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : ticket_counters` | prefix, last | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : ticket_moves` | id, ticket, at, old, new | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : ticket_prefixes` | project, prefix | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : ticket_results` | id, ticket, version, text, source, author, note, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : tickets` | id, title, project, status, priority, kind, subtype, mission, journal, pull_request, session, agent, model, progress, block, ci, on_change, cost, duration, due, scheduled, waiting, plan_first, created_at, edited_at, role, goal, attempts, twin, result, validation, prefix, number, effort | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : transitions` | id, ticket, title, project, old, new, depth, state, seen_at, started_at, ended_at, cost_usd, seconds, session, result | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : waits` | what, until, since | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : watched` | ticket, status, depth, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : workflow_runs` | id, workflow, name, project, graph, status, note, detail, created_at, ended_at, schedule, ticket, given | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : workflow_steps` | run, node, status, ticket, made, output, reason, tries, retry_at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : workflows` | id, name, project, graph, created_at, edited_at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `ponos.db : write_ups` | ticket, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `vault.db : entries` | id, name, kind, projects, description, expires, created, updated, print, url, nonce, sealed | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `vault.db : journal` | id, entry, name, action, by, ticket, project, detail, at | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `vault.db : meta` | key, nonce, sealed | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `vault.db : own` | name, updated, nonce, sealed | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |

## Canaux et notifications

| Canal | Où | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| Telegram : dire, demander, lire les réponses (`getUpdates`) | `channels/telegram.py` | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| Slack : le même échange, dans un canal et ses fils | `channels/slack.py` | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| Un ticket écrit d'un téléphone (`/ticket <projet> <quoi faire>`) | `channels/capture.py` | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| Les notifications du bureau | `notify.py` | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| La cloche de la console | `notifications.py` | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| Web Push, de la console installée sur un téléphone | `push.py`, `apps/console/pwa/sw.js` | porté | PON-877, PON-872, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `available` est toujours vrai : ce qui chiffre vient avec Node |
| Le bilan de la semaine | `digest.py` | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| Les déclencheurs entrants (`POST /api/hooks/…`) | `triggers.py`, `web/hooks.py` | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |

## Suites de tests

| Suite | Taille | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| `tests/conftest.py` | le harnais | ne se porte pas | | | remplacé par Vitest |
| `tests/functional.py` | 102 cas | porté | PON-874, PON-875, PON-876, PON-877, PON-878, PON-879, PON-887, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Portés : livraison, conflits, réparations, publication (`delivery*.test.ts`, `journey.test.ts`) ; places, priorités, dates, enchaînements, récurrences, quotas, plan, setup, CI locale, relecture, démon tué ou relancé, verrou (`pass*.test.ts`, `scheduler*.test.ts`, `daemon.test.ts`). « On », les workflows et les relectures GitHub (`on`, `workflow-runs`, `review-journey.test.ts`, PON-887), les captures (`previews.test.ts`, PON-878). Les diagnostics : `diagnostic.test.ts` (PON-877). La mise à jour et le navigateur du conteneur : `packaging/proof/` (PON-879). Le reste, relu cas par cas (PON-892) : `pass-endings`, `pass-texts`, `pass-checks`, `delivery-moving` et `loop.test.ts` |
| `tests/run.py` | le harnais | ne se porte pas | | | remplacé par Vitest |
| `tests/support.py` | le harnais | ne se porte pas | | | remplacé par Vitest |
| `tests/test_access.py` | 7 cas | porté | PON-886 | `b681b0d14c74f74159c61de993e88a7fe32a1e41` | |
| `tests/test_activity.py` | 5 cas | porté | PON-871 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `tests/test_agent_files.py` | 7 cas | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `tests/test_agents.py` | 2 cas | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_attempts.py` | 4 cas | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `tests/test_blocks.py` | 9 cas | porté | PON-869, PON-870, PON-872, PON-876, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `statistics.test.ts` pour les arrêts par cause et par semaine |
| `tests/test_board.py` | 34 cas | porté | PON-876, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | L’ordre, les dates, les enchaînements, la PR fusionnée, les places par projet, le ménage d’un démon mort (`queue`, `upkeep.test.ts`) ; les profils de navigateur (`browser-given.test.ts`). Sans objet : le délai avant de reprendre un ticket, les colonnes et options absentes, les commentaires illisibles, l’identité inconnue du runner, les requêtes refusées |
| `tests/test_browser.py` | 10 cas | porté | PON-878, PON-872, PON-888, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Les droits des routes sont dans `contract.test.ts` et `machine-side.test.ts` |
| `tests/test_browser_probe.py` | 2 cas | porté | PON-878, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `tests/test_browser_server.py` | 3 cas | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | `browser-server.test.ts`, qui reprend aussi les cas de `functional.py` sur un vrai Chromium |
| `tests/test_budget.py` | 4 cas | porté | PON-876, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `tests/test_ci.py` | 9 cas | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `tests/test_cleanup.py` | 12 cas | porté | PON-874, PON-877, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | L’orphelin qu’on ne peut pas supprimer est porté sans son test |
| `tests/test_computer.py` | 13 cas | porté | PON-874, PON-875, PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `tests/test_config.py` | 24 cas | porté | PON-869, PON-870, PON-872, PON-888, PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | Le conteneur qui ne se met pas à jour lui-même est dans `upgrade.test.ts` |
| `tests/test_conversation.py` | 20 cas | porté | PON-875, PON-876, PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `tests/test_conversion.py` | 6 cas | porté | PON-869, PON-870, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `tests/test_credits.py` | 51 cas | porté | PON-876, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `tests/test_crossing.py` | 10 cas | ne se porte pas | PON-879 | | Part avec `crossing.py` |
| `tests/test_db.py` | 21 cas | porté | PON-870, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | Les cas des migrations passées ne se portent pas |
| `tests/test_decisions.py` | 11 cas | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Le panneau et ses choix sont joués sur les deux consoles, tables comparées (`deciding.test.ts`) |
| `tests/test_delivery.py` | 49 cas | porté | PON-874, PON-876, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | `delivery*.test.ts`, `ci.test.ts`, `upkeep.test.ts` (l’arrêt brutal), `resources.test.ts` (la mémoire), `pass-endings.test.ts` (la relance et son coût). Sans objet : un tableau sans colonne validée, ou sans colonne du runner |
| `tests/test_demo.py` | 4 cas | ne se porte pas | PON-883 |  | La démo est ouverte par les scripts de capture ; aucun test ne la relit |
| `tests/test_dependencies.py` | 3 cas | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `tests/test_diagnostic.py` | 9 cas | porté | PON-870, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `tests/test_digest.py` | 8 cas | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `tests/test_disk.py` | 4 cas | porté | PON-870, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_effort.py` | 11 cas | porté | PON-869, PON-870, PON-872, PON-875, PON-876, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Les routes et les outils MCP sont comparés dans `writes.test.ts`, la reprise et la seconde tentative dans `pass-answers` et `recurrence.test.ts`. Sans objet : un tableau d’avant la colonne. Sans cas à lui : l’effort d’une session reprise à un démon précédent |
| `tests/test_estimates.py` | 9 cas | porté | PON-872, PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | La page d’un ticket est comparée à celle du Python (`board.test.ts`) |
| `tests/test_execution.py` | 49 cas | porté | PON-876, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Le parcours (`pass*.test.ts`), les règles pures (`answer.test.ts`), le setup (`preparation.test.ts`), les navigateurs (`browser-given.test.ts`), une session copiée depuis une étape (`forks`, `loop.test.ts`) |
| `tests/test_forks.py` | 5 cas | porté | PON-872, PON-874, PON-875, PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | La copie dans le démon (`forks.test.ts`, `asks.test.ts`), la route dans la console (`live.test.ts`, `deciding.test.ts`) |
| `tests/test_git.py` | 74 cas | porté | PON-872, PON-874, PON-876, PON-877, PON-888, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Le disque presque plein est dans `credits.test.ts`, les clients MCP oubliés par le ménage dans `cleanup.test.ts`, la place vue de la console dans `machine-side.test.ts` |
| `tests/test_github_app.py` | 13 cas | porté | PON-872, PON-874, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Les retours de GitHub sont dans `machine-side.test.ts`, contre un GitHub de paille |
| `tests/test_github_token.py` | 7 cas | porté | PON-872, PON-874, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | L’enregistrement depuis la console est dans `machine-side.test.ts` |
| `tests/test_goals.py` | 9 cas | porté | PON-876, PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `tests/test_guards.py` | 13 cas | porté | PON-874, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_health.py` | 45 cas | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | `health*.test.ts` et `doctor.test.ts`. Le démon reconnu à sa ligne de commande ne se porte pas : le socket répond. L’environnement Python non plus |
| `tests/test_http.py` | 1 cas | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `tests/test_idea_schedule.py` | 19 cas | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Le passage est joué dans le démon, le réglage et le calendrier sur les deux consoles. Les tables viennent de `baseline.ts` |
| `tests/test_ideas.py` | 22 cas | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | Les gestes et les cinq cas des récurrences sont joués sur les deux consoles (`deciding.test.ts`). Deux cas ne se rejouent pas, ceux des migrations 13 et de la note : un fichier d’avant la dernière migration du Python est refusé (`migrations.ts`) |
| `tests/test_ids.py` | 1 cas | porté | PON-866 | `01a0b70ed855073d620c5946ea14898dae2f0a0c` | |
| `tests/test_images.py` | 7 cas | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `pictures.test.ts`. Les cas d’une image qui expire, attend ou entre en conflit avec un tableau distant ne se portent pas : le tableau est ici |
| `tests/test_journal.py` | 12 cas | porté | PON-870, PON-872, PON-875, PON-876, PON-877, PON-880 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | La console est comparée à celle du Python (`contract.test.ts`). `ponos logs` : `reading.test.ts` |
| `tests/test_kinds.py` | 23 cas | porté | PON-869, PON-872, PON-875, PON-886, PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | La case des permissions est dans `writes.test.ts` |
| `tests/test_later.py` | 6 cas | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `tests/test_ledger.py` | 4 cas | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `tests/test_leftovers.py` | 5 cas | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `tests/test_library.py` | 5 cas | porté | PON-870, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_local_ci.py` | 7 cas | porté | PON-872, PON-874, PON-888, PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | Le réglage d’un projet sans Docker est dans `writes.test.ts` |
| `tests/test_log.py` | 1 cas | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `tests/test_machine.py` | 18 cas | porté | PON-878 | `2f3224429965dd1b44efa6bc748cfd9bee7aee3b` | |
| `tests/test_memory.py` | 8 cas | porté | PON-872, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_migration.py` | 7 cas | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `tests/test_models.py` | 21 cas | porté | PON-869, PON-875, PON-886 | `b681b0d14c74f74159c61de993e88a7fe32a1e41` | |
| `tests/test_move.py` | 11 cas | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | Joués des deux côtés, sur deux copies du même tableau (`writing.test.ts`) |
| `tests/test_naming.py` | 11 cas | porté | PON-872, PON-875, PON-886 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | |
| `tests/test_notify.py` | 59 cas | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | Les trois cas qui relisent le dessin des icônes restent au Python : les icônes ne changent pas |
| `tests/test_openrouter.py` | 3 cas | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_orca.py` | 15 cas | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `tests/test_pages.py` | 5 cas | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `tests/test_parity.py` | 2 cas | ne se porte pas | PON-883 | | il teste l'outil de cette page |
| `tests/test_pause.py` | 16 cas | porté | PON-872, PON-876, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | La commande : `stop.test.ts` et `writing.test.ts` |
| `tests/test_planning.py` | 7 cas | porté | PON-870, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_preparation.py` | 26 cas | porté | PON-886 | `b681b0d14c74f74159c61de993e88a7fe32a1e41` | Sans objet : un type inconnu, une grille sans modèle et un tableau sans colonne Sous-type |
| `tests/test_preview.py` | 8 cas | porté | PON-870, PON-878 | `2f3224429965dd1b44efa6bc748cfd9bee7aee3b` | |
| `tests/test_profiles.py` | 11 cas | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `tests/test_progress.py` | 15 cas | porté | PON-872, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | Le cas d’un tableau lent n’a plus d’objet : rien ne retient la lecture |
| `tests/test_project_settings.py` | 3 cas | porté | PON-870, PON-874, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `tests/test_projectless.py` | 7 cas | porté | PON-869, PON-870, PON-872, PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `writes.test.ts` |
| `tests/test_projects.py` | 15 cas | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `tests/test_prompt.py` | 32 cas | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_provider.py` | 4 cas | porté | PON-875, PON-876, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | `provider.test.ts` et, pour l’attente des crédits, `scheduler-holds.test.ts` |
| `tests/test_public_ids.py` | 8 cas | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | Le numérotage des tickets d’avant est une migration passée |
| `tests/test_push.py` | 3 cas | porté | PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `tests/test_question.py` | 16 cas | porté | PON-869, PON-875, PON-886, PON-876, PON-877, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Poser, relire, répondre, et la réponse d’un téléphone (`relay.test.ts`) ; une PR n’est fermée que sur une réponse de GitHub (`delivery.test.ts`). Sans objet : un tableau sans colonne de relecture |
| `tests/test_recurrence.py` | 33 cas | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Sans objet : une base sans colonne de type ou sans page de récurrences |
| `tests/test_release.py` | 60 cas | porté | PON-873, PON-879, PON-881, PON-883 | `2509c964a0ee6d90d64f9944e6abdebe39511d96` | `release.test.ts`, `documentation.test.ts`, `pages.test.ts` et `door.test.ts`. Les cas qui cherchaient un mot dans le source d’un composant ne se portent pas : les tests de composant et les e2e regardent la page |
| `tests/test_replies.py` | 23 cas | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `tests/test_reports.py` | 31 cas | porté | PON-886 | `b681b0d14c74f74159c61de993e88a7fe32a1e41` | Sans objet : le statut en `select`, la colonne Session en texte, le cache des commentaires, une réclamation sur une page illisible et un tableau sans case « Waiting for credit » |
| `tests/test_resources.py` | 5 cas | porté | PON-875, PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `tests/test_results.py` | 11 cas | porté | PON-872, PON-875, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | Les cas de la migration ne se portent pas |
| `tests/test_review.py` | 15 cas | porté | PON-874, PON-875, PON-886 | `b681b0d14c74f74159c61de993e88a7fe32a1e41` | |
| `tests/test_reviews.py` | 6 cas | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `tests/test_rotation.py` | 5 cas | porté | PON-874 | `d2c27165535b761d3a9a82871a96c00c2a399a5e` | |
| `tests/test_runner.py` | 32 cas | porté | PON-876, PON-887, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Places, limites, lancement à la main, ménage (`scheduler*.test.ts`) ; ce qui est validé, commenté ou installé pendant une session (`loop.test.ts`) ; les fichiers générés (`generated.test.ts`). Sans objet : le 404 des récurrences, les réponses comptées dans `max_concurrent`, la porte lue dans le source Python |
| `tests/test_schedules.py` | 9 cas | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `tests/test_schema.py` | 14 cas | porté | PON-869, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | Les deux d’un Python sans pydantic ne se portent pas |
| `tests/test_session.py` | 23 cas | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_site_source.py` | 2 cas | porté | PON-881 | `95e9cf5eb345473025639517c6fa42e6ab49cff0` | Dans `apps/cli/test/documentation.test.ts` |
| `tests/test_skills.py` | 4 cas | porté | PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_spending.py` | 3 cas | porté | PON-876 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | |
| `tests/test_state.py` | 13 cas | porté | PON-870, PON-877, PON-879, PON-872, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Les statistiques sont dans `packages/core/test/statistics.test.ts` et `contract.test.ts` |
| `tests/test_steering.py` | 8 cas | porté | PON-872, PON-875, PON-877, PON-880, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | `steering.test.ts`, `relay.test.ts`, et le mot dit depuis la console dans `live.test.ts` |
| `tests/test_stop.py` | 6 cas | porté | PON-877, PON-887 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | `stop.test.ts`, joué des deux côtés |
| `tests/test_stopping.py` | 10 cas | porté | PON-875, PON-876, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | La demande et le signal dans le démon (`control`, `pass-answers.test.ts`) ; ce que la console en fait, commentaire et place rendue compris, dans `machine-side` et `live.test.ts`. Sans objet : un tableau sans l’option |
| `tests/test_store.py` | 21 cas | porté | PON-872, PON-880, PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | Les projets et le contexte sont dans `writes.test.ts`. Un brief que le Markdown ne sait pas tenir n’existe pas ici |
| `tests/test_subtypes.py` | 11 cas | porté | PON-869, PON-870, PON-872, PON-886, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | `ponos subtypes --backfill` est comparé dans `apps/cli/test/writing.test.ts` |
| `tests/test_tailscale.py` | 5 cas | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `tests/test_ticket.py` | 3 cas | porté | PON-869, PON-877 | `9ae28dcdfd43187acbce65c39c6ef8265c525f34` | |
| `tests/test_ticket_costs.py` | 1 cas | porté | PON-883 | `2509c964a0ee6d90d64f9944e6abdebe39511d96` | `apps/cli/test/scripts.test.ts` |
| `tests/test_ticket_page.py` | 10 cas | porté | PON-869, PON-870, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | La page réécrite et ses trois lignes d’historique : `pass-endings.test.ts` |
| `tests/test_tickets.py` | 8 cas | porté | PON-870 | `2172e513d425405b856198c2bc4cf412888f8eda` | |
| `tests/test_timestamps.py` | 3 cas | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | |
| `tests/test_transfer.py` | 11 cas | porté | PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `tests/test_transitions.py` | 10 cas | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `tests/test_unblocking.py` | 17 cas | porté | PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `tests/test_uninstall.py` | 2 cas | porté | PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | `uninstall.sh` ne change pas ; `packaging/proof/run.sh install` le lance sur la version Node |
| `tests/test_update.py` | 30 cas | porté | PON-879 | `abc795dd5b8eefb3f34f31159ce47722035aa362` | `installed.test.ts` et `packaging/proof/`. Sans objet : l’environnement Python, `uv`, les voix. Les cinq cas de la console attendent `web/upgrade.py` |
| `tests/test_vault.py` | 5 cas | porté | PON-870, PON-875, PON-888 | `019ac211d3d321504f4c56cd2d2796bc743e359f` | |
| `tests/test_vault_store.py` | 21 cas | porté | PON-870, PON-872, PON-877, PON-888, PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `ponos vault` (`keys.test.ts`), `doctor`, et la console (`contract.test.ts`, `writes.test.ts`, `live.test.ts`) |
| `tests/test_voice.py` | 9 cas | porté | PON-869, PON-872, PON-875 | `b8271ed5f0b71f03d14d4683d6042c0347d8f224` | |
| `tests/test_web_accounts.py` | 3 cas | porté | PON-871, PON-872, PON-889, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Un membre qui décide et parle sous son nom est dans `deciding.test.ts`, un lecteur qui abonne son téléphone dans `contract.test.ts` |
| `tests/test_web_agui.py` | 5 cas | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `chat-parts.test.ts` |
| `tests/test_web_answers.py` | 6 cas | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `openapi.test.ts`, et `contract.test.ts` pour les objectifs |
| `tests/test_web_board.py` | 17 cas | porté | PON-872, PON-875, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | La file, relue après écriture, et les conflits (`live.test.ts`), les colonnes closes (`contract.test.ts`), le verdict d’un run sur un statut changé à la main (`reports.test.ts`). Sans objet : fenêtres, dérive et copie gardée d’un tableau distant, et le refus définitif d’une API |
| `tests/test_web_console.py` | 54 cas | porté | PON-872, PON-877, PON-889, PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `chat.test.ts`, `chat-parts.test.ts`, `writes.test.ts`, `commands.test.ts`, et côté démon `conversation.test.ts`. La barre de message est celle des pages, communes aux deux : ses cas sont dans `packages/chat/test` |
| `tests/test_web_desktop.py` | 5 cas | porté | PON-878 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | |
| `tests/test_web_goals.py` | 6 cas | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `writes.test.ts` et `contract.test.ts` |
| `tests/test_web_hooks.py` | 6 cas | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |
| `tests/test_web_lineage.py` | 7 cas | porté | PON-880, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `packages/core/test/lineage.test.ts` ; l’origine d’un ticket est dans `board.test.ts` |
| `tests/test_web_live.py` | 15 cas | porté | PON-872, PON-880, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | Sans objet : la dernière lecture du tableau, rendue aux statistiques, qui relisent la base |
| `tests/test_web_mcp.py` | 31 cas | porté | PON-871, PON-872, PON-892 | `19add86dd417068e8887f545dffe8370cbef685a` | Chaque outil et chaque refus : `contract`, `writes` et `machine-side.test.ts` ; l’onglet MCP : `mcp-servers.test.ts` |
| `tests/test_web_server.py` | 28 cas | porté | PON-871, PON-872, PON-873, PON-891, PON-892, PON-890 | `95e9cf5eb345473025639517c6fa42e6ab49cff0` | Une conversation qui crée un projet avec l’outil MCP et la clé qu’on lui prête est dans `chat.test.ts` |
| `tests/test_web_settings.py` | 16 cas | porté | PON-889 | `88b79a23189fd65b5eee87e80a8a3645ef0698e2` | `writes.test.ts`, et `settings.test.ts` pour ce que la page décrit ; écrire à deux et refuser un fichier illisible sont à `ConfigFile` (`config-file.test.ts`) |
| `tests/test_web_setup.py` | 12 cas | porté | PON-872, PON-888, PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `machine-side.test.ts`, `asks-setup.test.ts` pour une clé essayée contre un service de paille, `live.test.ts` et `prerequisites.test.ts` |
| `tests/test_web_statistics.py` | 53 cas | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `packages/core/test/statistics.test.ts`, et les réponses comparées dans `contract.test.ts` |
| `tests/test_web_touches.py` | 4 cas | porté | PON-890 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `chat-parts.test.ts` et `chat.test.ts` |
| `tests/test_web_upkeep.py` | 2 cas | porté | PON-891 | `a7d98c0f0b8e4ac51918be3d5825a69d571cbafa` | `live.test.ts` |
| `tests/test_workbench.py` | 1 cas | ne se porte pas | PON-883 |  | Son cas gardait la console Python du bureau de la machine : le banc TypeScript n’en lance pas |
| `tests/test_workflows.py` | 8 cas | porté | PON-872, PON-876, PON-887 | `b5cb2cdf78c40a06e3978a9ce1a3352abf0f004d` | |
| `tests/test_worktime.py` | 5 cas | porté | PON-872 | `5ed4d8f695638f7fb75a185e1a88d03e03c6dc73` | |

## Ce qui n'est pas du Python, et qui en dépend

| Quoi | Où | État | Ticket | Commit | Écart |
| --- | --- | --- | --- | --- | --- |
| La conversation : messages, Markdown, étapes, barre de message, fichiers, historique, modèles | `packages/chat`, d'où `apps/console/src` la tire | porté | PON-868 | `7fc2f6ae42e53f258a42661d58ad0c73780a0be5` | sans commandes `>` (la discussion d'un ticket), une ligne qui commence par `>` est une phrase comme une autre : un `>` seul s'envoie, et les fichiers partent avec. C'est une citation Markdown, pas une commande que rien n'exécutera |
| La console : pages, ressources, traductions, hors ligne | `apps/console/src`, `apps/console/pwa` | porté | PON-867, PON-873 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Les pages sont les mêmes pour les deux consoles. Ce qui reste fait à la main, et pourquoi : « Ce que T-88 a passé » |
| Ses tests : `node --test`, Vitest, Playwright | `apps/console/src/**/*.test.ts(x)`, `apps/console/e2e` | porté | PON-868, PON-873 | `feb2d8c2c3cc94edef588fc58eca9d91793b73c9` | Ceux de la conversation sont dans `packages/chat/test`. Les e2e passent devant les deux consoles ; devant la nouvelle, une route pas encore portée est demandée au Python |
| L'installeur, le lanceur, la désinstallation | `install.sh`, `bin/ponos.in`, `uninstall.sh` | porté | PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | `packaging/install.sh`, `packaging/ponos.in` ; `uninstall.sh` sert aux deux |
| Les services | `systemd/` | porté | PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | Les mêmes gabarits pour les deux versions |
| L'image, `compose`, le modèle Dokploy | `Dockerfile`, `compose*.yaml`, `docker/` | porté | PON-879 | `ec49861b1ef833e5412d07c3dddb29a7831e609d` | `packaging/Dockerfile` et `first-start.sh` ; le reste est commun. Ni `pip` ni Python 3.13. Le numéro du modèle change à la bascule |
| L'application de bureau (Tauri) et le lien `ponos://` | `desktop/` | porté | PON-878, PON-877, PON-879 | `3cf3a2f4c1d283dc7311f65ab9e8c1cf5e750996` | L'application parle aux deux consoles sans changement. Le lien lance `ponos open`, et `packaging/install.sh` le pose |
| L'exemple de configuration, commenté clé par clé | `config.example.toml` | porté | PON-869 | `13409f1e372e099f6c2d74e5426756eb7bb37df6` | Le même fichier, relu par les tests des deux côtés |
| Le guide, le README, le schéma d'architecture | `guide/`, `README.md`, `diagrams/` | porté | PON-881 | `95e9cf5eb345473025639517c6fa42e6ab49cff0` | Attend la bascule dans `packaging/docs/` |
| La CI, la release, l'audit | `.github/` | porté | PON-879, PON-883 | `2509c964a0ee6d90d64f9944e6abdebe39511d96` | `ci.yml` pose le tag de la version, `release.yml` publie l’archive, l’image et `latest`, `install.yml` prouve le passage depuis la 1.1.0 |

## Ce qui ne se porte pas

- **Piper et la lecture à voix haute** : retirés du Python (#863), ils ne reviennent pas. La
  dictée, elle, est portée (PON-890).
- **Le harnais des tests** (`tests/support.py`, `run.py`, `conftest.py`) : Vitest le remplace.
  Les cas, eux, se portent tous.
