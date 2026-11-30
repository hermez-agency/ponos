---
title: "Une colonne En attente, des tickets modifiables depuis Claude, une limite de 95 % qui lit ta vraie consommation : les nouveautés de Ponos"
description: Ce qui a été fusionné sur le main de Ponos depuis la semaine dernière — un statut En attente pour les tickets programmés ou qui en suivent d'autres, modifier et supprimer un ticket depuis le MCP, une limite de crédit qui lit l'abonnement lui-même, des cartes plus calmes et les projets archivés.
date: 2026-11-30
tags: [Ponos, Claude Code, MCP, backlog, planification, crédits]
lang: fr
translation: a-waiting-column-edit-tickets-from-mcp-a-limit-that-reads-real-usage
category: Nouveautés
---

La mise à jour de la semaine dernière parlait du contrôle d'une session en cours.
Celle-ci parle de tout ce qui l'entoure : les tickets qui ne sont pas prêts *tout
de suite*, ceux que tu veux changer après les avoir écrits, le crédit que tu ne
veux pas brûler, et un board qui demande moins à tes yeux. Tout ce qui suit est
fusionné sur `main`.

Si tu ne connais pas encore : **Ponos** transforme un ticket passé en *Ready* en
session Claude Code sur un `git worktree` jetable, et le rend sous forme de pull
request ou de page rédigée. Le board est la source de vérité. Voici ce qui a
changé, regroupé par ce que ça change pour toi.

## Une colonne En attente, pour que Bloqué veuille dire « il faut un humain »

Jusqu'ici, un ticket dont la date était encore devant lui, ou qui devait venir
après un autre, restait dans *Ready*, retenu par le runner sans rien dire sur le
board. Or *Bloqué* devrait vouloir dire qu'une personne a quelque chose à faire :
une question, un accès manquant, une CI rouge que personne ne répare. Un ticket
dont le moment n'est pas venu n'a besoin de personne.

Ponos a maintenant une colonne **En attente** pour cela, entre *Brouillon* et
*Prêt*. Un ticket y va quand il est rendu prêt alors que :

- sa date **Programmé** est encore devant lui, ou
- il vient **après** d'autres tickets (une relation `Après`) qui ne sont ni
  *Terminés* ni *Validés*.

La carte dit ce qu'elle attend — « Attend PON-36 (en cours) », chaque ticket
cliquable, ou « Démarre le … » pour une date. Le runner ne prend jamais un ticket
en attente. Le démon regarde la colonne toutes les dix secondes et passe le ticket
en *Prêt* tout seul dès que sa date est passée et que tout ce qu'il attend est
fini. Rien à recocher, aucun commentaire à écrire.

Les chaînes deviennent bon marché. Une migration en huit étapes, ou quatre tickets
qui ont tous besoin qu'une pull request soit fusionnée d'abord, ne tournent plus
côte à côte, chacun payant une session pour découvrir que ce qu'il lui faut n'est
pas là. Tu dis après quoi vient un ticket sur sa page (*Attend*), dans l'API, dans
le MCP (`after` sur `create_task` et `update_task`) ou en CLI :

```sh
ponos edit PON-40 --after PON-36,PON-35
```

Une boucle est refusée, et dite : `circular dependency: PON-1 → PON-2 → PON-1`. Et
si un ticket que tu attends est **abandonné**, le tien passe en *Bloqué*, car
là, c'est bien une décision : retirer la dépendance, ou renoncer aussi à ce
ticket.

## Modifier, déplacer, commenter et supprimer un ticket depuis Claude

Le connecteur MCP de Ponos créait déjà des projets, des objectifs et des
récurrences. Il ne pouvait plus rien faire d'un ticket une fois créé. Désormais si,
par les mêmes chemins que la console :

- **`update_task`** change le titre, la mission, le prompt « On », la priorité, le
  modèle, la validation, le projet, le type, le sous-type ou la date. Un champ
  absent ne change pas ; un champ vide l'efface. Tout est vérifié avant la moindre
  écriture, et un ticket en cours garde son titre, sa mission, son type, son
  sous-type et son projet.
- **`move_task`** déplace un ticket vers *draft*, *paused*, *blocked*, *review*,
  *failed* ou *cancelled*, avec une garde `from` contre une course. Jamais vers
  *ready*, *validated* ou *done* : ceux-là restent `launch_task` et
  `apply_solution`.
- **`comment_task`** écrit un commentaire, comme une réponse depuis la console.
- **`delete_task`** se fait en deux temps, comme `launch_task` : sans `confirm`,
  rien n'est écrit, et un ticket en cours est refusé.

