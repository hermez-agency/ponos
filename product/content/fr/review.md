---
name: Revue et fusion
title: Relire et fusionner les pull requests de Claude Code depuis un tableau kanban
description: Un ticket revient En revue avec sa pull request, sa CI et ce qu'il faut vérifier. Décide en un clic : valide et Ponos la fusionne, ou renvoie-la avec une consigne. Rien n'est fusionné sans lecture.
order: 4
group: steer
card: Lis la pull request, puis décide.
---
Un ticket de code n'atterrit jamais tout seul sur ta branche principale. Il revient *En revue* : branche poussée, pull request ouverte, à toi de lire. La carte dit si les checks passent — en cours, réussis ou en échec — sans passer par GitHub, et porte un seul bouton : **Décider**.

{{shot product/board-review | La colonne En revue avec ses boutons Décider, une carte marquée « CI en erreur », sous des cartes bloquées avec Débloquer. | *En revue* : les pull requests qui attendent ta décision.}}

## Une relecture avant la tienne

Avant que rien ne soit poussé, une seconde session, courte, relit la branche au regard du ticket, en mode plan — elle ne peut pas écrire. Elle cherche ce qu'une revue trouve en une minute : le critère de fin pas atteint, un test demandé que personne n'a écrit, un fichier généré ou une traduction oubliés. Pas le style. S'il y a des points, la session du ticket est reprise une fois pour les corriger, et la pull request s'ouvre avec une section **Review** qui dit ce qui a été corrigé et ce qui a été laissé.

## L'onglet Décider

Décider montre ce que le ticket a livré : la phrase de la session, la pull request, ses checks job par job, les fichiers touchés avec leurs lignes ajoutées et retirées, et les points que la session dit n'avoir pas pu vérifier. Puis les choix, numérotés : **Valider**, **Renvoyer avec une consigne** — toute prête pour des checks rouges, des tests manquants, un rebase, ou l'un de ces points — ou **Rejeter**. De quoi fusionner une pull request verte depuis un téléphone. S'il y en a plusieurs, *Décider (N)* parcourt la colonne un ticket à la fois.

{{shot product/ticket-decide | L'onglet Décider de « Rate limit the search endpoint » : la PR #219, 2 commits, sa CI, les points à vérifier, et les choix numérotés Valider, Renvoyer avec une consigne, Ajouter les tests manquants, Renvoyer sur ce point. | La décision, à un clic.}}

{{film flow | Un ticket écrit, pris, revenu En revue avec son coût, puis Décider et Valider, et la carte passe en Validé. | De la revue à la fusion.}}

## Validé : Ponos fusionne

Valider, c'est valider le commit que tu as lu : si la pull request a reçu un autre commit entre-temps, elle n'est pas fusionnée, et le ticket revient en revue en nommant les deux. Sinon Ponos la fusionne avec `gh`, comme le dit `merge_method` — **`squash` par défaut**, `merge` ou `rebase` si c'est l'habitude de ton dépôt — et le ticket passe en *Terminé*. Une CI rouge ou encore en cours bloque la fusion. Une pull request en retard sur sa base y est d'abord rejouée ; une qui entre en conflit reçoit une session qui garde les deux intentions, puis un push en `--force-with-lease`, jamais `--force`. Tu l'as fusionnée à la main ? Le ticket passe en *Terminé* quand même.

## Quand une fusion a besoin de toi

Une CI rouge en revue renvoie le ticket en *Prêt* avec les jobs en échec à corriger, cinq fois au plus. Un conflit qui est une vraie décision — deux comportements qui ne peuvent pas tenir ensemble — s'arrête en *Bloqué* avec la question et des réponses en un clic. **Rebaser, résoudre et corriger** fait ce qu'il dit, deux fois au plus.

{{shot product/blocked | Un ticket bloqué « Merge conflict on the config schema » : un conflit à trancher, la question de Ponos, et les réponses Rebaser, résoudre et corriger, Garder la version de la base, Garder la version du ticket, Fusionner les deux options, Relancer tel quel. | Un conflit qui demande un choix est posé, pas deviné.}}

## Validé sans attendre, plan d'abord

Pour le travail que tu ne relis plus, *Réglages › Relecture* a un interrupteur par type — Code, Rédaction, Action externe, Publication — et un projet peut avoir le sien ; un ticket peut dire **Jamais** ou **Toujours** par-dessus. Et pour un gros ticket, *Plan d'abord* : sa première session ne fait que planifier, en mode plan, et attend ton oui avant d'écrire une ligne.

Tout sur la fusion est dans [Validé, et ce qui s'ensuit](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) et [la relecture](https://the-ponos.app/docs/tickets/#review-validated-without-waiting-for-you) (en anglais). Les revues laissées sur GitHub sont lues aussi : voir [GitHub](/fr/product/github/).
