# Navigateurs : la skill et le Contexte, une fois Ponos en conteneur

Ticket PON-741 (Ponos en conteneur 3/7). Les sessions de Ponos en conteneur
n'ont plus Claude in Chrome : elles reçoivent un serveur MCP par profil,
`browser-cardona` et `browser-hermez` (voir guide/configuration.md, « Browser
profiles »). La skill `navigateurs-chrome` et la section « Navigateurs » du
Contexte parlent encore de deviceId et de `list_connected_browsers`.

**Pourquoi elles ne sont pas encore changées dans `ponos.db`.** Ponos tourne
toujours sur l'ordinateur de Salvador, avec Claude in Chrome : réécrire
maintenant la skill vivante (Contexte › Skills) et le Contexte enverrait les
sessions d'aujourd'hui chercher des serveurs `browser-*` qu'elles n'ont pas. Les
deux textes ci-dessous remplacent les actuels **le jour de la migration**
(ticket 7/7), en même temps que les profils sont déclarés dans `config.toml` :

```toml
[browsers.cardona]
folder = "/data/profiles/cardona"
identity = "Salvador Cardona : gestion des projets (Dokploy, Umami, Indy, Gmail perso), X @salvadevme et @hermez_agency, LinkedIn de Salvador et page LinkedIn Hermez (publier en tant que la page)"

[browsers.hermez]
folder = "/data/profiles/hermez"
identity = "Rémy Martinez, CEO de Hermez agency, sur LinkedIn : ses posts, commentaires et invitations"
```

## La skill `navigateurs-chrome` (SKILL.md)

Le nom reste `navigateurs-chrome` : les prompts et le Contexte y renvoient
déjà. Portée : toutes les sessions, comme aujourd'hui.

```markdown
---
name: navigateurs-chrome
description: "À lire avant toute action dans un navigateur (publier, se connecter, remplir un formulaire, lire un compte) : quel profil utiliser entre Cardona (perso, gestion des projets) et Hermez (Rémy Martinez sur LinkedIn), leur serveur MCP (browser-cardona, browser-hermez), comment vérifier le compte connecté, que faire devant un CAPTCHA, et qui publie où (X @hermez_agency, page LinkedIn Hermez, LinkedIn de Rémy Martinez)."
---

# Navigateurs : les profils Cardona et Hermez

Deux profils Chromium séparés, un par identité, pilotés par Playwright MCP. Chaque
profil est **un serveur MCP à lui** : choisir son navigateur, c'est choisir le serveur
dont on appelle les outils. Il n'y a plus de deviceId, ni de `list_connected_browsers`,
ni de Chrome à ouvrir soi-même.

## Qui fait quoi

| | Cardona | Hermez |
|---|---|---|
| Serveur MCP | `browser-cardona` | `browser-hermez` |
| Sert à | comptes perso et gestion des projets : Dokploy, Umami, Indy, Sincro, Gmail perso | LinkedIn de Rémy Martinez |
| Compte Google | cardona.salvador2022@gmail.com (+ hebustha@gmail.com en second compte) | — |
| Réseaux | X @salvadevme **et X @hermez_agency** (voir l'exception), LinkedIn et Instagram perso, **page LinkedIn Hermez** (Salvador en est l'administrateur) | LinkedIn de Rémy Martinez |
| Dossier | `/data/profiles/cardona` | `/data/profiles/hermez` |

## Avant toute action

1. Le ticket nomme ses profils (`Navigateur : hermez`) : la session ne reçoit que leurs
   serveurs. Si le serveur voulu n'est pas dans tes outils, ne passe pas par l'autre :
   arrête-toi et demande-le (`CATEGORY: question`), en proposant d'ajouter la ligne
   `Navigateur : <profil>` au ticket.
2. Vérifier le compte connecté à l'écran avant d'agir : myaccount.google.com, ou le
   profil LinkedIn affiché (`/in/me/`).
3. Un profil n'a qu'un utilisateur à la fois : ne lance pas Chromium toi-même sur son
   dossier, ne ferme pas une fenêtre que tu n'as pas ouverte.

## Bloqué par une page

CAPTCHA, connexion demandée, vérification (code, appareil à confirmer), limite (trop de
requêtes, compte restreint) : ne jamais forcer. S'arrêter `RESULT: blocked` avec
`CATEGORY: browser`, `PROFILE: <cardona|hermez>`, `URL: <l'adresse de la page>`, un
`WHY:` court, et une question qui demande de passer l'obstacle sur la machine puis de
répondre « fait ».

## Règles de publication

- Ne jamais publier au nom d'Hermez depuis le profil Cardona, ni l'inverse.
- **Exception, X @hermez_agency** : il se publie depuis **Cardona** (`browser-cardona`).
  Basculer sur `@hermez_agency` dans le sélecteur de comptes X (en bas à gauche), vérifier
  le @handle à l'écran, et seulement ensuite publier, liker ou suivre. Jamais tant qu'un
  autre compte (ex. @salvadevme) est affiché.
- **Page LinkedIn Hermez** : depuis **Cardona**, sur le compte de Salvador qui
  l'administre, en publiant **en tant que la page Hermez** (jamais en tant que Salvador).
  Rémy Martinez n'en est pas administrateur.
- **Posts au nom de Rémy Martinez** : sur son profil, depuis **Hermez** (`browser-hermez`).
- Ne pas changer de profil de sa propre initiative : si la tâche demande l'autre,
  demander.
```

## La section « Navigateurs » du Contexte

Remplace la section actuelle, deviceId et commandes `google-chrome` compris. Le
renvoi de « Communication » à Claude in Chrome devient « au navigateur (voir
« Navigateurs ») ».

```markdown
# Navigateurs

Deux profils de navigateur, **Cardona** (perso, gestion des projets) et **Hermez** (Rémy
Martinez sur LinkedIn), chacun un serveur MCP : `browser-cardona` et `browser-hermez`.
Choisir son navigateur, c'est choisir son serveur ; un ticket qui en a besoin le nomme
(`Navigateur : hermez`). Avant toute action, lire la skill `navigateurs-chrome` : comptes,
vérifications et qui publie où.
Ne jamais publier au nom d'Hermez depuis Cardona, ni l'inverse — sauf X @hermez_agency,
qui se publie depuis Cardona après bascule dans le sélecteur de comptes X et vérification
du @handle à l'écran.
Devant un CAPTCHA, une connexion, une vérification ou une limite : s'arrêter bloqué avec
`CATEGORY: browser`, le profil et l'URL de la page.
```
