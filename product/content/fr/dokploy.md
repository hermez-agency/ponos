---
name: Dokploy et serveurs
title: Déployer Ponos sur un serveur avec Docker Compose ou Dokploy — des tickets Claude Code qui ne dorment jamais
description: Fais tourner Ponos sur un serveur : un template Dokploy derrière ton domaine, ou compose.yaml avec son propre Docker et un Tailscale à côté, joignable par ton tailnet seul. Même runner, même console.
order: 18
group: anywhere
card: Ponos sur un serveur qui ne dort jamais.
logo: dokploy
---
Ponos donne le meilleur de lui-même là où il ne dort jamais. L'image Docker est une autre façon de l'installer, pas un autre programme : le même runner et la même console, avec git, `gh`, Node, Claude Code, et un Chromium piloté par Playwright MCP sur un bureau à lui. Deux chemins mènent à un serveur.

## Le chemin court : le template Dokploy

Ponos est dans le catalogue de templates de Dokploy. Trois étapes :

1. **Crée-le** : dans un projet Dokploy, *Templates* › cherche *Ponos* › *Create*. Dokploy tire un domaine, un mot de passe et un jeton, et les écrit dans l'onglet *Environment* du service.
2. **Donne-lui un accès à Claude** — la seule chose obligatoire : `CLAUDE_CODE_OAUTH_TOKEN`, le jeton que `claude setup-token` affiche sur n'importe quelle machine avec un navigateur, ou une clé Anthropic dans `ANTHROPIC_API_KEY`.
3. **Déploie et ouvre le domaine**, HTTPS activé, et connecte-toi avec `PONOS_WEB_EMAIL` et `PONOS_WEB_PASSWORD`.

Le *Récapitulatif* de la console dit ensuite ce qui manque encore, et l'étape qui le règle. Le reste — `GH_TOKEN` ou la GitHub App, Telegram, Slack, OpenRouter, `TZ` pour l'heure des récurrences — peut venir plus tard, de la même façon.

{{shot product/dashboard | Le haut de la page Tableau : sessions, places 0/2, Pause, tickets traités, dollars dépensés, et les statistiques avec le graphique d'activité. | La même console, servie par le conteneur.}}

Le template fixe l'image sur une version publiée, garde la configuration, le *Tableau* et les connexions sur des volumes pour qu'un redéploiement ne perde rien, tourne sous l'utilisateur `ponos` (Claude Code refuse `bypassPermissions` à root), pose un healthcheck sur `/healthz` et un plafond mémoire de 4 Go.

Le template figure dans [le catalogue de Dokploy](https://templates.dokploy.com/?q=ponos). Un Dokploy sans Ponos dans son catalogue l'importe : un service *Compose*, *Advanced › Import*, et le Base64 que la documentation affiche. Avec Docker seul, sur ta machine et sans tailnet, `compose.local.yaml` fait tourner Ponos sur un port à toi.

## Le chemin privé : compose.yaml et le tailnet

Le `compose.yaml` du dépôt ne publie **ni port ni domaine**. Il lance trois services :

| Service | Ce que c'est |
|---|---|
| `ponos` | le runner, sa console, Claude Code, Chromium, le bureau XFCE |
| `docker` | `docker:29-dind`, un Docker à lui pour les projets dont les tests démarrent une base — jamais le socket de l'hôte |
| `tailscale` | la seule entrée, et la seule sortie des navigateurs |

`tailscale serve` relaie `https://<TS_HOSTNAME>.<tailnet>.ts.net` vers la console, avec le certificat de Tailscale. Seuls les navigateurs sortent par un exit node chez toi : les sites qu'ils visitent voient ton adresse de la maison, pendant que Claude, npm et git passent par la connexion du serveur. Dans Dokploy, c'est un service *Compose* sur `./compose.yaml`, sans domaine ; ailleurs, `docker compose up -d --build`.

{{shot product/board | La page Tableau : les colonnes Prêt, En cours et Bloqué, des cartes avec Lancer maintenant, une carte en cours qui dit « Ponos is working… Editing src/… ». | Le Tableau, où que tourne le runner.}}

## Ce qui change loin de ton portable

Claude Code y a besoin de ses propres identifiants ; `gh` de `GH_TOKEN` ou de la GitHub App ; les notifications de bureau n'ont pas d'écran, donc Telegram, Slack ou les push de la cloche deviennent ta seule façon d'apprendre quoi que ce soit. **Un seul runner, pas deux**, sur un même *Tableau*. Et souviens-toi que qui peut écrire un ticket peut lancer des commandes sur cette machine : garde la console derrière sa connexion, ou sur le tailnet.

{{shot product/settings-execution | Réglages › Exécution dans la console Ponos : comment les tickets tournent — places, worktrees. | Combien de tickets tournent à la fois est un réglage, sur un serveur comme sur un portable.}}

Mettre à jour, c'est une nouvelle image (*Deploy* à nouveau, ou `docker compose pull && docker compose up -d`) : dans un conteneur, le runner ne se met jamais à jour seul. Sauvegarde le volume `ponos-data` — le *Tableau*, la configuration, le coffre — avec les *Volume Backups* de Dokploy. Une installation qui tourne déjà sur un portable déménage en entier avec `ponos migrate`.

{{shot product/phone-board | La console sur un téléphone : le Tableau, les pastilles de statut En cours, Bloqué, En pause, et la barre du bas Tableau / Chat / Projets / Idées / Plus. | La console du serveur, depuis un téléphone sur le tailnet.}}

{{film terminal-install | Un terminal qui lance l'installation en une ligne, sa sortie, puis ponos --version. | Pas Docker : l'installation en une ligne sur une machine. L'image porte le même runner.}}

Tout le parcours est dans [Install with Dokploy](https://the-ponos.app/docs/server/#install-with-dokploy) et [Docker](https://the-ponos.app/docs/server/#docker) (en anglais) ; le côté tailnet est sur [la page Tailscale](/fr/product/tailscale/).
