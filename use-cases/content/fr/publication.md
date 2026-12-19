---
name: Publication
title: Publier sur LinkedIn avec Claude Code, seulement après ton oui
description: Un post LinkedIn, l'annonce d'une version, un message à envoyer : Claude Code le prépare et te le montre dans le ticket, ne publie rien, et le poste mot pour mot seulement quand tu passes le ticket en Validé.
order: 4
ticket: Annoncer la version 2.4 sur LinkedIn
type: Publication
project: Acme — sans dépôt
mission: Un post sur la page entreprise Acme pour la version 2.4 : mode sombre, export CSV, recherche plus rapide. Court, sans avalanche de hashtags, le lien du changelog à la fin.
capture: La fenêtre du ticket dans la console Ponos, en revue : son résultat est le post LinkedIn tel qu'il partira, trois flèches pour le mode sombre, l'export CSV et la recherche, et le lien du changelog ; le panneau dit que la décision est attendue.
caption: Le ticket *En revue* : le post tel qu'il sera publié, et rien de publié encore.
---
Un post, une fois sorti, est sorti. C'est pour ça qu'une publication prend **deux étapes** dans Ponos : une session la prépare, une seconde la publie — et entre les deux, ton oui.

## Le ticket, tel que tu l'écris

{{ticket}}

Où il va, au nom de qui, ce qu'il dit. Plus le ticket en dit sur le compte et le moment, moins il y a à demander.

## Ce que Ponos rapporte

{{capture}}

La première session prépare tout — le texte, les visuels, la cible, le moment — et **ne publie rien** : pas de post, pas d'envoi, pas de brouillon laissé sur le service. Le ticket revient *En revue* avec le post dans son résultat, exactement tel qu'il partira.

## Ce que tu valides

{{shot product/board-review | Le tableau Ponos avec des tickets en attente dans En revue, chacun avec Décider et Débloquer sur sa carte | Rien ne part tant que le ticket attend en *En revue* : la carte dit ce qu'elle attend de toi.}}

Tu lis le post. Change un mot sur place, ou demande un autre angle en commentaire. Quand il est juste, passe le ticket en *Validé* : une seconde session le publie **mot pour mot**, tel que la page le tient, et le ticket passe en *Terminé* avec l'endroit où il est parti.

Depuis ton téléphone, le même geste : Telegram ou Slack te disent que le post est prêt, et ta réponse arrive sur le ticket — [être prévenu, et répondre d'un mot](https://the-ponos.app/docs/channels/#being-told-and-answering-with-one-word) (en anglais).

## Les garde-fous

- **Rien ne sort avant ton oui** : la première session a pour consigne de ne rien publier, et la seconde ne publie que ce que le ticket contient — [Validé, et ce qui s'ensuit](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off).
- **Dans le doute, la route la plus prudente** : un ticket qui pourrait être un texte ou une publication fait l'objet d'une question, jamais lancé comme un texte qui partirait ensuite.
- **Écrit une fois parti** : le ticket passe en *Terminé* avec l'endroit où le post est parti, et le journal garde les deux sessions.
- **Tes clés restent à toi** : les jetons viennent du coffre, jamais du ticket — [ce qui protège ton code](https://the-ponos.app/docs/safety/#what-protects-your-code).

## FAQ

### Sur quels réseaux peut-il publier ?
Tout ce que ta machine atteint : LinkedIn, X ou un outil de newsletter dans le navigateur, un service avec une API ou un serveur MCP. Le ticket dit où.

### Puis-je programmer le post ?
Valide-le quand tu veux qu'il parte, ou dis le moment dans la mission. Un post qui revient chaque semaine est un ticket récurrent.
