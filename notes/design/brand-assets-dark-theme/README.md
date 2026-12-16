# PON-759 — le thème sombre, les barres et les composants de Brand Assets

Avant (`main`) et après, à 1440×900, clair et sombre, sur la console de démo
(`scripts/demo.py`) et la page d'accueil du site (`docs/index.html`), 16/12/2026.

| Page | Clair | Sombre |
|---|---|---|
| Tableau | [avant](board-light-before.png) · [après](board-light-after.png) | [avant](board-dark-before.png) · [après](board-dark-after.png) |
| Page d'un ticket | [avant](ticket-light-before.png) · [après](ticket-light-after.png) | [avant](ticket-dark-before.png) · [après](ticket-dark-after.png) |
| Récurrences | [avant](schedules-light-before.png) · [après](schedules-light-after.png) | [avant](schedules-dark-before.png) · [après](schedules-dark-after.png) |
| Contexte | [avant](context-light-before.png) · [après](context-light-after.png) | [avant](context-dark-before.png) · [après](context-dark-after.png) |
| Site | [avant](site-light-before.png) · [après](site-light-after.png) | [avant](site-dark-before.png) · [après](site-dark-after.png) |

## Contrastes

Texte : chaque élément de texte visible de ces dix écrans, sa couleur composée
sur le fond réellement peint sous lui (fonds translucides empilés). Aucun sous
4,5, avant comme après.

Surfaces, en sombre, calculées sur les tokens :

| | Avant | Après | Seuil |
|---|---|---|---|
| Carte / fond (`#1c1917` sur `#141414` → `#0c0a09`) | 1,05 | 1,13 | 1,12 |
| Bordure / carte (`#292524` → `#fafaf91c` sur `#1c1917`) | 1,15 | 1,37 | 1,3 |
