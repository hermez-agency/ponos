---
name: Ponos sous Windows
title: Ponos tourne-t-il sous Windows ?
description: Oui, par WSL, le Linux que portent Windows 10 et 11 — il n'y a pas de version Windows native. Installe WSL, ouvre Ubuntu, et lance dedans la même commande d'installation.
order: 3
---
Oui, par WSL, le Linux que portent Windows 10 et 11 : il n'y a pas de version Windows native de Ponos.

1. Dans PowerShell, en administrateur, lance `wsl --install`, puis redémarre Windows quand il le demande.
2. Ouvre *Ubuntu* depuis le menu Démarrer, et choisis un nom d'utilisateur et un mot de passe la première fois.
3. Dans ce terminal, lance la commande d'installation, la même que sous Linux :

```sh
curl -LsSf https://the-ponos.app/install | sh
```

WSL n'a pas de session utilisateur systemd : l'installeur démarre donc la console et `ponos daemon` en arrière-plan, et ils durent jusqu'au redémarrage de WSL. Après un redémarrage, `ponos service run` et `ponos daemon`, dans Ubuntu, les relancent.

La console écoute sur `http://127.0.0.1:8787` dans WSL. Ouvre cette adresse, telle que l'installeur l'affiche, dans ton navigateur Windows : WSL 2 le laisse joindre la console.

Les étapes sont dans [Sous Windows, par WSL](https://the-ponos.app/docs/installation/#on-windows-through-wsl). Les autres systèmes : [quels systèmes d'exploitation](/fr/help/operating-systems/).
