# L’essai de bout en bout (PON-880, 25/12/2026)

La nouvelle version, construite depuis ce dépôt, lancée à part : son propre état, sa propre configuration, son port
(8899), un tableau neuf et un dépôt jetable avec son remote local. `gh` y est une doublure posée sur des fichiers ;
**les sessions Claude sont vraies**. Rien n’a touché le vrai `ponos.db` ni les services de la machine.

**Budget** : au plus 6 $ sur la journée et 0,80 $ par ticket, réglés dans la configuration de l’essai ; **2,92 $
dépensés** (table `spending`).

## Les parcours

| Parcours | Ce qui s’est passé | Verdict |
| --- | --- | --- |
| Code | CAL-1 « Corriger add » : session, PR 1, validation, fusion | passe |
| Document | CAL-2 : réponse écrite sur la page, aucun dépôt touché, 0,01 $ | passe |
| Question | CAL-3 : bloqué avec sa question, répondu, repris, PR 3 fusionnée | passe |
| Échec | CAL-4 : un modèle qui n’existe pas le bloque avec sa raison ; relancé sur un autre, PR 4 fusionnée | passe |
| Récurrence | l’échéance de 15 h 01 crée CAL-7, qui se termine | passe |
| Tickets enchaînés | « README sub » attend « Ajouter sub », puis part et fusionne (PR 5) | passe, voir plus bas |
| Conflit | PR 2 : une session le résout, validation forcée, fusion | passe, voir plus bas |
| Démon tué (`kill -9`) en pleine session | au retour, les deux sessions sont reprises et finies | passe |
| « Lancer maintenant » depuis la console | parti en 0,11 s | passe |
| Un mot à une session en vol | lu par elle : le mot demandé est dans le document | passe |
| Pause, reprise, abandon d’une session en vol | session arrêtée en 0,7 s, travail gardé puis repris | passe |
| Colonne « On » | le prompt se lance, mais n’a pas de quoi créer un ticket sans serveur MCP | refait par PON-892 : passe, voir plus bas |
| Conversation avec dictée | les conversations n’étaient pas portées | passe, fait depuis par PON-890 : voir la fin |

## La colonne « On », refaite (PON-892, 25/12/2026)

Même montage : état, configuration et port (8899) à part, tableau neuf, `gh` en doublure, vraies sessions, avec le petit
modèle. **Budget** : au plus 1,50 $ sur la journée et 0,40 $ par ticket ; **0,008 $ dépensés**. Les sessions voyaient un seul
serveur MCP, celui de l’essai : le `claude` de leur `PATH` leur donnait son adresse et une clé tirée par `ponos mcp token`,
à la place des serveurs du compte de la machine.

1. Un client MCP crée le projet « Essai », puis le ticket ESS-1, avec un prompt « On » : *quand le nouveau statut est
   « done », avec l’outil create_task, crée une seule tâche qui applique la recommandation du résultat*. Il demande
   l’aperçu de `launch_task`, puis le lance.
2. Une session écrit ESS-1, qui passe à `done` (0,003 $).
3. Le démon voit le changement et lance le prompt : `⇄ Dire ce qu’est une abeille — « On » : draft → done`, puis
   `↳ done · 0.2 min · $0.005`.
4. La session appelle `create_task` sur le nouveau serveur : ESS-2, « Écrire sur le rôle de l'abeille dans la
   pollinisation des cultures », naît en brouillon dans le même projet.

Ce que la base en garde :

| Table | Ligne |
| --- | --- |
| `transitions` | ESS-1, `draft` → `done`, `ok`, 0,0047 $, « Tâche brouillon créée dans le projet Essai pour appliquer la recommandation de ESS-1 » |
| `mcp_calls` | 17:36:02 UTC, `create_task`, client « Essai On », `ok` |
| `tickets` | ESS-2, `draft`, `writing`, créé à 17:36:02 UTC |
| `spending` | 0,0034 $ pour le ticket, 0,0047 $ pour son prompt |

## Les défauts trouvés

- **Corrigé** : une erreur survenue avant toute route répondait un 500 vide, sans rien au journal
  (`apps/console/src/server/serve.ts`).
