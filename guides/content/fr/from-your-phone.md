---
name: Depuis ton téléphone
title: Suivre et répondre aux tickets Claude Code depuis ton téléphone avec Ponos
description: Joins la console Ponos depuis ton téléphone par Tailscale ou un serveur, reçois ses notifications console fermée, et débloque un ticket ou valide une pull request d'un geste — ou d'un mot sur Telegram ou Slack.
order: 5
---
Les deux moments où un ticket a besoin de toi — une question posée, une pull request qui attend — arrivent rarement quand tu es à ton bureau. Ce guide met la console sur ton téléphone, sa cloche dans ta poche, et te laisse répondre d'un mot.

## 1. Choisis comment ton téléphone joint la console

La console écoute sur `127.0.0.1:8787`, sur sa machine seulement — exprès, puisqu'elle lance des sessions qui exécutent du code. Deux façons de la joindre d'ailleurs :

- **Ponos sur ta propre machine : Tailscale.** Un réseau privé entre tes propres appareils, gratuit pour un usage personnel ; aucun port ouvert sur Internet. Étapes 2 à 4.
- **Ponos sur un serveur derrière un domaine** (le modèle Dokploy) : ouvre son adresse sur ton téléphone et connecte-toi. Passe à l'étape 5.

## 2. Mets la machine et le téléphone sur un même tailnet

Sur la machine qui fait tourner Ponos, crée un compte Tailscale, puis sous Linux :

```sh
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
```

Sur ton téléphone, installe l'application Tailscale, connectée au même compte.

## 3. Sers la console sur ton tailnet

```sh
sudo tailscale serve --bg 8787
```

Tailscale fait le relais vers la console en HTTPS et affiche son adresse, `https://<machine>.<tailnet>.ts.net`. La première fois, il peut te demander d'activer HTTPS pour ton tailnet.

Jamais `tailscale funnel` sur la console : Funnel la met sur l'Internet public, avec derrière elle un runner qui exécute du code.

## 4. Donne ce nom à Ponos

Dans **Réglages › Adresse publique**, ou sous `[web]` dans la configuration (`ponos config`) :

```toml
[web]
url = "https://<machine>.<tailnet>.ts.net"
```

La console répond à ce nom, et à celui-là seulement.

## 5. Ouvre la console sur ton téléphone

Ouvre l'adresse et connecte-toi comme sur la machine : ton e-mail et ton mot de passe. La console est dessinée pour le téléphone — la page Tableau s'ouvre sur **À traiter**, les tickets bloqués et ceux en revue, une carte chacun avec son geste, et une barre en bas mène à *Tableau*, *Chat*, *Projets*, *Idées* et *Plus*.

{{shot product/phone-board | La console sur un téléphone : le tableau avec ses puces de statut En cours, Bloqué, En pause, et la barre du bas Tableau, Chat, Projets, Idées, Plus. | Le tableau sur un téléphone : une colonne à la fois, la barre en bas.}}

## 6. Active les notifications

Dans **Réglages › Communication › Notifications sur cet appareil**, active-les, puis **Envoyer un essai**. Le téléphone est alors prévenu quand la cloche sonne — une session arrêtée sur une question, une pull request prête à lire, des checks qui échouent, une session en échec —, même console fermée et téléphone en veille. Toucher la notification ouvre le ticket là où sa décision se prend.

Trois conditions, que la carte nomme quand l'une manque : la console en HTTPS (Tailscale lui en donne un), les notifications autorisées pour le site, et sur un iPhone la console ajoutée à l'écran d'accueil (*Partager › Sur l'écran d'accueil*) et ouverte de là.

## 7. Décide depuis le téléphone

**Débloquer** ouvre la discussion d'un ticket bloqué sur sa question, avec des réponses en un geste. **Décider**, sur un ticket en revue, montre ce qu'il a livré — la pull request, ses checks un par un, les fichiers touchés —, puis les choix : valider, renvoyer avec une consigne. De quoi fusionner une pull request verte sans ouvrir GitHub.

{{film phone | Sur un téléphone : le tableau défilé jusqu'à En revue, un ticket ouvert, sa décision prise. | Du tableau à la décision, sur un téléphone.}}

{{shot product/phone-ticket | Un ticket en revue sur un téléphone : En revue, le bouton Décider, la pull request 219 ouverte en attente de relecture, sa CI en cours, et Voir le diff. | Un ticket en revue, tel que le téléphone le montre.}}

## 8. Ou réponds d'un mot, sur Telegram ou Slack

Un bot Telegram ou Slack t'envoie la question, et ta réponse arrive sur le ticket en commentaire — le même commentaire qui réveille un ticket bloqué. *oui*, *ok*, *vas-y*, 👍 comptent pour un oui ; *non*, *stop*, *annule*, 👎 pour un non ; un numéro répond à un choix numéroté.

Pour Telegram : crée un bot avec @BotFather, tape son jeton dans les Réglages de la console, dis n'importe quoi au bot, puis lance `ponos notify --pair`, qui trouve ta conversation. `ponos notify` envoie un premier message. Un message qui commence par `/ticket` écrit même un ticket depuis ton téléphone, une fois que `allowed_users` nomme qui en a le droit.

Tout le détail est dans [Telegram et Slack](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) et, pour le tailnet, dans [Depuis ton téléphone, et depuis Claude](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale).
