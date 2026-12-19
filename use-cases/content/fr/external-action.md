---
name: Action externe
title: Automatiser des changements DNS avec Claude Code, avec le journal avant / après
description: Ajouter des enregistrements DNS, changer un réglage d'un service, mettre à jour un déploiement : Claude Code le fait dans le navigateur ou la console du service, consigne chaque changement avec sa valeur avant et après et la façon dont il l'a vérifié, et s'arrête au premier doute.
order: 3
ticket: Ajouter les enregistrements DNS de mail.acme.example
type: Action externe
project: Infrastructure — sans dépôt
mission: Notre fournisseur de mail demande trois enregistrements sur acme.example : le MX, le SPF et la clé DKIM donnée dans son tableau de bord. Dans la zone DNS du registrar, rien d'autre ne change. Vérifie qu'ils répondent.
capture: La fenêtre du ticket dans la console Ponos, terminé : son résultat est un tableau de trois enregistrements DNS — MX, SPF et DKIM — avec leur valeur avant, après, et la vérification dig qui confirme chacun.
caption: Le ticket *Terminé* : une ligne par enregistrement, avant et après, et la vérification qui le prouve.
---
Une partie du travail se fait hors de tout dépôt : une zone DNS chez le registrar, un réglage dans un tableau de bord, un redéploiement. C'est fastidieux, et c'est le genre de changement qu'on veut voir écrit quelque part. Une action externe le fait, et l'écrit.

## Le ticket, tel que tu l'écris

{{ticket}}

Dis quoi changer, où, et ce qui ne doit pas bouger. Les valeurs que le ticket ne donne pas — une clé que seul le tableau de bord du fournisseur affiche —, la session va les lire ; une valeur qu'il lui faudrait deviner, elle la demande.

## Ce que Ponos rapporte

{{capture}}

Une action externe tourne avec **le navigateur autorisé** — celui de Ponos, connecté aux services que tu as reliés, ou Claude in Chrome — et aucun dépôt à modifier. Son résultat est le **journal de chaque action** : où, ce qui a changé, la valeur avant et après, ce qui a été vérifié. Ce qui reste à faire par une personne est dit aussi, même quand c'est rien.

## Ce que tu valides

{{shot product/ticket-journal | L'onglet Journal d'un ticket dans la console Ponos, chaque étape de la session datée | Chaque étape de la session s'écrit dans le journal du ticket, datée, à relire avant de valider.}}

Le changement est fait quand le ticket revient : ce que tu relis, c'est le journal. Compare-le à ce que tu as demandé ; la colonne *avant* est ce que tu remettrais si quelque chose n'allait pas. Un ticket qui touche le monde extérieur ne tourne jamais sur une supposition — voir plus bas.

Quand tu préfères lire le changement avant qu'il soit fait, coupe-le en deux : un ticket de rédaction qui prépare les enregistrements exacts, puis l'action externe une fois que tu les as lus.

## Les garde-fous

- **Il s'arrête au premier doute** : un mauvais compte, une valeur que le ticket ne donne pas, un enregistrement qui existe déjà autrement — le ticket passe en *Bloqué* avec la question plutôt que d'agir — [le type d'un ticket](https://the-ponos.app/docs/board/#the-type-of-a-ticket) (en anglais).
- **Jamais de clé dans le ticket** : le coffre ne donne à chaque projet que ses propres jetons, masqués partout où ils s'affichent — [le coffre](https://the-ponos.app/docs/configuration/#keys-a-ticket-may-use-the-vault).
- **Son navigateur, ses connexions** : un profil par service, une session à la fois dessus — [le navigateur de Ponos](https://the-ponos.app/docs/configuration/#ponoss-browser-external-tickets-that-sign-in-on-their-own).
- **Un type douteux se demande** : un ticket qui pourrait être un texte ou une action n'est jamais lancé comme le plus risqué des deux sans toi.

## FAQ

### Avec quels registrars et quels services ?
Tous ceux qu'un navigateur atteint, ou qui ont une API ou un serveur MCP sur ta machine. La session utilise ce qui est là ; le ticket peut dire lequel.

### Peut-il annuler un changement ?
Le journal garde la valeur d'avant chaque changement : un second ticket — *remets ce que PON-142 a changé* — a tout ce qu'il lui faut.
