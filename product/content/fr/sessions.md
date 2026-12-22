---
name: Sessions
title: Les sessions Claude Code en direct : chaque ticket travaille dans son propre git worktree
description: Chaque ticket prêt devient une vraie session Claude Code sur un git worktree jetable. Suis ses étapes en direct, mets-la en pause ou arrête-la, choisis combien tournent à la fois et vois ce que chacune coûte.
order: 3
group: steer
card: Chaque session suivie pas à pas.
---
Un ticket passé en *Prêt* devient une **session** : Claude Code au travail sur ce ticket, et rien d'autre. Ce n'est pas un format maison — c'est une vraie session Claude Code, la même transcription que les tiennes, et `claude --resume <id>` la rouvre dans un terminal, même une fois le worktree parti.

## Son worktree, sa branche

Chaque ticket reçoit un `git worktree` jetable sur une branche à lui. Ta copie de travail, tes fichiers non commités et ta branche courante restent exactement comme tu les as laissés, et deux tickets d'un même projet avancent en même temps. La session commite ; le runner pousse et ouvre la pull request ensuite, une fois qu'il y a des commits. Pendant qu'elle tourne, le worktree est un dépôt normal : `git -C ~/.local/state/ponos/worktrees/<nom> diff` montre ce qu'elle a déjà changé.

## En direct, sur la carte

Une carte en cours dit *Ponos travaille…* et ce sur quoi il est, en une ligne : ce que l'agent a dit en dernier, ou à défaut le dernier outil lancé. Quand l'agent a écrit un plan, une barre dessous dit où il en est.

{{shot product/board | Le Tableau avec des cartes en cours qui disent « Ponos travaille… » et le fichier modifié, avec Pause, à côté de cartes prêtes avec Lancer maintenant. | Une ligne par session, sans rien ouvrir.}}

## Chaque étape, dans l'onglet Activité

Ouvre le ticket : son onglet *Activité* montre la session dans ses grandes lignes — ce que dit l'agent, une ligne chaque fois, et les appels d'outils qui ont suivi repliés dessous, avec combien d'étapes, combien de temps, combien d'échecs, en rouge. La ligne en cours d'écriture dit ce qu'il fait ; *Tout déplier* les ouvre toutes. Dans un terminal, `ponos logs -f` diffuse la même chose.

{{shot product/ticket-live | L'onglet Activité de « Migrate the blog to MDX » en cours : la session qui écrit, 10 étapes, ses étapes dépliées — Read, Search, Edit, Bash npm test — la dernière en cours d'écriture, et Pause. | La session pendant qu'elle travaille, étape par étape.}}

{{film live | Les étapes apparaissent l'une après l'autre dans l'onglet Activité : Read, Grep, Edit, Write, Bash npm test, puis gh pr create. | De la première lecture à la pull request.}}

## Pause, abandon, ou tout en pause

**Pause** termine la session, commite ce que contient le worktree comme une sauvegarde, et range le ticket en *En pause* ; **Reprendre** le remet en *Prêt*, et la session suivante s'ouvre sur le travail déjà fait. **Abandonner**, derrière le *…*, demande d'abord, supprime le worktree et range le ticket en *Abandonné*. `ponos stop <ticket>` fait la même chose depuis un terminal. Pour arrêter Ponos tout entier, **Pause** à côté des places arrête soit de lancer — les sessions en vol finissent —, soit tout, tout de suite.

## Combien à la fois

`runner.max_concurrent` est un nombre de **places**, deux par défaut. Une place qui se libère est remplie aussitôt, depuis le Tableau tel qu'il est à ce moment-là ; un projet avec un dépôt en tient deux au plus, pour que ses pull requests ne se marchent pas dessus. *Lancer maintenant* donne tout de suite une place libre à un ticket prêt, ou propose de le lancer au-delà de la limite, une fois.

## Les applications de ton bureau, aussi

Quand ni API, ni CLI, ni navigateur ne suffisent, une session peut piloter les applications de ton ordinateur avec [Cua Driver](https://github.com/trycua/cua) — l'arbre d'accessibilité d'abord, en arrière-plan, avec son propre curseur. C'est **désactivé par défaut**, limité aux applications que tu listes, chaque action est journalisée ; un gestionnaire de mots de passe ou un terminal est toujours refusé. Les réglages sont dans [computer use](https://the-ponos.app/docs/configuration/#computer-use-the-desktops-applications-with-cua-driver) (en anglais).

## Des clés, jamais dans le ticket

La table `[vault]` lit les jetons là où ils sont déjà — l'environnement, le trousseau, `pass`, Bitwarden — et ne donne à chaque projet **que les siens**, masqués partout où ils s'affichent. Voir [les clés qu'un ticket peut utiliser](https://the-ponos.app/docs/configuration/#keys-a-ticket-may-use-the-vault) (en anglais).

## La cloche quand il demande

Une session qui ne veut pas deviner s'arrête sur une question. La cloche de l'en-tête compte les tickets qui t'attendent et sonne pour une question, une pull request prête à lire, des checks en échec, une session ratée — rien de routinier. Les mêmes moments peuvent arriver sur [ton téléphone](/fr/product/phone/).

{{shot product/bell | La cloche des notifications ouverte au-dessus du Tableau : une session qui attend une réponse, une étude de cas prête à lire, une pull request dont les checks échouent, des tickets terminés. | La cloche compte les tickets qui t'attendent, pas les notifications.}}

## Ce que ça coûte

Chaque session s'ajoute au *Coût* du ticket. Avant le départ, un ticket prêt affiche une estimation — « ≈ 0,80 $ · 5 min, jusqu'à 2,40 $ » — tirée des tickets semblables déjà passés. Avec une clé d'API ou OpenRouter, `budget.per_ticket_usd` et `budget.daily_usd` posent des plafonds ; sur un abonnement dont la fenêtre est épuisée, le ticket revient en *Prêt*, coché *En attente de crédit*, et reprend là où il s'était arrêté.

Les garde-fous sont dans [ce qui protège ton code](https://the-ponos.app/docs/safety/#what-protects-your-code), les plafonds dans [les limites de dépense](https://the-ponos.app/docs/credits/#spending-limits) (en anglais).