La ligne de commande suit : `ponos on <ticket> "prompt"` écrit le prompt « On »
d'un ticket, et `ponos edit <ticket> --title … --priority …` change le reste. Un
« On » écrit après coup part du statut du moment : le prochain changement le
déclenche.

Concrètement : tu es dans une conversation avec Claude, tu regardes ton backlog,
tu dis « mets les deux plus vieux brouillons en pause et repousse le ticket de
migration à lundi matin », et c'est fait — selon les règles de la console, pas à
côté.

## Une limite de 95 % qui lit l'abonnement lui-même

Ponos garde une part de ton abonnement Claude pour le terminal que tu ouvres toi-même :
par défaut, il ne démarre plus rien au-delà de 95 %. Cette limite avait un défaut,
trouvé en regardant notre propre machine. Elle lisait le cache que Claude Code
remplit pour `/usage`, et seule une session interactive le rafraîchit. Le nôtre
datait de plusieurs semaines ; les deux fenêtres étaient depuis longtemps « remises
à zéro », et `ponos status` affichait 0 % pendant que l'abonnement en comptait 16
et plus.

C'est corrigé dans le sens qui compte :

- Ponos interroge maintenant lui-même l'endpoint d'usage de l'abonnement, avec la
  connexion que le CLI garde déjà (lue, jamais écrite), au plus toutes les trois
  minutes.
- **Une lecture de plus de 15 minutes, ou qui échoue, veut dire « inconnu » — jamais
  0 %.** `ponos status`, `ponos doctor` et la console disent « consommation
  inconnue — dernière lecture le 19/11 15:44 », tu reçois une notification, et le
  runner continue. La limite s'applique dès la première lecture fraîche.
- Réglages › Crédits montre la session de 5 heures et la semaine, avec leur
  pourcentage, leur remise à zéro et l'heure de la lecture, et le seuil s'y règle
  aussi — « S'arrêter à 95 % », de 50 à 100.

Au-delà de la ligne, rien de nouveau ne démarre ; ce qui tourne se termine ; une
pull request que tu as validée ce matin est toujours fusionnée.

## Un board qui demande moins à tes yeux

Les cartes du board disaient tout au même niveau : titre, pastille de priorité,
sous-type, modèle, objectif, alerte, boutons, pied de carte. Une colonne de 900
pixels en montrait trois. Elles se lisent maintenant en trois niveaux : le
**titre** ; **l'état et la seule action attendue** — « Ponos travaille… », la cause
d'un blocage, un seul bouton plein ; puis une **ligne discrète** avec le sous-type,
le projet, la priorité, l'âge et le coût. Les autres gestes sont derrière *…*. La
priorité s'écrit sur cette ligne (« Priorité 80 ») et seulement quand ce n'est pas
la valeur par défaut, 50 : une carte qui ne dit rien est une carte qui attend son
tour. Tu vois cinq cartes par colonne en 1440 × 900.

Deux petites choses, pour ceux qui ont beaucoup de projets. **Archive** un projet
depuis son menu « … » : il quitte la liste et les sélecteurs, ne reçoit plus
d'idées, laisse passer ses récurrences (chaque occurrence sautée est notée), et le
filtre *Archivés* ne montre que les projets archivés quand tu veux les retrouver.
Et le formulaire « Nouvelle entrée » du coffre corrige désormais un nom au lieu de
le refuser (`umami login` devient `UMAMI_LOGIN`) et te dit ce qui ne va pas pendant
que tu tapes.

## Quand tu l'as

Tout cela figure sous *Unreleased* dans le changelog et arrive dans ton
installation avec la prochaine version. Le guide décrit chaque partie :
[les tickets qui viennent après un autre](https://github.com/hermez-agency/ponos/blob/main/guide/tickets.md#a-ticket-that-comes-after-another),
[la limite de crédit](https://github.com/hermez-agency/ponos/blob/main/guide/credits.md#stopping-before-the-wall),
[archiver un projet](https://github.com/hermez-agency/ponos/blob/main/guide/board.md#archiving-a-project)
et [la ligne de commande](https://github.com/hermez-agency/ponos/blob/main/guide/usage.md).

## Essaie

Le [guide d'installation](https://github.com/hermez-agency/ponos/blob/main/guide/installation.md)
prend quelques minutes sous Linux ou macOS. Écris deux tickets, fais venir le
second après le premier, et passe-les tous deux en *Ready* : regarde le second
attendre, puis démarrer tout seul.

*Un produit Hermez.*
