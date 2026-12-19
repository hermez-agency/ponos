---
name: Le modèle Dokploy
title: Que met en place le modèle Dokploy, et que puis-je ajouter ?
description: Ponos dans un conteneur derrière ton domaine, en HTTPS, avec quatre volumes nommés et un healthcheck. Seul un accès à Claude est requis ; GitHub, Telegram, Slack et OpenRouter s'ajoutent après.
order: 4
---
Le modèle fait tourner Ponos dans un conteneur derrière un domaine à lui, en HTTPS, en trois étapes : *Templates* › *Ponos* › *Create* (domaine, mot de passe et jeton sont générés), un accès à Claude dans l'onglet *Environment*, puis *Deploy* et connexion avec `PONOS_WEB_EMAIL` et `PONOS_WEB_PASSWORD`.

**Ce qu'il met en place.** L'image embarque tout ce dont un ticket a besoin — Claude Code, git, `gh`, Node —, figée sur la version avec laquelle le modèle a été publié, et tourne sous un utilisateur à elle, jamais root. Quatre volumes nommés gardent la configuration et le tableau, les clones, et les connexions de Claude Code et de `gh` ; un healthcheck interroge `/healthz` ; la mémoire est plafonnée à 4 Go.

**Ce que tu ajoutes**, dans l'onglet *Environment* :

- **requis** — `CLAUDE_CODE_OAUTH_TOKEN` (ton abonnement, tiré de `claude setup-token`) ou `ANTHROPIC_API_KEY` ;
- **facultatif** — `OPENROUTER_API_KEY` pour les autres modèles ; `GH_TOKEN` pour les pull requests, ou une GitHub App créée depuis la console ; `PONOS_TELEGRAM_TOKEN` et `PONOS_SLACK_TOKEN` pour ton téléphone ;
- **générées ou à définir** — `PONOS_WEB_EMAIL`, `PONOS_WEB_PASSWORD`, `PONOS_WEB_TOKEN` ; `PONOS_LANGUAGE`, `en` ou `fr` ; `TZ`, le fuseau dans lequel les heures d'une récurrence sont lues.

Un Dokploy sans Ponos dans son catalogue l'importe : un service *Compose*, *Advanced › Import*, et le Base64 que la documentation affiche. Chaque variable : [Installer avec Dokploy](https://the-ponos.app/docs/server/#install-with-dokploy).
