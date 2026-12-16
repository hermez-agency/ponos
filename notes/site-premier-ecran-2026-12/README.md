# Le premier écran du site, décembre 2026 — avant / après

Le ticket PON-761 (audit comparatif du 16/12/2026 avec timon-ai.com) : le hero
de `docs/index.html` et `docs/fr/index.html` montre la console filmée à la
place de la carte du robot, un sous-titre qui dit le bénéfice, le bouton
d'installation en principal (sur téléphone, s'envoyer le lien), et une ligne
de preuve. Captures du premier écran seulement, prises dans Chrome headless
(Playwright), en clair et en sombre : bureau 1440 × 900, téléphone 375 × 812
(rendu ×2).

| Premier écran          | avant                         | après                                   |
|------------------------|-------------------------------|-----------------------------------------|
| bureau 1440 × 900      | titre, texte, robot ; console au 2ᵉ écran | titre, bénéfice, console, bouton, preuve |
| téléphone 375 × 812    | titre, texte, bouton ; robot et console sous la ligne | tout, le film finissant à ~750 px |

Poids de la page d'accueil au chargement, hors vidéo (`/`, compté par les
réponses du navigateur, Umami et la police compris) :

| Thème  | avant   | après   |
|--------|--------:|--------:|
| clair  | 214 Ko  | 217 Ko  |
| sombre | 256 Ko  | 217 Ko  |

Le sombre chargeait l'affiche claire du film (`poster=` dans le balisage) puis
la sombre ; l'affiche est désormais le fond du cadre, une par thème, que le
script donne au film. Le film lui-même (~400 Ko) part une fois la page
chargée, et pas du tout sous « mouvement réduit » tant qu'on ne le lance pas.

- `before-{en,fr}-{desktop,phone}-{light,dark}.jpg`
- `after-{en,fr}-{desktop,phone}-{light,dark}.jpg`
