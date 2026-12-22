---
name: Ponos depuis ton téléphone
title: Comment joindre Ponos depuis mon téléphone, loin de mon bureau ?
description: Avec Tailscale, un réseau privé entre tes propres appareils : sers la console sur ton tailnet, donne cette adresse à Ponos, et ouvre-la sur ton téléphone. Aucun port ouvert sur Internet.
order: 5
---
Avec Tailscale, un réseau privé entre tes propres appareils, gratuit pour un usage personnel — aucun port ouvert sur Internet.

1. **Tailscale sur la machine qui fait tourner Ponos.** Crée un compte, puis sous Linux : `curl -fsSL https://tailscale.com/install.sh | sh`, puis `sudo tailscale up`.
2. **Tailscale sur ton téléphone.** L'application, connectée au même compte.
3. **Sers la console sur ton tailnet.** Elle n'écoute que sur `127.0.0.1:8787` — exprès, puisqu'elle lance des sessions qui exécutent du code. `sudo tailscale serve --bg 8787` fait le relais en HTTPS et affiche son adresse, `https://<machine>.<tailnet>.ts.net`. La première fois, il peut te demander d'activer HTTPS pour ton tailnet.
4. **Donne ce nom à Ponos**, dans *Réglages › Adresse publique* ou comme `url` sous `[web]` dans la configuration. La console répond à ce nom, et à celui-là seulement — un `421` sinon.
5. **Ouvre l'adresse sur ton téléphone**, et connecte-toi comme sur la machine : ton e-mail et ton mot de passe, ou le jeton (`ponos service run --print-token`).

Jamais `tailscale funnel` : Funnel met la console sur l'Internet public, avec derrière elle un runner qui exécute du code.

{{shot product/phone-board | La console sur un téléphone : le tableau avec ses puces de statut et la barre du bas Tableau, Chat, Projets, Idées, Plus. | La console, sur le téléphone.}}

La suite — les notifications, répondre depuis Telegram ou Slack — est dans le guide [Depuis ton téléphone](/fr/guides/from-your-phone/) et dans [la documentation](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale).
