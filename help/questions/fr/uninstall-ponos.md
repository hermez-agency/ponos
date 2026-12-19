---
name: Désinstaller Ponos
title: Comment désinstaller Ponos ?
description: Une commande reprend tout ce que l'installeur a posé, sous Linux et macOS. Ta configuration et ton historique restent sauf si tu ajoutes TR_PURGE=1 ; les branches poussées ne sont jamais touchées.
order: 13
---
Une commande reprend tout ce que l'installeur a posé, sous Linux comme sur un Mac :

```sh
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/uninstall.sh | sh
```

Elle retire, dans l'ordre : les portes Tailscale, les unités systemd (ou les agents launchd sous macOS), la console et le démon démarrés en arrière-plan là où il n'y avait ni l'un ni l'autre, le gestionnaire `ponos://`, les icônes, le lanceur et les versions installées.

Ta configuration, tes journaux et ton historique — `ponos.db` compris — sont **gardés**, pour qu'une installation plus tard les retrouve. Pour les effacer aussi :

```sh
curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/uninstall.sh | TR_PURGE=1 sh
```

Les branches déjà poussées sur GitHub ne sont jamais touchées, quel que soit ton choix. Pour garder une copie avant de partir, `ponos export` écrit le tableau dans une archive, sans aucun secret.

Le détail : [Désinstaller](https://the-ponos.app/docs/installation/#uninstall).
