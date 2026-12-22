# Le film de l'accueil, refilmé (PON-832)

Un seul ticket, fictif, de Prêt à En cours puis En revue, jusqu'à sa décision ;
`node scripts/film-console.mjs` le refait. Un film par langue de la console
(français pour `/fr/`, anglais pour les autres accueils), en clair et en sombre.

## Poids

| | avant (anglais seul) | après, par langue |
|---|---|---|
| vidéo (celle que la page charge) | 441 à 456 Ko | 174 à 177 Ko |
| image d'attente | 36 à 37 Ko | 20 à 23 Ko |
| GIF du README | 1,4 à 2,2 Mo | 1,2 à 1,5 Mo |

Une visite ne charge toujours qu'une vidéo et une image d'attente.

## L'image d'attente

Ce que voit un visiteur qui a demandé moins d'animations.

![Accueil français, clair, ordinateur](accueil-fr-light-ordinateur.webp)

![Accueil anglais, sombre, ordinateur](accueil-en-dark-ordinateur.webp)

| mobile, français, clair | mobile, anglais, sombre |
|---|---|
| ![Accueil français sur mobile](accueil-fr-light-mobile.webp) | ![Accueil anglais sur mobile](accueil-en-dark-mobile.webp) |
