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

## Reprise du 22/12/2026 (PON-824)

Brand Assets `accac9b` (hermez-agency/brand-assets#43 à #46), pris sur le registry publié :
`--destructive` `#b81f2f` et `--warning` `#a34a08` en clair, entrée active du menu à 8 %,
variantes `data-horizontal:` et `data-vertical:`, un seul rayon pour les contrôles, survols
`destructive` et `warning` à 15 %. Les captures ci-dessus datent d'avant.

Écarts gardés, parce que ce ne sont pas des contrôles ou que Ponos les a enrichis : badges,
compteurs, pastilles de filtre et leur ×, petits boutons ronds posés sur une vignette,
interrupteur, avatars, barres et points ; bulles de la discussion, barre de message,
cartes, fenêtres et listes déroulantes (des conteneurs). Les onglets gardent
`data-[orientation=…]` et une hauteur `h-9` qu'une page peut surcharger ; la case à cocher
n'a pas le `group-has-disabled/field` que `stylesheet.test.ts` refuse.

## Reprise du 23/12/2026 (PON-850)

Brand Assets `ea63868` (hermez-agency/brand-assets#47), après `accac9b` : en sombre, le
bouton et le badge principaux sont teintés (voile à 45 %, 55 % au survol, liseré plein,
texte clair) et le bouton destructif prend un liseré à 40 % ; le clair ne change pas. Les
pleins écrits à la main qui jouent le même rôle (option choisie, compteur d'un filtre,
étape en cours, page de connexion) suivent, par `lib/primary-tint.ts`. Les boutons teintés
d'une carte du tableau restent comme ils étaient. Le bouton principal que dessinent
`react-resource-view` et `react-data-form` reste plein jusqu'à leur prochaine version.

Ce que dessinent `react-resource-view` et `react-data-form` (leurs onglets, le choix de
vue, certains filtres) garde la forme de ces paquets, pilules comprises : cela se corrige
chez eux, pas en repeignant leurs classes d'ici. Leur
`group-data-horizontal/tabs:h-9`, mort tant que les variantes manquaient, est exclu du
build (`index.css`) : il tassait la rangée des Réglages sur téléphone.
