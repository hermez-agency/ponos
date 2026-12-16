# PON-751 — le thème de Brand Assets, avant et après

Chaque planche montre, à 1440×900 et dans le même thème : la console sur `main`
avant le changement, la console après, et une page de Brand Assets
(hermez.dev/brand-assets). Console de démo (`scripts/demo.py`), 15/12/2026.

| Page | Clair | Sombre |
|---|---|---|
| Tableau | [board-light.png](board-light.png) | [board-dark.png](board-dark.png) |
| Page ticket | [ticket-light.png](ticket-light.png) | [ticket-dark.png](ticket-dark.png) |
| Conversations | [sessions-light.png](sessions-light.png) | [sessions-dark.png](sessions-dark.png) |
| Réglages | [settings-light.png](settings-light.png) | [settings-dark.png](settings-dark.png) |

Pixels mesurés sur les captures (fond de page / carte) :

| | Avant | Après | Brand Assets |
|---|---|---|---|
| Sombre | `#131111` / `#2f2b28` | `#191818` / `#1c1917` | `#191818` / `#1c1917` |
| Clair | `#f0eeec` / `#ffffff` | `#f8f8f8` / `#ffffff` | `#f8f8f8` / `#ffffff` |

## Candidats à remonter dans Brand Assets

Ce que Ponos construit à partir des tokens de la charte (`frontend/src/tokens.css`)
faute d'un nom pour le dire :

- les couleurs de statut d'un ticket : prêt et en attente `success`, en cours
  `primary`, bloqué `warning`, en revue `glory`, validé `info` ;
- une palette de séries pour les graphiques à plus de deux courbes
  (`--series-1..4` : `chart-1`, `info`, `success`, `glory`) ;
- une palette catégorielle de 9 teintes distinctes (les sous-types de ticket) ;
- un dégradé d'intensité (la priorité : `info` → `success` → `chart-3` →
  `warning` → `destructive`) ;
- une couleur d'événement pour le calendrier de react-resource-view, qui ajoute
  une opacité en suffixe hexadécimal (`color + "30"`) et refuse donc un `var()`.
