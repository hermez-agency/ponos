---
name: Code
title: Transformer un ticket en pull request relue avec Claude Code
description: Écris le ticket, passe-le en Prêt : Claude Code travaille sur sa propre branche dans un worktree jetable, lance les tests, et le ticket revient avec une pull request à relire. Rien n'est fusionné avant que tu valides.
order: 1
ticket: Page tarifs : ajouter une FAQ sous le tableau
type: Code
project: Site vitrine — acme/landing
mission: Sous le tableau des tarifs, ajoute une FAQ de six questions : essai, résiliation, factures, TVA, sièges, remboursements. Un accordéon, fermé par défaut. Les réponses sont dans `docs/billing.md`.
capture: La fenêtre du ticket dans la console Ponos, en revue : son résultat liste les trois fichiers modifiés et la pull request #42, CI verte, coût 0,84 $.
caption: Le ticket revenu *En revue* : ce qui a changé en mots simples, les fichiers, la pull request et sa CI.
---
Le ticket par lequel on commence presque toujours : une modification d'un dépôt, écrite comme on l'écrirait à un collègue. Ponos la confie à une session Claude Code sur une branche à elle, et la rapporte en pull request — jamais en commit sur ta branche principale.

## Le ticket, tel que tu l'écris

{{ticket}}

Un titre, un projet avec un dépôt, et quelques lignes qui disent ce que *fini* veut dire. Le type est *Code* ; laisse-le vide et Ponos le choisit pour un ticket comme celui-ci.

## Ce que Ponos rapporte

{{capture}}

La session travaille dans un **`git worktree` jetable**, sur la branche du ticket : ta copie de travail et ta branche courante ne sont jamais touchées. Elle commite ; le runner pousse et ouvre la pull request ensuite, une fois qu'il y a des commits. Le ticket passe *En revue* avec son résultat — ce qui a changé, en mots simples, les fichiers, la pull request et sa CI — et ce qu'il te reste à vérifier.

## Ce que tu valides

{{shot product/ticket-decide | Un ticket en revue dans la console Ponos : sa pull request, ses checks de CI et le bouton Valider | La décision reste la tienne : la pull request, sa CI, et *Valider* une fois relue.}}

Tu relis la pull request, comme celle d'un collègue. C'est bon ? Passe le ticket en *Validé* : Ponos la fusionne comme ton dépôt en a l'habitude (`squash` par défaut) et le ticket passe en *Terminé*. Pas tout à fait ? Dis ce qu'il faut changer en commentaire, ou renvoie-le en *Prêt* avec un mot dans la mission.

Valider, c'est valider le commit que tu as lu : si la pull request a reçu un autre commit entre-temps, elle n'est pas fusionnée, et le ticket revient *En revue* en nommant les deux.

## Les garde-fous

- **Ton dépôt n'est jamais touché** : un worktree et une branche par ticket, deux tickets d'un même projet avancent en même temps — [ce qui protège ton code](https://the-ponos.app/docs/safety/#what-protects-your-code) (en anglais).
- **Pas de push sur `main`, pas de force push** : les gardes sont un hook de Claude Code que la session ne peut pas contourner.
- **Une CI rouge bloque la fusion**, et une pull request en retard est d'abord rejouée sur sa base — [Validé, et ce qui s'ensuit](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off).
- **Une relecture avant la pull request** : une seconde session relit la branche au regard du ticket avant que rien ne soit poussé — [la relecture](https://the-ponos.app/docs/tickets/#read-once-before-the-pull-request).

## FAQ

### Ponos fusionne-t-il tout seul ?
Seulement quand tu passes le ticket en *Validé*, ou quand tu règles un projet pour être validé sans t'attendre. Par défaut, chaque pull request attend ta relecture.

### Quel Claude Code fait-il tourner ?
Le tien : le CLI auquel tu es connecté, sur ton abonnement, ou une clé d'API. Chaque ticket peut choisir son modèle.
