---
name: Plusieurs tickets à la fois
title: Ponos peut-il faire tourner plusieurs tickets à la fois ?
description: Oui : le démon tient des places — deux par défaut — et remplit chacune dès qu'elle se libère, par priorité. Chaque ticket a son propre worktree : deux tickets sur un même dépôt ne se gênent pas.
order: 7
---
Oui : le démon tient des places — deux sessions à la fois par défaut — et lance le ticket prêt suivant, la priorité la plus haute d'abord, dès qu'une place se libère.

Règle leur nombre dans **Réglages › Exécution** (*Tickets en parallèle*), ou `max_concurrent` dans la configuration ; `max_concurrent_per_project` plafonne combien tournent sur un même projet. Chaque place est une session Claude Code complète : plus de places, c'est ton crédit qui part plus vite.

Deux tickets sur le même dépôt ne se marchent pas dessus : chacun travaille dans un `git worktree` jetable, sur sa propre branche, et ta copie de travail n'est jamais touchée. Une pull request restée en arrière de sa base est rebasée avant d'être fusionnée.

La bande au-dessus du tableau montre les places prises et, d'un clic, quel ticket tient chacune et pourquoi chaque autre attend — toutes les places prises, son projet à sa limite, un ticket qu'il suit, une date, le crédit. **Lancer maintenant**, sur une carte prête, prend une place libre tout de suite.

{{shot product/settings-execution | Réglages, Exécution : à quelle fréquence le tableau est consulté, combien de tickets tournent en parallèle, la durée maximale par ticket, et les interrupteurs de relecture. | *Tickets en parallèle*, dans *Réglages › Exécution*.}}

Plus de détails dans [Dix tickets sur un même dépôt](https://the-ponos.app/docs/tickets/#ten-tickets-on-one-repository).