- **Comme le Python, laissés tels quels** :
  - un ticket enchaîné part dès que le précédent est *validé*, donc avant sa fusion : il peut manquer de ce qu’il
    attendait, et se bloque alors une fois ;
  - une PR en conflit est d’abord rendue « pour sa CI », cinq fois au plus. Un petit modèle n’a pas suivi la
    consigne de rejouer la branche ; un plus grand l’a fait à la troisième ;
  - un ticket validé dont la résolution est coupée par un arrêt brutal revient en question après deux minutes.

Aucun défaut bloquant ne reste dans ce qui est porté.

## Mesures

`uv run python scripts/measure-rewrite.py` (moins d’une minute) : chaque version sur sa copie d’un même tableau
inventé, 600 tickets, 900 runs, 27 000 étapes. Médianes, sur la machine de développement.

| | Python | Node |
| --- | ---: | ---: |
| Démon : mémoire au repos | 51,7 Mo | 81,3 Mo |
| Démon : démarrage | 334 ms | 438 ms |
| Console : mémoire au repos | 67,6 Mo | 48,4 Mo |
| Console : mémoire après les requêtes | 79,2 Mo | 88,7 Mo |
| Console : démarrage | 1 012 ms | 307 ms |
| `GET /healthz` | 2,2 ms | 0,9 ms |
| `GET /api/board` | 5,0 ms | 6,1 ms |
| `GET /api/tickets/{ticket}` | 3,3 ms | 3,1 ms |
| `GET /api/tickets/{ticket}/runs` | 1,8 ms | 1,3 ms |
| `GET /api/activity` | 8,3 ms | 8,2 ms |
| `GET /api/workflows` | 1,7 ms | 0,9 ms |
| `ponos status` | 419 ms | 521 ms |

La console démarre trois fois plus vite et répond aussi vite. Le démon prend 30 Mo de plus, la commande 0,1 s de plus :
c’est le chargement de ses modules, que `NODE_COMPILE_CACHE` réduit (`ponos --version` passe de 0,48 à 0,36 s). Rien
de bloquant ; à reprendre avant la bascule si l’on veut.

# La conversation avec dictée (PON-890, 25/12/2026)

Même principe : la version construite depuis ce dépôt, son état et sa configuration à elle, le port 8893, un tableau neuf de
deux projets et un ticket. `gh` et `systemctl` y sont des doublures ; **les sessions Claude et la transcription d’OpenRouter
sont vraies**. Une phrase de synthèse est passée dans le micro d’un vrai Chrome, qui a enregistré, transcrit et envoyé.

**Budget** : 1 $ annoncé, modèle Haiku ; **0,45 $ dépensés** en sessions suivies, plus la transcription (une phrase de six secondes) et le
classement d’un ticket, non relevés.

| Parcours | Ce qui s’est passé | Verdict |
| --- | --- | --- |
| Dicter | enregistré dans la page, transcrit en français (`whisper-1`) ; un mot mal entendu, « Répose-en » | passe |
| Répondre | la réponse nomme les projets du tableau, en 3 s et 0,01 $ | passe |
| Écrire depuis la conversation | un ticket créé par l’API, sa carte sous la réponse | passe |
| Joindre une note et une image | le mot de la note et le contenu de l’image sont lus | passe |
| Stop pendant une commande | arrêtée en 0,3 s, aucune commande laissée derrière, la file attend puis part | passe |
| Redire son dernier message | la session a oublié l’échange remplacé, et se souvient du premier | passe |
| Le titre après deux échanges | « Lister les projets de mon espace de travail » | passe |
| Démon arrêté pendant une réponse | ce qui était dit est gardé ; envoyer ensuite est refusé avec la raison | passe |
| Démon tué net (`kill -9`) pendant une réponse | **la console tombait avec lui** ; corrigé, le tour finit en erreur et la conversation reprend | passe, voir plus bas |
| Console relancée | toutes les conversations sont là | passe |

**Corrigé** : l’erreur d’une connexion coupée par un démon tué n’était entendue par personne, et arrêtait la console
(`apps/console/src/server/daemon.ts`). `chat.test.ts` le rejoue.

**Comme le Python, laissé tel quel** : un titre coûte environ 0,13 $, dix fois la réponse qu’il résume. Il est demandé à Haiku
en mode `plan` (`runner.reply_permission_mode`), et Claude Code y prend Sonnet à la place, avec tous les outils de la machine.
Le classement d’un ticket est lancé de la même façon. À revoir des deux côtés dans un ticket à part.
