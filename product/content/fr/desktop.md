---
name: App de bureau
title: L'application de bureau de Ponos — tes tickets Claude Code dans une fenêtre, et une tête dans la barre système
description: Une petite app Tauri qui ouvre la console Ponos dans sa propre fenêtre et pose la tête du robot près de l'horloge, son visage disant où en est Ponos : au travail, bloqué, tout va bien, ou injoignable.
order: 15
group: anywhere
card: Une fenêtre, et une tête près de l'horloge.
logo: ponos
---
La console est une page web, et une page web vit parmi les onglets de ton navigateur. L'application de bureau lui donne **sa propre fenêtre** — à part de tes onglets et de tes profils de navigateur —, une entrée dans le lanceur, et la tête de Ponos dans la **barre système**, près de l'horloge, qui dit où en sont les choses même fenêtre fermée.

C'est une coque autour de la console, pas une seconde console : la fenêtre montre la page que sert `ponos service run`, donc tout ce qui suit est la console que tu connais déjà, dans sa fenêtre. Les images de cette page sont cette console ; le cadre de la fenêtre et la barre système sont ceux de ton bureau.

{{shot product/board | La page Tableau de la console : les colonnes Prêt, En cours et Bloqué, des cartes avec Lancer maintenant, une carte en cours avec « Ponos is working… Editing src/… » et Pause. | Ce que la fenêtre ouvre : le Tableau de la console.}}

## Un visage près de l'horloge

L'icône demande à la console où en sont les choses toutes les cinq secondes, et montre l'un de quatre visages — le plus pressant l'emporte :

| Icône | État | Ce que ça veut dire |
|---|---|---|
| yeux fermés | injoignable | le démon ne tourne pas, ou la console ne répond pas — le menu dit lequel |
| yeux en croix, une moue | bloqué | au moins un ticket est *Bloqué* ; leur nombre est écrit à côté de l'icône, et une notification part pour chaque nouveau |
| yeux plissés en barres | au travail | des tickets sont en cours |
| yeux ronds | tout va bien | rien en cours, rien de bloqué |

Un ticket en revue t'attend aussi, mais exprès : il ne change pas l'icône. La première ligne du menu dit l'état en une phrase — *Je suis bloqué : 2 tickets attendent une réponse* —, puis l'état du démon, chaque ticket bloqué (un clic l'ouvre dans la fenêtre), **Relancer le daemon**, **Lancer à l'ouverture de session** et **Quitter**.

{{shot product/bell | La cloche des notifications de la console ouverte sur le Tableau : une session qui attend une réponse, une étude de cas prête, des checks en échec, des tickets terminés. | Dans la fenêtre, la cloche détaille ce que le visage de la barre résume.}}

## Toujours là, jamais deux fois

Fermer la fenêtre la cache ; l'icône reste, et seul **Quitter** arrête l'app. La relancer ramène la fenêtre plutôt qu'une deuxième. Le premier lancement l'ajoute au démarrage de la session, fenêtre cachée — la case du menu le désactive.

L'app trouve la console comme Ponos : `PONOS_URL` et `PONOS_TOKEN` s'ils sont définis, sinon la table `[web]` de `config.toml`, sinon `http://127.0.0.1:8787` et le jeton que garde la console. Elle les relit avant chaque question : une console démarrée après l'app est trouvée sans la relancer. La connexion de la fenêtre est son propre cookie, à part de tes navigateurs.

{{shot product/dashboard | Le haut de la page Tableau : sessions, places, Pause, tickets traités, dollars dépensés, et les statistiques. | Le tableau de bord, à un clic de la barre système.}}

{{film flow | Un ticket écrit dans Nouveau ticket, pris, revenu en revue avec son coût, puis validé. | Tout le trajet de la console, tel que la fenêtre le montre.}}

## L'installer

L'app vit dans `desktop/tauri/` du dépôt et s'y construit : `npm run build` laisse un `.deb` et une AppImage sous `desktop/tauri/src-tauri/target/release/bundle/`. Installe le `.deb` avec `sudo apt install ./…/Ponos_0.1.0_amd64.deb`, ou lance l'AppImage telle quelle ; un `Dockerfile` à côté construit les deux sans Rust sur ta machine. Elle est faite avec Tauri, sur la webview du système (WebKitGTK sous Linux), et pèse quelques mégaoctets plutôt que la centaine d'un navigateur. Elle est construite et essayée sous Linux ; sous GNOME, la barre système demande l'extension *AppIndicator*, qu'Ubuntu livre activée.

{{shot product/conversations | La page Conversations : une nouvelle conversation avec ses suggestions, et une autre qui a créé la carte d'un ticket. | Les conversations, comme toutes les pages de la console, s'ouvrent dans la fenêtre.}}

Le détail est dans [The desktop app](https://the-ponos.app/docs/console/#the-desktop-app-a-window-and-an-icon-by-the-clock) (en anglais) ; le Tableau qu'elle ouvre est sur [la page du Tableau](/fr/product/board/).
