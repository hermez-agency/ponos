---
name: Le Tableau
title: Un tableau kanban pour Claude Code : écris un ticket, passe-le en Prêt, il tourne
description: Le Tableau de Ponos fait foi : des statuts fixes, des cartes qui disent ce que chaque ticket attend, trois vues, des filtres, et une barre qui compte les sessions, les places et ce qu'elles coûtent.
order: 1
group: steer
card: Tous les tickets sur un kanban, en direct.
---
Le Tableau, c'est là que tu pilotes Ponos. C'est `ponos.db` dessiné en colonnes, dans une console servie depuis ta propre machine, et rien n'y est une seconde base : **glisse une carte dans une colonne et le ticket change de statut**, et le runner lit exactement le même tableau.

{{shot product/board | La page Tableau : les colonnes Prêt, En cours et Bloqué, des cartes prêtes avec Lancer maintenant, des cartes en cours qui disent « Ponos travaille… » et le fichier modifié, et au-dessus les filtres et les vues. | Le Tableau, en direct : ce qui est prêt, ce qui s'écrit, ce qui s'est arrêté.}}

## Les colonnes, et les deux gestes

Les statuts sont fixes — ce ne sont pas des réglages, et `ponos doctor` vérifie que le tableau les a tous.

| Statut | Ce qu'il veut dire |
| --- | --- |
| **Brouillon** | encore en cours d'écriture ; jamais pris |
| **En attente** | fait pour tourner, mais sa date ou les tickets qu'il suit ne sont pas encore là |
| **Prêt** | assez précis pour un agent : c'est le geste qui lance le travail |
| **En cours** | réclamé par le runner, une session dessus |
| **En revue** | branche poussée, pull request ouverte : à toi de lire |
| **Validé** | tu as dit oui : Ponos fusionne, ou publie, puis le ferme |
| **Terminé** | fusionné, publié, sorti |
| **Bloqué** | une question, un accès qui manque, quelque chose de cassé — la carte dit quoi |
| **En pause** | tu l'as arrêté exprès ; son worktree et sa branche sont gardés |
| **Abandonné** | laissé tomber, barré, jamais lancé |

Deux d'entre eux font agir le runner : *Prêt* demande le travail, *Validé* l'accepte. Tous les autres rendent compte.

## Une carte dit trois choses

Son titre ; où elle en est, avec le seul geste qu'elle attend en bouton plein — *Lancer*, *Débloquer*, *Décider*, *Pause* — et tout le reste derrière *…* ; puis une ligne discrète : le sous-type, le projet, la priorité quand elle n'est pas la note du milieu, l'âge et le coût. Une carte en cours dit *Ponos travaille…* et ce sur quoi il est. Une carte prête porte **Lancer maintenant**, qui lui donne tout de suite une place libre.

{{shot product/board-review | Le Tableau descendu jusqu'à Bloqué, En pause et En revue : des cartes bloquées qui nomment leur cause (identifiants manquants, worktree dans le chemin, ticket vide) avec Débloquer, et des cartes en revue avec Décider, dont une marquée « CI en erreur ». | Une carte bloquée nomme sa cause ; une carte en revue propose *Décider*.}}

## Écrire un ticket

*Nouveau ticket* (ou la touche **N**) ouvre le formulaire : un titre, le brief en Markdown, le projet, le type — laissé sur *Auto*, le runner le déduit —, la priorité, le modèle, et *Programmé pour* (*dans 1 h*, *ce soir*, *demain matin*…, ou une date). *Plan d'abord* demande un plan et ton oui avant le moindre code. **Ctrl+Entrée** le crée depuis n'importe quel champ.

{{shot product/new-ticket | La fenêtre Nouveau ticket remplie : « Ajouter un mode sombre à la page tarifs », son brief en Markdown, le projet Acme Website, les choix de type, la priorité, les raccourcis de Programmé pour, Plan d'abord et le modèle. | *Lancer le ticket* l'envoie dans la file ; *Enregistrer en brouillon* le garde pour plus tard.}}

{{film flow | Un ticket écrit dans Nouveau ticket arrive en Prêt, passe En cours avec sa ligne en direct, revient En revue avec son coût, est décidé et validé, et passe en Validé. | Tout le trajet, de *Nouveau ticket* à *Validé*.}}

## Trois vues, une recherche

**Colonnes**, **Liste** et **Agenda** montrent les mêmes tickets : la liste en lignes dont tu choisis les champs, l'agenda au jour et à l'heure où chaque ticket est programmé, avec à côté les lancements que tes récurrences vont faire. La barre de recherche trouve chaque mot tapé — titre, numéro de pull request, identifiant court — et les filtres s'y ajoutent : *Projet*, *Statut* et *Priorité* en vue, *Type*, *Sous-type*, *Modèle*, *Période* et *Autres* derrière *Filtres*. Tout tient dans l'adresse : un tableau filtré est un lien à envoyer.

## La barre et les statistiques

Au-dessus des colonnes, une barre porte les chiffres du runner : les sessions qui écrivent, les places prises (un clic dit quel ticket tient chacune, et pourquoi les autres attendent), les tickets traités et ce qu'ils ont coûté, **Pause** pour Ponos tout entier, et le *Journal*. Au-dessus encore, les statistiques de la période : **Ouverts**, **Fermés**, **Créés** et **Dépensé**, l'activité jour par jour, les tickets créés par type et sous-type, et par projet. *Exporter (CSV)* télécharge une ligne par session, pour refacturer un projet.

{{shot product/dashboard | Le haut de la page Tableau : la barre avec les sessions, les places 0/2, Pause, les tickets traités, les dollars dépensés et Journal, puis les cartes Ouverts, Fermés, Créés et Dépensé, le graphique d'activité et les tickets créés par type et par projet. | La période d'un coup d'œil : sept jours par défaut, ou 24 heures, trente jours, ou tes propres dates.}}

Chaque statut est détaillé dans [les statuts](https://the-ponos.app/docs/tickets/#the-statuses) (en anglais), et toute la page dans [la console web](https://the-ponos.app/docs/console/#the-web-console). Ce qui se passe une fois la carte ouverte est sur [le ticket](/fr/product/tickets/).
