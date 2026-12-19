---
name: Mettre à jour Ponos
title: Comment mettre à jour Ponos ?
description: Il se met à jour tout seul : le démon cherche une nouvelle version une fois par heure et l'installe sans couper une session. Le bouton Mettre à jour de la console et ponos update le font tout de suite.
order: 12
---
Tu n'as rien à faire : le démon demande une fois par heure s'il existe une version plus récente et, si oui, l'installe à côté de celle en service, puis redémarre dessus. Les sessions en cours finissent sur le code avec lequel elles ont commencé, et le nouveau démon les reprend.

Pour mettre à jour tout de suite :

- **depuis la console** — le jour où une vérification trouve une version plus récente, un bouton orange *Mettre à jour* apparaît à côté du numéro de version, en haut à droite. Il liste ce qui a changé, demande, et *Mettre à jour maintenant* montre chaque étape jusqu'à ce que la page se recharge sur la nouvelle version ;
- **depuis un terminal :**

```sh
ponos update --check   # ce qui est disponible, sans rien changer
ponos update           # l'appliquer maintenant
```

Relancer la commande d'installation met aussi à jour, et garde ta configuration.

Ce qu'il suit, c'est la dernière version publiée — le plus haut tag `vX.Y.Z` —, pas chaque commit ; `runner.update_channel = "main"` suit `main` à la place. `runner.auto_update = false` éteint la moitié automatique. Une mise à jour ratée laisse l'ancienne version en place, et chaque version a son propre environnement : rien ne tourne sur la moitié de deux.

Dans un conteneur, le runner ne se met jamais à jour lui-même : tire la nouvelle image (`docker compose pull && docker compose up -d`), ou change le tag figé sur Dokploy.

Le détail : [Installation](https://the-ponos.app/docs/installation/#installation).
