---
name: Sur ton téléphone
title: Ponos sur ton téléphone — décider de tes tickets Claude Code, répondre aux questions, être prévenu
description: La console Ponos tient sur un téléphone : les tickets qui t'attendent d'abord, une pull request décidée en deux gestes, des notifications push console fermée, Telegram ou Slack, et Tailscale pour tout joindre.
order: 16
group: anywhere
card: Décide d'un ticket depuis ta poche.
---
Les deux moments qui ont besoin de toi — une session a posé une question, une pull request attend — arrivent rarement pendant que tu es assis devant la machine où tourne Ponos. La console est donc faite pour servir depuis un téléphone, et il y a trois façons d'être prévenu.

## La console, faite pour un petit écran

Sur un téléphone, le menu passe en bas de l'écran : le *Tableau*, *Chat*, les projets, les idées, et **Plus** pour le reste. La barre tient sur un écran de 360 px et ne défile jamais de côté.

{{shot product/phone-board | La console sur un téléphone : le Tableau, les pastilles de statut En cours, Bloqué, En pause, et la barre du bas Tableau / Chat / Projets / Idées / Plus. | Le Tableau sur un téléphone, le menu sous le pouce.}}

La page du *Tableau* s'ouvre sur **À traiter** : les tickets bloqués et ceux en revue, une carte chacun — les bloqués d'abord, puis les pull requests à décider, celui qui attend depuis le plus longtemps en tête. Chaque carte dit pourquoi le ticket attend et porte son geste. **Débloquer** ouvre la discussion sur la question et ses réponses rapides ; **Décider** ouvre les choix numérotés de la pull request. Un geste là, un geste sur la réponse.

{{shot product/phone-ticket | Un ticket en revue sur un téléphone : En revue, Décider, la PR #219 ouverte en attente de relecture, la CI en cours, Voir le diff. | La pull request, sa CI et les fichiers touchés — de quoi décider sans ouvrir GitHub.}}

L'onglet Décider montre la pull request, ses checks job par job, les fichiers qu'elle touche avec leurs lignes ajoutées et retirées, et les points que la session n'a pas pu vérifier : de quoi fusionner une pull request verte depuis un téléphone.

{{film phone | Sur un téléphone : le Tableau défilé jusqu'à En revue, un ticket ouvert, sa décision prise. | Du Tableau à la décision, d'un seul pouce.}}

Les *récurrences*, les projets et les idées suivent la même mise en page, un panneau à la fois.

{{shot product/phone-schedules | Les récurrences sur un téléphone : chacune avec sa cadence, sa prochaine exécution et son interrupteur. | Les récurrences, vérifiées et basculées depuis le téléphone.}}

## Être prévenu, console fermée

**Les notifications push.** *Réglages › Communication › Notifications sur cet appareil* envoie la cloche sur ton téléphone, console fermée et téléphone en veille — du Web Push, sans service tiers où s'inscrire : la console signe ce qu'elle envoie avec sa propre clé et le chiffre pour ton navigateur. Une push part quand la cloche sonne à nouveau — une question, une pull request à lire, des checks en échec, une session échouée — et la toucher ouvre le ticket sur l'onglet où se prend sa décision. *Envoyer un essai* vérifie qu'elle arrive. Il faut la console en HTTPS, les notifications autorisées, et sur un iPhone la console ajoutée à l'écran d'accueil (*Partager → Sur l'écran d'accueil*) et ouverte de là.

{{shot product/bell | La cloche des notifications ouverte sur le Tableau : une session qui attend une réponse, une étude de cas à lire, les checks d'une pull request en échec, des tickets terminés. | La cloche — ce qu'une push amène sur ton écran verrouillé.}}

**Telegram ou Slack**, quand tu veux répondre là où tu es prévenu : ta réponse devient un commentaire sur le ticket et le réveille — voir [Telegram](/fr/product/telegram/). Et avec le connecteur MCP de Ponos, l'app Claude de ton téléphone peut aussi demander ce qui t'attend et répondre à un ticket bloqué.

## Le joindre de partout

La console écoute sur la boucle locale de la machine et ne doit pas aller sur Internet : qui l'atteint peut y lancer des commandes. **Tailscale** l'amène sur ton téléphone en HTTPS, dans ton tailnet — la même adresse dont les push ont besoin. `ponos tailscale enable` s'en charge ; [la page Tailscale](/fr/product/tailscale/) en fait le tour.

Plus de détails dans [The web console](https://the-ponos.app/docs/console/#the-web-console) et [From your phone, and from Claude](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale) (en anglais).
