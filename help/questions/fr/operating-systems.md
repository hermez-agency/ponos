---
name: Systèmes d'exploitation
title: Sur quels systèmes d'exploitation Ponos tourne-t-il ?
description: Linux et macOS, et Windows par WSL. Il lui faut python3 3.11 ou plus récent, git et Claude Code ; une image Docker le fait aussi tourner partout où tourne Docker, portable ou serveur.
order: 14
---
Linux et macOS, et Windows par WSL. Ponos s'installe en une commande, et il lui faut `python3` 3.11 ou plus récent, `git` et Claude Code — que l'installeur propose d'installer. `gh` est facultatif.

Ce que l'installeur met en place dépend du système :

- **Linux avec une session utilisateur systemd** — le démon et la console en services utilisateur, toujours lancés, de retour avec la machine ;
- **macOS** — deux agents launchd, le démon maintenu en vie et la console ;
- **ni l'un ni l'autre** — WSL, un conteneur, une session SSH sans bus utilisateur : la console et le démon démarrent en arrière-plan et durent jusqu'au redémarrage de la machine ; `ponos service run` et `ponos daemon` les relancent.

Sous Windows, il n'y a pas de version native : installe WSL, ouvre Ubuntu, et lance la même commande dedans — voir [Ponos sous Windows](/fr/help/windows/).

Ponos existe aussi en image Docker, avec Claude Code, git, `gh`, Node et un navigateur dedans : `docker compose -f compose.local.yaml up -d` sur ta propre machine, ou le modèle Dokploy sur un serveur.

Le détail : [Installation](https://the-ponos.app/docs/installation/#installation).
