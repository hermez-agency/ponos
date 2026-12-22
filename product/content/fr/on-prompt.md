---
name: Le prompt On
title: Un prompt à chaque changement de statut : automatise ce qui suit quand un ticket bouge
description: Écris un prompt On sur un ticket et Ponos le lance à chaque changement de son statut : créer le ticket de déploiement une fois validé, commenter ailleurs, faire avancer le ticket suivant.
order: 7
group: automate
card: Un prompt à chaque changement de statut.
---
Certains tickets ont une suite. Une fois le correctif validé, quelqu'un doit créer le ticket de déploiement ; une fois l'article terminé, quelqu'un doit le relayer. Le prompt **On**, c'est ce quelqu'un : un prompt écrit sur le ticket, que Ponos lance **à chaque changement de statut du ticket** — qui que ce soit qui le change : toi dans la console, un canal, le MCP, ou Ponos lui-même.

## Un prompt, toutes les transitions

La session reçoit l'ancien statut, le nouveau, et le ticket : titre, page, discussion avec son dernier rapport, projet, pull request, coût. Un seul prompt répond à toutes les transitions, il dit donc lesquelles le concernent :

> S'il passe en **Validé**, crée le ticket de déploiement dans le projet *Infra*. Tout autre changement : ne fais rien.

{{shot product/ticket-mission | L'onglet Mission de « Rate limit the search endpoint », avec son bloc Automatisation qui porte le prompt On : quand il passe en validé, créer le ticket de déploiement. | La section *Automatisation*, sous la mission.}}

## Où l'écrire

- Dans *Nouveau ticket*, la case **Automatisation (On)** parmi les options avancées, avec un exemple.
- Plus tard, dans la section **Automatisation** de l'onglet *Mission* du ticket, avec la liste de ses exécutions : la transition à laquelle chacune a répondu, son état, ce qu'elle a coûté, combien de temps elle a pris et ce qu'elle a dit. Un ticket qui en a un porte un petit ⚡ sur cet onglet.
- Depuis un terminal : `ponos on <ticket> "prompt"` ; un prompt vide l'efface.
- Sur une [récurrence](/fr/product/recurrences/) : chaque ticket qu'elle crée naît avec le prompt recopié tel quel. Un article hebdomadaire peut dire *quand il passe en Terminé, crée le ticket « Relayer l'article sur LinkedIn et X »*.

{{shot product/new-ticket | La fenêtre Nouveau ticket remplie, avec son titre, son brief, son projet, son type, sa priorité, sa programmation, Plan d'abord et le modèle. | La case *Automatisation (On)* est parmi les options avancées de *Nouveau ticket*.}}

{{film terminal-cli | Un terminal lance ponos status, ponos list, ponos show, ponos schedules, puis ponos on avec « When it is in review, post the summary to #product », et ponos mcp list. | `ponos on` écrit le prompt depuis un terminal.}}

## Agir sur d'autres tickets

La session change d'autres tickets avec les commandes de Ponos, jamais avec l'API de la console ni en écrivant dans `ponos.db` :

```sh
ponos move <ticket> <statut> [--from <statut>] [--at <quand>]
ponos comment <ticket> "texte"
ponos edit <ticket> --after PON-36
ponos schedule <ticket> <quand>
```

`--from` refuse quand le ticket n'est plus dans ce statut : *« quand celui-ci est Terminé, passe le suivant de Brouillon à Prêt »* ne peut pas partir deux fois. `--at` le date : `ponos move <id> ready --at "lundi 9h"`. Pour simplement enchaîner deux tickets, une dépendance (`--after`) vaut mieux encore : le suivant attend en *En attente*, visible sur le Tableau, et part tout seul.

## Les limites sous lesquelles il tourne

- **Vu, pas prévenu** : le Tableau est lu toutes les 30 secondes, seulement les tickets qui ont un prompt ; l'activer ne rejoue pas ton Tableau.
- **Une fois par transition**, même à travers un redémarrage.
- **Pas de boucle** : un ticket créé par une exécution est une génération en dessous, et au-delà de trois générations rien ne tourne.
- **Un plafond** : 1 $ et dix minutes par exécution, dans un répertoire de travail à elle — jamais ton dépôt. Le travail sur le dépôt, c'est un ticket qu'elle crée.
- **Les erreurs restent sur le ticket**, en commentaire ; son statut ne change jamais à cause d'elles.

Chaque exécution est aussi une ligne de `ponos history`, et compte dans la dépense du jour.

{{shot product/journal | La page Journal : ce qui s'est passé dans Ponos, le plus récent d'abord — tickets créés, passés d'un statut à un autre — avec des filtres par projet, événement et période. | Les changements de statut auxquels répond un prompt On, tels que le Journal les montre.}}

*Réglages › Prompt à chaque changement de statut* coupe tout. Le détail est dans [un prompt à chaque changement de statut](https://the-ponos.app/docs/tickets/#a-prompt-on-every-change-of-status) et [agir sur d'autres tickets](https://the-ponos.app/docs/tickets/#acting-on-other-tickets-from-an-on-prompt) (en anglais).
