---
name: Tailscale
title: Joindre la console Ponos de partout avec Tailscale — sur ton tailnet, jamais sur Internet
description: La console lance des sessions Claude Code qui ont tous les droits sur la machine : elle ne devient jamais publique. Tailscale l'amène sur ton téléphone en HTTPS, dans ton tailnet ; seul le connecteur MCP sort.
order: 17
group: anywhere
card: Joins la console sans la rendre publique.
logo: tailscale
---
La console de Ponos écoute sur `127.0.0.1`, et pour une bonne raison : elle lance des sessions Claude Code en `bypassPermissions`, donc qui atteint ce port peut lancer des commandes sur la machine. L'ouvrir est une décision. Tailscale est la façon de la joindre depuis ton téléphone ou un autre ordinateur **sans jamais la mettre sur Internet**.

## La console, dans ton tailnet

`tailscale serve --bg 8787` relaie `https://<machine>.<tailnet>.ts.net` vers la console en boucle locale, pour tes appareils seulement, avec le certificat de Tailscale. Mets cette adresse dans `web.url` : la console répond à ce nom, et refuse toujours les autres. Jamais `tailscale funnel` sur la console elle-même — celui-là, c'est tout Internet.

Ponos fait tout ça en une commande. `ponos tailscale enable` publie **deux portes**, séparées :

| Porte | Adresse | Qui l'atteint |
|---|---|---|
| Console | `https://<machine>.<tailnet>.ts.net:8443` | tes appareils sur le tailnet |
| Connecteur | `https://<machine>.<tailnet>.ts.net/mcp` | Internet — `/mcp`, `/oauth`, `/.well-known` et `/api/hooks`, aucun autre chemin |

Les connecteurs de Claude sont appelés depuis les serveurs d'Anthropic, qui ne sont pas sur ton tailnet : le point MCP passe donc seul par Funnel, derrière sa connexion OAuth. Deuxième verrou : la console répond 404 à tout autre chemin quand la requête vient de Funnel.

{{shot product/phone-board | La console sur un téléphone : le Tableau, les pastilles de statut En cours, Bloqué, En pause, et la barre du bas Tableau / Chat / Projets / Idées / Plus. | La console, sur un téléphone du tailnet.}}

## L'installer

1. **Sur la machine** : installe Tailscale et `sudo tailscale up`. Dans la console d'admin, active *MagicDNS* et *HTTPS certificates*, et autorise Funnel pour cette machine.
2. **Sur le téléphone** : installe l'app Tailscale, connecte-toi avec le même compte, ouvre l'adresse de la console et connecte-toi avec son e-mail et son mot de passe.
3. **Mets `web.url`** à `https://<machine>.<tailnet>.ts.net`, puis `systemctl --user restart ponos-web`.
4. **Publie** : `ponos tailscale enable`. `ponos tailscale` affiche les deux adresses et dit si elles répondent.

Une unité `ponos-tailscale` regarde toutes les 30 secondes : pendant que le portable dort ou change de réseau, elle attend, puis remet la configuration de `serve` si elle a dérivé. Rien ne l'allume à part toi, et `ponos tailscale disable` ferme les deux portes.

{{shot product/phone-ticket | Un ticket en revue sur un téléphone : En revue, Décider, la PR #219 ouverte en attente de relecture, la CI en cours, Voir le diff. | Décider d'une pull request de partout où le tailnet arrive.}}

{{film phone | Sur un téléphone : le Tableau défilé jusqu'à En revue, un ticket ouvert, sa décision prise. | Du Tableau à la décision, sur un téléphone.}}

## Ce que le HTTPS ouvre

L'adresse en HTTPS est aussi ce qui permet à la console d'envoyer sa cloche sur ton téléphone : **Réglages › Communication › Notifications sur cet appareil** demande une console en HTTPS, et `ponos tailscale` la lui donne.

{{shot product/settings-communication | Réglages › Communication dans la console Ponos : Telegram, Slack et les notifications push du navigateur. | Les push demandent du HTTPS : l'adresse du tailnet le fournit.}}

{{shot product/phone-schedules | Les récurrences sur un téléphone : chacune avec sa cadence, sa prochaine exécution et son interrupteur. | Les récurrences, vérifiées depuis le téléphone.}}

## Sur un serveur

Le `compose.yaml` du dépôt fait tourner Tailscale à côté de Ponos : la console est publiée sur le tailnet et nulle part ailleurs — ni port, ni domaine — et les navigateurs que pilotent les sessions sortent par un exit node chez toi, pendant que tout le reste passe par la connexion du serveur. Un tag et deux règles dans la politique d'accès empêchent le serveur d'atteindre le reste de ton tailnet. Ce chemin est sur [la page Dokploy et serveurs](/fr/product/dokploy/).

Les commandes et les clés sont dans [From your phone, and from Claude: `ponos tailscale`](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale) ; pourquoi la console reste privée, dans [What is behind that port](https://the-ponos.app/docs/console/#what-is-behind-that-port) (en anglais).
