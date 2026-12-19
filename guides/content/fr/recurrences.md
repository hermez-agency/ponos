---
name: Récurrences
title: Des tickets récurrents avec Claude Code : régler une récurrence pas à pas
description: Fais écrire à Ponos le même ticket chaque heure, jour, semaine ou mois — une revue des dépendances le lundi, un bilan le 1er — et lance-le comme les autres, sans avalanche quand ta machine était éteinte.
order: 4
---
Une récurrence, c'est un ticket écrit une fois et qui renaît à son heure : la revue des dépendances du lundi, le bilan des coûts du mois, la vérification des sauvegardes de la nuit. Ce n'est pas un second moteur à côté du runner : le moment venu, Ponos crée le ticket en *Prêt*, et à partir de là c'est un ticket comme les autres — même file, même session, même relecture.

{{film schedules | La page Récurrences : la liste des récurrences avec leur prochaine exécution, puis la même en calendrier du mois, puis de nouveau la liste. | Les récurrences, en liste et en calendrier.}}

## 1. Ouvre la page Récurrences

**Récurrences** dans le menu. Sa liste range les récurrences selon leur prochain départ — *Aujourd'hui*, *Cette semaine*, *Plus tard*, et *En pause* à la fin —, chacune avec sa règle, sa prochaine exécution, la façon dont son dernier ticket s'est terminé et ce que ses tickets ont coûté ce mois-ci. Les récurrences d'un projet sont aussi dans son onglet *Récurrences*.

## 2. Crées-en une

Clique sur **Nouvelle récurrence**. La fenêtre écrit la recette :

1. **Quand ?** — *Chaque heure*, *Chaque jour*, *Chaque semaine* ou *Chaque mois* ;
2. **l'heure**, et pour une récurrence hebdomadaire ou mensuelle **le jour** (lundi, ou 1 à 31). Une ligne dessous dit quand naîtra le prochain ticket ;
3. **le projet**, le **modèle** et la **priorité** dont hérite chaque ticket ;
4. un **objectif**, si ses tickets y travaillent.

La **mission** de la récurrence, c'est le brief, copié dans chaque ticket qu'elle crée — écris-la comme celle d'un ticket, avec quoi faire et quand c'est fini. Chaque ticket se lit alors tout seul, et son historique montre ce qui était demandé ce jour-là.

## 3. Règle son type et sa relecture

Donne-lui un **type** quand tu le connais. Un ticket né avec un type n'est jamais classé, et un brief long et bien écrit peut sinon passer pour de la *Rédaction* alors que tu voulais du *Code*. Une récurrence sans type dont le projet a un dépôt crée des tickets de code.

La **relecture** de ses tickets est *Selon le projet* par défaut, ou *Jamais*, ou *Toujours*. Une ligne de la liste marquée *Part sans relecture* est une récurrence dont les tickets sont validés dès que leur session réussit.

## 4. Active-la

Une nouvelle récurrence est créée éteinte, sauf si tu coches **Activer tout de suite**. Dans la liste, son interrupteur l'allume et l'éteint, sans rien supprimer. Une récurrence écrite cette minute ne part pas cette minute : sa première occurrence est la prochaine qui tombe.

{{shot product/schedule | Une récurrence ouverte, « Weekly dependency review » : Active, Lancer maintenant, sa cadence et sa prochaine exécution, son dernier résultat, sa relecture, son modèle et son coût du mois, et les choix de Quand ? de chaque heure à chaque mois. | Une récurrence ouverte : sa règle, sa prochaine exécution, et *Lancer maintenant*.}}

## 5. Essaie-la maintenant

**Lancer maintenant**, sur la récurrence, crée son ticket sans attendre l'heure. Depuis un terminal :

```sh
ponos schedules                            # ce qui revient, et quand ça revient
ponos schedules --run "Weekly dependency review"
```

C'est refusé tant que le dernier ticket est encore ouvert, ou si un ticket a déjà été créé aujourd'hui — `--force` le crée quand même.

## 6. Connais les deux règles

- **Rattraper crée un ticket, jamais ceux qui ont été manqués.** Machine éteinte trois jours : au réveil, un ticket pour l'occurrence due, pas douze. La prochaine exécution se calcule à partir de maintenant.
- **Une occurrence encore ouverte retient la suivante.** Tant que le dernier ticket est prêt, en cours, en revue ou validé, aucun second n'est créé — son onglet *Exécutions* montre l'occurrence sautée. Une occurrence bloquée n'est pas attendue : la suivante est un nouvel essai.

## 7. Suis-la dans le temps

*Calendrier* pose les exécutions par jour, semaine ou mois : celles qui ont eu lieu, celles à venir. Une récurrence ouverte a trois onglets — *Tickets*, chaque ticket qu'elle a créé ; *Exécutions*, chaque fois qu'elle est tombée et ce qui s'est passé ; *Statistiques*, ses chiffres semaine par semaine. Ses heures se lisent dans le fuseau du runner — `TZ` dans un conteneur.

{{shot product/schedules-calendar | La page Récurrences en calendrier du mois : les exécutions déjà faites et celles à venir, jour par jour. | Le mois d'un coup d'œil : ce qui a tourné, ce qui tournera.}}

Comment une récurrence naît et pourquoi elle ne s'empile jamais : [Ce qui revient tout seul](https://the-ponos.app/docs/tickets/#what-comes-back-on-its-own).
