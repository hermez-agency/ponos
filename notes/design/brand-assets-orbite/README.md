# PON-790 — le thème « Orbite » de Brand Assets

Brand Assets est passé au thème « Orbite » (hermez-agency/brand-assets#38, `f7f60b4`) :
neutres froids bleutés, orange `#c2410c` en clair, rayon de base `0.375rem`, titres en
Space Grotesk. `frontend/src/theme.css` est réécrit par le registry, `docs/tokens.css` par
le build ; la page de connexion (`_STYLE` de `web/server.py`), la page hors ligne et la
couleur de barre du navigateur reprennent les mêmes valeurs.

Après, à 1440×900, sur la console de démo (`scripts/demo.py`), la page de connexion et la
page d'accueil du site (`docs/index.html`), 18/12/2026.

| Page | Clair | Sombre |
|---|---|---|
| Tableau | [clair](board-light.png) | [sombre](board-dark.png) |
| Connexion | [clair](login-light.png) | [sombre](login-dark.png) |
| Site | [clair](site-light.png) | [sombre](site-dark.png) |

## Contrastes, calculés sur les tokens

| | Clair | Sombre |
|---|---|---|
| Texte / fond | 17,65 | 17,06 |
| Texte atténué / fond | 7,09 | 6,62 |
| Texte atténué / carte | 7,60 | 6,22 |
| Texte du bouton / bouton principal | 5,18 | 7,59 |
| Carte / fond | — | 1,06 (1,13 avec le thème d'avant) |

En sombre, la carte se détache moins du fond qu'avant (`#0b1020` sur `#05070d`) : c'est
le choix de Brand Assets, que la bordure (`#c8d7ff1f`) porte. Ponos ne le corrige pas, il
le reprend.
