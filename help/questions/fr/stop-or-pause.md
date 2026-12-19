---
name: Arrêter ou mettre en pause
title: Comment arrêter ou mettre en pause une session, ou Ponos tout entier ?
description: Pause, sur un ticket en cours, sauvegarde son travail et arrête sa session ; Abandonner renonce au ticket. Pause, au-dessus du tableau, arrête Ponos tout entier, jusqu'à ta reprise ou pour un temps donné.
order: 9
---
**Pause**, sur un ticket en cours, arrête sa session : ce que porte le worktree est commité comme une sauvegarde, et le ticket passe *En pause*. Rien ne le reprend tout seul — **Reprendre** le remet en *Prêt*, et la session suivante s'ouvre sur le travail déjà là. **Abandonner**, derrière le « … », demande d'abord, supprime le worktree et range le ticket en *Abandonné*.

Pour arrêter **Ponos tout entier** — un budget à surveiller, une démo, une semaine d'absence —, **Pause**, à côté des places au-dessus du tableau, a deux modes, chacun jusqu'à ta reprise, pendant 1 h, jusqu'à demain 9 h ou jusqu'à une date :

- **Ne plus rien lancer** — les sessions en cours vont au bout, rien de nouveau ne démarre ;
- **Tout arrêter maintenant** — les sessions en cours sont mises en pause aussi, leur travail sauvegardé ; elles repassent en *Prêt* à la reprise.

Pendant la pause, rien n'est fusionné ni publié non plus, et la console reste ouverte.

Depuis un terminal :

```sh
ponos stop <ticket>                   # met cette session en pause
ponos pause                           # ne plus rien lancer, jusqu'à ponos resume
ponos pause --now --until "+1h"       # tout arrêter maintenant, reprendre dans une heure
ponos resume                          # au travail
```

Le détail : [Mettre Ponos en pause](https://the-ponos.app/docs/console/#pausing-ponos).
