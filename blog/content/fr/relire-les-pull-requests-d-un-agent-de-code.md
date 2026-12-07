---
title: "Comment relire les pull requests d'un agent de code : une routine qui tient en dix minutes"
description: Relire les pull requests écrites par Claude Code, ce n'est pas relire celles d'un collègue. Une routine concrète sur un board de démonstration — lire le brief d'abord, s'appuyer sur la relecture automatique, renvoyer les corrections depuis GitHub, et fusionner exactement le commit relu.
date: 2026-12-07
tags: [Ponos, Claude Code, pull request, relecture, agent de code, cas d'usage]
lang: fr
translation: review-pull-requests-written-by-claude-code
category: Cas d'usage
---

La première semaine où tu laisses un agent de code dérouler ton backlog, le goulot
se déplace. Écrire le code n'est plus le plus long ; **le relire l'est**. Dix
tickets finis dans la nuit, ce sont dix pull requests le lundi matin, écrites par
quelque chose qui n'a jamais pu te poser une question. Si tu les relis comme
celles d'un collègue, tu vas soit te noyer, soit cliquer sur *Merge* sans lire.

Cet article décrit la routine avec laquelle nous relisons les pull requests que
Claude Code écrit via Ponos, sur un board de démonstration aux données
inventées. Elle prend environ dix minutes par pull request, et l'essentiel est
arrangé pour que les vérifications ennuyeuses soient déjà faites quand tu
arrives.

## Pourquoi la pull request d'un agent se relit autrement

Un collègue qui hésite pose la question. Une session qui tourne seule ne le peut
pas : elle choisit une interprétation et continue. L'échec habituel n'est donc
pas du code bâclé, c'est **une réponse assurée à une question légèrement
différente** — un test demandé et jamais écrit, un fichier généré qu'on n'a pas
régénéré, un critère de fin tenu en paroles seulement.

Cela dit où regarder. Tu ne chasses pas les fautes de frappe ; tu confrontes le
diff au ticket.

## Étape 1 : lis le brief, pas le diff

Ouvre le ticket avant la pull request. Dans Ponos, la page du ticket s'ouvre sur
le **Résultat** : ce qui a changé et pourquoi, en mots simples, puis la pull
request, l'état de sa CI et les fichiers touchés. Dessous, le rapport de la
session est toujours découpé pareil : *ce qui a été fait*, *à valider* (les
choix que quelqu'un doit confirmer), *vérifié* et *non vérifié*.

![Un ticket en relecture dans la console de Ponos : son brief, sa pull request, son coût et ses checks.](console/ticket-light.webp "Un ticket en relecture sur le board de démonstration : le résultat d'abord, le brief dessous.")

Lis d'abord *À valider* et *Non vérifié*. C'est l'agent qui te dit où il a hésité,
et le chemin le plus court vers l'unique décision qui est vraiment la tienne.
Relis ensuite la liste **Critère de fin** du brief : ce sont les phrases contre
lesquelles tu vas vérifier le diff.

## Étape 2 : laisse une seconde lecture passer avant toi

Avant tout push, Ponos lance une seconde session, courte, qui lit la branche en
mode plan, où elle ne peut pas écrire. Elle reçoit le ticket (son critère de fin
d'abord), le `AGENTS.md` ou `CLAUDE.md` du projet et le diff, et cherche ce
qu'une lecture contre le ticket trouve en une minute : un critère non tenu, une
demande non faite, des tests manquants, un fichier généré ou une traduction
oubliés. Le style n'est pas son affaire.

Si elle soulève des points, la session du ticket est reprise une seule fois pour
corriger ce qu'elle approuve et dire, point par point, ce qu'elle a corrigé et ce
qu'elle a laissé. La pull request s'ouvre quoi qu'il arrive, avec une section
**Review** dans sa description qui liste tout.

Pour toi, cette section est une carte. *Rien de bloquant* veut dire que les
erreurs bon marché ont été cherchées. Un point laissé est un endroit où l'agent
et un relecteur n'étaient pas d'accord, donc là où ton attention vaut le plus.
Le passage coûte peu, s'ajoute au coût du ticket, et un projet peut le couper
dans ses réglages.

## Étape 3 : confronte le diff au critère de fin

Lis maintenant le diff, la liste en main. Quelques questions suffisent :

- **Chaque phrase du critère de fin se voit-elle dans le diff ?** Un test rouge
  avant et vert maintenant se voit ; « gère le cas vide » ne se voit pas, tant
  que tu n'as pas trouvé la ligne.
- **Est-il resté dans le périmètre ?** Les fichiers hors du module nommé dans le
  brief sont la première chose à regarder, et le seul endroit où les bonnes
  intentions d'un agent deviennent du bruit dans ton historique.
- **Les noms publics existent-ils toujours ?** Un export renommé est la casse
  silencieuse qu'une CI verte n'attrape pas toujours.
- **Quelque chose est-il généré, traduit ou documenté ailleurs ?** La seconde
  lecture regarde, mais tu connais ton dépôt.

Deux choses ne figurent *pas* sur la liste, exprès. Que le code compile et que
les tests passent, c'est le travail de la CI, et Ponos en montre l'état sur la
carte : un check rouge l'emporte sur un check en cours. Et ce que l'agent avait
le droit de faire a été décidé avant : avant chaque appel d'outil, un hook
confronte l'appel aux garde-fous du projet, si bien qu'un push sur la branche
principale, un push forcé ou la suppression d'une branche sont refusés sauf si tu
les as permis.

## Étape 4 : dis ce qui ne va pas là où ça ne va pas

Tu as trois façons de renvoyer le travail, et aucune ne recommence de zéro.

- **Demander une modification** sur le ticket. Ta consigne s'écrit sur le ticket
  et il repart en *Ready* ; la session suivante lit le résultat tel qu'il est et
  rend une nouvelle version, la précédente gardée.
- **Relire sur GitHub.** Si tu préfères lire dans GitHub, fais-le là. Ponos lit
  les reviews et les commentaires de ligne de ses pull requests environ une fois
  par minute. Une review qui **demande des changements**, ou un commentaire qui
  commence par `@ponos`, remet le ticket en *Ready*. La session reprend sur la
  même branche, pousse, et répond à chaque commentaire dans son fil : ce qui a
  changé, ou pourquoi rien n'a changé.
- **Ne rien faire pour une CI rouge.** Un ticket en relecture dont les checks
  finissent rouges, ou dont la pull request ne fusionne plus, repart seul en
  *Ready*, avec un commentaire qui dit à la session suivante de rebaser, lire les
  logs en échec et corriger la cause — sans désactiver un test ni abaisser un
  seuil. Cela arrive cinq fois au plus par défaut, affiché sur la carte
  *CI retry n/5*, puis le ticket est bloqué et t'attend.

Un ticket arrêté avant sa fusion — un conflit, une base qui a bougé — propose un
bouton de plus, **Rebase, resolve and fix**, qui demande exactement cela en un
clic.

## Étape 5 : fusionne le commit que tu as lu

Quand la pull request est bonne, fusionne-la toi-même, ou passe le ticket en
**Validated** et laisse le runner le faire. La seconde voie a une propriété à
connaître : valider, c'est valider **le commit que tu as lu**. Ponos note la tête
de la pull request quand le ticket entre en relecture, puis après chaque push
qu'il fait lui-même. Si un autre commit est arrivé au moment où tu valides, le
ticket n'est *pas fusionné* : il retourne en *In review* avec un commentaire qui
nomme les deux commits, et c'est le nouveau qu'il faut lire. Une CI rouge ou
encore en cours bloque aussi la fusion.

![Le board de démonstration : brouillons, tickets prêts et tickets en cours, chaque carte avec sa priorité, son modèle et son projet.](console/board-light.webp "Le board : un ticket que tu n'as pas lu reste en relecture, quoi que fasse l'agent ensuite.")

Rien n'est jamais fusionné dans ton dos. La décision est la tienne ; seule sa
conséquence est automatique.

## La routine, en une liste

1. Lis *À valider* et *Non vérifié* dans le résultat.
2. Lis la section **Review** de la pull request : ce qui a été soulevé, ce qui a
   été laissé.
3. Confronte le diff au critère de fin, puis au périmètre, puis aux noms publics.
4. Renvoie ce qui ne va pas là où tu l'as vu — console ou GitHub.
5. Valide, et laisse le runner fusionner le commit que tu as lu.

Plus le brief est bon, plus tout cela raccourcit. Un critère de fin précis, c'est
ce que l'agent vise, que la seconde lecture contrôle et que tu vérifies.

## Essaie sur ton propre backlog

Le [guide d'installation](https://github.com/hermez-agency/ponos/blob/main/guide/installation.md)
prend quelques minutes sous Linux ou macOS. Écris un petit ticket avec une liste
*Critère de fin*, passe-le en *Ready*, et relis ce qui revient avec la routine
ci-dessus. Le [guide des tickets](https://github.com/hermez-agency/ponos/blob/main/guide/tickets.md)
décrit chaque statut et chaque geste utilisés ici.

*Un produit Hermez.*
