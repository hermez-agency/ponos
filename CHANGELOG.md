# Changelog

What changed, release by release, in words a user of the runner would use — not
in commit subjects. Every entry answers "what can I do today that I could not do
yesterday", and the ones that matter most are the ones that change a habit.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
the versions follow [semantic versioning](https://semver.org/): the **minor**
number moves when the runner gains something, the **patch** number when it stops
getting something wrong, and the **major** number when an installation needs a
hand to keep working — a configuration key that changed name, a table the file
may no longer hold, a command that went away.

`Unreleased` is where work lands as it is merged. It becomes a version when
somebody cuts a release; see CONTRIBUTING.md, « Cutting one ». Until then each
merge goes out as a micro-version (`2.0.1-next.3`) to the installations that
follow `next`: those have no section here, and their notes, on GitHub, are what
each one added to `Unreleased`.

## [Unreleased]

### Added

- **Un ticket peut agir sur Ponos sans que vous ayez à le connecter.** Sa session reçoit les outils de la console, avec une clé à elle, reprise dès qu’elle se termine : elle lit et modifie tickets, workflows et récurrences, et ne vous demande plus de lancer `claude mcp login`. Ce qui demande votre « oui » lui est refusé par la console : lancer, supprimer, commenter, répondre à une question, valider, relancer le runner. Si la console est éteinte, le ticket tourne quand même, sans ces outils.
- **Une récurrence choisit son workflow depuis l’assistant ou un client MCP.** `create_schedule` et `update_schedule` acceptent `workflow`, par son identifiant ou son nom ; vide, la récurrence crée de nouveau un ticket. Le reste ne bouge pas : ni son activation, ni sa cadence, ni son heure, ni sa mission.
- **Un nouveau canal de mise à jour : les micro-versions.** Dans **Réglages › Mises à jour › Suivre**, choisissez « Les micro-versions » (`runner.update_channel = "next"`) : chaque changement fusionné arrive chez vous quelques minutes après que tous ses tests ont réussi, sous son propre numéro (`2.0.1-next.3`) et avec ses notes, et les versions stables aussi quand elles sortent. Sans rien changer, vous restez sur les versions stables, décidées à la main. Changer de canal ne ramène jamais à une version plus ancienne. L’image Docker suit de même sous l’étiquette `next`. Le canal `main` reste, pour travailler sur Ponos : il installe chaque commit sans regarder ses tests, et le dit.
- **L’assistant écrit et lance des workflows.** Demandez dans une conversation « crée un workflow qui fait A, puis B si…, sinon C » : il apparaît en carte sous la réponse, s’ouvre dans la page Workflows et se modifie comme les autres. S’il manque quelque chose pour le lancer, l’assistant le sait et peut le corriger. Il ne le lance qu’après vous avoir montré les tickets et le coût estimé, et reçu votre « oui » ; il peut aussi suivre une exécution et l’arrêter. Tout client MCP autorisé à écrire a les mêmes outils ; aucun ne supprime un workflow.
- **La liste des workflows dit d’un coup d’œil ce que chacun fait et comment il va.** Chaque carte porte l’icône et la couleur du workflow, une courte description, son schéma en miniature, ses dernières exécutions (réussie, échouée, arrêtée, en cours), la date de la plus récente et les récurrences qui le lancent. **Lancer** reste sur la carte ; modifier, dupliquer et supprimer passent dans son menu. Une recherche et un filtre par projet s’ajoutent au-dessus. Vos workflows déjà enregistrés s’affichent sans rien changer.
- **Un nouveau workflow part d’un modèle, ou d’un schéma vide.** Rédiger puis relire, diagnostiquer puis corriger, trier une demande, ou planifier, réaliser et documenter : vous choisissez le projet et il se lance tel quel, depuis un ticket ou à la main. Rien n’est enregistré tant que vous n’avez pas cliqué sur **Enregistrer** ou **Lancer**, et aucun modèle n’envoie ni ne publie quoi que ce soit.
- **Un workflow se duplique.** La copie garde le projet, l’icône et les réglages de chaque étape, sans les exécutions, et s’ouvre aussitôt pour être modifiée.
- **Une exécution de workflow se suit en direct sur son schéma.** Chaque nœud dit où il en est, sa durée et son coût ; le chemin suivi ressort, la branche ignorée s’estompe, et un nœud qui vous attend ne ressemble plus à un nœud qui travaille. En haut de la page : l’avancement, la durée, le coût total et ce qui a lancé l’exécution. La liste en double a disparu, et la page se met à jour toute seule.
- **Une étape d’exécution s’ouvre dans la fenêtre de droite.** Vous y lisez la consigne envoyée, ce que les étapes d’avant ont transmis, le résultat et le lien vers le ticket ; pour une condition, la sortie choisie et sa raison. Si l’étape attend une réponse ou une relecture, un bouton mène au bon endroit.
- **Une exécution arrêtée ou en échec se reprend à l’étape de votre choix.** Une nouvelle exécution garde les résultats déjà obtenus et recommence à cette étape ; les deux se renvoient l’une à l’autre. Avant de confirmer, la page liste les étapes rejouées et prévient qu’une étape rejouée peut renvoyer un message ou republier.
- **Un nœud de workflow s’ouvre dans une fenêtre à droite, comme un ticket.** Le schéma reste utilisable à côté : cliquer un autre nœud change le contenu de la fenêtre, et les flèches passent d’une étape à l’autre. La consigne a de la place, les réglages du ticket sont en dessous, dupliquer et supprimer en haut. Le nœud ouvert est dans l’adresse : un lien le rouvre, Retour le ferme. Sur un téléphone, la fenêtre prend tout l’écran.
- **Chaque nœud d’un workflow peut avoir une icône et une couleur.** Plus de cent icônes rangées par thème, ou un emoji, avec une recherche en français et en anglais. Sans choix, un prompt prend l’icône du type de son ticket. Vos workflows déjà enregistrés s’ouvrent et se lancent sans changement.
- **Un workflow dit ce qui l’empêche de partir avant que vous ne cliquiez sur Lancer.** La barre de l’éditeur compte les problèmes, et chacun mène au nœud concerné. Elle porte aussi le nom, à modifier sur place, le projet et l’état d’enregistrement ; le schéma prend tout le reste de l’écran, et chaque prompt montre en petit le modèle, l’effort et la relecture que vous lui avez choisis.
- **`ponos doctor` dit quand une clé OpenRouter se termine et ce qu’il reste à dépenser dessus.** La console prévient sept jours avant la date de fin, et en rouge quand la clé est refusée ou épuisée.
- **Le guide décrit une installation avec OpenRouter seul, du début à la fin.** Sans compte Claude ni clé Anthropic : « With OpenRouter alone », dans la page des serveurs.

### Changed

- **Un panneau vide des Conversations a son bouton « Nouvelle conversation ».** Il l’ouvre dans ce panneau-là, même quand plusieurs sont vides, au clavier comme sur un téléphone.
- **La barre d’enregistrement des réglages flotte comme une carte.** Dès qu’un champ change, elle se détache du bas de l’écran, avec la même surface que la barre de sélection du tableau, et s’arrête avant la bulle de conversation. Sur téléphone elle tient sur une rangée, et la page ne saute plus quand elle apparaît.
- **La page de connexion s’ouvre sur des dunes en pixels.** Un paysage de nuit aux crêtes orange, ou de jour en thème clair, prend la place du dégradé sur toutes les pages d’avant la console : connexion, jeton, invitation et autorisation d’un client. Ponos est posé sur la dune du milieu, à toutes les tailles d’écran. Le sable bouge très lentement ; il reste immobile si votre système demande moins d’animations, ou si la machine peine à le dessiner.
- **Le tableau, l’application de bureau et les statistiques répondent bien plus vite quand vous avez beaucoup de tickets.** Sur 3 000 tickets, le tableau passe de 61 à 7 ms, l’icône du bureau de 67 à 11 ms et les statistiques de 885 à 284 ms. Pendant ces calculs la console ne répondait à personne d’autre : elle attend donc moins partout. Ce qui s’affiche ne change pas.
- **Changer de page réagit tout de suite.** Le lien cliqué dans le menu s’allume en 0,04 s au lieu de 0,4 s dans l’application de bureau Linux, et le tableau comme les projets s’affichent plus vite : environ 0,3 s au lieu de 0,4 à 0,55 s sur 3 000 tickets. Le tableau dessine d’abord les cartes que l’écran montre, puis complète chaque colonne dans la foulée : rien ne manque et rien ne se déplace.
- **Dans l’application de bureau Linux, la fenêtre d’un ticket redevient fluide.** Sur 3 000 tickets, elle s’ouvre en 0,14 s au lieu de 0,8 à 1 s, défile à plus de 50 images par seconde au lieu de 4, et ne prend presque plus de processeur quand vous n’y touchez pas, là où elle occupait plus d’un cœur. En sombre, les halos du fond gardent leur place et leur couleur mais ne suivent plus le défilement. Le graphique d’activité ne change pas.
- **Au repos, Ponos n’use presque plus ni le processeur ni le disque.** Toutes les dix secondes, il relisait le texte complet de tous vos tickets et le recopiait sur le disque ; il ne lit plus que ce qui lui sert à choisir le suivant, et relit en entier le ticket qu’il lance. La différence se voit surtout sur un board de plusieurs milliers de tickets.
- **Une console ouverte où rien ne se passe demande moins au processeur.** Chaque seconde, elle ne regarde plus que les journaux des sessions récentes ou nouvelles, au lieu de tous ceux gardés sur le disque, et un tableau de 3 000 tickets se compare sans plus faire attendre les autres pages. Une session qui écrit et un ticket modifié s’affichent aussi vite qu’avant.

### Fixed

- **L’identifiant d’un ticket se voit sur toutes les cartes du tableau.** `PON-142` était coupé dès que le titre remplissait ses deux lignes ; il est maintenant en haut à droite de la carte, toujours entier, et un clic le copie. La case de sélection se place juste à sa gauche. Si la place manque, c’est le nom du projet qui raccourcit.
- **Le bouton Mettre à jour ne propose plus une version déjà installée.** Une page restée ouverte pendant que Ponos se mettait à jour tout seul gardait l’ancienne offre, et cliquer dessus répondait que la mise à jour n’avait pas démarré. La page apprend maintenant la version en place dès que la console redémarre.
- **Choisir Claude Code CLI sans y être connecté n’arrête plus Ponos.** Si une clé OpenRouter ou Anthropic répond déjà, elle reste en place tant que Claude Code n’est pas connecté : la première connexion le dit, et les réglages préviennent avant l’enregistrement, puis le refusent. Une installation neuve sans clé se comporte comme avant.
- **Quand Claude Code est déconnecté et qu’une clé est enregistrée, Ponos propose de s’en servir.** Le bandeau du tableau, la conversation et la notification le disent, avec un bouton **Utiliser OpenRouter** (ou la clé Anthropic). Rien ne change sans votre accord, puisque la facture change de main.
- **Une conversation sans réponse le dit dans votre langue.** « Not logged in · Please run /login » laisse la place à une phrase claire et à un lien vers le réglage, y compris dans les conversations déjà enregistrées.
- **Une conversation commencée avec OpenRouter reprend après un changement de fournisseur.** Elle redemandait un modèle que Claude ne connaît pas ; elle repart sur le modèle par défaut.

## [1.1.0] - 2026-12-28

### Added

- **Ponos peut passer sur Node, sans Python : `ponos update --node`, et `ponos update --back` pour revenir.** La commande ne fait quelque chose qu’une fois la version Node publiée ; elle essaie la nouvelle version sur une copie de votre tableau et défait tout si elle ne tient pas. La 1.1.0 est la dernière version Python, et le passage obligé.
- **Chaque étape d’un workflow choisit le type, le modèle, l’effort et la relecture de son ticket.** Sous le texte d’un prompt, les mêmes choix que dans une récurrence. Un type choisi n’est plus deviné, donc le ticket ne se bloque plus sur cette question ; **Relecture : Jamais** le valide dès que sa session réussit. Vides, rien ne change, et vos workflows déjà enregistrés se lancent comme avant. Comme une récurrence, un workflow ne donne ni Fable ni l’effort maximum.
- **Un workflow se lance aussi depuis une récurrence ou depuis un ticket.** Une récurrence choisit ce qu’elle lance : un ticket (par défaut, comme avant) ou un workflow, qui n’est pas relancé tant que son exécution précédente est ouverte. Sur la page d’un ticket, **Lancer un workflow** donne sa mission et son résultat au premier nœud ; le ticket liste ses exécutions, et chacune renvoie vers lui.
- **Une page Workflows : des prompts enchaînés, lancés d’un bouton.** Vous dessinez un schéma de prompts, de conditions (si) et d’aiguillages pour un projet, puis **Lancer** : chaque prompt devient un ticket ordinaire au moment de son tour et reçoit le résultat du précédent. Le schéma de l’exécution montre où l’on en est, la branche suivie, la branche ignorée et un lien vers chaque ticket.
- **Vous choisissez l’effort d’un ticket, à côté de son modèle.** Par défaut, Faible, Moyen, Élevé, Très élevé ou Maximum : à la création, sur la page du ticket, dans une récurrence, avec `ponos edit --effort` ou par le MCP. Vide, rien ne change. Le choix vaut pour la prochaine session, et l’onglet Activité dit l’effort de chacune. Le Maximum ne se choisit qu’à la main dans la console ; un modèle qui n’accepte pas le niveau l’ignore ou l’abaisse, sans faire échouer la session.
- **Le guide dit comment mettre à jour une installation Dokploy.** Un service créé depuis le modèle ne se met pas à jour seul : on change le numéro de l’image dans son compose, puis **Deploy**, et les données restent. La carte Ponos du catalogue Dokploy est aussi préparée à chaque release, pour ne plus rester des versions en arrière.

### Changed

- **Une conversation s’ouvre en plein écran, sur téléphone comme sur ordinateur.** Sur la page Conversations, un bouton à côté de la croix lui donne toute la fenêtre : son titre, son modèle, les messages et la zone de saisie. Le même bouton, Échap ou le bouton retour du téléphone la remettent à sa place, sans perdre le brouillon, les pièces jointes, la dictée ni la réponse en cours. Et sur un petit écran, le titre « Conversations » n’occupe plus le haut de la page.
- **Une carte qui change de colonne pendant que la page se charge arrive dans la bonne colonne.** Si le tableau bougeait à l’instant où sa première liste se dessinait, la carte pouvait rester dans l’ancienne colonne jusqu’au changement suivant.
- **La première connexion respire, et vous demande qui vous êtes.** Une question par écran, les étapes en liste à gauche (ou « Étape 3 sur 9 » sur un téléphone), et des boutons toujours à la même place : Retour, Plus tard, Continuer, qui enregistre et vérifie avant d'avancer. Vous choisissez le thème clair ou sombre dès la première étape, et une étape facultative, « Ton contexte », fait de quatre réponses le texte que Ponos lit avant chaque ticket ; un contexte déjà écrit n'est jamais remplacé sans vous être montré. Ce que vous avez tapé survit à un retour ou à un rechargement, sauf les secrets.
- **Une page de la console qui échoue ne remplace plus tout par « Something went wrong! ».** Un écran dans votre langue le dit, le menu reste en place, avec « Recharger », « Retour au tableau » et le détail technique à déplier. Et un morceau de page coupé en route (changement de réseau, Wi-Fi vers 4G) est redemandé une fois avant d’en arriver là.
- **Une carte en cours montre mieux où elle en est.** « Ponos travaille… », le même sur toutes les cartes, laisse la place à trois petits points qui ondulent ; l’étape tient sur deux lignes, la durée d’une phase n’est plus coupée, et un plan dit son avancement en clair (« 3/7 »). Les points sont immobiles pendant l’attente d’une CI, ou si vous avez demandé moins d’animations.
- **La console se lit d’un bout à l’autre dans votre langue, et tient mieux sur un téléphone.** Les statuts sont traduits dans la liste, le journal et les objectifs (« En cours », plus « progress »), comme les réglages, les accords et les refus d’un formulaire. À 390 px, l’onglet ouvert est toujours visible, et plus rien ne recouvre les champs ni les boutons d’une fenêtre. Un ticket créé avec `N` ramène au tableau, au lieu d’une page vide.
- **En thème sombre, le bouton principal est teinté plutôt que plein.** Comme le badge principal et les options choisies : un voile d’orange, un liseré et un texte clair, qui restent ce qu’on voit en premier. Le bouton destructif prend un liseré ; le thème clair ne change pas.
- **L’accueil du site montre la console d’aujourd’hui, dans votre langue.** Le film du haut suit un seul ticket, de Prêt à En cours puis En revue, jusqu’à sa décision, cadré sur la carte pour se lire aussi sur un téléphone ; il est en français sur `/fr/`, en anglais ailleurs, en clair comme en sombre.
- **Une session seule ne teste plus avec un seul worker.** La part des cœurs donnée à une session se calcule sur les sessions qui tournent à son lancement, plus une qui peut démarrer ensuite, et non plus sur `runner.max_concurrent` : avec 15 places sur 20 cœurs, une session seule passe de 1 worker à 8. Le plafond est de 8, et d'un par Go de mémoire libre.

### Removed

- **La console ne lit plus ses réponses à voix haute.** La synthèse vocale (Piper) marchait mal : le bouton **Écouter**, le mode vocal, l’extra `voice` et la section `[speech]` disparaissent. La dictée au micro reste, inchangée. Vous n’avez rien à faire : une configuration qui dit encore `[speech]` ou `extras = ["voice"]` démarre et se met à jour, ces lignes sont ignorées, et `ponos config` retire `[speech]` du fichier. Les voix déjà téléchargées ne sont pas effacées ; vous pouvez supprimer le dossier `~/.cache/ponos/voices` pour récupérer la place.

### Fixed

- **Avec OpenRouter ou une clé API, la console ne dit plus qu’il manque quelque chose.** La première connexion et le diagnostic demandaient des identifiants de modèle qu’on ne pouvait pas donner, et un `claude auth login` inutile.
- **`ponos doctor` voit le démon lancé en arrière-plan là où systemd ne répond pas** (WSL, conteneur, session SSH).
- **`ponos update` ne se heurte plus à la recherche de version de la console.** Juste après une installation, la console, le démon et la commande cherchaient la dernière version en même temps, et la commande pouvait répondre « Another git process seems to be running ». Chacun attend maintenant son tour.
- **Sur un téléphone, le tableau garde ses colonnes quand vous revenez d’un projet.** La page d’un projet y montre ses tickets en liste, et cette liste était retenue comme si vous l’aviez choisie : au retour, le tableau s’ouvrait parfois en liste lui aussi.
- **La zone de message ne perd plus de caractères en saisie très rapide.** Tapés sans pause (saisie automatisée, par exemple), des caractères s'inséraient puis disparaissaient. Ils restent tous ; le menu des commandes `>` ne change pas.
- **Un résultat enregistré deux fois dans la même seconde s’affiche à jour.** La page du ticket gardait l’avant-dernière version jusqu’à la prochaine ouverture ; elle est relue après chaque enregistrement.
- **Connecter GitHub pendant la première connexion vous ramène au parcours.** Après GitHub, vous revenez à l’étape GitHub, qui dit « GitHub est connecté » et propose de continuer, au lieu d’atterrir dans les Réglages. Un lien expiré ou un refus de GitHub renvoient aussi là d’où vous étiez parti. Depuis les Réglages, rien ne change.
- **En ligne, l’assistant d’une conversation peut de nouveau écrire dans la console.** Dans l’image (Dokploy), où le jeton vient de `PONOS_WEB_TOKEN`, sa session ne le recevait pas et l’API lui répondait 401 : il vous renvoyait le travail. Chaque tour reçoit maintenant sa propre clé vers le serveur MCP de la console, révoquée à la fin du tour, sans que le jeton maître entre dans la session. Et `ponos service run --print-token` n’invente plus un jeton que la console refuserait : s’il ne peut pas lire le vrai, il le dit et sort en erreur.
- **Le navigateur marche sur une installation Docker neuve.** Un ticket « Action externe » ou « Publication » reçoit le profil `default` de l’image sans rien écrire dans `config.toml` ni dans le ticket, et Chromium démarre : le dossier temporaire de la session, trop long, l’en empêchait. Les installations existantes en profitent avec la nouvelle image. Hors conteneur aussi, un profil déclaré seul est donné à ces tickets, sauf si le ticket ou son projet demande un autre navigateur ; avec plusieurs profils, une session bloquée dit lesquels existent et quelle ligne ajouter. Une publication validée retrouve son profil au moment de publier. `ponos doctor` ne parle plus de Claude in Chrome dans un conteneur, et y démarre vraiment Chromium.
- **Ouvrir un ticket ne fait plus remonter le tableau.** Sur le tableau ou la liste défilés, la page restait derrière le panneau mais revenait tout en haut ; elle reste maintenant où vous la lisiez. Il en va de même pour les récurrences et leur panneau, et quand on change d’onglet sur la page d’un ticket.
- **Une mise à jour ne touche plus qu'à sa propre installation.** Essayée sur une copie de Ponos, elle pouvait réécrire la commande `ponos` et les services de la vraie installation, qui ne démarraient plus une fois la copie supprimée. Elle ne réécrit désormais que le lanceur et les unités systemd de l'installation qu'elle met à jour, où que soit ce lanceur ; ceux d'une autre restent tels quels, et la mise à jour le dit. `ponos service on` et `ponos tailscale enable` refusent de même d'écrire par-dessus les unités d'une autre installation.
- **La CI ne rougit plus au hasard sur « closed never came ».** Le faux Chromium du test d'annulation s'annonçait démarré avant de savoir se fermer ; rien ne change pour l'annulation elle-même, qui fermait bien le navigateur.
- **Le bloc « À décider » d'un ticket n'est plus un rectangle noir.** Déplié, c'est une carte comme celle du résultat, avec sa marge tout autour ; replié, et sur téléphone, il a la couleur de la fenêtre et reste lisible par-dessus le résultat. Les fenêtres « Nouvelle idée » et « Nouveau projet » perdent les mêmes bandes noires, en tête et en pied.

## [1.0.1] - 2026-12-22

**Ponos passe en version 1.** Le board est le sien — la console et `ponos.db`, sans Notion ni autre service —, un démon lance les tickets en continu, et `config.toml` tient en une trentaine de clés. À partir d'ici, le numéro dit ce que l'en-tête de ce fichier promet : une mise à jour qui demande un geste sur votre machine change le premier chiffre, les autres s'installent sans vous.

**La 1.0.0 n'a eu ni release GitHub ni image Docker.** Son tag `v1.0.0` a été posé alors que la suite échouait sur ce commit : deux pages du site, construites avant le nouveau menu, étaient périmées, et la publication s'est arrêtée là. Le tag reste où il est : une installation du canal release suit les tags, pas les releases, et une 0.2.0 a donc pu passer à la 1.0.0, à laquelle la 1.0.1 n'ajoute que ce que disent *Changed* et *Fixed* plus bas. Arrêtée sur son ancien `config.toml`, elle ne cherche plus de mise à jour : elle prend la 1.0.1 après `ponos config --convert` puis `ponos service on`, ou dès `ponos update`. Une installation en 1.0.0 qui tourne la prend toute seule. La 1.0.1 est la première version 1 publiée : prenez son image, `ghcr.io/hermez-agency/ponos:1.0.1`.

**La 0.3.0 n'a jamais été publiée.** Elle a été écrite le 19 novembre, mais son tag n'a pas été posé : ni release, ni image, et le canal release en est resté à la 0.2.0. Si vous venez de la 0.2.0, vous recevez donc les deux d'un coup : ce qui suit, et tout ce que raconte la section [0.3.0](https://github.com/hermez-agency/ponos/blob/main/CHANGELOG.md#030---2026-11-19).

Ce qui change le plus depuis la 0.2.0 :

- **le board est à Ponos** : tickets, projets, objectifs, récurrences et contexte vivent dans `ponos.db`, avec un id court par ticket (`PON-142`), des dates, un agenda, un statut « En attente » ;
- **un démon à la place des passes** : une place se libère, le ticket prêt suivant part, et une mise à jour laisse finir les sessions en cours ;
- **on garde la main sur une session** : la corriger pendant qu'elle tourne, la mettre en pause, la relancer depuis une étape, lui interdire des chemins ou des commandes (`[guards]`) ;
- **les secrets sont dans un coffre chiffré**, et une page *Contexte* réunit la mémoire, la bibliothèque et les skills donnés aux sessions ;
- **plusieurs conversations à la fois**, côte à côte, et plusieurs personnes sur une console, avec leurs rôles ;
- **ailleurs que dans un onglet** : une application de bureau pour Linux, et un serveur complet par `docker compose`, avec son navigateur et son bureau.

Le détail complet est dans la section [1.0.0](https://github.com/hermez-agency/ponos/blob/main/CHANGELOG.md#100---2026-12-22).

### Breaking

Pour qui vient de la **0.2.0**. Une installation du canal release prend cette version toute seule, puis **s'arrête tant que le premier geste n'est pas fait** : `ponos status` et `ponos doctor` disent la ligne en cause.

- **Convertir la configuration, une fois : `ponos config --convert`, puis `ponos service on`.** Un `config.toml` de la 0.2.0 porte des tables que Ponos ne lit plus, et le démon comme la console refusent de démarrer dessus. La commande garde l'ancien fichier (`config.toml.old.bak`). Un réglage retiré que vous aviez changé revient à la valeur par défaut — `push = false` ou `dry_run = true` ne retiennent plus rien — : relisez ce qu'elle liste avant de relancer le service. Dans Docker : `docker compose exec ponos ponos config --convert`, puis `docker compose restart ponos`. [Ce qu'elle déplace](https://the-ponos.app/docs/configuration/#a-file-from-an-older-version-ponos-config).
- **Un board Notion ne suit pas tout seul : importez-le, de préférence avant la mise à jour.** Ponos ne parle plus à Notion et cette version n'a plus d'importateur ; il faut passer par un commit intermédiaire, qui en a un. Rien n'est perdu si la mise à jour est déjà passée : Notion n'est pas touché, et `ponos.db` a sa copie. [La marche à suivre](https://the-ponos.app/docs/board/#coming-from-notion). Un board en fichiers Markdown n'est plus lu non plus, et n'a pas d'importateur : ses fichiers restent où ils sont.
- **Les sessions par OpenRouter se choisissent de nouveau.** `openrouter.route_sessions` n'existe plus : la clé passe dans le coffre, mais il faut choisir OpenRouter dans *Réglages → Modèles*, sinon les sessions tournent sur Claude.
- **Des commandes ont disparu, sans alias.** `ponos enable`, `disable` et `serve` sont `ponos service on`, `off` et `run` ; `ponos run --every` est `ponos daemon` ; `ponos init` et `ponos sync` n'ont plus d'objet. Les unités systemd sont réécrites par la mise à jour ; vos propres scripts, non.
- **L'ancien nom `ticket-runner` ne marche plus**, comme la 0.2.0 l'annonçait : ni la commande, ni les variables `TICKET_RUNNER_*`, ni les liens `ticket-runner://`, ni la reprise de ses dossiers. Une installation restée sous ce nom passe d'abord par la 0.2.0 (`TR_REF=v0.2.0`).
- **L'API et le MCP ont changé de clés.** `GET /api/tickets/<id>` et `get_task` rendent `mission`, `result` et `journal` ; un script qui lisait `done` ou `description` est à reprendre.

Rien d'autre à faire : `ponos.db` se migre au premier démarrage, après une copie, et les secrets de `config.toml` et de `secrets.env` passent dans le coffre. Qui suit déjà `main` n'a aucun de ces gestes à refaire.

### Changed

- **Un ticket s'ouvre dans un panneau à droite, comme une récurrence.** Au clic sur une carte, une ligne ou un lien, la fenêtre centrée laisse la place à un panneau pleine hauteur : le tableau reste en vue à côté, l'écran entier sur téléphone. Le panneau d'une récurrence prend le même habillage — fond, contour, en-tête avec le bouton pleine page et la croix. Un ticket ouvert depuis une récurrence s'affiche par-dessus. Les formulaires et les confirmations restent centrés. (PON-826)
- **La page Produit du site s'ouvre sur les fonctions, en quatre groupes** — Piloter, Automatiser, Connecter, Emporter —, chacune avec un détail lisible de la console ou le logo de l'outil. La vidéo et le texte passent dessous, et le menu *Produit* reprend les mêmes groupes, sur ordinateur comme sur téléphone.

### Fixed

- **Un tag de version ne part plus d'un commit dont la CI est rouge.** Le job `release` de la CI attend désormais tous les autres, et `python3 scripts/release.py tag` demande à GitHub ce que la CI a dit de ce commit avant de le marquer, à la main comme en CI. (PON-834)
- **Les pages `/changelog/` du site sont de nouveau à jour avec le menu commun.** (PON-834)

## [1.0.0] - 2026-12-22

**Ponos passe en version 1.** Le board est le sien — la console et `ponos.db`, sans Notion ni autre service —, un démon lance les tickets en continu, et `config.toml` tient en une trentaine de clés. À partir d'ici, le numéro dit ce que l'en-tête de ce fichier promet : une mise à jour qui demande un geste sur votre machine change le premier chiffre, les autres s'installent sans vous.

**La 0.3.0 n'a jamais été publiée.** Elle a été écrite le 19 novembre, mais son tag n'a pas été posé : ni release, ni image, et le canal release en est resté à la 0.2.0. Si vous venez de la 0.2.0, vous recevez donc les deux d'un coup : ce qui suit, et tout ce que raconte la section [0.3.0](https://github.com/hermez-agency/ponos/blob/main/CHANGELOG.md#030---2026-11-19).

Ce qui change le plus depuis la 0.2.0 :

- **le board est à Ponos** : tickets, projets, objectifs, récurrences et contexte vivent dans `ponos.db`, avec un id court par ticket (`PON-142`), des dates, un agenda, un statut « En attente » ;
- **un démon à la place des passes** : une place se libère, le ticket prêt suivant part, et une mise à jour laisse finir les sessions en cours ;
- **on garde la main sur une session** : la corriger pendant qu'elle tourne, la mettre en pause, la relancer depuis une étape, lui interdire des chemins ou des commandes (`[guards]`) ;
- **les secrets sont dans un coffre chiffré**, et une page *Contexte* réunit la mémoire, la bibliothèque et les skills donnés aux sessions ;
- **plusieurs conversations à la fois**, côte à côte, et plusieurs personnes sur une console, avec leurs rôles ;
- **ailleurs que dans un onglet** : une application de bureau pour Linux, et un serveur complet par `docker compose`, avec son navigateur et son bureau.

### Breaking

Pour qui vient de la **0.2.0**. Une installation du canal release prend cette version toute seule, puis **s'arrête tant que le premier geste n'est pas fait** : `ponos status` et `ponos doctor` disent la ligne en cause.

- **Convertir la configuration, une fois : `ponos config --convert`, puis `ponos service on`.** Un `config.toml` de la 0.2.0 porte des tables que Ponos ne lit plus, et le démon comme la console refusent de démarrer dessus. La commande garde l'ancien fichier (`config.toml.old.bak`). Un réglage retiré que vous aviez changé revient à la valeur par défaut — `push = false` ou `dry_run = true` ne retiennent plus rien — : relisez ce qu'elle liste avant de relancer le service. Dans Docker : `docker compose exec ponos ponos config --convert`, puis `docker compose restart ponos`. [Ce qu'elle déplace](https://the-ponos.app/docs/configuration/#a-file-from-an-older-version-ponos-config).
- **Un board Notion ne suit pas tout seul : importez-le, de préférence avant la mise à jour.** Ponos ne parle plus à Notion et cette version n'a plus d'importateur ; il faut passer par un commit intermédiaire, qui en a un. Rien n'est perdu si la mise à jour est déjà passée : Notion n'est pas touché, et `ponos.db` a sa copie. [La marche à suivre](https://the-ponos.app/docs/board/#coming-from-notion). Un board en fichiers Markdown n'est plus lu non plus, et n'a pas d'importateur : ses fichiers restent où ils sont.
- **Les sessions par OpenRouter se choisissent de nouveau.** `openrouter.route_sessions` n'existe plus : la clé passe dans le coffre, mais il faut choisir OpenRouter dans *Réglages → Modèles*, sinon les sessions tournent sur Claude.
- **Des commandes ont disparu, sans alias.** `ponos enable`, `disable` et `serve` sont `ponos service on`, `off` et `run` ; `ponos run --every` est `ponos daemon` ; `ponos init` et `ponos sync` n'ont plus d'objet. Les unités systemd sont réécrites par la mise à jour ; vos propres scripts, non.
- **L'ancien nom `ticket-runner` ne marche plus**, comme la 0.2.0 l'annonçait : ni la commande, ni les variables `TICKET_RUNNER_*`, ni les liens `ticket-runner://`, ni la reprise de ses dossiers. Une installation restée sous ce nom passe d'abord par la 0.2.0 (`TR_REF=v0.2.0`).
- **L'API et le MCP ont changé de clés.** `GET /api/tickets/<id>` et `get_task` rendent `mission`, `result` et `journal` ; un script qui lisait `done` ou `description` est à reprendre.

Rien d'autre à faire : `ponos.db` se migre au premier démarrage, après une copie, et les secrets de `config.toml` et de `secrets.env` passent dans le coffre. Qui suit déjà `main` n'a aucun de ces gestes à refaire.

### Added

- **Les accès d'un ticket sont vérifiés avant de payer une session.** Une ligne `Accès requis : npm, github, coffre NPM_TOKEN, navigateur hermez` dans le corps du ticket (ou de la récurrence) : avant tout lancement, `npm whoami`, `gh auth token`, les clés du coffre accordées au projet et les navigateurs de Ponos sont regardés. Un accès certainement absent bloque le ticket, sans session, avec ce qui manque et la commande à lancer ; une vérification impossible ou incertaine le laisse partir. Aucun accord n'est donné à la place de personne. `guide/tickets.md`, « Access checked before a session starts ». (PON-819)
- **La console dit quelle version d'un modèle a tourné, et les compare.** La fiche d'un ticket et la liste de ses exécutions disent *Opus 5.6* plutôt que `claude/opus`, d’après l’identifiant annoncé par la session — y compris sous un modèle choisi pour la prochaine ; un alias seul, un slug OpenRouter ou un ancien passage sans modèle s'affichent comme avant. Les statistiques gagnent un tableau *Par version de modèle* (derrière *Voir plus*) : exécutions, coût et durée médians, part des tickets repris et bloqués. Les passages coupés par un redémarrage, un quota ou *Arrêter* n'y comptent pas. Les estimations ne séparent pas les versions : une nouvelle ne repart pas de zéro. (PON-818)
- **La relecture avant la pull request sait ce que la CI locale a donné, et ce que la session a photographié.** Elle tourne en lecture seule et ne lance rien : quand le projet a une CI locale, celle-ci passe désormais avant elle (branche rejouée sur sa base), et la relecture reçoit la commande, le verdict — une CI rouge est bloquante — et la fin de la sortie, clés du coffre masquées ; quand elle n'a pas tourné, elle le sait et sait pourquoi. Ce que la relecture fait corriger est repassé à la CI ; un commit déjà passé ne l'est pas deux fois. Elle reçoit aussi la liste des captures que la session a rangées dans le dossier que son prompt nomme (`captures/<worktree>/`, dans l'état de Ponos). La CI locale n'hérite plus du `PYTHONPATH` du démon : sur un projet Python comme Ponos, elle testait la version installée plutôt que la branche. (PON-815)
- **Les réponses aux commentaires ont un plafond par ticket, avec arrêt et alerte.** 30 réponses au plus sur 24 h glissantes (`[runner] reply_max_per_day`, Réglages → Rythme ; `0` le retire) : au-delà, aucune session de réponse n'est plus lancée sur ce ticket, Ponos le dit une fois sur la page et vous notifie. L'arrêt survit à un redémarrage ; un commentaire `@ponos reprends` sur le ticket le lève. Un bug qui ferait paraître un fil sans réponse à chaque passe coûte désormais trente sessions, pas des milliers.
- **Ponos dit quand aucun plafond de dépense n'est défini, propose un montant et prévient avant de l'atteindre.** `budget.daily_usd` et `budget.per_ticket_usd` valent « sans limite » par défaut, et rien ne le signalait. `ponos doctor`, le tableau de bord et Réglages → *Modèles et coûts* le disent maintenant, et la nouvelle carte *Plafonds de dépense* permet de les saisir. Le montant par jour proposé vient des 30 derniers jours : journées aberrantes écartées, la plus chère des autres plus 20 %, arrondie aux 5 $ supérieurs — le calcul est affiché. Une notification à 80 % du plafond, puis une quand il est atteint, chacune une fois par jour. Ces montants sont ceux que le CLI affiche : avec un abonnement, pas forcément ce que vous payez. Rien n'est activé à votre place. `guide/credits.md`, « Spending limits ». (PON-814)
- **Les conversations se lisent mieux : blocs de code copiables et colorés, heure des messages, chrono pendant un tour.** Un bloc de code dit son langage au-dessus et porte un bouton *Copier* à droite ; il est coloré légèrement (mots-clés, chaînes, commentaires, nombres, lignes ajoutées ou retirées d'un diff) pour les langages courants, par un petit module chargé à la demande, en suivant le thème clair ou sombre — partout où la console dessine du Markdown. Chaque réponse finit par son heure (la date complète au survol), un message envoyé la montre au survol, et une conversation sur plusieurs jours est coupée par *Aujourd'hui*, *Hier* ou la date. Pendant un tour, *Ponos travaille…* nomme l'étape en cours (*Lit un fichier*…) à côté d'un chrono qui ne redessine pas le fil ; sous `prefers-reduced-motion`, il dit les minutes. (PON-809)
- **Chaque message d'une conversation a ses actions : copier, modifier et renvoyer, réessayer, en faire un ticket.** Au survol (toujours visibles sur téléphone), *Copier* met le message dans le presse-papiers — une réponse en Markdown, sans ses étapes — et devient une coche. Votre dernier message se *modifie et se renvoie* : il revient dans le champ, et une fois envoyé il remplace l'échange, réponse comprise — la session Claude l'oublie aussi, coupée juste avant lui (`--fork-session --resume-session-at`). Un tour en erreur ou arrêté a un bouton *Réessayer*, qui renvoie le même message à sa place. *En faire un ticket* ouvre la création pré-remplie : la première ligne de la réponse en titre, la réponse en corps avec un lien vers la conversation (`/?chat=<id>`), le projet de la conversation choisi. `guide/console.md`, « What a message offers ». (PON-808)
- **Le site devient un vrai site produit : une page par fonctionnalité, des guides, un centre d'aide et le journal des versions, avec des captures et des films de la console.** the-ponos.app gagne `/product/` (le tableau, un ticket, les sessions en direct, la revue et la fusion, les récurrences, les conversations, le prompt « On », GitHub, Telegram, Slack, OpenRouter, Dokploy, Tailscale, MCP, la ligne de commande, l'application de bureau, le téléphone — chaque page avec au moins trois captures et un film, et la commande d'installation), `/guides/` (premier ticket, écrire un bon ticket, configurer un projet, les récurrences, travailler depuis son téléphone, plusieurs machines), un centre d'aide d'une question par page (`/help/questions/`, en JSON-LD `FAQPage`) et `/changelog/`, construit depuis ce fichier avec une image pour les entrées marquantes ; en anglais et en français. Les cas d'usage et les comparatifs montrent la console aussi. Chaque page a un menu Produit / Guides / Ressources et un pied de page complet, signé « Un produit Hermez » ; tout est dans `sitemap.xml` (avec `hreflang`) et `llms.txt`, et `robots.txt` ouvre le site, nommément, aux robots des assistants (GPTBot, ClaudeBot, PerplexityBot…). Les images viennent d'un tableau de démonstration, jamais d'un vrai : `node scripts/shoot-product.mjs` les refait toutes (Chrome sans fenêtre, `ffmpeg` pour les films en MP4 et GIF) — CONTRIBUTING.md, « The product pages, the guides, the help center and the changelog ». (PON-804)
- **Orca, le lecteur d'écran de GNOME, est remis comme Ponos l'a trouvé après une session qui pilote le bureau — et s'allume ou s'éteint à la demande.** La lecture des applications par AT-SPI pouvait le laisser allumé (et relancé à chaque connexion à la session graphique) : Ponos note son état avant la première session qui reçoit le computer use, et la dernière à finir le remet — réussite, échec, pause, abandon, ou démon tombé (l'état est gardé sur disque et rattrapé par l'entretien). Orca allumé avant reste allumé, et votre choix pendant une session l'emporte. Un interrupteur *Lecteur d'écran (Orca)* dans Réglages → Exécution (masqué sans GNOME) et `ponos computer orca on|off|status` ; `ponos doctor` signale Orca allumé sans session en cours et donne la commande pour l'éteindre, sans l'éteindre lui-même. (PON-797)
- **Ponos a une application de bureau : la console dans sa propre fenêtre, et sa tête dans la barre système.** `desktop/tauri/`, en Tauri 2 sur la webview du système (WebKitGTK sous Linux), empaquetée en `.deb` et en AppImage : une fenêtre à part des navigateurs, avec son lanceur, et près de l'horloge la tête du robot dans le visage de l'état de Ponos — yeux fermés quand le daemon ne tourne pas ou que la console ne répond pas, une moue quand un ticket est bloqué (leur nombre à côté, et une notification de bureau pour chaque nouveau), au travail quand des tickets sont en cours, yeux ronds quand tout va bien. Son menu dit la phrase de l'état (« Je suis bloqué : 2 tickets attendent une réponse »), l'état du daemon, liste les tickets bloqués (un clic ouvre le ticket dans la fenêtre), et offre Relancer le daemon, Lancer à l'ouverture de session et Quitter. Fermer la fenêtre la cache, relancer l'application la ramène, et elle démarre avec la session. Elle demande à la console une seule chose toutes les cinq secondes, la nouvelle route `/api/desktop`. `guide/console.md`, « The desktop app ». (PON-795)
- **Les sessions peuvent piloter les applications du bureau avec Cua Driver, quand ni une API ni Claude in Chrome ne suffisent.** Nouvelle table `[computer]` (et Réglages → Exécution → Computer use), **désactivée par défaut** : `enabled` est l'interrupteur de tout, `tickets` l'ouvre aussi aux tickets lancés par `ponos run` (sinon, seules les conversations de la console l'ont), `background` liste les applications lues par l'arbre d'accessibilité seul, `foreground` celles où pixels et clavier sont permis. Un gestionnaire de mots de passe, un terminal et la console de Ponos sont toujours refusés, par le hook des garde-fous et non par le prompt. Chaque action s'écrit dans le journal du ticket (le texte tapé n'y est pas : seulement sa longueur). `ponos computer install` pose et démarre l'unité `systemd --user` de `cua-driver serve`, que `ponos doctor` vérifie. Le prompt dit de prendre l'outil le plus direct d'abord : API ou MCP dédié, Claude in Chrome, Cua Driver en dernier recours. (PON-788)
- **Une conversation montre ce que l'assistant a créé, modifié ou supprimé.** Sous sa réponse, une petite carte par élément touché pendant le tour — ticket, récurrence, projet ou objectif : icône du projet, référence, titre, statut et l'action (créé, modifié, supprimé). La carte ouvre l'élément ; celle d'un élément supprimé est grisée, barrée et sans lien. C'est la console qui voit les écritures (le serveur MCP, ou l'API HTTP avec l'en-tête `X-Ponos-Chat`), pas le texte de la réponse ; les cartes sont enregistrées avec l'échange et reviennent à la réouverture. (PON-792)
- **Le menu de gauche se replie en une colonne d'icônes, sous la tête du robot.** Le bouton de menu de la console ne cache plus tout le menu : il le replie en une colonne étroite (react-resource-view 2.6.0, `sidebarCollapse: "icon"`), avec en haut la tête du robot seule — celle de l'icône de l'application — puis l'icône de chaque page, menu du bas compris (Machine, Réglages). Chaque icône dit son libellé au survol, la page courante reste en évidence, et un nouveau clic rouvre le menu en entier. Le pied de menu (version, synchro, rafraîchissement, thème) se cache dans la colonne. L'état ouvert ou replié est retenu d'une page à l'autre (cookie `sidebar_state`) ; sur téléphone, la barre du bas ne change pas. (PON-783)
- **Le site dit ce que Ponos coûte : rien, et ce que coûte Claude, chiffre à l'appui.** Sous la console, sur l'accueil (cinq langues), un bloc « Ce que ça coûte » : Ponos est gratuit sous licence MIT, sans offre payante ni revente d'usage ; les sessions tournent sur ton abonnement Claude Code ou ta clé API, facturés directement ; Ponos lit ta consommation réelle et ne lance rien au-delà de la limite que tu fixes (95 % par défaut). Une capture de la console de démonstration montre la dépense et le coût de chaque ticket, et un ordre de grandeur tiré de notre propre tableau : 1,48 $ le ticket en médiane, 8 sur 10 entre 0,33 $ et 8,23 $ (2 095 tickets du 5 octobre au 16 décembre 2026, au prix de l'API). Le chiffre se refait depuis n'importe quel `ponos.db` avec `scripts/ticket_costs.py --until 2026-12-17`, qui reprend la définition de l'estimation de la console. La question « Combien coûte Ponos ? » rejoint la FAQ et son JSON-LD, et `llms.txt` (PON-776).
- **Le site garde le contact avec qui n'installe pas tout de suite : une lettre des nouveautés, le flux Atom et la communauté.** En bas de l'accueil (dans ses cinq langues) et sous chaque article, un champ « Reste au courant » inscrit à la lettre de Ponos chez Brevo — une liste par langue, anglais et français, en double confirmation : l'adresse n'entre dans la liste qu'après le clic dans l'e-mail reçu, et chaque lettre a son lien de désinscription. Il s'envoie sans quitter la page (`docs/newsletter.js`), et marche encore sans script. Un lien « Communauté » mène à GitHub Discussions depuis la nav de chaque page, le menu du téléphone et le pied de page ; le flux Atom du blog est annoncé dans le `<head>` de l'accueil aussi. La politique de confidentialité dit ce que la lettre collecte, chez qui et combien de temps ; événements Umami `newsletter-signup` et `community` dans `notes/site-events.md`.
- **Le compte des pull requests ouvertes par Ponos se refait à chaque build du site.** « 721 des 780 pull requests du dépôt » — dans le hero et la section *Fait par Ponos lui-même* de l'accueil, en anglais et en français, leur JSON-LD, `llms.txt` et le README — n'est plus écrit à la main : `python3 scripts/build_blog.py` le recompte par l'API GitHub (une PR est de Ponos quand sa branche commence par `ticket/`) et écrit les deux nombres et la date du compte partout où ils paraissent. Sans réseau, ou si l'API refuse, le dernier compte connu reste.
- **Chaque article du blog finit sur la commande d'installation.** Sous chaque article, avant « À lire aussi », le site pose le même bloc qu'au bas des comparatifs : `curl -LsSf https://the-ponos.app/install | sh` avec son bouton Copier, puis « Le voir en action » (le film de l'accueil) et « Ponos sur GitHub ». Il vient de la construction du site, pas de l'article : un nouvel article l'a sans rien faire. La copie, le film et le dépôt se comptent dans Umami (`copy-install`, `see-in-action` et `outbound`, `place: install`).
- **Le site s'ouvre en français pour un navigateur en français, et retient le choix de langue.** À la première visite de the-ponos.app, d'un article du blog ou d'un comparatif, un navigateur dont la première langue est le français arrive sur la page française équivalente (`/fr/…`) ; en anglais, rien ne change. Un clic sur « EN » ou « FR » (ou « English » / « Français » en pied de page) est retenu et l'emporte ensuite sur la langue du navigateur. La redirection se fait dans le navigateur, depuis la page anglaise seulement, sans entrée de plus dans l'historique : `canonical` et `hreflang` ne bougent pas, et les robots indexent chaque page à son adresse. Le script lit les `hreflang` de la page, si bien qu'une langue de plus n'aura qu'à ajouter ses pages (PON-763).
- **Une déconnexion de Claude se voit sans attendre qu'une session meure.** Toutes les 5 minutes, le démon demande `claude auth status` — sans lancer de session ni dépenser de crédit, file vide, en pause crédit ou sous la réserve. Déconnecté (ou la date de fin `loginExpiresAt` de la connexion passée) : une seule alerte sur Telegram et Slack, avec depuis quand et combien de tickets attendent ; un rappel à 1 h puis toutes les 4 h, qui survit à un redémarrage ; une alerte « reconnecté » avec la durée de la coupure ; et, dans les trois derniers jours d'une connexion, une alerte par jour avec sa date de fin. Pendant une déconnexion, l'usage illisible n'est plus annoncé « inconnu » en plus, et le journal dit « signed out of Claude » plutôt que « out of credit ». `guide/credits.md`.
- **Plusieurs conversations côte à côte, sur la page Conversations.** La liste passe sur le côté, et à côté des panneaux (vue `tiles` de react-resource-view 2.5) : choisir une grille (1×1, 1×2, 2×2…) ou ajouter un panneau, glisser une conversation sur un panneau pour l'y ouvrir ou sur son bord pour le diviser, redimensionner, déplacer et fermer les panneaux. Chaque panneau est la conversation entière — historique, modèle, barre de message, pièces jointes, réponse en direct — et un message tapé dans l'un ne part que dans celui-là : deux conversations répondent en même temps. Une conversation n'est jamais ouverte dans deux panneaux. La disposition est gardée dans le navigateur ; sur téléphone, un panneau à la fois derrière des onglets. Recherche, renommage, suppression (qui ferme son panneau) et *Nouvelle conversation* (ouverte dans un panneau) restent. `guide/console.md`, « Conversations ».
- **Une page « Journal » dans la console : ce qui s'est passé dans Ponos, du plus récent au plus ancien.** Un fil par jour (Aujourd'hui, Hier, la date) construit avec la vue `feed` de react-resource-view 2.4 : une icône par type, une phrase courte, l'id public du ticket (`PON-123`), le projet et l'heure relative ; un clic ouvre le ticket. Il montre les tickets créés (à la main, par une récurrence, depuis une idée), les changements de statut, les sessions lancées, terminées, bloquées ou échouées (durée, coût, raison), les pull requests ouvertes ou fusionnées, les validations automatiques, les commentaires, les récurrences déclenchées, les idées proposées et les ajouts, remplacements et révocations du coffre — le nom de l'entrée seulement, jamais une valeur. Filtres : projet, type d'événement, période ; la page se met à jour quand le tableau bouge. Même liste en `GET /api/activity`. Les changements de statut, écrits nulle part jusque-là, le sont désormais (`ticket_moves`) : ceux d'avant ne sont pas reconstitués.
- **`ponos migrate` : déménager Ponos tout entier, d'un portable au serveur et retour.** `ponos migrate export` écrit l'installation entière dans une seule archive privée — `ponos.db` (tickets, historique, récurrences, idées, mémoire, skills, Contexte, conversations), le coffre et sa clé, les fichiers des pages et de la bibliothèque, `config.toml` — et refuse tant qu'une session tourne ou que le démon est lancé. `ponos migrate import` remplace l'installation d'arrivée (refusé tant que son démon ou sa console tourne), range ce qu'il remplace dans `before-migration-<date>/`, garde les clés propres à la machine (`workspace_root`, l'adresse de la console, `[machine]`, `[browsers.*]`), oublie le chemin des projets que GitHub saura recloner, et laisse Ponos **en pause**. `ponos migrate check` dit ce qui bloque, les worktrees qui portent du travail non poussé, et chaque récurrence avec son heure — en signalant celles, comme les pages de Contexte, skills et mémoires, qui parlent encore de Claude in Chrome ou d'un `deviceId`. La procédure, sa liste de contrôle et le retour arrière : `DEPLOY.md`, « Move an installation here ».
- **« Débloquer sur la machine », depuis un ticket qu'une page a arrêté.** Sur la carte d'un ticket *Navigateur bloqué* (CAPTCHA, connexion, vérification), à côté de **Débloquer**, un bouton **Débloquer sur la machine** — pour un admin, et seulement pour un blocage navigateur. Après la confirmation de la page Machine (tailnet, code TOTP s'il y en a un), Ponos réserve le profil du blocage pour vous, au nom du ticket — aucune session ne peut l'ouvrir pendant ce temps —, lance Chromium avec ce profil sur le bureau du conteneur, directement à l'URL du blocage, et affiche le bureau dans un panneau par-dessus le tableau (plein écran possible), sous un bandeau qui rappelle le motif et ce que la session demandait. **J'ai fini, relancer** ferme proprement ce Chromium, libère le profil, commente le ticket (« Débloqué sur la machine, dans le profil de navigateur `hermez` … ») et le remet en *Prêt* ; **Annuler** libère le profil sans rien dire et laisse le ticket bloqué. Panneau fermé sans l'un ni l'autre : le même bouton le rouvre, et le profil est rendu aux sessions après `[machine] unblock_minutes` (15 min par défaut) ; le ticket reste bloqué. `guide/console.md`, « Unblocking a ticket on the machine ».
- **Ponos sur un serveur, joignable par le tailnet seul : `compose.yaml` et `DEPLOY.md`.** `docker-compose.yml` devient `compose.yaml`, à trois services qui démarrent tels quels par `docker compose up -d` ou en service Compose dans Dokploy, sans port publié ni domaine : `ponos` ; `docker` (`docker:dind`, jamais le socket de l'hôte), dont Ponos partage le réseau — `docker` et `docker compose` sont dans l'image, une base qu'un projet publie répond sur `localhost`, et les clones comme les worktrees se montent aux mêmes chemins ; `tailscale`, en mode userspace, qui sert la console en HTTPS sur `https://<TS_HOSTNAME>.<tailnet>.ts.net` et dont le proxy SOCKS5 est la seule sortie des navigateurs — par l'exit node `TS_EXIT_NODE` chez soi, pendant que Claude, npm et git sortent par la connexion du serveur. Le proxy (`PLAYWRIGHT_MCP_PROXY_SERVER`) vaut pour les sessions, le lanceur du bureau et la page Machine, et WebRTC y est tenu. `.env.example` commente chaque variable sans valeur ; `DEPLOY.md` dit le tailnet (tag, ACL, clé, exit node), le déploiement Dokploy, le premier démarrage (Claude Code, clé SSH et `gh`, les comptes dans chaque profil), la mise à jour, la sauvegarde par Volume Backups et la restauration.
- **La page Machine : le bureau et un terminal du conteneur, dans la console.** *Machine*, en pied de menu, montre le bureau XFCE du conteneur (noVNC, relayé par la console elle-même vers le VNC du conteneur : même adresse, même connexion, aucun port VNC publié) — mis à l'échelle ou redimensionné à l'onglet, plein écran, presse-papiers dans les deux sens, un champ pour taper depuis un téléphone — et un terminal (xterm.js sur un pseudo-terminal, raccroché à la fermeture). **Ouvrir le profil Cardona / Hermez** prend le profil de navigateur comme une personne, l'ouvre dans Chromium sur le bureau et le rend à la fermeture de sa fenêtre (ou par **Rendre**, ou après quatre heures) ; un profil tenu par une session n'est pas proposé. Les deux portes donnent toute la machine : réservées aux admins, ouvertes seulement depuis la machine ou le tailnet (boucle locale, `100.64.0.0/10`, `fd7a:115c:a1e0::/48`, jamais par Funnel ; d'autres réseaux par `[machine] networks`), après une confirmation qui donne un passe à usage unique d'une minute, avec un code TOTP si `ponos machine totp` en a tiré un (gardé dans le coffre, `PONOS_MACHINE_TOTP`). Chaque ouverture est consignée — qui, quand, quelle porte, d'où — dans `ponos.db` et listée sur la page. `ponos doctor` vérifie que le bureau répond. La console parle désormais WebSocket (dépendance `wsproto`). `guide/console.md`, « The Machine page: the desktop and a terminal ».
- **Les profils de navigateur, un utilisateur à la fois.** `[browsers.<nom>]` déclare un profil Chromium (son dossier, et l'identité qui y est connectée : `cardona` pour Salvador, `hermez` pour Rémy Martinez). Un ticket qui écrit `Navigateur : hermez` reçoit un serveur MCP `browser-hermez` (Playwright MCP sur ce dossier) à la place de Claude in Chrome : choisir son navigateur, c'est choisir son serveur, plus de deviceId. Le profil est pris avec la place du ticket et rendu à la fin de son travail, quelle qu'elle soit ; un ticket dont le profil est pris attend en *Ready* (« en attente : le profil de navigateur … est pris ») et les suivants passent devant. Une session arrêtée par un CAPTCHA, une connexion, une vérification ou une limite le dit (`CATEGORY: browser`, `PROFILE:`, `URL:`) : la carte affiche **Navigateur bloqué**, la page du ticket le profil et un lien vers la page. `ponos doctor` vérifie Playwright MCP et le dossier de chaque profil. Voir guide/configuration.md, « Browser profiles ».
- **L'image Docker porte un navigateur et un bureau.** En plus du runner, de la console, de Claude Code, de git, `gh`, Node et npm, l'image contient Chromium (le paquet Debian), piloté par Playwright MCP (`ponos-browser-mcp <profil>`, un serveur par session, en stdio, toujours affiché, jamais headless), un écran TigerVNC, un bureau XFCE et noVNC, qui n'écoute que la boucle locale du conteneur. Les profils se nomment par `PONOS_BROWSER_PROFILES` (`cardona hermez`) : un dossier chacun sous `/data/profiles` et un lanceur sur le bureau (`ponos-browser <profil>`) ; les verrous qu'un conteneur tué laisse sont effacés au démarrage. supervisord relance seul chaque programme qui s'arrête — démon, console, écran, bureau, noVNC —, toujours sous l'utilisateur `ponos`, jamais root. `docker-compose.yml` ajoute les volumes des profils, des clés SSH et des caches (npm compris), un nom d'hôte fixe, `shm_size` et un délai d'arrêt ; la configuration globale de git est gardée sur `/data`. Les sessions ne reçoivent pas encore ce navigateur. `guide/server.md`, « The browser and the desktop » et « What a container answers instead of the machine ».
- **Validated ne fusionne que le commit qui a été relu.** Le runner retient le commit de tête de la pull request quand le ticket passe en *In review* (et après chacun de ses propres pushes : rebase, résolution, correction de CI). Si, à la validation, la PR a reçu un autre commit, elle n'est pas fusionnée : le ticket revient en *In review* avec un commentaire qui donne les deux commits, et le nouveau est celui à relire. Une CI rouge ou encore en cours empêchait déjà la fusion ; c'est inchangé. Sans commit retenu (ticket arrivé en revue avant ce changement), la fusion se fait comme avant. `guide/tickets.md`, « Validated, and what it sets off ».
- **« Rebaser, résoudre et corriger » sur un ticket arrêté avant sa fusion.** Un ticket bloqué par un job rouge sur sa pull request, la CI locale, une base qui bouge trop, une fusion refusée (branche en retard ou en conflit), des conflits inachevés ou à trancher, ou des reprises CI épuisées propose ce bouton avant « Relancer tel quel » — sur sa carte, dans sa discussion et dans la série « Débloquer » ; jamais pour la facturation GitHub (`ci.billing`) ni pour un accès ou une question. Un clic écrit la décision sur le ticket (« Décision : rebaser, résoudre et corriger », avec qui l'a demandé), la pull request et une mission standard — rebaser sur la base à jour, résoudre les conflits en gardant l'intention du ticket et ce qui a été fusionné depuis, lancer la CI locale et corriger les jobs rouges d'après leurs logs, dire quand c'est la base qui est rouge, nommer dans le rapport les fichiers résolus et les jobs corrigés — puis remet le ticket en *Prêt* : places, crédits et pause s'appliquent comme à tout ticket prêt, et il repasse par la validation puis la fusion. Sur un conflit à trancher, un champ facultatif « Consigne pour le conflit » est transmis à la session. Deux tentatives au plus par ticket : ensuite le bouton dit « Déjà tenté 2 fois » et la décision est refusée. Aussi `fix` dans `POST /api/tickets/<id>/decision` et `apply_solution` du MCP, et `ponos fix <ticket> [--choice "…"]`. `guide/tickets.md`, « Rebase, resolve and fix ».
- **Coffre : « Tous les projets », cochée par défaut.** Le formulaire *Nouvelle entrée* du coffre (Contexte → Coffre-fort) a, au-dessus des projets, une case **Tous les projets** cochée d'office : la liste est masquée et l'entrée est donnée aux sessions de tous les projets, y compris ceux créés ensuite et « Sans projet ». Décochée, on choisit les projets comme avant ; décochée sans rien choisir, le formulaire refuse d'enregistrer. La liste des entrées et la fenêtre *Projets* d'une ligne disent et changent la même chose. Le coffre le garde en `["*"]`, scellé avec la valeur comme une liste : une ligne élargie à la main dans `vault.db` ne s'ouvre plus. Les variables propres au runner ne sont jamais données. L'API applique « tous les projets » quand `projects` manque à une nouvelle entrée (`["*"]` le dit aussi, `[]` reste « aucun ») ; la CLI a `ponos vault set … --all-projects`. Les entrées existantes gardent leur liste ; celles autorisées pour aucun projet restent signalées, et l'avertissement propose **Autoriser pour tous les projets**, après confirmation. Le journal de l'entrée consigne chaque passage. `guide/configuration.md`, « Ponos's own vault: Context → Vault ».
- **Mettre Ponos en pause tout entier, depuis la console, la CLI ou le MCP.** Un bouton **Pause** à côté des places, en haut du tableau, avec un menu pour le mode et la durée : **Ne plus rien lancer** (les sessions en cours vont au bout) ou **Tout arrêter maintenant** (confirmation ; chaque session en cours est mise en pause par le chemin du bouton d'un ticket — travail sauvegardé, ticket en « En pause » — et ces tickets reviennent en « Prêt » à la reprise), jusqu'à reprise manuelle, 1 h, demain 9 h ou une date. Pendant la pause, le démon ne lance aucune session (tickets prêts, « On », réponses aux commentaires, recherche d'idées planifiée, « Lancer maintenant ») et ne fusionne ni ne publie rien ; les récurrences créent encore leurs tickets, qui attendent la reprise, et la conversation de la console reste utilisable. L'état est gardé dans `pause.json` du répertoire d'état : il survit à `ponos service on`, et la reprise est automatique à l'échéance. Un bandeau sur toutes les pages (depuis quand, jusqu'à quand, combien de tickets prêts attendent, **Reprendre**), ⏸ dans le titre de l'onglet, un badge sur l'app installée, les cartes prêtes « en attente de la reprise de Ponos », *Mettre Ponos en pause* / *Reprendre Ponos* dans la palette. La pause et la reprise sont annoncées sur le bureau et les canaux. `GET /api/runner`, `POST /api/runner/pause` {mode, until}, `POST /api/runner/resume` ; `ponos pause [--now] [--until …]`, `ponos resume` sans ticket, et `ponos status` dit la pause ; outils MCP `pause_runner` et `resume_runner`. `guide/console.md`, « Pausing Ponos ».
- **`ponos stop` : mettre en pause ou abandonner une session depuis le terminal.** `ponos stop <ticket>` (PON-123, id court ou long) arrête la session en cours, sauvegarde le worktree dans un commit sur sa branche, commente le ticket et le passe en « En pause » — le chemin même du bouton de la console, sans sa connexion. `--abandon` abandonne le ticket et supprime son worktree (confirmation, sauf `--yes`) ; `--all` met en pause toutes les sessions après avoir listé lesquelles (confirmation, sauf `--yes`) ; sans argument, la commande liste les tickets en cours (id, titre, projet, depuis combien de temps) et n'arrête rien. Un ticket qui n'est pas en cours est refusé avec un code de sortie non nul. `ponos resume <ticket>` remet un ticket en pause dans « Prêt », et l'aide de `move` renvoie vers `stop`. `guide/tickets.md`, « Acting on other tickets from an `On` prompt ».
- **Un statut « En attente » : les tickets programmés ou qui attendent d'autres tickets, à part de « Bloqué ».** *Bloqué* veut dire qu'un humain doit intervenir ; un ticket dont le moment n'est pas venu — une date encore devant lui, ou des tickets « Après » ni terminés ni validés — va désormais dans la colonne **En attente** (`waiting`), entre Brouillon et Prêt, au lieu de rester dans Prêt sans qu'on voie ce qu'il attend. Le runner ne le prend jamais ; le démon regarde la colonne toutes les dix secondes et le passe seul en *Prêt* quand sa date est passée et que tout ce qu'il attend est *Terminé* ou *Validé*. Si un ticket attendu est **abandonné**, il passe en *Bloqué* avec la cause `ticket.after-cancelled` (« PON-36 a été abandonné ») et la question : retirer la dépendance, ou l'abandonner aussi. La carte dit ce qu'il attend — « Commence le … », « Attend PON-36 (en cours) », chaque ticket cliquable — et la page du ticket a **Attend**, où l'on ajoute (par son id) ou retire une dépendance. Créer un ticket prêt avec une date future ou des dépendances non finies le met directement en attente ; poser une date ou une dépendance sur un ticket prêt aussi ; retirer la date (*Lancer maintenant*) ou la dernière dépendance le rend prêt aussitôt. Une boucle (A → B → A) est refusée, la boucle dite. Les dépendances se posent partout : `after` dans `POST /api/tickets` et `POST /api/tickets/<id>/after`, dans `create_task` et `update_task` du MCP, `ponos edit <ticket> --after PON-36,PON-35` (et `ponos show` les dit). Les colonnes *En attente*, *Bloqué* et *En pause* restent affichées même vides. La migration `tickets_wait` passe en attente les tickets prêts dont la date est à venir ou qui attendaient un ticket non fini. Les prompts « On » marchent comme avant, mais pour enchaîner des tickets on préfère désormais une dépendance. `guide/tickets.md`, « A ticket that comes after another » et « What is not Blocked ».
- **Archiver un projet, sans le supprimer.** Le menu « … » d'un projet (sa carte, sa ligne, sa page) a **Archiver** et **Désarchiver**. Un projet archivé quitte la liste des projets — le filtre **Archivés**, à côté du type et de l'ordre, les remontre, avec leur nombre et un badge discret *Archivé* — et n'est plus proposé dans les sélecteurs (nouveau ticket, récurrence, objectif, filtre *Projet* du board, nouvelle idée, déplacer un ticket), tout en restant affiché là où il est déjà nommé. La recherche d'idées l'ignore (passages planifiés et bouton), ses idées déjà proposées restent lisibles ; ses récurrences laissent passer leurs occurrences sans créer de ticket, ce que leur activité et la liste des récurrences disent (« projet archivé »), et repartent à leur prochain moment une fois désarchivé. Rien n'est perdu ni bloqué : ses tickets, leur historique et ses statistiques restent visibles, un ticket déjà prêt tourne. C'est une case `Shelved` sur la page du projet (migration `projects_can_be_shelved`, décochée partout), distincte de la corbeille, toujours refusée. `POST /api/projects/<id>` prend `shelved` ; l'outil MCP `update_project` prend `archived`, et `list_projects` le dit. `guide/board.md`, « Archiving a project ».
- **Modifier, déplacer, commenter et supprimer un ticket existant depuis le MCP, et le « On » depuis la CLI.** Quatre outils MCP, par les mêmes chemins que la console : `update_task` (titre, mission, « On », priorité, modèle, validation, projet, type, sous-type, date — un champ absent ne change pas, un champ vide l'efface ; tout est vérifié avant la moindre écriture, et un ticket en cours garde son titre, sa mission, son type, son sous-type et son projet), `move_task` (draft, paused, blocked, review, failed, cancelled, avec `from` contre une course ; jamais vers ready, validated ou done, qui restent `launch_task` et `apply_solution`), `comment_task` et `delete_task` (en deux temps comme `launch_task` : sans `confirm`, rien n'est écrit ; refusé sur un ticket en cours). Un « On » écrit après coup part du statut du moment : le prochain changement le déclenche, même si le démon n'avait pas encore regardé le ticket. CLI : `ponos on <ticket> "<prompt>"` (vide : efface) et `ponos edit <ticket> --title/--body/--on/--priority/--model/--validation/--project/--type/--subtype/--at`. `guide/console.md`, « What Claude can do with it ».
- **Un id public court par ticket : `PON-142`.** Chaque ticket porte, en plus de son id de 32 caractères, un numéro qui se suit, préfixé par son projet — `PON-142`, `BA-37` ; un ticket sans projet est `T-12`. La numérotation est **par projet** (le préfixe dit déjà le projet, un compteur global ferait des trous incompréhensibles) et le numéro est écrit à la création, dans la transaction qui écrit le ticket : deux tickets créés en même temps (console, CLI, récurrence, « On », import) ne se partagent jamais un numéro. Un ticket qui change de projet garde son id, et le nouveau projet ne réutilise jamais un numéro déjà donné. Les tickets existants sont numérotés une fois, projet par projet, dans l'ordre de leur création. Le préfixe est un réglage du projet (`prefix` de ses réglages) ; sans choix, il est tiré du nom — deux à quatre lettres, unique entre projets — et gardé. L'id s'affiche juste après le titre (carte du board, vue du ticket, listes, séries, objectifs, palette) et **un clic le copie** (« Copié »). Il est accepté partout où l'on désigne un ticket, sans tenir compte de la casse — `ponos show|move|comment|logs|schedule pon-142`, l'API de la console (`/api/tickets/PON-142`), le MCP — à côté de l'id complet et des huit derniers caractères ; les notifications, la sortie de la CLI, le contexte des sessions et des « On » le disent aussi, pour que l'assistant l'emploie dans ses messages à la place de l'id long.
- **Une vue Agenda sur le board, et des colonnes à masquer dans la Liste.** Le sélecteur de vues du tableau de bord dit désormais **Board | Liste | Agenda** — *Board* dans toutes les langues (il disait « Tableau » en français, tout comme la barre du bas sur téléphone et le titre de la section). **Agenda** pose les tickets sur le jour et l'heure où ils sont programmés (`Scheduled`), sur le calendrier de react-resource-view : la semaine en cours d'abord, et *Jour* et *Mois* à côté ; un ticket sans date n'y est pas, un clic sur un ticket l'ouvre dans sa fenêtre comme depuis une carte. Les prochains passages des récurrences actives y sont aussi, en violet avec ↻, et s'ouvrent sur leur récurrence. La vue choisie est gardée comme les deux autres (`&variant=calendar`). Sur la **Liste**, le menu **Champs affichés** de react-resource-view cache et remontre les colonnes, choix gardé par le navigateur. La console passe à react-resource-view 2.2.0 et react-data-form 0.5.0. `guide/console.md`, « Three views of the same tickets ».
- **Exporter un Ponos, et l'importer ailleurs.** **Réglages → Export & import** (une page d'administrateur) écrit tout Ponos dans une archive, `ponos-export-<date>.zip` : un `manifest.json` (version du format, version de Ponos, date, catégories et nombre d'éléments) et un JSON par catégorie, cochées une à une — réglages (`config.toml`), projets et leurs réglages, contexte et agents, mémoires, objectifs, récurrences, idées, skills, tickets (corps, résultat, journal, statut, commentaires, historique) et, **décochées par défaut**, les conversations avec l'assistant. **Jamais le coffre-fort ni un secret**, sans case possible : l'archive ne porte que leurs **noms**, listés à la fin pour savoir quoi ressaisir. L'import montre d'abord un aperçu (catégories, nombres, conflits), puis **fusionne** (ajoute ce qui manque, ne remplace rien, liste les conflits) ou **remplace** — après confirmation et une copie de `ponos.db` à côté d'elle. Rien ne se lance : un ticket prêt, en cours ou validé arrive en brouillon, son « On » part du statut d'arrivée, les récurrences arrivent désactivées. Une archive d'un format plus récent est refusée avec les deux versions. `POST /api/export`, `POST /api/import` ; `ponos export [--tickets/--no-tickets] [--conversations] [-o fichier]` et `ponos import <archive> [--dry-run] [--replace]`. `guide/installation.md`, « Export and import ».
- **Relancer un ticket depuis une étape de sa session.** Dans le journal d'un ticket, « Relancer depuis ici » sur une étape (une phrase de l'agent ou un appel d'outil) remet le ticket en *Ready* : sa prochaine session part de la conversation jusqu'à cette étape, sans la suite, puis d'un message facultatif (« cette fois, fais plutôt… »). Elle est faite par Claude Code (`--resume … --fork-session --resume-session-at <message>`) : la session d'origine reste intacte et lisible, le nouveau run dit de quelle étape de quel run il part, l'étape porte le numéro des runs qui en sont partis, et la liste des runs marque la branche courante. **Les fichiers ne sont pas remis en arrière** : le worktree et la branche restent tels que la session d'origine les a laissés, ce que la fenêtre dit avant de confirmer et ce que la nouvelle session apprend en premier. Chaque étape garde désormais le message de session où elle se termine (migration `runs_branch_off`) ; `POST /api/runs/<run>/fork`. Voir `guide/tickets.md`, « Starting again from one step of a session ».
- **Programmer un ticket pour plus tard.** Le champ `Scheduled`, que le runner respectait déjà (un ticket prêt attend ce moment, un ticket validé n'est publié qu'à ce moment), se pose enfin partout : *New ticket* a un champ **Programmé pour** avec ses raccourcis (*dans 1 h*, *ce soir*, *demain matin*, *après-demain*, *lundi prochain*) et un sélecteur date + heure dans le fuseau du navigateur ; la vue d'un ticket le modifie tant qu'il n'est pas terminé, dit « Prévu le … » et, prêt ou validé, offre **Lancer maintenant**, qui retire la date (la carte dit déjà « en attente : prévu pour le … »). L'API prend `scheduled` dans `POST /api/tickets` et a `POST /api/tickets/<id>/scheduled` (`""` pour retirer la date) ; l'outil MCP `create_task` prend `scheduled` ; la CLI a `ponos schedule <ticket> <quand>` et `ponos move <ticket> ready --at <quand>`, avec des formes simples (`demain 9h`, `lundi 9h`, `+2h`, `+2d`). Une date passée est refusée. Le filtre *Autres › Prévu* du board garde les tickets dont la date est à venir. `guide/board.md`, « The tickets database ».
- **Corriger un ticket pendant qu'il tourne.** Un message envoyé depuis la console (vue du ticket) ou depuis Telegram et Slack à un ticket dont la session tourne est donné à l'agent au lieu d'attendre le passage suivant : en **correction** (`steer`, par défaut), à la fin du tour en cours, sans arrêter le travail, ou **à la suite** (`follow`, `mode` de `POST /api/tickets/<id>/talk`), quand l'agent a fini ce qu'il faisait et avant la clôture. Le message apparaît dans le journal du run, à sa place. Sans session qui tourne, le commentaire est écrit comme avant. Voir `guide/tickets.md`, « Correcting a ticket while it runs ».
- **Des garde-fous en code, avant l'outil.** Une table `[guards]` dans `config.toml` — et dans le `.ponos.toml` d'un projet, lu sur sa base — dit ce qu'une session ne peut pas faire : chemins en lecture seule (`read_only`) ou interdits (`forbidden`), commandes interdites (`commands`, des expressions régulières), et trois gestes git (push sur `main`/`master`/la branche de base, push forcé, suppression de branche) refusés sauf si `allow_git` les nomme. Un hook `PreToolUse` de Claude Code (`ponos hook pre-tool-use`) les applique : l'agent reçoit la raison et change de méthode, le refus devient une ligne « Guard » du journal du ticket, et les réglages du projet (`guards` dans `GET /api/projects/<id>/settings`) listent les règles et les derniers refus. Les règles d'un projet ne s'appliquent qu'à lui. `guide/safety.md`.

### Changed

- **L'accueil du site est plus court et plus rythmé.** the-ponos.app tient à un peu plus de la moitié de sa hauteur : la promesse, les quatre gestes, la preuve, les quatre sortes de tâche, la console, le prix, l'installation et une FAQ de quatre questions. Ce qui entoure les tickets, les intégrations, WSL et Dokploy sont sur les pages Produit, Guides et Docs, que l'accueil lie ; deux bandes au thème inversé (la preuve, l'installation) et trois grands chiffres pour le prix ; l'orange reste aux actions principales, les autres liens sont soulignés. Dans les cinq langues. (PON-830)
- **the-ponos.app has one menu everywhere**, landing pages included: Product, Guides and Resources, then Docs, Community, Star, language, theme and an orange **Install** button. The one-page anchors left the menu — the sections are still on the home —, and on a narrow screen it folds behind a button instead of running off the edge.
- **La console et le site reprennent le dernier Brand Assets.** Tous les contrôles — boutons de toutes tailles, champs, sélecteurs, puces à cocher d'un clic, onglets — ont le même angle, sans pilule ; une case à cocher un angle un peu plus serré. En clair, le rouge des erreurs et l'ambre des avertissements sont plus soutenus, et l'entrée active d'un menu a un fond plus léger : les deux se lisent mieux. the-ponos.app s'ouvre en sombre quel que soit le réglage du système ; le choix clair ou sombre fait avec son bouton reste respecté. (PON-824)
- **Une carte du tableau dit d'abord son projet et son sous-type, au-dessus du titre.** Une petite ligne porte l'image et le nom du projet — toujours un lien vers sa page, coupé s'il est long — puis la pastille du sous-type ; la ligne du bas ne garde que la priorité, la CI, l'âge, la durée et le coût. Une carte en cours n'a plus de robot animé : elle dit toujours ce que fait la session. Et un titre ne répète plus son projet : créé « Hermez — Faire X » dans le projet Hermez (console, MCP, idée, découpage), le ticket s'appelle « Faire X » ; sur les cartes d'avant et celles des récurrences, ce début est seulement masqué. (PON-825)
- **Un projet se modifie à un seul endroit : son onglet *Réglages*.** Le menu « … » de sa page et le tiroir *Modifier* ont disparu. *Réglages* s'ouvre sur le projet lui-même — image et couverture, nom, description, type, site, identifiant —, puis son **dépôt GitHub**, avec un lien pour l'ouvrir, et son dossier local, vérifiés pendant la frappe ; *Diagnostiquer* est dans la carte Diagnostic, et la dernière carte montre deux boutons, **Archiver le projet** et *Supprimer le projet*. Les cartes sont rangées sous cinq titres. Un membre ouvre désormais l'onglet pour ce qu'il pouvait déjà faire depuis le menu ; les autres réglages et la suppression restent aux administrateurs. L'ancienne adresse du formulaire ouvre *Réglages*. `guide/console.md`, « A project's settings ». (PON-823)
- **Le bilan d'un projet rejoint ses tickets.** Plus d'onglet *Bilan* : une ligne au-dessus de la liste dit les chiffres de la période et se déplie sur les objectifs, les graphiques, les périodes et l'export CSV. Elle garde sa hauteur pendant que les chiffres arrivent : les tickets ne bougent pas. Sur téléphone, elle est sous la liste. `&tab=report` ouvre toujours le bilan, déplié. (PON-823)
- **Un ticket en revue se lit et se décide au même endroit : l'onglet « Décider » rejoint « Résultat ».** Il n'y a plus que quatre onglets — *Résultat*, *Mission*, *Discussion*, *Activité* — et plus besoin d'aller et venir entre le résultat et les choix : au pied du résultat, une ligne reste collée au bas de l'écran pendant la lecture (*À décider*, l'état de la CI, **Décider**) et se déplie sur le panneau de toujours — ce que la session a livré, les choix numérotés, leurs champs, le modèle. Sur téléphone, il s'ouvre en feuille le long du bas, les onglets restant visibles au-dessus. Les touches 1 à 9 choisissent quand il est ouvert, sauf dans un champ. Le « ! » de la décision attendue passe sur l'onglet *Résultat* ; le bouton **Décider** du bandeau et celui des cartes ouvrent le résultat avec les choix dépliés, comme les liens et notifications en `&tab=decide`, qui continuent de marcher. Un choix envoyé, la ligne disparaît et le résultat reste ; un ticket renvoyé au travail montre sa discussion, puis sa session dès qu'elle démarre. La vue en série ne change pas. (PON-807)
- **Fiche projet sur mobile : le ticket en cours se lit, et « Nouveau ticket » s'ouvre, sans faire défiler.** Trois onglets (*Tickets*, *Idées*, *Plus* — *Bilan*, *Récurrences*, *Contexte* et *Réglages* y sont, et par leur adresse), cibles de 44 px ; les tickets s'ouvrent en **liste** (titre sur toute la largeur, statut à côté, filtre *Statut* près de la recherche) tant que vous n'avez pas choisi les colonnes ou l'agenda — ce choix est ensuite gardé ; une notification non lue d'un autre projet tient en une ligne (projet, ticket, *Détails*), le message complet restant dans la cloche. (PON-801)
- **Ponos has a new face: a small machine with an LCD.** The head with a flame is gone. The logo, the
  robot of the console and the one of the site are now one orange appliance whose screen is a
  liquid crystal display — a face in pixels, dark on a grey-green ground on a light page, lit from
  behind on a dark one — with a lamp that turns green when a pull request is open, red when a
  ticket is blocked and goes out when the queue is empty. Every state moves frame by frame, as an
  LCD does. The installed app, the dock, the notifications and the desktop app show the same
  appliance as an object, in matter; the tab, the site and the share cards changed with it.
- **Les tickets d'un projet montrent d'abord le travail en cours et ce qui bloque.** Dans l'onglet Tickets d'un projet, une bande **Travail actif**, sous la recherche, nomme les tickets **En cours** et **Bloqué** — un bloqué avec sa cause —, même parmi des centaines de tickets terminés : un titre ouvre le ticket, le nom d'un statut filtre la liste sur lui. Elle suit la recherche, et ne s'affiche ni quand les filtres choisissent déjà les statuts, ni quand rien n'est en cours ou bloqué. En **Colonnes**, ces deux colonnes ressortent quand elles ont des tickets (fond de carte, bordure neutre, une icône à côté du nom, jamais la couleur seule) et le tableau s'ouvre sur la première. **Statut** et **Priorité** sont sur la ligne de la recherche, à toute largeur, et le sélecteur Colonnes / Liste / Agenda s'appelle **Affichage des tickets**, sous « Tickets du projet », distinct de celui des projets. Statuts, ordre et transitions ne changent pas ; le tableau global non plus. `guide/console.md`. (PON-799)
- **La fiche d'un projet s'ouvre sur ses tickets.** Sur un écran d'ordinateur (1440 × 960), en pleine page comme dans le panneau de la vue Colonnes, les premiers tickets se lisent sans défiler : l'en-tête tient en une ligne — l'icône et le nom, où en sont ses tickets (« 3 tickets · 1 à lancer · 1 en cours »), un lien discret vers le dépôt, le bouton **Nouveau ticket** (le projet déjà choisi) et un menu « … » qui réunit Modifier, Changer l'image, Diagnostiquer, Archiver et Supprimer. Sous les onglets viennent la recherche et les filtres, puis les tickets. Les objectifs, les statistiques, leurs périodes et l'export CSV passent dans un nouvel onglet **Bilan** (`&tab=report`), demandé seulement quand on l'ouvre : le tableau ne saute plus quand les chiffres arrivent. L'identifiant et le chemin local, avec leurs boutons de copie, sont dans Réglages → **Informations du projet**. La grande couverture de remplacement disparaît : une couverture choisie reste, en bandeau fin. Quand les vérifications de santé connaissent un problème sur ce projet, l'en-tête l'affiche à côté de Nouveau ticket, « 1 problème connu », et son diagnostic s'ouvre d'un clic. `guide/console.md`. (PON-798)
- **Le site montre la console d'aujourd'hui, au thème Orbite.** Le film de l'accueil et le GIF du README sont retournés sur la console refondue — menu replié en icônes sous la tête du robot, board qui défile d'une colonne à l'autre en suivant la carte —, en clair et en sombre ; les captures de la console (board, ticket, statistiques, idées, objectifs, récurrences, coûts), celles des cas d'usage, de la page sécurité et de la première connexion du guide sont refaites, et la galerie de l'accueil gagne un onglet *Conversations* : deux conversations côte à côte, l'une sur ses suggestions, l'autre avec la carte du ticket qu'elle a écrit. `scripts/shoot-console.mjs` refait ces captures sur le board de `scripts/demo.py`. L'accueil (cinq langues), le README et `llms.txt` parlent des conversations côte à côte, des suggestions et des cartes, du computer use avec Cua Driver et de Ponos entier en `docker compose` ; l'image de partage et la scène de la mascotte prennent les neutres froids et la police de titre d'Orbite, et la page 404 aussi.
- **Le site se lit et se touche sur téléphone.** Sur the-ponos.app, à 375 px, chaque lien et chaque bouton offre une zone de 44 × 44 px au moins, à 8 px du suivant (73 des 77 étaient plus petits). La barre du haut garde un bouton *Install* / *Installer* toujours visible et range les sections, le blog, les comparatifs, la documentation et la langue dans un menu ; elle ne déborde plus de l'écran. La liste de la documentation et le pied de page passent en lignes pleine largeur, les onglets des captures en pastilles, et plus rien de ce qui se lit n'est sous 14 px. Le film de la console est cadré, à chaque geste, sur ce qui compte — le titre tapé, la carte au travail, la colonne *In review* et son coût, la décision — à peu près à sa taille réelle au lieu d'un tableau réduit et illisible. `tests/test_site.py` mesure tout cela dans un navigateur ; captures avant / après dans `notes/site-mobile-cibles-2026-12/` (PON-781).
- **Le site se titre avec les mots qu'on cherche : Claude Code, kanban, tickets.** Sur the-ponos.app, l'onglet et les aperçus de partage (`og:`, `twitter:`) disent « Ponos — Kanban board that runs Claude Code on your tickets » (« Ponos — le kanban qui lance Claude Code sur tes tickets » en français) au lieu du slogan, qui reste le grand titre et ouvre la description ; celle-ci, d'environ 150 caractères, dit Claude Code, les tickets d'un kanban, sur ta machine, open source, et rien ne part sans ton oui. L'index du blog suit (« Claude Code on your tickets — the Ponos blog »), comme la première ligne de `llms.txt`. Les données structurées de l'accueil déclarent Hermez (`Organization`) et le site (`WebSite`) à côté de l'application, reliés par leur `@id`, et la section de la console s'intitule « A board of its own for Claude Code. » (PON-768).
- **Le site s'ouvre sur la console, et son bouton principal installe.** Sur the-ponos.app, le premier écran montre le film de la console à la place de la carte du robot — Ponos reste en petit dessous, et passe de *Prêt* à *Au travail* puis *De retour pour ton oui* au rythme du film. Le sous-titre dit ce que ça apporte (« Ton backlog avance pendant que tu fais autre chose. Rien ne part sans ton oui. »), Claude Code reste nommé juste dessous. Le bouton principal copie la commande d'installation et le dit sur lui-même ; sur téléphone, il propose de s'envoyer le lien (partage du téléphone, ou un mail prérempli). *Le voir en action* passe en second, et une ligne de preuve suit : 663 PR sur 716 ouvertes par Ponos · MIT · tourne sur ta machine. Le tout tient dans le premier écran, en 1440 × 900 comme en 375 × 812, et la page pèse toujours environ 217 Ko hors vidéo.
- **Le sombre de Brand Assets : un fond plus profond, des bordures qui se voient, des barres de défilement fines.** Le thème repris du registry passe le fond sombre à `#0c0a09` et les bordures à un blanc translucide (`#fafaf91c`) : une carte se détache du fond (1,13 contre 1,05) et sa bordure d'elle (1,37 contre 1,15). Les barres de défilement sont celles de la charte partout — fines, couleur de bordure, sans piste — et la classe `scroll-thin` de la console disparaît. Bouton, badge, carte, champ, case à cocher, onglets, popover, fenêtres, liste déroulante et notifications reprennent les classes des composants Brand Assets (rayon par taille de bouton, badges et champs de la charte, fenêtres et listes cerclées plutôt que bordées), sur les primitives Radix de la console et sans toucher à la disposition des écrans. La page de connexion, la page hors ligne, la couleur de la barre du navigateur et la page d'accueil du site (boutons, badges, cartes, onglets, titres en Schibsted Grotesk) suivent. Captures et mesures : `notes/design/brand-assets-dark-theme/` (PON-759).
- **La console a le thème de Brand Assets, à l'identique.** Les couleurs claires et sombres, la police des titres (Schibsted Grotesk, à la place de Bricolage), les rayons et les ombres viennent du registry de Brand Assets (`frontend/src/theme.css`, écrit par `npx shadcn@latest add https://hermez.dev/brand-assets/r/hermez.json`) et de lui seul : le mode sombre est plus clair qu'avant (fond `#141414`, cartes `#1c1917`, bordures discrètes), le clair plus doux. Ponos ne définit plus aucune couleur : les colonnes du tableau prennent les couleurs de statut de la charte (`success`, `warning`, `glory`, `info`), les graphiques, les sous-types et les priorités sont construits à partir de ses tokens, et les champs, la barre latérale et les badges ne portent plus de fond maison. La page de connexion, le site et le blog suivent.
- **Page d'un ticket : le menu « … » de la discussion disparaît, ses actions passent dans la colonne de droite.** « Relancer tel quel » devient un bouton visible sous la carte de statut d'un ticket bloqué ; « Voir la session » et « Abandonner le ticket » (avec sa confirmation d'avant) ferment la colonne, l'abandon en rouge discret. Sur mobile, où la colonne est au-dessus des onglets, elles restent atteignables sans menu. « Relire » ne bouge pas.
- **Les avertissements du Tableau dans une pastille, le bandeau pour ce qui bloque.** Le bandeau « N avertissements » ne prend plus une ligne au-dessus du board : une pastille (triangle et nombre) à droite de la ligne d'état — sessions, places, Pause, traités, dépensés — les compte, grise tant qu'ils ne font qu'informer, orange dès qu'un demande une action (une erreur, ou un avertissement que Ponos sait réparer), absente quand il n'y a rien à dire. Un clic ouvre le panneau avec la liste d'avant : message, *Détails*, *Masquer*, boutons d'action (*Ranger*…), *Revérifier*, *Afficher les N masqués*. Le bandeau reste, pour les seuls cas qui empêchent les tickets de tourner (board illisible, `claude` ou `git` inutilisable, démon arrêté, dépôt d'un projet introuvable, disque plein…). `guide/console.md`.
- **Un coffre moins tatillon.** Dans *Contexte → Coffre-fort*, le nom d'une entrée est corrigé au lieu d'être refusé : majuscules, accents retirés, espaces, tirets et points changés en `_` (`umami login` devient `UMAMI_LOGIN`) ; seul un nom vide, réservé à Ponos (`PONOS_*` compris) ou déjà donné par une autre entrée reste refusé. Le nom d'utilisateur d'un login n'a plus de longueur minimale — ce n'est pas un secret : `admin` est accepté, donné aux sessions et laissé non masqué — tandis qu'un mot de passe, une clé ou une note gardent leurs six caractères, avec une phrase qui dit pourquoi. Le formulaire « Nouvelle entrée » passe sur react-data-form 0.6.0 : environ une seconde après la dernière frappe, ce qui ne va pas s'écrit en rouge sous le champ, et disparaît dès que c'est corrigé ; les refus du serveur s'affichent sous leur champ, en français ; sous le nom, les variables que l'entrée donnera (`UMAMI_USER, UMAMI_PASSWORD, UMAMI_URL`). Les paragraphes d'explication du formulaire sont partis. `guide/configuration.md`, « Ponos's own vault ».
- **Le site, d'un tiers plus court, et la preuve en haut.** the-ponos.app passe de 9 565 à environ 6 200 px en bureau (16 330 à 9 700 sur téléphone) : le hero montre Ponos qui passe d'un état à l'autre au lieu d'un schéma qui répétait la boucle ; la boucle en quatre gestes est un seul bloc, à côté du film de la console, avec « Tu décides » mis en avant ; « Fait par Ponos lui-même » remonte juste dessous, avec le vrai compte (663 des 716 pull requests du dépôt) ; une seule grille de cartes, le reste en listes sans cadres ; FAQ, Dokploy et index de la documentation plus compacts. La commande d'installation tient sur une ligne : `curl -LsSf https://the-ponos.app/install | sh`, une adresse courte qui relaie `install.sh`.
- **Le logo est la tête du robot, seule.** Il y avait trois symboles — un ticket perforé, une tuile blanche cerclée d'orange avec un écran, et le robot ; le logo ne ressemblait pas à la mascotte et ne tenait pas à 16 px. Il est désormais la tête de Ponos, sans corps ni cadre, la même sur fond clair et sombre, et dessinée plus simple (sans oreilles ni bouche, avec de grands yeux) à 24 px et moins : c'est le favicon du site et de la console. Les icônes de l'app installée, de l'écran d'accueil iOS et l'icône masquable posent cette tête sur un carré pierre (`#1c1917`), comme la couleur de l'app installée ; le ticket perforé (`docs/icon.svg`) et la version sombre du logo disparaissent. Un token `--brand` (`#E8611A`) dit l'orange du logo, pour les titres, les icônes et le logo seulement.
- **Les cartes du board en trois niveaux.** Une carte disait tout au même niveau — titre, pastille de priorité, sous-type, modèle, objectif, alerte, boutons, puis le pied en police mono — et une colonne de 900 pixels en montrait trois. Elle dit maintenant : le **titre**, seul, sur deux lignes au plus ; **l'état et l'action attendue** — « Ponos travaille… · ce qu'il fait » pour une carte en cours, la cause pour une carte bloquée, et **un seul bouton plein** (*Lancer*, *Débloquer*, *Décider*, *Pause*), les autres gestes derrière *…* (*Mettre de côté* compris ; *Lancer maintenant* reste en contour, un ticket prêt partant seul) ; puis **une ligne discrète** : sous-type, projet, priorité, âge et coût, en texte secondaire. La **priorité** n'est plus une pastille rouge ni une barre au bord de la carte : elle s'écrit sur la ligne discrète, « Priorité 80 », et seulement quand elle n'est pas la priorité moyenne, 50 ; le **modèle** et l'**objectif** passent en infobulle du titre et restent dans la vue du ticket ; la **barre de progression** d'une carte en cours n'est plus dessinée que si l'agent a écrit un plan, et son infobulle dit « 7 étapes sur 10 du plan ». Cinq cartes par colonne à 1440 × 900. `guide/console.md`, « The web console ».
- **La mascotte n'est plus qu'une tête.** Ponos perd son corps — bras, torse, pieds — partout où il apparaît : cartes et toasts de la console, barre, hero du site, page 404, image de partage. Il est désormais exactement la tête du logo, avec ses sept visages (repos, réflexion, travail, succès, erreur, sommeil, attente) et ses mêmes animations ; à 24 px et moins, il devient la tête simplifiée du logo, sans oreilles ni cœur de flamme, avec de grands yeux qui disent encore l'état. L'image de partage montre une grande tête souriante à côté de « Ponos » et du slogan.
- **Un seul nom par écran, et « Force validated » dit en question.** L'écran principal s'appelle *Tableau* en français et *Board* en anglais partout : menu, barre du téléphone, titre de l'onglet, retour depuis un ticket, palette de commandes ; sa vue en colonnes devient **Colonnes | Liste | Agenda** (*Columns* en anglais), pour ne pas répéter le nom de l'écran. Le réglage *Force validated* s'appelle désormais **Relecture** (*Review*) sur le ticket, le dialogue *Nouveau ticket*, la récurrence, la carte du projet et les réglages globaux, avec les valeurs **Selon le projet**, **Jamais** (validé dès que la session réussit) et **Toujours** (attend ma relecture) — *As the project*, *Never*, *Always* ; une phrase sous le contrôle dit ce que fait le choix. Rien ne change dans l'API, la base ni `config.toml` (`validation`, `inherit`, `forced`, `free`, `force_validated`). Voir [Review](guide/tickets.md#review-validated-without-waiting-for-you).
- **« Pause » et « Abandonner » ne sont plus deux boutons jumeaux.** Sur un ticket en cours — carte du board, fenêtre et page du ticket, téléphone — **Pause** reste un bouton, au même endroit ; **Abandonner** passe dans le menu « … » à côté, en rouge (de même à côté de *Reprendre* sur un ticket en pause). Sa fenêtre dit ce qui est perdu — la session en cours, le travail non poussé —, s'ouvre sur *Annuler* (Entrée n'abandonne donc rien) et se confirme par **Abandonner le ticket**. `guide/tickets.md`, « The statuses ».
- **La barre de filtres du board, repliée en bureau.** Les dix menus alignés (« Autres » était coupé à 1440 px) laissent la place à la recherche, à *Projet*, *Statut* et *Priorité* en accès direct, et à un bouton **Filtres** qui porte le nombre de filtres actifs et ouvre les autres sur une ligne sous la barre — tous, sur un écran étroit, comme sur téléphone. Chaque filtre actif est une pastille sous la barre, avec sa croix ; **Tout effacer** les retire dès qu'il y en a deux, en laissant les mots. Le filtrage et l'adresse ne changent pas. `guide/console.md`, « A search bar sits over the columns ».
- **Le coffre se déverrouille une fois, puis ne redemande plus le mot de passe.** La page *Contexte → Coffre-fort* s'ouvre sur « Le coffre est verrouillé » : le mot de passe de la console (le sien, pour chaque compte d'une console partagée ; le jeton, sur une console ouverte avec lui seul), tapé une fois, l'ouvre, et plus aucun formulaire du coffre — nouvelle entrée, remplacer, projets, site, révoquer — n'a de champ mot de passe. La preuve reste tenue par le serveur pour ce navigateur, et chaque modification la prolonge : le coffre se reverrouille après **15 minutes sans action** (au lieu de 5 minutes après la saisie). **Verrouiller** le referme aussitôt, une déconnexion aussi. Si le coffre s'est reverrouillé pendant qu'un formulaire se remplissait, le mot de passe est demandé par-dessus et la modification reprend, sans rien perdre de la saisie. `POST /api/vault/unlock` et `POST /api/vault/lock` ; une écriture accepte toujours `confirm` pour un script. `guide/configuration.md`, « Ponos's own vault: Context → Vault ».
- **La vue d'un ticket en deux colonnes** (direction B, à comparer avec la refonte ci-dessous). Là où l'écran a la place — une page dès 1280 px, la fenêtre dès 1024 px, qui s'élargit alors à 1024 px —, les onglets sont à gauche et un **rail** reste visible à droite : le statut dans la couleur de sa colonne et son geste principal, puis chaque fait sous son nom, puis la pull request et ses checks. Les réglages s'y modifient en place : **priorité**, **modèle** de la prochaine session (`POST /api/tickets/<id>/model`, noté dans l'historique du ticket), **projet** d'un ticket qui n'a pas encore tourné, et *Force validated*, qui quitte l'onglet *Mission*. Sur téléphone et dans une fenêtre étroite, une seule colonne, les faits repliés sous « Détails ». Captures et comparaison dans `notes/design/ticket-view/two-columns/` et `audit.md`.
- **La vue d'un ticket, refaite — en fenêtre comme en page.** Elle s'ouvre sur **où en est le ticket** : son statut, dans la couleur de sa colonne, une phrase sur ce qu'il attend (« Votre décision est attendue », la cause d'un arrêt et quoi en faire, la phase d'un run) et ses gestes au même endroit, le principal en bouton plein (**Décider**, **Débloquer**). Dessous, **ce qu'il est et ce qu'il a coûté**, chaque fait sous son nom : une ligne et un « Détails » en fenêtre et sur téléphone, une colonne à côté des onglets sur une page large. La **pull request** n'est plus dite qu'une fois (elle l'était trois fois, et sa CI deux), au-dessus des onglets, avec ses checks et le lien vers le diff. Les onglets passent de six à cinq au plus : *En direct* et *Journal* deviennent **Activité** (la session, puis le journal — le journal d'abord quand rien ne tourne ; `&tab=live` et un ancien `&tab=journal` y mènent), *Décider* passe en premier et, sur téléphone, ne se dessine qu'une fois ouvert — plus d'onglet coupé au bord de l'écran. La page porte l'objectif du ticket sous son titre, comme la fenêtre ; la fenêtre ne pose plus le focus sur le choix de l'objectif à l'ouverture. Parti avec : la ligne « Votre décision est attendue » propre au téléphone (le bandeau la dit partout), les liens « pull request » et « session » de l'en-tête de la page (la PR a son bloc, la session est dans les faits) et la carte de PR répétée dans l'onglet Résultat. L'audit, les trois directions pesées et les captures avant/après sont dans `notes/design/ticket-view/`.

### Fixed

- **La bande en haut du tableau tient à toutes les largeurs.** Du téléphone au grand écran, menu ouvert ou fermé, plus de mot coupé ni d'éléments serrés : quand la place manque, les notes (tickets en cours, attente, dépense) s'effacent avant les chiffres, et sur une bande étroite *Pause* passe sur une seconde ligne avec les alertes, le journal et les idées. *Journal* n'est plus qu'une icône, avec son nom en infobulle. (PON-828)
- **Dans l'application de bureau, une capture d'écran collée par Ctrl+V se joint au message.** Sous Linux, sa vue web (WebKitGTK) annonce à la page qu'on a collé, sans lui donner l'image : rien ne se passait, sans erreur. L'application lit maintenant elle-même l'image du presse-papiers et la remet à la barre de message — et à la fenêtre qui change la couverture ou l'icône d'un projet, touchée aussi. Elle ne lit que l'image, jamais le texte, seulement quand la page reçoit un collage vide, et ne répond qu'à l'adresse de la console. Rien ne change dans un navigateur, ni pour un collage de texte. **L'application est à réinstaller** : `ponos update` ne remplace pas `ponos-desktop` — `desktop/tauri/README.md`, « Update ». (PON-822)
- **`ponos doctor` compare les tables de `ponos.db` à celles que le code attend, et dit quoi faire.** Il ne regardait que l'ordre des migrations : un avertissement sans suite quand une branche avait migré le fichier avant sa fusion, et rien quand une table manquait vraiment — celle qui retient les réparations de PR rouges, par exemple, sans laquelle aucune session n'est envoyée réparer une PR. Un ordre différent sur les bonnes tables est désormais une simple information, « rien à faire » ; une table ou un index manquant est une erreur, avec les commandes pour copier le fichier puis ajouter ce qui manque. `doctor` ne les lance jamais lui-même (PON-816).
- **`ponos clean`, le ménage quotidien et la console ne gardent plus un worktree orphelin en silence, et ne disent plus « removed » à tort.** Un orphelin (un `.git` qui pointe vers une inscription que git a déjà effacée, avec des fichiers root laissés par Docker) était gardé pour toujours par le ménage quotidien, et `ponos clean --force` le « supprimait » en ignorant les erreurs, puis affichait `removed` alors que les fichiers root étaient toujours là. Désormais, `ponos clean` (même sans `--force`), le ménage quotidien et l'abandon d'un ticket depuis la console le comparent avec la branche du ticket : sans modification non commitée, il est supprimé, vidé par un conteneur, ou mis de côté dans `leftovers/`, et la sortie dit lequel (`removed`, `moved … to …`, ou ce qui reste). Avec une modification, il est gardé, et le message donne son chemin et la commande `mv` qui le met de côté. La console signale un dossier qu'elle n'a pas pu retirer au lieu de l'ignorer. `ponos doctor` compte les orphelins avec les résidus sous *Worktrees*. `guide/usage.md`.
- **Un ticket ne reste plus bloqué sur « je n'ai pas pu créer le worktree » à cause d'un worktree orphelin.** Quand les tests Docker d'un projet ont écrit en root dans le worktree, `git worktree remove --force` s'arrête au premier fichier qu'il ne peut pas supprimer, mais efface quand même l'inscription du worktree, et le fichier `.git` peut rester, pointant vers rien (LN-389, sept échecs de suite). Ponos reconnaît maintenant ce dossier orphelin. S'il ne contient aucune modification non commitée (comparaison avec la branche du ticket), il le vide (par un conteneur si nécessaire) ou le met de côté dans `leftovers/`, puis recrée le worktree. S'il contient du travail, le ticket s'arrête et le message donne le chemin et la commande pour le mettre de côté. Au retrait d'un worktree, ce qui reste est vidé ou mis de côté au lieu d'être laissé en place, et chaque étape est écrite dans `ponos.log`. Une commande git qui échoue dans un worktree n'est plus prise pour « rien à perdre ».
- **Un ticket qui n'est pas du code ne pousse plus rien et n'ouvre plus de PR.** Une récurrence de type *Publication* tenait son journal dans un fichier du dépôt de son projet : chaque passage le commitait, le poussait et ouvrait une PR — neuf PR jamais fusionnées en dix jours, et un journal jamais à jour sur `main`. Les sessions d'un ticket *Rédaction*, *Action externe*, *Publication* ou *Diagnostic* — celle qui prépare comme celle qui publie — et celles des prompts `On` se voient refuser, par un garde-fou et non plus par le seul prompt, tout `git push` et tout `gh pr create`. Une session qui commite quand même garde ses commits sur une branche locale, et le ticket nomme les fichiers et la branche ; pour un ticket né d'une récurrence, un commentaire sur la récurrence le dit aussi, pour qu'on corrige sa mission. La porte de sortie, pour un ticket qui doit vraiment livrer des fichiers : la ligne `deliver: pull_request` dans sa mission. Les tickets *Code* ne changent pas.

### Security

- **Tout ce que Ponos écrit dans son dossier d'état naît privé, et `ponos doctor --tighten` referme ce qui était resté ouvert.** Le code de fin de chaque session (`*.jsonl.code`), les règles et refus de ses garde-fous, les messages envoyés à une session en cours, `orca.lock`, les images du tableau et les captures étaient créés avec l'umask (`664` le plus souvent), donc lisibles par un autre compte dès que le dossier au-dessus ne l'arrêtait plus. Ils sont créés en `600`, leurs dossiers en `700`, dossiers intermédiaires compris ; les captures qu'une session enregistre elle-même sont refermées dès qu'elle finit. `ponos doctor --tighten` répare l'existant en ne changeant que les droits : rien n'est supprimé, les liens symboliques ne sont pas suivis, un script garde le `x` de son propriétaire, et `worktrees/` et `scratch/`, où des sessions travaillent, ne sont pas parcourus. Le diagnostic ne conseille plus `chmod -R`, qui passait aussi sur eux, et ne compte plus un par un les fichiers des dépôts mis de côté dans `orphans/`, seulement ce dossier s'il est ouvert. `guide/configuration.md`.
- **La console refuse un `Host` ou une `Origin` qui ne sont pas les siens.** Une requête dont le `Host` n'est ni `127.0.0.1`, ni `localhost`, ni le nom de la machine, ni celui que donne `web.url` reçoit désormais un `403` (c'était un `421`) : une page qui fait pointer un nom à elle sur `127.0.0.1` (DNS rebinding) n'atteint rien. Et toute écriture de la console dont le navigateur dit, dans `Origin`, qu'une autre page l'a envoyée est refusée en `403`, même avec l'en-tête `X-Ponos` et le bon cookie — un second verrou contre le CSRF, en plus de l'en-tête. Un script, qui n'envoie pas d'`Origin`, passe sur son jeton comme avant ; l'origine que nomme `web.url` est celle de la console. Le diagnostic du connecteur MCP lit le `403` comme un nom mal routé. `guide/console.md`, « What is behind that port ».

## [0.3.0] - 2026-11-19

### Added

- **Fable seulement quand une personne le choisit sur le ticket.** Le réglage `runner.use_fable` et son filtre global disparaissent (une ancienne clé est retirée par `ponos config`) : un `Model` de `fable` posé à la main — *Nouveau ticket* (jamais présélectionné, avec la mention de son coût), `POST /api/tickets`, « relancer avec un autre modèle » depuis la console, ou modifié ensuite sur le ticket — tourne désormais sur Fable, et le compte rendu le dit. Tout le reste est plafonné à Opus : le niveau le plus lourd (`auto_model_heaviest` vaut maintenant `opus`), l'escalade après un échec, le modèle d'un agent, d'une récurrence, d'un prompt « On », du chat, du nommage, de la résolution de conflits et de la relecture. Un ticket créé par une session (MCP `create_task`, « On », récurrence) ne peut pas s'attribuer Fable : son `Model` est écrit `opus`.
- **`ponos move` et `ponos comment`** : un prompt « On » change le statut d'un autre ticket, ou le commente, sans passer par la connexion de la console (qui expire et répond 401). `ponos move <ticket> <statut> [--from <statut>]` prend l'ID complet ou court et suit le chemin de la console — mêmes contrôles, même journal, session arrêtée avant une pause ou une annulation — ; `--from` refuse si le ticket n'est plus dans ce statut ; un statut ou un ticket inconnu, ou une transition refusée, se dit sur la sortie d'erreur avec un code de retour non nul. `ponos comment <ticket> "texte"` écrit comme une réponse depuis la console. Le prompt des « On » demande de les utiliser, et jamais d'importer le code de Ponos ni d'écrire dans `ponos.db`. Voir [Acting on other tickets from an `On` prompt](guide/tickets.md#acting-on-other-tickets-from-an-on-prompt).
- **Force validated ticket par ticket.** Un ticket hérite par défaut du réglage de son projet, sinon du réglage global ; il peut désormais dire *Forcé* (validé dès que la session réussit) ou *Non forcé* (attend la revue même si le projet ou le global forcent). Champ du dialogue *Nouveau ticket* et section de la page du ticket (qui montre ce que « Hérité » donne et d'où il vient), champ `validation` de `POST /api/tickets`, `POST /api/tickets/<id>/validation`, argument `validation` du MCP `create_task` ; le compte rendu dit *— réglage du ticket*. Ordre : ticket, projet, global ; le ticket de réparation d'une base rouge reste validé quoi qu'il arrive. Voir [Force validated](guide/tickets.md#review-validated-without-waiting-for-you).
- **Une coupure réseau ou API ne bloque plus le ticket.** Une session qui se termine sur `EAI_AGAIN`, `ECONNRESET`, `ENOTFOUND`, une API surchargée ou une erreur 5xx n'est ni une question ni un échec : le ticket est commenté « ↩️ coupure réseau, nouvel essai à HH:MM » et remis en file (*Prêt* ; *Validé* pour une publication, qui reprend alors la publication déjà validée sans repasser par la validation), avec une attente croissante de 5, 15 puis 45 minutes et la même conversation reprise. Avant chaque nouvel essai Ponos vérifie que l'API répond : aucune session payante pour rien. Au-delà de `runner.network_retries` essais (3 par défaut, 0 = échouer tout de suite), le ticket s'arrête sur la cause réelle (*Coupure réseau ou API*, `session.network`). L'historique porte une entrée `network-retry`, comptée dans le coût du jour. Voir [When the network is cut](guide/credits.md#when-the-network-is-cut).
- Un projet **« Sans projet »** (*Unknown* en anglais) pour les tickets qui ne relèvent d'aucun projet : créé par une migration (`projectless`), de type document, il reçoit tout ticket créé sans projet — et ceux qui n'en avaient pas. Ses tickets tournent comme des tickets document ou externes (un dossier de travail propre dans l'état de Ponos, résultat et compte rendu dans le ticket, ni worktree ni PR) ; un ticket de code s'y arrête sur la question « dans quel dépôt ? » (nouvelle cause *Dépôt à choisir*, `project.which-repo`) et propose les projets qui en ont un. Il figure dans les filtres, la liste des projets et le formulaire « Nouveau ticket », où il est le choix par défaut ; il ne se supprime pas et ne prend pas de dépôt. Le projet d'un ticket se donne par son **nom** (sans tenir compte de la casse ni des accents) ou son identifiant, partout — API de la console, MCP `create_task`, CLI, déclencheurs, récurrences — et s'enregistre toujours sous l'identifiant : un nom inconnu est refusé (`422`, « projet inconnu : X — projets disponibles : … ») au lieu de donner un ticket bloqué sur « no such page », et la migration corrige les tickets qui portaient un nom. Un ticket bloqué sur son projet (*Projet introuvable* ou *Dépôt à choisir*) propose sur sa page de choisir un projet et de le relancer (`POST /api/tickets/<id>/project`). Voir [« Sans projet »](guide/board.md#sans-projet-the-project-of-a-ticket-that-has-none).
- MCP : `create_project` et `update_project` — un projet ajouté depuis un dossier du disque (son dépôt GitHub lu dans son `origin`), depuis un dépôt GitHub cloné dans le dossier des projets, ou en projet document, par le circuit de la console (nom unique, dossier git, dépôt GitHub valide) ; un clone échoué ou un nom pris ne laisse rien derrière lui, aucun outil ne supprime un projet.
- MCP : `create_goal` et `update_goal` — les objectifs créés et modifiés par le circuit de la console (mêmes validations : nom, priorité de 0 à 100, projets connus, échéance `AAAA-MM-JJ`) ; seuls les champs donnés changent, un objectif se désactive, aucun outil ne le supprime.
- MCP : `set_task_goal` — rattache des tâches existantes à un objectif, ou les en détache (objectif vide), par le circuit de la barre « Objectif » de la console ; tout est vérifié avant d’écrire, la réponse donne l’objectif avant et après pour chaque tâche.
- Une récurrence peut **servir un objectif** : champ « Objectif » du formulaire (création et modification), objectif rappelé sur sa page, et chaque ticket qui naît d'elle — à l'heure dite ou par « Lancer maintenant » — y est rattaché comme un ticket créé avec un objectif. La page d'un objectif liste les récurrences qui le servent. Un objectif supprimé ou terminé n'arrête pas la récurrence : ses tickets naissent sans objectif, et sa page le dit. Les tickets déjà nés ne sont pas rattachés après coup. MCP : `create_schedule` et `update_schedule` acceptent `goal` (nom ou identifiant ; chaîne vide pour le retirer), `list_schedules` le renvoie.
- MCP : `list_schedules`, `create_schedule` et `update_schedule` — les récurrences par le circuit de la console. Toujours créées désactivées, jamais activées, lancées ni supprimées par un client ; la console les marque « À relire » avec un bouton « Activer » jusqu’à leur première activation.
- **Journaux rotatifs** : le dossier `logs/` (journaux de session, `-on`, `-talk`, relectures et `ponos.log` compris) ne dépasse plus `runner.log_max_mb` (4 096 Mo par défaut, nouvelle clé de `config.toml`, réglable dans Réglages). Au-delà, les plus anciens fichiers (date de modification) sont supprimés jusqu'à 90 % du plafond ; ne le sont jamais les journaux d'un ticket en cours de session ou *En cours*, *Bloqué*, *En revue* ou *Validé*, ni le `ponos.log` actif — s'il ne reste que ceux-là au-dessus du plafond, un WARNING le dit dans le journal du service et `ponos doctor` aussi. Au démarrage du démon puis au plus une fois par heure, dans l'entretien (jamais sur une place), et le board n'est lu que si le dossier dépasse. Chaque nettoyage est noté dans `ponos.log` (fichiers, taille libérée) ; `ponos doctor` affiche la taille du dossier et le plafond. Un journal supprimé n'est plus une erreur : `ponos logs <id>` et la console disent « journal supprimé par la rotation ». `ponos.db` n'est pas touché. La compression en `.jsonl.gz` n'est pas faite.
- Plus de fichiers propres à Claude Code dans les dépôts. La convention des instructions devient **`AGENTS.md`** : quand un worktree n'a que lui, Ponos y pose un `CLAUDE.md` d'une ligne (`@AGENTS.md`), jamais commité ; dans un dépôt qui a les deux, le prompt et l'auto-relecture lisent `AGENTS.md` d'abord. Avant chaque session, `/.claude/`, `/skills-lock.json`, `/CLAUDE.md` et `/CLAUDE.local.md` sont exclus par un bloc de `.git/info/exclude` (le `.gitignore` du projet n'est pas touché) ; avant le push, une branche dont un commit ajoute l'un de ces chemins n'est pas poussée et le ticket se bloque sur la nouvelle cause « Fichiers d'agent commités » (`merge.agent-files`), les chemins nommés dans son journal. Le dépôt Ponos suit la règle : `AGENTS.md`, `.claude/` et `skills-lock.json` sortis du suivi, les skills `release` et `shadcn` fournies par Contexte › Skills. Voir [No agent tool's files in the repository](guide/tickets.md#no-agent-tools-files-in-the-repository).
- L'assistant de la console (et tout client MCP autorisé à écrire) peut **lancer des tickets** : l'outil MCP `launch_task` passe une ou plusieurs tâches en *Prêt*, comme le bouton *Lancer* de la console, en deux temps — sans `confirm`, il ne change rien et renvoie l'aperçu (tâches retenues avec projet, modèle et estimation, celles refusées et pourquoi, coût estimé comme dans *Lancer N tickets ?*) ; avec `confirm: true`, après le « oui » explicite de la personne, il les lance. Se lancent un brouillon, un ticket en pause ou mis de côté à la main ; un ticket en cours, en revue, terminé ou bloqué sur une question est refusé avec sa raison. Chaque lancement est inscrit dans l'historique du ticket au nom du client, et le ticket reçoit la ligne « Lancé depuis l'assistant ». Nouvelle clé `[web] assistant_launches` (activée par défaut, *L'assistant peut lancer des tickets* dans Réglages › Console web) : éteinte, `launch_task` est refusé. Voir [What Claude can do with it](guide/console.md#what-claude-can-do-with-it).
- Les sessions ne signent plus les commits ni les pull requests comme Claude : plus de `Co-Authored-By: Claude … <noreply@anthropic.com>` ni de « 🤖 Generated with Claude Code ». Nouvelle clé `claude.attribution` (`false` par défaut ; Réglages › Code, *Sign commits and pull requests as Claude* ; connue de `ponos doctor`). Éteinte, chaque session lancée par Ponos — ticket, auto-relecture, tentatives, « On », diagnostic, idées, conversation de la console — reçoit `--settings` avec `attribution` vide et `includeCoAuthoredBy: false`, quel que soit le `~/.claude/settings.json` de la machine ; le prompt d'un ticket demande des messages sans mention de Claude, de Claude Code, d'Anthropic ni de l'IA ; et ce qui passe au travers est retiré de la description de la PR que Ponos ouvre (ou trouve déjà ouverte) et du message d'une fusion en squash — ces lignes-là seulement. Allumée, rien ne change par rapport à avant. Voir [Commits and pull requests are not signed as Claude](guide/tickets.md#commits-and-pull-requests-are-not-signed-as-claude).
- Le prompt **« On »** d'un ticket se trouve enfin : un champ « Automatisation (On) » dans le formulaire de création (avec les options avancées), une section « Automatisation » dans le premier onglet de la page du ticket — sous le résultat, avec ses exécutions, en lecture seule pour un lecteur — et un ⚡ sur l'onglet d'un ticket qui en porte un ; il quitte le Journal, où personne ne le cherchait. L'outil MCP `create_task` accepte `on` et `model`. Voir [A prompt on every change of status](guide/tickets.md#a-prompt-on-every-change-of-status).
- Le prompt **« On »** d'un ticket se trouve enfin : un champ « Automatisation (On) » dans le formulaire de création (avec les options avancées), une section « Automatisation » sous la mission, dans l'onglet *Mission* de la page du ticket — avec ses exécutions, en lecture seule pour un lecteur — et un ⚡ sur l'onglet *Mission* d'un ticket qui en porte un ; il quitte le Journal, où personne ne le cherchait. L'outil MCP `create_task` accepte `on` et `model`. Voir [A prompt on every change of status](guide/tickets.md#a-prompt-on-every-change-of-status).
- La page d'un ticket sépare la **Mission** et le **Résultat** en deux onglets. *Mission* est toujours là : la mission seule, dépliée, sous un seul titre (un titre « Mission » en tête du texte n'est plus redit à l'affichage ; la page, elle, n'est pas réécrite). *Résultat* n'apparaît qu'une fois le travail fini — en revue, validé ou terminé —, en premier, et c'est sur lui que s'ouvre un tel ticket ; il arrive tout seul, par le flux du tableau, quand le ticket passe en revue sous les yeux, sans changer d'onglet. Un ticket de code sans résultat écrit y montre sa PR (lien, CI, « Voir le diff ») et ce que la session dit avoir changé. Chaque onglet a son adresse (`&tab=mission`, `&tab=result`) ; un lien vers le résultat d'un ticket pas encore fini ouvre sa mission, et une vieille adresse `&tab=brief` aussi. Voir [A ticket's page](guide/tickets.md#a-tickets-page-the-mission-the-result-and-the-journal).
- **Breaking** — Un ticket a trois parties dans `ponos.db` : la **Mission** (ce qu'on demande), le **Résultat** (le livrable, en Markdown, images comprises) et le **Journal** (l'ancien « Ce qui a été fait » : le compte rendu des sessions, leurs tentatives, leur coût). La page d'un ticket s'ouvre sur la Mission, repliée une fois qu'il y a un résultat, puis sur le Résultat : le post LinkedIn tel qu'il sera publié, le rapport d'audit, le résumé d'un changement de code avec sa PR, sa CI, les fichiers touchés, le lien « Voir le diff » et les captures avant/après. On le **copie** (texte brut ou Markdown), le **télécharge** (`.md`, et `.pdf` par l'impression du navigateur pour un texte ou un rapport), le **modifie** (chaque version est gardée, *Version n* les liste, en montre une ancienne et la refait résultat) ou **demande une modification** (la consigne est écrite sur le ticket, qui repart en *Prêt* ; son prochain résultat en est une nouvelle version). Discussion, En direct, Décider et Journal deviennent des onglets seconds, et le coût, le modèle et la session passent sous le contenu. Les sessions rendent leur livrable à part de leur compte rendu : `ANSWER.md` n'est plus que le livrable (writing : le texte final sans commentaire ; audit : constats, gravité, preuves, recommandations ; external : ce qui a été fait, ses preuves, ce qui reste à faire à la main), le message de la session devient le journal ; une session de code écrit son résultat entre `<result>` et `</result>`, et le runner y ajoute les fichiers touchés et le lien du diff. Une session de code qui n'en rend pas est signalée (« Aucun résultat rendu », dans ce qui reste à vérifier et sur la page) au lieu de passer pour finie. La carte du board (en revue, validé, terminé) et les notifications de fin (Telegram, Slack, push) montrent les premières lignes du résultat. Migration `tickets_have_a_result` (une copie du fichier est prise avant) : la colonne `report` devient `journal`, `result` et la table `ticket_results` (les versions) arrivent, et chaque « Ce qui a été fait » terminé ✅ est découpé — ce que la session avait rendu devient la version 1 du résultat, le reste demeure au journal, et ce qui ne se démêle pas reste au journal entier. L'API change : `GET /api/tickets/<id>` renvoie `result`, `results` et `journal` au lieu de `done`, `POST /api/tickets/<id>/document` est remplacé par `POST /api/tickets/<id>/result` et `POST /api/tickets/<id>/revise` ; `get_task` (MCP) renvoie `mission`, `result` et `journal` au lieu de `description` ; nouvelle commande `ponos show <ticket>` (`--result` : le résultat seul). Voir [A ticket's page](guide/tickets.md#a-tickets-page-the-mission-the-result-and-the-journal).
- Contexte › **Bibliothèque** : des fichiers de référence (charte, contrat, cahier des charges, captures, CV, devis… — images, PDF, documents) déposés par glisser-déposer ou par le sélecteur, gardés sans expiration dans `~/.local/state/ponos/library/` (métadonnées dans `ponos.db`, migration `library_files`), chacun avec un nom, une description facultative, des étiquettes et une portée (tous les projets, ou certains). On peut les renommer, les déplacer de portée, les télécharger et les supprimer ; aperçu des images et des PDF ; vues liste et vignettes, filtres par projet et par étiquette, recherche. Les sessions reçoivent dans leur prompt la liste des fichiers de la portée de leur projet (`# Reference files` : chemin, nom, description ; 3 000 caractères au plus) et les lisent à ce chemin, sans copie dans le worktree ; ceux d'un autre projet n'y sont jamais. Une pièce jointe de conversation se garde dans la bibliothèque d'un clic (le signet au survol). Taille maximale par fichier : `[web] library_max_mb` (50 Mo, nouvelle clé de `config.toml`, réglable aussi dans Réglages) ; `ponos doctor` affiche le nombre de fichiers et l'espace occupé. Le MCP gagne `list_library` et `get_library_file` (métadonnées seulement). Voir « Library » dans `guide/console.md`.
- Contexte › **Skills** : les skills Claude Code que Ponos donne à ses sessions, visibles et choisies depuis la console. L'onglet liste chaque skill (nom, description, portée — toutes les sessions ou certains projets —, état actif ou inactif), en crée (éditeur Markdown du `SKILL.md`), modifie, désactive, supprime, joint des fichiers à côté du `SKILL.md`, et importe un dossier ou une archive `.zip`. Elles sont gardées dans `ponos.db` (migration `skills` : tables `skills` et `skill_files`) ; au lancement d'une session sur un dépôt, celles qui valent pour son projet sont posées dans son worktree, sous `.claude/skills/`, hors de git (un `.gitignore` dans chaque dossier) — une skill d'un autre projet n'y est jamais. Une skill que le dépôt fournit déjà n'est jamais écrasée : le dépôt gagne, et la console le signale ; celles des dépôts sont listées en lecture seule, avec leur projet d'origine. Le MCP gagne `list_skills` (lecture). Voir « Skills » dans `guide/console.md`.
- Une mémoire que Ponos garde d'une session à l'autre : Contexte › **Mémoire**. Un souvenir est un fait court (300 caractères) avec un type (*personne*, *préférence ou consigne*, *projet*, *référence*), une portée (tous les projets, ou un seul), une source (un ticket, une conversation ou la saisie à la main, avec le lien vers le ticket ou la conversation) et ses dates, gardé dans `ponos.db` (migration `memories`). L'onglet liste, filtre par portée, type et état, cherche, crée, modifie et supprime. Les sessions reçoivent dans leur prompt les souvenirs *acceptés* de leur projet et les globaux (`# What you remember`, 3 000 caractères au plus, ceux des autres projets jamais) ; l'assistant de la console reçoit les globaux à l'ouverture d'une conversation. Une session peut en proposer, jusqu'à trois lignes `MEMORY: <type> | <projet|global> | <fait>` en fin de compte rendu : un souvenir proposé attend *Accepter* / *Refuser* dans la console avant que quiconque le lise, et un souvenir refusé ne revient pas ; le réglage *Accepter les propositions sans attendre* (admin) lève l'attente. Les fichiers de mémoire de l'assistant de la console (`~/.claude/projects/<espace>/memory/`) s'importent une fois chacun (*Importer n fichier(s) de l'assistant*) : une seule mémoire. Le MCP gagne `list_memories` (lecture) et `propose_memory` (écriture, le souvenir reste proposé). Voir « Memory » dans `guide/console.md`.
- Coffre-fort : chaque entrée, quel que soit son type, prend une **URL** facultative — le site où un login se connecte, la page où une clé se gère ou se renouvelle (OpenRouter, Dokploy, Notion). Saisie à la création et modifiable ensuite (*Site* sur la ligne, `ponos vault set --url`), elle n'accepte que `http(s)://` (un hôte nu devient `https://`) et dit en français ce qui ne va pas. La liste la montre en lien cliquable, par son seul domaine, ouvert dans un nouvel onglet (`rel="noopener"`) ; `ponos vault list` l'affiche aussi. Pas un secret : gardée en clair dans `vault.db`, mais scellée avec la valeur (une URL modifiée à la main dans le fichier n'ouvre plus rien ; un coffre scellé avant est rescellé une fois, à sa première ouverture). Les sessions des projets autorisés la reçoivent en `<NOM>_URL`, non masquée, nommée à part dans le prompt ; un nom dont le `_URL` serait celui d'une autre entrée ou du runner est refusé. Chaque changement d'URL est inscrit au journal de l'entrée, avec sa nouvelle valeur. Voir « Ponos's own vault » dans `guide/configuration.md`.
- Une page **Contexte** dans la console, qui rassemble ce que les sessions reçoivent en plus du ticket, en onglets (l'onglet est dans l'adresse, `?view=console/context/read/context/vault`, et chacun se charge à l'ouverture) : *Contexte*, le contexte global, déplacé depuis la page Projets où il ne figure plus (dans la disposition en colonnes, le panneau sans projet choisi renvoie vers la page), et *Coffre-fort*, déplacé depuis Réglages (réservé aux admins comme avant ; l'ancienne adresse `settings/vault` mène à `context/vault`). Une entrée « Contexte » au menu, à la palette (Ctrl+K) et au « Page introuvable ». Les liens « Hérite du contexte global ↑ » d'un projet mènent à la page. Voir « The Context page » dans `guide/console.md`.
- Un cinquième type de ticket, **Diagnostic** : une phrase (« les emails ne partent pas ») et un projet facultatif deviennent une enquête en lecture seule — le dépôt (`origin/main`, l'historique, les PR récentes), l'état et les journaux de Ponos, et ce que le projet déclare sur la nouvelle carte *Diagnostic* de son onglet Réglages : serveurs MCP d'administration (outils de lecture seulement), hôtes SSH avec l'entrée du coffre qui les ouvre, adresses de production (GET seulement). Aucun commit, aucune écriture en prod, aucun envoi. La session écrit le rapport (symptôme, cause avec ses preuves — fichiers et lignes, journaux, commandes —, ce qui reste incertain) et les tickets de correction (`FIXES.json` : contexte, attendu, fini quand, hors périmètre) ; Ponos les crée dans le projet, en brouillon par défaut ou en Prêt (*Tickets de correction directement en Prêt*), chacun « Après » le diagnostic et les corrections dont il dépend, puis ferme le diagnostic en Terminé. Sans cause trouvée, le ticket passe en Bloqué avec ce qui a été éliminé et la question précise, et aucun ticket n'est créé. Entrées : le bouton *Diagnostiquer* d'un projet et *Diagnostiquer un problème* dans la palette, `> diagnose` dans le chat, `ponos diagnose "…" --project X` (`--draft`), et `create_task` avec `type: "diagnostic"` dans le MCP. Il part du niveau *heavy* (`auto_model_diagnostic`, une constante du code comme les autres niveaux). Voir « A diagnostic » dans `guide/board.md`.
- **Breaking** — Le runner devient un démon continu : une place se libère, le ticket prêt suivant part. `ponos daemon` (lancé par `ponos.service`, toujours actif, `Restart=always`) tient les places (`max_concurrent`, `max_concurrent_per_project`) et lance le ticket prêt suivant — par priorité, les dépendances « Après » respectées — dès qu'une se libère ; un ticket passé en *Prêt* depuis la console, le MCP ou `ponos run` le réveille aussitôt, un autre est vu en deux secondes, et `interval_seconds` n'est plus que le relevé de sécurité. Le suivi de la CI, des reviews, des fusions, du miroir et des réponses tourne en tâche de fond, à côté des places. Les sessions Claude sont détachées du démon (un petit processus gardien écrit leur journal et leur code de sortie) et inscrites dans `ponos.db` avec leur ticket : redémarrer le démon — `ponos service on`, une mise à jour, un plantage — ne tue jamais une session, et le démon suivant la réadopte et termine son ticket (push, PR, statut). La mise à jour se fait sans passe : le démon installe la nouvelle version puis se relance dessus (`exec`), les sessions déjà lancées finissent avec leur code et sont réadoptées, tout ce qui démarre ensuite tourne sur le nouveau code. `ponos run` demande au démon de regarder tout de suite, ou s'exécute seul quand aucun démon ne tourne ; `ponos run --ticket X` lance X dans une place libre ou dit qu'aucune ne l'est (`--force` : au-delà de la limite, une fois) — le bouton *Lancer maintenant* d'une carte prête fait de même et propose de dépasser la limite. `ponos status` et la bande du runner (*places*) montrent les places prises et libres par projet, et la file d'attente avec la raison de chaque attente (places, limite du projet, dépendance, date, crédits). Supprimés : `PASS_SPAN` et la notion de passe, le timer `ponos.timer` (le démon le désactive et le retire tout seul au premier démarrage après la mise à jour), le `run.lock` qui refusait tout second run (remplacé par `scheduler.lock`, qui réveille le démon au lieu de refuser) et `ponos run --every` (l'image lance `ponos daemon`). Voir « Installing » dans `guide/installation.md` et « max_concurrent » dans `guide/configuration.md`.
- **[Rupture]** On peut sortir de Notion : `ponos import notion` rapatrie tout ce que Notion garde encore dans `ponos.db` — projets, agents, objectifs et récurrences (sous leurs identifiants d'origine, les relations tiennent), contexte permanent, tickets done et cancelled compris avec leur Mission, leur « Ce qui a été fait », leurs liens « Après » et leurs commentaires, et les images et fichiers des pages, téléchargés dans `page-files/` à côté de la base. Rejouable : ce qui est déjà là n'est pas touché, ce qui manque est complété. `ponos import notion --check` écrit le rapport de parité (le nombre d'éléments de chaque type des deux côtés, les pertes listées) sans rien modifier. Sans jeton Notion, les tickets document et externes livrent leur résultat dans `ponos.db`, affiché et modifiable (*Modifier*, `POST /api/tickets/<id>/document`) sur la page du ticket ; les liens que Ponos écrit pour un ticket (notifications, corps des PR, `ponos list`, comptes rendus) sont ceux de la console (`/tickets/<id>`), les anciens identifiants de page restant des identifiants de ticket valables. Les commentaires écrits dans Notion ne sont plus lus : on répond depuis la console, le MCP, Telegram ou Slack. Notion n'est jamais modifié ni vidé. Voir « The mirror » dans `guide/board.md`.
- Un navigateur à Ponos : les tickets *Action externe* agissent dans un Chromium piloté par Playwright sur la machine de Ponos (extra optionnel `browser` ; `ponos doctor` donne les deux commandes d'installation), sans fenêtre par défaut, plutôt que dans Claude in Chrome. La session reçoit le serveur MCP `ponos-browser` (naviguer, lire l'arbre d'accessibilité ou le texte, cliquer, taper, presser une touche, capture, télécharger, téléverser) et `browser_login`, qui se connecte avec un login du coffre par son seul nom : le navigateur ouvre le site de l'entrée, remplit le formulaire et répond *connecté*, *échec* avec la raison, ou *deuxième facteur demandé* — le modèle ne voit jamais le mot de passe, masqué dans les réponses, l'arbre, les captures, la transcription et les journaux, et `browser_type` refuse une valeur du coffre. Une entrée ne sert qu'aux projets qui l'ont et que sur l'hôte de son site (ou un sous-domaine) ; chaque connexion est inscrite à son journal. Un deuxième facteur ou un CAPTCHA arrête la session en *Bloqué* avec une capture ; la personne termine depuis l'onglet Réglages du projet (carte *Navigateur* : vue en direct cliquable, *Se connecter ici*), et la session ouverte reste dans le profil du projet (cookies gardés par projet, `0600`, fusionnés à chaque fin de session, bouton *Réinitialiser*). Chaque session a son propre contexte : deux tickets naviguent en même temps. Le choix du navigateur se fait par `[browser] default` (`ponos` ou `chrome`), par projet, ou par ticket (`Browser: chrome` dans sa description). Les logins du coffre prennent un **site** (*Site* dans Réglages → Coffre-fort, `ponos vault set --url`). Voir « Ponos's browser » dans `guide/configuration.md`.
- Plusieurs conversations répondent en même temps dans la console. Chacune porte son propre tour en cours, sa file de messages en attente, son Stop et son flux AG-UI : on lance un message dans A, on passe à B, on y lance un autre message, on revient à A — son tour a continué en arrière-plan et la page le rattrape. Ouvrir, créer, renommer ou supprimer une conversation ne bloque plus jamais à cause d'une autre (le toast « a turn is in flight » n'existe plus) ; supprimer une conversation qui répond arrête d'abord son tour. La conversation ouverte est celle de l'onglet, plus un état du serveur : deux onglets suivent deux conversations. Le menu d'historique et la page *Conversations* marquent celles qui répondent, celles qui attendent une place et celles dont la réponse n'est pas lue. trois tours au plus répondent en même temps (`Web.chat_max_turns`, une constante du code) — au-delà, le message attend dans sa conversation (« En attente d'une place ») ; les commandes `>` restent utilisables pendant un tour. L'API prend l'identifiant : `/api/chat/<id>`, `/api/chat/<id>/agui`, `/stop`, `/read`, `/model`, `/queue/…`, `/attachments`, et `POST /api/chat/new` ; les événements `chat` et `agui` du flux disent de quelle conversation ils parlent (les anciennes routes sans identifiant, `reset` et `sessions/<id>/open` disparaissent). Voir « Several conversations answer at once » dans `guide/console.md`.
- La console parle : un bouton *Écouter* sous chaque réponse la lit à voix haute, et le *Mode vocal* (dans la barre de message) tient une conversation sans clavier — la console écoute, une pause de 1,4 s ferme la phrase, elle est transcrite et envoyée, la réponse est lue phrase par phrase pendant qu'elle s'écrit, puis la console réécoute. Reprendre la parole ou *Interrompre* coupe la lecture ; la bande *J'écoute… / Je réfléchis… / Je parle…* reprend la mesure du micro ; le premier geste débloque le son d'iOS et de Safari. La voix est synthétisée ici par Piper (extra optionnel `voice`, `piper-tts`), sans service extérieur : les blocs de code, les tableaux, les liens et le markdown ne sont pas lus (« Je t'ai mis le code à l'écran. »), une longue réponse s'arrête sur « Je t'ai mis le détail à l'écran. » et le texte reste affiché en entier. Nouvelle table `[speech]` (`enabled`, `voice_fr` = `fr_FR-siwis-medium`, `voice_en` = `en_US-lessac-medium`, `speed`) et carte *Réglages → Modèles → Voix* ; les voix (≈ 60 Mo chacune) se téléchargent à la première phrase dans `~/.cache/ponos/voices`. Sans Piper, le bouton est grisé avec sa raison, `ponos doctor` le signale. Routes `POST /api/chat/speak` et `/api/chat/speak/plan`. Voir « Voice » dans `guide/console.md`.
- `ponos import notion` remplit `ponos.db` depuis Master Tickets et Master Projects (ticket, Mission, « Ce qui a été fait », relations « Après », commentaires) ; relancée, elle n'ajoute rien. Le miroir (`mirror.py`) vide à chaque passe la file `mirror_queue` vers Notion et rejoue ce qui a échoué (nombre d'essais, dernière erreur) : Notion en panne ou jeton invalide ne bloque aucun ticket, la file grossit puis se vide au retour. Ne remonte encore de Notion que, en liste fermée, une page créée, un changement de statut, une modification de la Mission et les commentaires ; le reste est écrasé par le miroir. Le runner lit toujours Notion pendant cette marche : la base est tenue en phase, la bascule des lecteurs est la suivante. Voir « The mirror » dans `guide/board.md`.
- Le ticket a ses tables dans `ponos.db` (migration 44) et son modèle (`tickets.py`) : une ligne par ticket avec ses propriétés, ses deux parties « Mission » et « Ce qui a été fait », les tickets qu'il suit, ses commentaires, et la file des changements que le miroir Notion aura à pousser. Rien ne les lit encore : c'est la première marche du passage de `ponos.db` en source de vérité des tickets.
- Un coffre-fort dans la console : *Réglages → Coffre-fort* (admins seulement ; l'API répond 403 aux autres) garde des clés d'API, des logins + mots de passe (`<NOM>_USER`, `<NOM>_PASSWORD`) et des notes secrètes pour les projets cochés, dont les sessions les reçoivent en variables d'environnement, par leur nom. Nouveau fournisseur `ponos:` de `[vault]`, sans rien à installer : `vault.db` (0600) chiffré entrée par entrée en AES-256-GCM, le nom et les projets en données associées, sous une clé de 32 octets gardée dans le trousseau (`secret-tool`), sinon `PONOS_VAULT_KEY`, sinon `vault.key` hors du répertoire d'état (et `ponos doctor` avertit). Écriture seule : aucune route ne renvoie une valeur, la liste n'en montre que les 4 derniers caractères ; chaque écriture redemande le mot de passe de la console (sauf s'il a été tapé il y a moins de 5 minutes). Journal par entrée (création, remplacement, projets, révocation, chaque session servie). `ponos vault list|set|rm|rotate` en ligne de commande ; `ponos doctor` vérifie les modes, l'emplacement de la clé, les expirations à 14 jours et les entrées sans projet. Les push sont désormais masquées comme le reste. Voir « Ponos's own vault » dans `guide/configuration.md`.
- La cloche arrive sur le téléphone : *Réglages → Communication → Notifications sur cet appareil* abonne le navigateur (la console installée en PWA) aux notifications Web Push, sans service tiers — la console signe avec sa propre clé VAPID, tirée au premier abonnement, et chiffre chaque message pour le navigateur abonné. Une push part quand la cloche sonne à neuf (question, PR à relire, CI rouge, échec, blocage), une par ticket et par genre tant qu'elle n'est pas lue, et la toucher ouvre la décision du ticket (sa discussion, ou *Décider* en revue). *Envoyer un essai* vérifie la réception ; la carte liste les appareils prévenus. Demande HTTPS (`ponos tailscale`) et, sur iPhone, la console ajoutée à l'écran d'accueil. Nouvelle dépendance : `cryptography`. Voir « The bell on your phone » dans `guide/console.md`.
- Sur téléphone, le tableau de bord s'ouvre sur **À traiter** : les tickets bloqués puis ceux en revue, le plus ancien d'abord, une carte par ticket avec la raison de l'attente et son geste — *Débloquer* ouvre la discussion et ses réponses rapides, *Décider* les choix numérotés de la PR : deux gestes pour répondre. Les statistiques y sont repliées par défaut, et le board montre une colonne à la fois sous des onglets comptés (« Bloqué 3 · En revue 2… »), ouvert sur Bloqué. À 375 × 812, le premier ticket bloqué est visible sans défiler (le board commençait à 1 725 px).
- Une console se partage : des comptes (e-mail, nom, mot de passe en digest scrypt) avec trois rôles — lecteur (voit), membre (écrit, lance, répond, valide), admin (réglages, coffre, validation forcée, comptes). *Réglages → Comptes* crée un lien d'invitation à usage unique, valable une semaine, à copier (Ponos n'envoie aucun e-mail). La connexion `[web]` actuelle est le premier admin, sans migration. Un lecteur ne voit aucun bouton d'action et l'API lui répond 403 ; supprimer un compte déconnecte tous ses navigateurs. Une réponse ou une décision écrite depuis une console partagée est signée (« Answered from the console by Léa. ») et chaque geste fait sur un ticket depuis la console est noté dans son journal (*Depuis la console* sur la page du ticket, `GET /api/tickets/<id>/audit`). Voir « Several people on one console » dans `guide/console.md`.
- Un outil peut ouvrir un ticket par une URL : Réglages → Déclencheurs crée une clé (`POST /api/hooks/<clé>`) avec son projet, son type, sa priorité, son statut d'arrivée (Brouillon par défaut, Prêt au choix) et des gabarits de titre et de brief qui puisent dans le JSON reçu (`{{event.title}}`). Préréglages Sentry (issue créée) et GitHub (workflow en échec sur la branche par défaut). Un même événement ne crée qu'un ticket, une clé en crée au plus un nombre fixé par heure, une clé révoquée répond 404, et la route est publiée par `ponos tailscale` sur Funnel. Voir « A ticket that comes from a tool » dans `guide/tickets.md`.
- Un ticket de code peut demander un plan avant tout code : la case *Plan d'abord* (colonne Notion facultative, que `ponos init` ajoute ; case dans *Nouveau ticket*). Cochée, la première session tourne en `--permission-mode plan`, écrit son plan (étapes, fichiers, risques, coût estimé) dans le compte rendu et finit sur la question oui/non « Je lance ce plan ? » (Bloqué, `session.question`), sans aucun commit. Un « oui » — console, Telegram, Slack ou commentaire — relance le ticket en mode normal avec le plan validé dans son prompt et décoche la case ; une autre réponse amende le plan. Un projet peut cocher la case pour ses tickets à partir d'une priorité ou pour certains sous-types (onglet Réglages du projet).
- Avant le push, une seconde session relit la branche : en mode plan (lecture seule), sur `runner.review_model` (`sonnet` par défaut), elle reçoit le ticket — son critère de fin d'abord —, le `CLAUDE.md` du projet et le diff, et répond `REVIEW: ok` ou au plus huit points bloquants (fichier, raison). S'il y en a, la session du ticket est reprise une fois (`--resume`) avec ces points et dit, point par point, ce qu'elle a corrigé (`FIXED:`) ou laissé (`LEFT:`) ; puis la pull request s'ouvre quoi qu'il arrive, avec une section « Relecture » qui dit ce qui a été relevé, corrigé et laissé, et le compte rendu le dit en une ligne. Un `REVIEW: ok` n'ajoute rien à la pull request. Le coût de la relecture et de la reprise s'ajoute à celui du ticket. Activé par défaut ; `runner.self_review = false` l'éteint partout, l'onglet Réglages d'un projet pour lui seul. Voir « Read once before the pull request » dans `guide/tickets.md`.
- Un ticket d'interface revient avec des captures avant/après. Réglé dans l'onglet Réglages du projet (*Captures avant et après* : la commande qui lance le projet, son adresse et les pages), le runner lance, après les commits d'un ticket de code, le projet sur la base puis sur la branche, photographie chaque page avec le Chrome installé en sans-tête, et tue tout ce qu'il a lancé. Les captures sont jointes à la pull request en commentaire, montrées côte à côte sur la page du ticket et dans l'onglet Décider. Rien ne se lance sans réglage ; `GET /api/tickets/<id>/previews/<fichier>` sert les images.
- Plusieurs cartes du tableau s'actionnent d'un coup : la case au coin d'une carte (au survol), un appui long sur téléphone, Maj+clic pour une plage et la case d'une colonne pour toutes ses cartes affichées. Une barre en bas de l'écran propose alors Lancer (brouillons, échecs, tickets mis de côté à la main), Mettre de côté (les Prêts), Priorité (0 à 100), Objectif et Abandonner ; chaque geste ne prend que les cartes qu'il concerne. Lancer demande une seule confirmation, qui récapitule le nombre de sessions, les titres et le coût estimé cumulé ; Abandonner aussi. Dix brouillons partent en quatre gestes. La priorité d'un ticket s'écrit aussi par `POST /api/tickets/<id>/priority`.
- L'onglet Décider d'un ticket en revue montre ce qu'il faut pour fusionner depuis un téléphone, sans ouvrir GitHub : chaque job de la CI avec son état (vert, rouge, ignoré, en cours) et un lien vers sa page, puis les fichiers que touche la pull request, chacun avec ses lignes ajoutées et retirées, et le total (« 3 · +89 −1 ») — les douze premiers, puis « et N de plus » vers GitHub. Le diff lui-même reste sur GitHub. Lu sur GitHub à l'ouverture du panneau, aussi dans la série « Décider (N) » ; `GET /api/tickets/<id>/decision` donne `files`.
- Un ticket en revue dont la CI est rouge (checks arrêtés, pas en cours) ou dont la pull request ne fusionne plus (conflit, branche en retard sur une base protégée) est remis en Prêt par Ponos, avec la consigne de rebaser, résoudre les conflits, lire les jobs en échec et pousser jusqu'au vert sans toucher au périmètre. Cinq reprises au plus par ticket (`review.ci_retries`, `0` ne reprend jamais), visibles sur la carte (« Reprise CI n/5 ») ; la suivante bloque le ticket (`ci.rework-exhausted`) avec les choix d'une CI en échec. Pas de reprise quand le rouge n'est pas celui du code (facturation GitHub, base elle-même rouge — dit une fois sur la carte), ni pour une PR fermée ou un ticket en session.
- Un projet peut déclarer une commande de préparation (`npm ci`, `uv sync`…), dans l'onglet Réglages de sa page ou dans un `.ponos/setup.sh` du dépôt : elle tourne dans chaque worktree neuf avant la session, qui est prévenue qu'elle a déjà tourné. Elle échoue ou dépasse `runner.setup_timeout_minutes` (10 par défaut), et le ticket est bloqué (`worktree.setup-failed`) avec les dernières lignes de la sortie, sans qu'aucune session ne soit lancée. `ponos doctor` liste les projets qui en ont une.
- Avant de lancer un ticket, la console dit ce qu'il coûtera probablement : « ≈ 0,80 $ · 5 min, jusqu'à 2,40 $ » dans « Nouveau ticket », sur la carte Prêt et sur la page d'un ticket Prêt ou brouillon — la médiane et le 80e centile du coût et de la durée des tickets du même projet, type, sous-type et modèle, avec repli sur projet et type, puis sur le type seul, dès cinq tickets comparables. Sans assez d'historique, rien n'est affiché. Aussi dans `GET /api/tickets/<id>` (`estimate`) et par `GET /api/estimate`.
- Un ticket s'écrit depuis le téléphone : `/ticket <projet> <ce qu'il faut faire>` sur Telegram, `ticket: …` sur Telegram ou Slack. Le premier mot est le projet (nom ou préfixe, sans tenir compte de la casse), sinon `default_project` du canal, sinon le bot demande lequel ; le ticket arrive en brouillon, `/ticket!` le met en Prêt, et un message vocal en légende de la commande est transcrit comme dans la console. Le bot répond avec le titre, le projet et le lien. Réservé aux `allowed_users`, qui doivent être nommés.
- Le coût d'un projet se sort session par session, pour le refacturer : le bouton « Exporter (CSV) » des statistiques (tableau de bord et page d'un projet) télécharge une ligne par session de la période — date, ticket, lien, type, sous-type, modèle, statut final, durée, coût, PR —, dont la colonne coût égale le coût affiché pour la même période. Même fichier par `GET /api/spending.csv?project=…&month=2026-10` et par `ponos history --csv --project <nom> --month 2026-10` ; accents et virgules des titres sont échappés.
- Un bilan de la période peut partir tout seul sur Telegram ou Slack : `[notify] digest = "weekly"` (ou `"daily"`, éteint par défaut), avec `digest_day` et `digest_hour`. Un message court donne les tickets livrés par projet, le coût total et par projet, le taux de fusion, les blocages par cause et la liste, liens compris, des tickets qui attendent une décision (en revue, bloqués, en erreur). Calculé depuis `ponos.db` et le board, sans session ; envoyé une seule fois par période, même si plusieurs passes tournent, et rattrapé au réveil d'une machine endormie. `ponos notify --digest` envoie tout de suite la période en cours pour l'essayer.
- La page Objectifs trie ses cartes par échéance, la plus proche d'abord et les objectifs sans échéance en dernier, puis par priorité. À côté de l'échéance, un objectif actif dont la date est passée porte un badge « En retard », et un objectif dû dans la semaine « Dans N jours » (« Aujourd'hui » le jour même) ; un objectif atteint ou abandonné n'en porte aucun.
- La page d'un projet a un onglet « Récurrences » (`&tab=schedules`) : ses récurrences, en tableau ou en calendrier, et « Nouvelle récurrence » avec le projet déjà choisi. Sous ses chiffres, un encart « Objectifs » montre les objectifs actifs qui le nomment, chacun avec son avancement, et mène à la page Objectifs filtrée sur lui. Un projet seulement déclaré dans `config.toml` n'a ni l'un ni l'autre, et dit pourquoi il n'a pas de « Nouveau ticket » : « Ce projet n'a pas de page : créez-la pour y rattacher des tickets », avec un lien qui ouvre « Nouveau projet » sur son nom et son chemin — créer la page sous ce nom n'est plus refusé comme un nom déjà pris.
- La palette Ctrl+K propose toutes les créations : « Nouvelle idée », « Nouvel objectif », « Nouvelle récurrence » et « Nouvelle session » rejoignent « Nouveau ticket » et « Nouveau projet », chacune ouvrant son formulaire (la session, une conversation vide dans le panneau). La page Sessions y est parmi les pages. Sur la page d'un projet, l'entrée devient « Nouveau ticket pour <projet> », le projet déjà choisi dans le formulaire. Et la touche N, hors d'un champ et sans fenêtre ouverte, ouvre « Nouveau ticket » sans passer par la palette, qui l'affiche à côté de l'entrée.
- Le connecteur MCP parle d'objectifs : l'outil `list_goals` (lecture) les liste avec leur statut, leur échéance et leur avancement, `create_task` rattache la tâche à un objectif donné par son nom (sans tenir compte de la casse) ou son identifiant — un objectif inconnu est refusé avec la liste des objectifs connus —, et `list_tasks` comme `get_task` disent l'objectif de chaque tâche.
- La page d'un objectif liste ses tickets, groupés par colonne dans l'ordre du board, chacun avec son numéro court et un lien qui ouvre sa fenêtre par-dessus la page ; un bouton « + Ticket » ouvre le formulaire « Nouveau ticket » avec l'objectif déjà choisi. L'API des objectifs donne pour cela la colonne et le numéro court de chaque ticket lié (`linked`).
- Un compte GitHub dont la facturation Actions bloque les jobs (« recent account payments have failed or your spending limit needs to be increased ») a sa propre cause, `ci.billing` (« Facturation GitHub ») : ses pull requests ne sont plus bloquées une à une avec la phrase anglaise de GitHub, elles attendent dans *Validé*, la cause sur leur carte, sans aucune session relancée. Le compte est annoncé une seule fois (« GitHub Actions est bloqué par la facturation du compte X »), sur le bureau et les canaux, et la santé de l'installation (`ponos doctor`, bande du tableau de bord) l'avertit tant qu'une fusion l'attend. Toutes les heures, Ponos demande à GitHub de relancer les jobs refusés ; dès qu'ils démarrent, les fusions reprennent seules.
- La CI d'un projet peut tourner sur la machine avant l'ouverture de la pull request : une fois que la session a commité, la commande déclarée dans l'onglet Réglages du projet (`make ci`, `npm run ci`…) — ou, à défaut, ses workflows GitHub via `act` s'il est installé — tourne dans Docker ; rouge, elle repart vers la même session pour être corrigée, puis relancée, jusqu'à `runner.local_ci_attempts` fois (3). La pull request ne s'ouvre que si elle passe ; sinon le ticket est bloqué (`merge.local-ci-failed`) avec la question. Le ticket n'en garde qu'une ligne (« CI locale : OK », « CI locale : échec, corrigé en 2 tentatives »), sans les logs. Désactivée par défaut (`runner.local_ci`), activable globalement (Code et dépôts › CI locale avant pull request) ou par projet, et seulement si Docker répond : les réglages disent « Docker détecté » ou « Docker absent », et grisent l'option sans lui ; `ponos doctor` le vérifie aussi. `runner.local_ci_concurrent` (1) borne le nombre de CI locales simultanées ; conteneurs, réseaux et volumes de compose sont nommés `ponos-ci-<ticket>` (`COMPOSE_PROJECT_NAME`, `PONOS_CI_NAME`) et supprimés à la fin de chaque passage. La CI de GitHub reste le contrôle final.
- Une nouvelle conversation se démarre depuis le panneau de discussion : le crayon, avec son infobulle, ou Ctrl+Shift+O (⌘⇧O sur Mac), ouvre une conversation vide sur le modèle déjà choisi ; l'horloge à côté liste les dernières conversations, avec leur titre et leur date, pour rouvrir l'une d'elles, et mène à la page Sessions pour les autres.
- Un ticket en cours montre son avancement : le prompt demande à l'agent d'écrire son plan en liste de tâches (`TodoWrite`), et la carte affiche une fine barre avec « 3 / 5 · 60 % » et la tâche en cours dessous, mise à jour quand l'agent coche ou ajoute une tâche. Sans plan, la barre est indéterminée (animée) : jamais de pourcentage calculé sur les étapes. La fiche du ticket liste le plan avec les tâches cochées, et la colonne *Progress* de Notion reçoit le même résumé court (« 3/5 — écriture des tests »).
- La clé API Anthropic se teste depuis les réglages : un bouton « Tester la connexion » à côté du champ « Anthropic API key » (Modèles › Fournisseur et modèle par défaut) demande à Anthropic si la clé tapée — ou, champ vide, celle enregistrée ou donnée par `ANTHROPIC_API_KEY` — fonctionne, sans rien enregistrer. Jusqu'ici, seule la première connexion vérifiait la clé.
- Un ticket en cours se met en pause ou s'abandonne depuis la console, sur sa carte comme sur sa fiche. **Mettre en pause** arrête proprement la session, enregistre le travail non commité dans un commit de sauvegarde, garde la worktree et passe le ticket en *Paused* (« En pause ») : le runner ne le reprend jamais seul, même si on commente dessous. **Reprendre** le remet en *Ready* et la session suivante repart de la worktree et du travail existants. **Abandonner**, après confirmation, arrête la session, supprime la worktree (sans résidu) et passe le ticket en *Cancelled*. Les deux marchent aussi quand la session est déjà morte ou bloquée, et laissent une ligne courte sur le ticket (« Mis en pause », « Abandonné »). Le nouveau statut `paused` s'ajoute au select de la base (`ponos init`), se nomme dans `[notion.status]` et se vérifie avec `ponos doctor`.

- La première connexion d'une installation neuve (image Docker, template Dokploy) ouvre l'assistant : un board sans Notion étant utilisable d'emblée, rien n'indiquait qu'il restait des réglages à faire et la console s'ouvrait sur un tableau vide. L'assistant (Claude, Notion, GitHub, premier projet, canaux) se propose maintenant jusqu'à ce qu'on ait atteint son récapitulatif — une seule fois ; ensuite les réglages se modifient dans les paramètres.
- Les idées se cherchent toutes seules, selon un planning réglé depuis le bouton « Réglages » de l'écran Idées (ou `runner.ideas_*` dans `config.toml`) : désactivé par défaut, toutes les 4 h, tous les jours à une heure, toutes les semaines un jour et une heure, toutes les N heures ou selon une expression cron, sur le moteur des récurrences et le fuseau de la machine. Tous les projets (ceux ajoutés plus tard compris) ou une sélection, l'espace de travail à part, et chaque projet peut se désactiver ou s'activer depuis sa page. Garde-fous : idées par passe et par projet (10), projet sauté au-delà de N idées nouvelles non triées (20, dit dans le journal), plafond de coût par passe, modèle, notification facultative sur les canaux. L'écran Idées rappelle la prochaine et la dernière passe, la vue Calendrier des récurrences dessine les passes à venir en lecture seule, et `ponos doctor` vérifie le planning. Les passes tournent dans la console ; le bouton « Ponos, trouve-moi des idées » reste disponible à tout moment.
- Une nouvelle identité : un logo et une mascotte simplifiée. Le logo — la flamme et l'écran du robot dans le cadre du symbole Hermez, en clair et en sombre — devient le favicon (il suit le thème du système), l'icône de l'app installée, de l'écran d'accueil iOS, du bureau, des notifications et du template Dokploy, et reste lisible en 16 px. La mascotte passe à plat : trois formes, deux oranges, un visage par état sur son écran (sept états, les mêmes noms), sans dégradé ni tunique, et des animations sobres — respiration, clignement, flamme qui ondule — qui s'arrêtent sous `prefers-reduced-motion`.
- L'écran Récurrences s'ouvre en deux colonnes, comme les Projets : la liste à gauche (règle, interrupteur, prochaine exécution, projet, badge en cas de problème), et à droite la récurrence choisie — ses tickets, leur coût total et moyen, leur durée moyenne, le taux de réussite, un graphique par semaine, puis les onglets Tickets, Exécutions et Réglages, modifiables sur place. La sélection et l'onglet sont dans l'adresse ; sur mobile, la récurrence s'ouvre en plein écran avec un bouton retour. Ponos garde désormais chaque exécution d'une récurrence dans `ponos.db` — le ticket créé, ou pourquoi aucun (sautée, erreur) ; les tickets d'avant sont retrouvés par l'historique et par leur titre daté. Le projet d'une récurrence se choisit dans son formulaire.

### Breaking
- **`config.toml` ne lit plus que ce qu'il connaît, et `ponos config` convertit un fichier d'avant.** Une clé ou une table qu'aucun modèle ne lit arrête maintenant le runner, la console, la sauvegarde des Réglages et `ponos doctor`, avec sa ligne et, s'il y en a une, la clé qu'elle voulait sans doute dire : `config.toml, line 4: runner.max_concurent is not a key of config.toml (did you mean runner.max_concurrent?) — ponos config converts a file an older version wrote`. Ce qui tolérait les anciennes clés (`schema.REMOVED`, `schema.unknown`, les avertissements « clé inconnue » et « clé devenue constante » de `ponos doctor` et de la bande de santé, la lecture des quatre booléens `force_validated_<type>`, de `[projects]` et de `[vault.projects]`, la section *Dossiers des projets* des Réglages et la lecture seule de l'ancien fichier dans la fiche projet) disparaît. **À faire une fois, après la mise à jour : `ponos config`** (ou `ponos config --convert`, qui n'ouvre jamais d'éditeur). La commande garde le fichier d'avant à côté (`config.toml.old.bak`), puis réécrit le fichier ligne à ligne, commentaires conservés ; relancée, elle ne trouve rien à faire et n'écrit rien. Aucun démarrage ne convertit tout seul. Une clé qu'elle ne sait pas retirée (une faute de frappe, peut-être d'une vraie clé) est laissée en place, et le chargement la nomme. Où est partie chaque clé retirée par les quatre étapes :
  - **dans le coffre de Ponos** (secrets) : `web.token` → `PONOS_WEB_TOKEN`, `web.password` → `PONOS_WEB_PASSWORD` (en digest scrypt), `notify.telegram.token` → `PONOS_TELEGRAM_TOKEN`, `notify.slack.token` → `PONOS_SLACK_TOKEN`, `claude.api_key` → `ANTHROPIC_API_KEY`, `openrouter.key` → `OPENROUTER_API_KEY`, `github_access.token` → `PONOS_GITHUB_TOKEN` — et tout `secrets.env`, supprimé ensuite ;
  - **dans `ponos.db`, sur la fiche du projet** (onglet Réglages) : chaque ligne de `[projects]` → *Chemin du dépôt* ; chaque table de `[vault.projects]` → *Clés du coffre* (ce que le projet dit déjà l'emporte ; une variable réservée au runner, `PONOS_*` ou `ANTHROPIC_API_KEY`, est écartée et nommée ; un nom qu'aucun projet du board ne porte est retiré et nommé, la ligne restant dans `config.toml.old.bak`) ;
  - **dans une autre clé** : `runner.force_validated_code`, `_writing`, `_external`, `_publication` → la liste `runner.force_validated` ; `runner.notify` → `notify.desktop` ; `openrouter.route_sessions` → `claude.provider = "openrouter"` ;
  - **devenues des constantes du code**, à la valeur de leur ancien défaut (détaillée plus bas) : `[runner]` `max_concurrent_per_project`, `relaunch_delay_seconds`, `min_free_memory_mb`, `max_load_per_core`, `session_workers`, `min_free_disk_mb`, `credit_reserve_percent`, `permission_mode`, `branch_prefix`, `fetch`, `push`, `open_pull_request`, `rebase`, `dry_run`, `resolve_conflicts`, `resolve_conflicts_except`, `resolve_model`, `checks_timeout_minutes`, `local_ci_attempts`, `local_ci_concurrent`, `review_model`, `setup_timeout_minutes`, `keep_worktree_on_failure`, `attach_sessions`, `session_host`, `prompt_file`, `document_prompt_file`, `delivery_prompt_file`, `progress`, `progress_interval_seconds`, `reply`, `reply_interval_seconds`, `pr_review_comments`, `pr_review_mention`, `reply_scan`, `reply_timeout_minutes`, `reply_permission_mode`, `on`, `on_interval_seconds`, `on_max_depth`, `on_timeout_minutes`, `on_permission_mode`, `unblock_interval_seconds`, `schedule`, `update_interval_seconds`, `log_retention_days`, `clean_done_worktrees`, `stale_worktree_days`, `tmp_retention_hours`, `docker_prune`, `worktree_exclude`, `classify`, `classify_model`, `classify_confidence`, `auto_model`, `auto_model_light`, `auto_model_standard`, `auto_model_heavy`, `auto_model_heaviest`, `auto_model_code`, `auto_model_writing`, `auto_model_external`, `auto_model_publication`, `auto_model_subtype_<type>` (bug, feature, improvement, chore, refactor, perf, docs, security), `auto_model_escalate`, `use_fable` ; `[notify]` `replies`, `digest_day`, `digest_hour`, `telegram.default_project`, `slack.default_project` ; `[web]` `trusted_proxies` (toujours réglable par `PONOS_WEB_TRUSTED_PROXIES`), `poll_seconds`, `chat_timeout_minutes`, `chat_model`, `attachment_max_mb`, `attachment_days`, `send_after_transcription` ; `[budget]` `on_usd` ; les tables entières `[openrouter]` (`base_url`, `transcription_model`), `[speech]` (`enabled`, `voice_fr`, `voice_en`, `speed`), `[browser]` (`default`, `headless`) et `[review]` (`ci_retries`) ;
  - **sans successeur** : la table `[notion]` et ses sous-tables (`[notion.pages]`, `[notion.properties]`, `[notion.status]`, `[notion.types]`) — Ponos ne parle plus à Notion, le board est `ponos.db` ; et, retirées plus tôt avec le board Markdown, `[storage]` et `[issues]`, que la commande enlève aussi.

  Voir [A file from an older version](guide/configuration.md#a-file-from-an-older-version-ponos-config).
- **Notion n'est plus pris en charge.** Ponos ne parle plus à Notion : le board, c'est la console et `ponos.db`, seule source de vérité. Le client Notion, le miroir (la file rejouée vers Notion), la lecture des commentaires écrits dans Notion, l'identité et la liste des pages gardées à côté de la base (`notion-identity.json`, `notion-pages.json`) et la vérification des colonnes Notion par `ponos doctor` sont retirés ; le groupe « Notion » de la santé devient « Board ». `ponos init` (qui construisait les bases Notion) et `ponos import notion` (qui a servi une fois, pour la bascule, et reste dans l'historique git) disparaissent, ainsi que l'étape Notion de la première connexion et la section Notion des Réglages. La configuration n'a plus de table `[notion]` ni de `PONOS_NOTION_TOKEN` : une table `[notion]` (ou `[notion.pages]`, `[notion.properties]`, `[notion.status]`) restée dans `config.toml` empêche le runner et la console de démarrer, avec la ligne et un message qui dit de la retirer ; `PONOS_NOTION_TOKEN` n'est plus lu (à retirer de `secrets.env`, du compose ou du template Dokploy). Le mot qui demande une réponse plutôt qu'une passe n'est plus réglable : `@claude`, `@ponos` ou `@runner`. Le relevé des commentaires page par page, toutes les 60 s et par fenêtre tournante (`reply_interval_seconds`, `reply_scan`), disparaît aussi : le démon cherche une réponse à écrire dès qu'un commentaire arrive, dans les tickets commentés le plus récemment, et la session d'un fil est gardée sur la réponse elle-même. Au premier démarrage, une migration de `ponos.db` — précédée, comme les autres, d'une copie automatique du fichier (`ponos.db.v<N>.bak`) — supprime les tables du miroir, des pages remises en forme et du relevé des commentaires (`conversation_pages`, `conversation_threads`, `conversation_scan` — la session de chaque fil passe sur son dernier commentaire) et la colonne qui gardait l'adresse Notion de chaque ticket. L'espace Notion lui-même n'est jamais touché. Voir [Coming from Notion](guide/board.md#coming-from-notion).
- `[projects]` et `[vault.projects]` quittent `config.toml` pour `ponos.db`, par projet : l'onglet Réglages de la fiche projet a deux cartes de plus, *Chemin du dépôt* (le chemin du clone sur cette machine) et *Clés du coffre* (une ligne `NPM_TOKEN = hermez/npm` par variable donnée aux sessions du projet). Le chemin du projet passe avant la propriété `Path` de la page. Les deux sections d'un ancien fichier ne sont plus lues : `ponos config` les déplace dans la fiche de chaque projet.
- `config.toml` descend à une trentaine de clés : ce que personne ne change est une constante du code, à la valeur qu'avait le défaut, et `config.example.toml` tient en moins de 150 lignes. Réglages ne montre plus que les clés gardées. Une clé retirée encore présente dans un fichier l'empêche de se charger, `ponos config` la retire (voir l'entrée récapitulative ci-dessus). Gardées : `[notion]` `workspace`, `tickets_database`, `mention`, `pages` ; `[runner]` `workspace_root`, `interval_seconds`, `max_concurrent`, `timeout_minutes`, `language`, `app_language`, `model`, `base_branch`, `merge_method`, `auto_update`, `update_channel`, `force_validated`, `local_ci`, `self_review`, `unblock`, `wait_for_credits` et les `ideas_*` (le dialogue *Planifié* les écrit) ; `[budget]` `daily_usd`, `per_ticket_usd` ; `[notify]` `desktop`, `events`, `digest`, `telegram.chat`, `slack.channel` (et `allowed_users` de chaque canal : qui peut commander est une sécurité) ; `[web]` `host`, `port`, `url`, `email` ; `[claude]` `provider` ; `[permissions]` `allowed`, `ask` ; `[github_access]` `mode`, `token_item` ; `[projects]`, `[github]`, `[vault]` (des tables dont l'utilisateur choisit les clés).
- `runner.force_validated_code`, `_writing`, `_external` et `_publication` (quatre booléens) deviennent la liste `runner.force_validated = ["code", "publication"]`. Un fichier qui a encore les booléens ne se charge plus : `ponos config` écrit la liste à leur place.
- `openrouter.route_sessions` disparaît : les sessions tournent sur OpenRouter exactement quand `claude.provider = "openrouter"`. Une clé OpenRouter seule, ou avec `route_sessions = true` sans fournisseur choisi, n'y envoie plus les sessions — choisir le fournisseur dans *Réglages → Modèles* ou à la première connexion.
- Constantes, avec leur valeur (celle de l'ancien défaut) — `[runner]` : `max_concurrent_per_project` 2, `relaunch_delay_seconds` 15, `min_free_memory_mb` 2048, `max_load_per_core` 1,5, `session_workers` 0, `min_free_disk_mb` 5120, `credit_reserve_percent` 5, `permission_mode` `bypassPermissions`, `branch_prefix` `ticket/`, `fetch`, `push`, `open_pull_request`, `rebase` à `true`, `dry_run` `false`, `resolve_conflicts` `true`, `resolve_conflicts_except` vide, `resolve_model` vide, `checks_timeout_minutes` 20, `local_ci_attempts` 3, `local_ci_concurrent` 1, `review_model` `sonnet`, `setup_timeout_minutes` 10, `keep_worktree_on_failure` `true`, `attach_sessions` `true`, `session_host` vide, `prompt_file`, `document_prompt_file`, `delivery_prompt_file` vides, `notify` `true` (remplacé par `notify.desktop`), `progress` `true`, `progress_interval_seconds` 10, `reply` `true`, `reply_interval_seconds` 60, `pr_review_comments` `true`, `pr_review_mention` `@ponos`, `reply_scan` 20, `reply_timeout_minutes` 10, `reply_permission_mode` `plan`, `on` `true`, `on_interval_seconds` 30, `on_max_depth` 3, `on_timeout_minutes` 10, `on_permission_mode` vide, `unblock_interval_seconds` 21 600, `schedule` `true`, `update_interval_seconds` 3 600, `log_retention_days` 14, `clean_done_worktrees` `true`, `stale_worktree_days` 30, `tmp_retention_hours` 24, `docker_prune` `true`, `worktree_exclude` vide, `classify` `true`, `classify_model` `haiku`, `classify_confidence` `medium`, `auto_model` `true`, `auto_model_light|standard|heavy|heaviest` `haiku|sonnet|opus|fable`, `auto_model_code|writing|external|publication` `standard|light|standard|standard`, `auto_model_subtype_<type>` (Chore et Docs `lower`, Security `higher`, les autres `same`), `auto_model_escalate` `true`, `use_fable` `false`. `[notify]` : `replies` `true`, `digest_day` `monday`, `digest_hour` 9, `telegram.default_project` et `slack.default_project` vides. `[web]` : `trusted_proxies` `["127.0.0.1", "::1"]` (reste réglable par `PONOS_WEB_TRUSTED_PROXIES`), `poll_seconds` 15, `chat_timeout_minutes` 20, `chat_model` vide, `attachment_max_mb` 25, `attachment_days` 7, `send_after_transcription` `false`. `[openrouter]` : `base_url` `https://openrouter.ai/api/v1`, `transcription_model` `openai/whisper-1` (la clé reste un secret). `[speech]` : `enabled` `true`, `voice_fr` `fr_FR-siwis-medium`, `voice_en` `en_US-lessac-medium`, `speed` 100. `[browser]` : `default` `ponos`, `headless` `true`. `[review]` : `ci_retries` 5. `[budget]` : `on_usd` 1,0.

### Changed

- Console : les fenêtres s'ouvrent sans figer la page. Le panneau latéral (la conversation) glisse en 200 ms au plus, et se referme en 150 ms au lieu de 500 et 300 ; aucune autre animation de sortie des composants ne dépasse 200 ms. react-resource-view passe en 2.1 : la liste des tickets ne dessine plus que les lignes à l'écran (814 nœuds au lieu de 57 625 sur un board de 2 000 tickets), et ses composants n'emploient plus les sélecteurs qui faisaient recalculer le style de toute la page à chaque fenêtre ouverte ou fermée. Les mêmes règles sont réécrites dans la console (bulle de message) et, pour react-data-form 0.3, dans `index.css` ; la largeur de barre de défilement retirée n'est plus héritée par chaque élément, et le gel des clics de la page sous la fenêtre ne restyle plus la page entière. Sur un board de 2 000 tickets, aucune ouverture ni fermeture de fenêtre ne laisse plus de tâche de plus de 50 ms — palette (74 ms avant), conversation de 500 messages (79 ms), fenêtre d'un ticket (98 ms), palette sur la liste des tickets (2,9 s à l'ouverture, quatre tâches d'une seconde à la fermeture) — sauf la toute première ouverture de « Nouveau ticket » (105 ms avant, 54 à 64 ms : la première création de l'éditeur Markdown). Un test (`stylesheet.test.ts`) refuse ces sélecteurs dans la feuille construite.
- Console : une très longue conversation ne monte plus tous ses messages. Elle s'ouvre sur ses 60 derniers ; le bouton « Afficher les précédents », au-dessus, en ajoute 60 de plus sans faire sauter la lecture, et un nouveau message reste suivi en bas. Sur 500 messages, la page ne porte plus que ceux-là (Ctrl+F trouve ceux qui sont affichés), et un test du navigateur échoue désormais si une frappe y dépasse 16 ms.
- Console : une longue conversation ne ralentit plus la frappe. Un message déjà affiché n'est plus redessiné à chaque morceau d'une réponse en cours ni à chaque rendu de la conversation (le bouton « Écouter » recevait une fonction neuve à chaque rendu) ; les messages hors de l'écran ne sont plus mis en page (`content-visibility: auto`, toujours trouvés par Ctrl+F) et la liste est isolée du reste de la page (`contain: strict`). À 120 messages, une frappe passe de 46 à 21 ms dans Chrome (17 ms pour la même page à 2 messages). Un lecteur d'écran n'annonce plus que les messages ajoutés, plus chaque mot d'une réponse qui arrive. « Dernier message » va bien jusqu'en bas même quand le dernier message a grandi hors de vue.
- Console : le champ de saisie de la conversation ne mesure plus sa hauteur à chaque frappe. Il grandit par `field-sizing: content` là où le navigateur le comprend (Chrome, Edge), sans lire `scrollHeight` ni forcer la mise en page de toute la page dans le gestionnaire de la frappe — de 34 ms à 1 ms sur une conversation de 120 messages. Ailleurs, il n'est remesuré qu'en grandissant tant qu'il n'a pas atteint huit lignes, ou quand des mots disparaissent d'un champ de plusieurs lignes.
- Le **tableau de bord ne se fige plus** à chaque mouvement du tableau pendant qu'un ticket tourne : sur un tableau de 2 266 tickets (dont 2 184 terminés), un événement `changes` du flux coûtait 850 à 900 ms de script puis 640 à 710 ms de rendu sur une machine lente (CPU ×4), 60 à 100 ms aujourd'hui, en morceaux. Un ticket inchangé garde sa ligne (et sa carte n'est plus redessinée), les montants et les dates réutilisent leur formateur, la barre de recherche ne compare plus chaque ticket à chaque option, les colonnes ne passent plus tout l'historique de *Terminé* au composant de colonne, le tableau n'est plus dans le contexte de la console (la conversation ouverte n'est plus redessinée à chaque mouvement) et ses lecteurs ne se redessinent que si ce qu'ils en lisent change.
- Page d'un ticket : le cadre « Ticket / Exécution » devient une bande compacte, **sous le titre et au-dessus des onglets**, visible quel que soit l'onglet — projet, type, priorité, statut, puis PR, branche (lien sur le dépôt, nouveau champ `branch` de `GET /api/tickets/<id>`), coût, modèle et durée ; l'identifiant de session et la machine sont dans le « … » en bout de bande, qui les déplie dans la page (pas en info-bulle, illisible au toucher). Dans la fenêtre du ticket, l'objectif n'est plus dit deux fois (le sélecteur, avec son icône, suffit). Dans En direct, les lignes du protocole de fin de session (`DONE`, `WHY`, `CATEGORY`, `QUESTION`, `MODE`, `CODE`, `RESULT`) ne s'affichent plus.
- Les **notifications bureau** laissent une trace dans `ponos.log` (`ponos logs --service`) : une ligne par notification avec le chemin pris (`dbus+follow`, `notify-send` ou `nothing`) et la raison d'un repli (outil absent, processus de suivi impossible à lancer) ; le processus qui suit une notification écrit lui aussi dans le journal — l'identifiant donné par le bureau ou ce que `gdbus` a répondu en la refusant, le repli sur `notify-send`, l'action cliquée, la commande `xdg-open` et son code de retour, la fermeture sans clic ou l'heure écoulée. Avec `notify.desktop = false`, le journal dit une fois par jour que les notifications bureau sont désactivées. Rien ne s'ajoute à la sortie standard. Voir [Troubleshooting](guide/troubleshooting.md).
- **Cassant :** une fois `ponos import notion` passé, le runner, la console, le MCP et la CLI lisent et écrivent les tickets dans `ponos.db` (`ledger.py`) et plus jamais dans Notion, que seul le miroir touche : un jeton refusé ou un réseau coupé ne bloque plus aucun ticket prêt, et Notion se met à jour au retour. Un ticket créé dans la console apparaît dans Notion à la passe suivante, un ticket créé dans Notion apparaît dans la console. Tant que la base n'a aucun ticket, Notion reste le board comme avant. La passe garde les bases de Notion et les pages projet lues en dernier (à côté de `ponos.db`) pour démarrer quand Notion ne répond pas ; le ticket porte désormais son rôle et son objectif (migration 45). Voir « The mirror » dans `guide/board.md`.

- **Breaking** — Le board Markdown n'existe plus : ses modules (le board en fichiers et sa synchro avec Notion), la commande de synchro et toute la table `storage` de `config.toml` (`mode`, `path`, `conflict`, `on_every_pass`) sont retirés, avec le board en issues GitHub (table `issues`), qui n'en était qu'un mode. Les tickets sont dans `ponos.db` ; Notion en est le miroir quand `notion.token` est renseigné. Les projets, agents, objectifs, récurrences et le contexte permanent restent dans Notion avec un jeton, et vivent dans `ponos.db` (tables `board_pages` et `board_comments`) sans jeton : une installation qui ne nomme aucun Notion est valide et n'a rien à configurer. Un `config.toml` qui garde ces deux tables est lu sans eux, et `ponos doctor` le dit ; un dossier `board/` d'avant n'est plus lu (rien n'est supprimé). La console, la démo (`scripts/demo.py`) et les tests e2e tournent sur un `ponos.db` jetable au lieu d'un dossier de fichiers.
- **Breaking** — Une seule commande pour le service : `ponos service on` (ce que faisait `enable` : applique `runner.interval_seconds`, démarre le timer et la console), `ponos service off` (ce que faisait `disable` : arrête le timer, la console et les portes Tailscale), `ponos service status` (l'état de `ponos.timer`, `ponos-web.service` et `ponos-tailscale.service`, la partie « Services » de `ponos status`) et `ponos service run` (la console au premier plan, avec `--host`, `--port`, `--print-token` et `--sign-out-everywhere`). `enable`, `disable` et `serve` disparaissent, sans alias. L'unité `ponos-web.service` lance désormais `ponos service run` : `ponos update` la réécrit et relance la console, sans rien à faire ; un agent launchd posé sur un Mac par une version précédente se repose avec `install.sh`. L'image lance `ponos service run --host 0.0.0.0`.
- **Breaking** — La page d'un ticket a deux parties, les mêmes pour tous : **Mission** (écrite par vous ou par l'agent qui crée le ticket ; Ponos n'y touche jamais, et c'est la seule partie de la page que reçoit une session, avec les réponses en commentaire) et **Ce qui a été fait** (*What was done*), que Ponos réécrit à la fin de chaque session au lieu d'empiler un toggle : le résultat en une phrase, la pull request, le compte rendu de la session — ce qui a changé, les choix à valider, ce qui a été vérifié ou non, ce qui reste —, ce qui reste à vérifier, puis l'historique, une ligne par session (date, durée, coût, résultat, lien vers la session dans la console). Le format vient du journal de `ponos.db` (une migration ajoute `runs.report`), pas du rendu Notion. Le pas-à-pas quitte Notion : le compte rendu en direct n'écrit plus que la colonne `Progress`, chaque étape reste dans le journal (onglet *En direct* de la console, `ponos logs`), et la commande qui reprend une session ratée passe sous le compte rendu en commentaire. Un ticket texte a son texte dans « Ce qui a été fait », et la publication le reprend de là. Les tickets créés par la console, le MCP, un agent, un canal, un déclencheur, une récurrence ou « Réparer main » naissent avec les deux titres ; les tickets ouverts (Prêt, Bloqué, En revue, brouillon) sont mis au format une fois, quelques-uns par passe — la page devient la Mission, ses anciens toggles partent, le dernier compte rendu commenté devient « Ce qui a été fait » ; Terminé et Abandonné ne sont pas touchés. La console montre les deux parties séparément (`mission` et `done` dans `GET /api/tickets/<id>`). Le modèle par défaut de Master Tickets, que l'API de Notion n'atteint pas, se règle à la main avec les titres `## Mission` et `## Ce qui a été fait`. Voir [A ticket's page](guide/tickets.md#a-tickets-page-the-mission-the-result-and-the-journal).
- **Breaking** — Ponos ne reprend plus une installation d'avant le renommage ni ses anciens fichiers : `legacy.py` est retiré, et avec lui le déplacement de `~/.config/ticket-runner` et `~/.local/state/ticket-runner`, la lecture des variables `TICKET_RUNNER_*`, les liens `ticket-runner://session/…`, le cookie de console `ticket_runner_token`, l'alias `ticket-runner` et `scripts/migrate-to-ponos.sh`. Les lignes du workspace ne se cherchent plus sous leurs anciens titres (« Master Tickets », « Master project », « Soul », « Master Scheduler »…) : un board qui les porte encore les nomme sous `[notion.pages]`. Les rapports signés `ticket-runner@<machine>` ne sont plus reconnus comme ceux de Ponos, ni la colonne Agent `ticket-runner@<machine>` comme la sienne. `ponos.db` est la seule mémoire : les anciens `history.jsonl`, `claims.json`, `conversations.json`, `chat.json` et consorts ne sont plus importés (les migrations gardent leurs noms et créent les mêmes tables).
- **Breaking** — Les noms du board sont figés : `[notion.properties]`, `[notion.status]` et `[notion.types]` ne sont plus lus (un fichier qui les garde est lu sans eux, sans avertissement). Les colonnes, statuts et options sont des constantes du code — `statut` (select : `draft`, `ready`, `progress`, `review`, `validated`, `done`, `blocked`, `paused`, `cancelled`), `Priorité` (nombre de 0 à 100), `Agent` (texte : la machine), `Rôle` (relation facultative vers les agents), `Type` en français (`Code`, `Rédaction`, `Action externe`, `Publication`) — ceux de Master Tickets ; `ponos init` crée exactement ce schéma (le modèle `fable` compris) et `ponos doctor` nomme chaque colonne absente ou d'un autre type, chaque statut manquant et chaque statut qu'il ne connaît pas. Un seul statut pour un ticket arrêté : `failed` disparaît, une panne finit en `blocked` avec sa cause dans `Blocage` — la console n'a plus de colonne « Échec ». Un brouillon s'écrit `draft` au lieu de rester sans statut. Les anciennes options anglaises de `Type` (*Writing*, *External action*) sont encore lues. Les cartes « Noms des colonnes », « Noms des propriétés » et « Noms des types » quittent les réglages de la console, et `doctor` ne propose plus de vider `role`. Liste complète : [The tickets database](guide/board.md#the-tickets-database).
- La page des conversations avec l'espace de travail s'appelle « Conversations » (« Chat » dans la barre du bas d'un téléphone), son bouton « Nouvelle conversation », comme l'entrée de la palette, l'historique du panneau et le réglage « Modèle d'une nouvelle conversation » : « session » ne désigne plus, dans la console, que le travail de Claude sur un ticket. `/conversations` mène à la page, `/sessions` aussi.
- Une pull request validée dont la CI est rouge sans conflit n'est plus bloquée d'emblée : comme après un conflit, sa branche est rejouée sur la base, ses jobs en échec relancés une fois, et, si le rouge est le sien et pas celui de la base, une session lit le log, corrige et commite ; Ponos pousse, attend la CI et fusionne au vert. Encore rouge, le ticket est bloqué comme avant (`merge.checks-failed`), et une seule réparation par commit de tête : revalidée sans nouveau commit, la PR est bloquée aussitôt, sans deuxième session. Il faut `rebase = true`.
- La console et la page d'accueil suivent la dernière version du design system Hermez (Brand Assets) : titres en semi-gras, mode sombre sur le fond `#141414` et l'orange `#f2803f`, libellés en casse de phrase, plus d'étincelle décorative ni de halo qui pulse (seul un état en cours pulse), transitions nommées. Aucun comportement ne change.
- Un ticket peut nommer les tickets qu'il attend, par une relation « Après » vers d'autres tickets du même board : Ponos ne le démarre pas tant que l'un d'eux n'est pas en Fait, sa carte Prêt dit « attend : <ticket> », et il part de lui-même à la première passe qui suit. Plus de session payée pour répondre « le ticket dont j'ai besoin n'est pas encore fait ». `ponos init` ajoute la colonne (`[notion.properties] after`, « Après » par défaut) ; sans elle, rien ne change.
- Un ticket Rédaction, Action externe ou Publication qui demandait en fait une PR ne boucle plus sur « relance-moi en mode Code » : sa session conclut par une ligne `KIND: code`, Ponos passe le Type à Code, le dit en commentaire et le remet en Prêt, et le passage suivant le lance en Code, sans question. Une fois par ticket : une seconde ligne `KIND: code` sur le même ticket n'est plus suivie, il s'arrête comme sa session.
- La console s'ouvre plus vite : son premier chargement, en français, passe de 508 à 455 Ko compressés. Les mots des réglages et de la première connexion arrivent avec ces pages, et la page d'un ticket, celle d'un projet, les idées, le contexte permanent, le panneau Décider et le choix du modèle sont chargés quand ils s'affichent.
- Le site the-ponos.app et le README montrent la console actuelle (Hermez, Dashboard) : le film de la boucle est refilmé en clair et en sombre, et la vidéo promo, restée à l'ancienne console, est retirée au profit de ce film.
- `install.sh` termine, quand des outils manquent, par une seule commande qui les installe tous (`sudo apt-get install -y python3 python3-venv git`), en plus du détail par outil ; sur Debian et Ubuntu, `python3-venv` accompagne désormais `python3`. Quand il faut télécharger uv, l'installeur le dit.
- La ligne d'installation installe la dernière release (le plus haut tag `vX.Y.Z`), celle que suivent les mises à jour automatiques, et non plus la pointe de `main` : `ponos --version` affiche son numéro et `ponos doctor` n'annonce aucune mise à jour dès la première minute. `TR_REF=main` installe toujours la pointe de `main`, et règle alors `runner.update_channel = "main"` pour suivre chaque commit sans être ramené à la release. Un dépôt sans release est installé depuis `main` de la même façon.
- Le site the-ponos.app a une version française, sur `/fr/` : la même page d'accueil, avec un sélecteur de langue EN/FR dans l'en-tête, des balises `hreflang` croisées, les deux pages dans le sitemap et la signature « Un produit Hermez » en pied de page.
- Sur the-ponos.app, l'animation du héros ne dessine plus Validate et Run again à 35 % d'opacité tant que rien n'est revenu : les deux boutons gardent leur place sans s'afficher, puis apparaissent une fois le volet « You decide » allumé. La pastille *Ready* a un fond moins teinté (4,52:1 au lieu de 4,27:1). Lighthouse Accessibilité remonte de 97 à 100, sur mobile comme sur desktop.
- Sans GitHub (ni App connectée, ni `gh`), `ponos doctor` ne compte plus d'erreur tant qu'aucun projet du board n'a de dépôt : la ligne *GitHub access* devient une information — « aucune pull request ne peut s'ouvrir tant que GitHub n'est pas connecté » — et `doctor` sort en 0 si rien d'autre ne manque. Le ✗ revient dès qu'un projet a un dépôt ou un chemin. Dans le récapitulatif de l'assistant, « Cette machine » ne nomme plus `gh` parmi ce qui manque : la ligne GitHub en parle.
- L'étape « Fournisseur Claude » de l'assistant vérifie Claude Code dès que la carte « Claude Code CLI » est choisie : absent, elle le dit et donne les deux commandes à copier (`curl -fsSL https://claude.ai/install.sh | bash`, puis `claude auth login`) ; installé mais pas connecté, `claude auth login` ; connecté, une coche verte et le compte. « Vérifier à nouveau » redemande après coup, et un lien mène à la clé API Anthropic pour qui ne veut pas installer le CLI. On ne le découvre plus au récapitulatif, ni à l'échec du ticket de démonstration.
- `/setup` sur une installation déjà configurée ne repart plus de la langue : si chaque ligne du récapitulatif est OK, l'assistant s'ouvre sur le récapitulatif. Chaque pastille d'étape porte une coche verte quand ses lignes sont OK, une marque orange (ou rouge) sinon, et « Retour à la console » est en haut de la page dès que la console est réclamée. Le récapitulatif n'est plus relu à chaque changement d'étape : une fois par visite, puis après chaque écriture d'une étape.
- La console arrondit chaque montant au centime, le montant exact au survol : sous une réponse du chat, « répondu en 8 min 34 s · 10,97 $ » au lieu de « 8:34 · 10,9715 $ » (« < 0,01 $ » pour un échange qui coûte moins d'un demi-centime), et de même pour le coût des prompts de la colonne *On*. Le bloc Exécution d'un ticket nomme ses deux durées : « travaillé 21 min 17 s » (le temps de travail cumulé) et « dernière session : 4 min » au lieu d'un « 4 min » sans libellé.
- Sur la page Objectifs, une carte sans ticket ne dit plus « 0 sur 0 ticket fait » sur une barre vide : elle dit « Aucun ticket rattaché » et propose « Rattacher des tickets » (le formulaire de l'objectif, ouvert sur son champ Tickets) et « Nouveau ticket pour cet objectif ». Chaque carte nomme aussi les projets de son objectif.
- Sur téléphone, l'en-tête des pages Idées, Récurrences et Réglages tient en quelques lignes : la phrase sous le titre et l'icône à côté disparaissent, les vues ne sont plus que leurs icônes, et les filtres se replient derrière un seul bouton « Filtres » — la recherche des Récurrences à côté, le statut des Idées en un bouton qui garde son compte. « Ponos, trouve-moi des idées », la notation et les réglages des Idées, avec la ligne de la prochaine recherche, passent derrière « ⋯ », à côté de « Nouvelle idée ». La carte des Réglages qui répétait l'onglet choisi n'est plus affichée. À 375 × 812, la première idée passe de ~520 px à ~250 px du haut de l'écran, la première récurrence de ~440 px à ~285 px ; un e2e le vérifie.
- Le récapitulatif de l'assistant (et l'en-tête des Réglages) nomme l'espace Notion par son titre, en lien vers sa page : « Espace Notion « Master workspace » — 1 827 tickets » au lieu de son identifiant de 32 caractères. Dans le bandeau de santé et `ponos doctor`, « Trouvée par son nom, « Master Tickets » » remplace « résolu vers la base 3c34… » : l'identifiant d'une base n'apparaît plus que dans les détails.
- Le bandeau de santé ne dit plus « pour que les tickets partent » quand la seule erreur est un canal de notification : une notification Slack ou Telegram qui n'arrive pas s'y lit en orange, « 1 point à corriger : les notifications Slack n'arrivent pas ». Le rouge et « pour que les tickets partent » restent pour ce qui empêche le runner de prendre un ticket (Notion, Claude, GitHub, les projets).
- Sur un téléphone, le rond orange du chat ne flotte plus par-dessus les pages : il cachait « Tout déplier » dans l'onglet En direct d'un ticket, le lien ↗ au pied des cartes, « Transformer en ticket » sur les idées. La console s'ouvre désormais depuis « Plus », dans la barre du bas ; sur un écran plus large, la bulle reste dans son coin.
- La bande de santé ne dit plus « Laissé en marche » une ligne par processus : les processus restés dans un worktree terminé tiennent en une ligne (« 5 processus laissés en marche dans le worktree opoil-f0ee7aa7 »), qui cite leurs cinq premières commandes et propose « Arrêter », confirmé ; `ponos doctor` les dit de même. Les worktrees des tickets que cette machine a en cours ne sont plus regardés, même entre deux sessions (CI locale, rebase, relance) : leurs serveurs de dev et leurs tests ne sont pas des résidus.
- La cloche ne montre plus qu'une ligne par ticket : son dernier événement, avec le nombre de fois qu'il l'a fait sonner (« 3 questions »), et son badge compte les tickets qui attendent, plus les notifications. Un clic sur la ligne la lit en entier.
- La page Récurrences s'affiche sans attendre Notion : `GET /api/schedules` répond depuis les lignes de la base Schedules que la console tient — lues une première fois dès le démarrage de `ponos service run` —, et les relit en tâche de fond une fois passée la période du flux (`web.poll_seconds`) ; la liste se met à jour quand cette lecture trouve un changement, et une écriture depuis la console (enregistrer, créer, supprimer, lancer) fait relire aussitôt. Le panneau d'une récurrence prend le board que le flux a déjà lu plutôt que de relire tous les tickets. Mesuré sur le vrai Notion (2 récurrences, board de 1 800 tickets) : première ouverture 10,4 s → 77 ms, ouvertures suivantes 341–406 ms → 2–5 ms.
- `GET /api/board` ne fait plus attendre Notion : il répond avec le board que la console tient, quel que soit son âge, et le relit en tâche de fond une fois passée la période du flux (`web.poll_seconds`) — une seule fois, même si plusieurs lecteurs le demandent ; seule une écriture de la console fait relire sur-le-champ, pour qu'on y voie ce qu'on vient d'écrire. Le board est gardé sur disque (`web/board.json`, dans le répertoire d'état), si bien qu'une console qui vient de redémarrer répond aussitôt avec celui d'avant, puis se remet à jour. Les colonnes *Done* et *Cancelled* n'y portent plus que leurs 50 tickets modifiés en dernier ; `hidden` compte les autres, colonne par colonne, et `?closed=all` les renvoie tous. La console elle-même n'y perd rien : ses colonnes viennent du flux d'événements, entières. Mesuré sur le board de 2 110 tickets (1 855 terminés) : juste après un redémarrage ou après 20 s sans page ouverte, de 14,0–14,9 s à 21–26 ms ; à chaud, de 50–55 ms à 10–16 ms ; la réponse, de 2,19 Mo à 305 Ko.
- La page Objectifs s'affiche sans attendre Notion : `GET /api/goals` répond depuis ce que la console tient déjà — les objectifs lus la dernière fois, les tickets du board, l'index des projets même expiré — et relit les objectifs en tâche de fond une fois passée la période du flux (`web.poll_seconds`) ; la page se met à jour quand cette lecture trouve un changement. Une console qui n'a pas encore lu son board l'affiche aussitôt, sans avancement, et compte les tickets dès que le board est lu. Après quelques minutes d'inactivité, la réponse passe de 16,7 s (audit) et 693–804 ms (mesuré, board tenu) à 5–7 ms ; sur une console qui ne tient rien encore, de 28,9 s à 3,9 s. Le `list_goals` du serveur MCP lit toujours sur-le-champ.
- La bande de santé du tableau de bord ne fait plus attendre la vérification quand sa dernière a plus de cinq minutes : `GET /api/health` répond aussitôt avec la dernière, et vérifie de nouveau en tâche de fond — une seule fois, même si plusieurs pages la demandent — ; la bande se met à jour quand le résultat arrive par le flux d'événements. Le premier visiteur après l'expiration attendait toute la vérification (18 s mesurées par l'audit, 8,2 s sur une installation de test avec un `gh` lent) ; il reçoit maintenant la réponse en 5 ms. « Revérifier », une correction et un réglage enregistré vérifient toujours sur-le-champ.
- La palette Ctrl+K ne fige plus la page à chaque lettre : elle filtre elle-même ses entrées au lieu de laisser cmdk noter tous les tickets du board, et ne montre que vingt tickets au plus, les ouverts d'abord. Sur un board de 1 848 tickets, l'INP en tapant cinq lettres passe de 1 208–1 288 ms à 88–152 ms. Une entrée n'est trouvée que si chaque mot tapé y figure : « obj » ne propose plus que « Nouvel objectif », « Objectifs » et ce qui contient « obj », plus « Ponos » ni « Portfolio ».
- Ouvrir une carte d'un board chargé ne fige plus la console : sur un board de 1 800 tickets (700 brouillons), le clic tenait la page 1,1 s avant que la fenêtre du ticket s'affiche ; il en prend 0,15 s (`scripts/measure-board.mjs`). Une colonne de travail dessine ses cinquante premières cartes — *Terminé* et *Annulé* toujours leurs trente dernières —, *Voir plus* dessine les suivantes, et une carte déposée dans une colonne reste dessinée quel que soit son rang. Les cartes ne sont plus redessinées quand une fenêtre s'ouvre par-dessus le board, et la barre de recherche ne recompte plus ses filtres à chaque changement d'adresse.
- Les sessions du runner passent derrière le bureau : l'unité `ponos.service` les lance avec `Nice=10`, `CPUWeight=20`, `IOSchedulingClass=idle` et `MemoryHigh=60%` de la mémoire de la machine. Cinq sessions à la fois ne font plus ramer le navigateur qu'elles partagent avec vous ; elles prennent plus de temps à la place. `ponos service on` réécrit l'unité, et `ponos doctor` (comme la bande de santé) affiche ces valeurs sous « Priorité », en avertissant tant que l'unité est l'ancienne.
- Chaque session reçoit sa part des cœurs pour ses tests : `runner.session_workers` (0 par défaut, soit `nproc` divisé par `runner.max_concurrent`, 1 au moins : 2 sur 20 cœurs avec 7 tickets en parallèle) est exporté dans `VITEST_MAX_WORKERS` (et `VITEST_MAX_THREADS`/`VITEST_MAX_FORKS`), `PLAYWRIGHT_WORKERS`, `JEST_WORKERS`, `PYTEST_XDIST_AUTO_NUM_WORKERS`, `CARGO_BUILD_JOBS` et `GOMAXPROCS`, et le prompt demande de ne pas le dépasser, options `--workers`, `--maxWorkers` et `-n` comprises. Sept suites de tests lancées ensemble portaient la charge à 117 sur 20 cœurs ; avec leur part, elle reste à 13. `ponos doctor` et les réglages de la console montrent le nombre ; la config Playwright de Ponos et `tests/run.py` le suivent.
- Le runner ne démarre plus de session quand la machine est déjà saturée : au-dessus de `runner.max_load_per_core` (1,5) fois le nombre de cœurs, en charge moyenne sur une minute, le ticket reste dans *Ready* jusqu'à ce que la charge redescende, comme avec la garde mémoire, et le runner le dit une seule fois. `0` désactive la garde ; `ponos doctor` montre la charge du moment. Le 23/10, sept sessions avaient porté la charge à 74 sur 20 cœurs.
- L'onglet du navigateur reprend le nom du menu sur chaque page : le tableau de bord s'y appelle « Dashboard · Ponos » (« Tableau de bord · Ponos » en français), et non plus « Tableau · Ponos », le nom de la section du bas.
- « Nouvel objectif » s'ouvre en fenêtre centrée, comme « Nouveau ticket » et « Nouveau projet ». Son champ Tickets est une recherche au lieu d'une puce par ticket du board : il propose les tickets non terminés des projets de l'objectif, vingt au plus, et une case l'ouvre aux tickets terminés et aux autres projets. Description et « Atteint quand » (l'ancien « Terminée quand ») donnent un exemple, le statut vaut « actif » quand la base le propose (toujours sans Notion), et l'enregistrement dit « Objectif créé ».
- Une carte de la page Objectifs s'ouvre d'un clic n'importe où, plus seulement sur son titre, et son crayon « Modifier l'objectif » devient une vraie cible de 24 px, nommée d'après l'objectif. Pour un lecteur d'écran, chaque contrôle a désormais un nom complet et unique : « Nouveau ticket pour <projet> » sur chaque carte de projet, « Passer au thème clair » ou « sombre » pour le bouton de thème, « non lue » enfin annoncé sur une notification, et une session sans titre s'appelle « Session sans titre » dans son menu, sa confirmation de suppression et le message qui la suit.
- Une idée transformée en ticket se suit d'un clic : le toast « Ticket créé » (ou « Projet créé ») offre *Ouvrir le ticket* (*Ouvrir le projet*). Et la page des récurrences, quand `runner.schedule = false`, ne donne plus seulement la clé à taper : *Activer dans les réglages* ouvre les réglages sur l'interrupteur, focalisé.
- `ponos init <url> --token -` demande le jeton Notion sans l'afficher, ou le lit sur stdin quand il arrive par un tube (`pass show notion | ponos init <url> --token -`) ; `ponos init <url>` seul le demande aussi dans un terminal tant qu'aucun n'est enregistré, et `PONOS_NOTION_TOKEN` dans l'environnement est pris comme donné, puis enregistré. `--token ntn_…`, la seule forme jusqu'ici, laissait le jeton dans l'historique du shell et dans `ps` le temps de créer les bases ; les messages d'`init` et le guide montrent la nouvelle forme.
- `ponos --version` et le cadre de `ponos` tapé seul nomment le commit en plus du numéro, comme le menu de la console : `ponos 0.2.0+2489ec6`. Avec `runner.update_channel = "main"`, tous les commits entre deux releases répondaient `ponos 0.2.0`, et le numéro ne disait pas quel code tournait — la première chose qu'on demande dans un rapport de bug. Une installation posée exactement sur le tag de sa version (`v0.2.0`) affiche le numéro seul.
- Chaque option de la CLI a son aide dans `--help` : `ponos clean --force` dit ce qu'il supprime (worktrees et dossiers listés, avec leurs changements non commités, leurs branches, les logs de plus de `--days` jours, les conteneurs et processus restés) et quelle branche il garde ; `ponos logs` se décrit « show a session's log (-f to follow) », `ponos mcp` dit que sans action il fait `list`, et `history -n`, `logs -f` et `mcp list -n` s'expliquent. Un test refuse une option ajoutée sans aide.
- Un refus « usage limit reached » dont l'heure de reprise est écrite en millisecondes fait attendre jusqu'à cette heure, comme en secondes, au lieu de six heures : une fenêtre qui se rouvre dans vingt minutes n'immobilise plus le runner tout l'après-midi.
- `ponos`, tapé seul, dit que la CLI reste en anglais quand `config.toml` nomme une autre langue (« The CLI speaks English; the console follows runner.language (fr). ») : la console, les rapports et les notifications suivent `runner.language`, pas les aides, `status`, `doctor` ni les erreurs, dont une moitié vient d'argparse, de git ou de GitHub — les traduire à moitié mettrait deux langues sur le même écran.
- Un ticket *Ready* ne passe plus après les réponses aux commentaires : il démarre dès la passe, et les réponses — avec l'examen des tickets bloqués — prennent ensuite une seule place de `max_concurrent`, une session après l'autre. Jusqu'ici, la passe attendait la fin des réponses (jusqu'à `reply_timeout_minutes`, 10 min) avant de lancer le moindre ticket, places libres ou non.
- Le guide dit comment la console compte l'avancement d'un objectif — les tickets *Done* sur tous ceux qui le visent sauf les annulés, brouillons compris, et seulement pour le premier objectif d'un ticket — et donne les colonnes Notion (`Fini`, `Compté`, `Faits`, `Total`, `Avancement`) qui affichent le même chiffre : un rollup « Percent checked » sur `Fini` seul compte les annulés et s'écartait de la console.
- Un ticket rattaché à un objectif atteint, abandonné ou en pause — ou à un objectif supprimé depuis la console, donc à la corbeille — ne reçoit plus « # L'objectif — … » dans son prompt, comme s'il n'en servait aucun. Un objectif sans `Statut` reste actif.
- Un ticket bloqué découpé en sous-tickets leur passe son objectif, en plus de son projet : les nouveaux tickets comptent dans « n sur m tickets terminés » de l'objectif, au lieu d'en sortir.
- Déplié, le détail « N points à corriger » du tableau de bord pousse la page au lieu de la recouvrir : les cartes Ouverts, Fermés, Créés, Dépensé et les graphiques descendent sous la liste, et se lisent sans la replier.
- `ponos doctor` et la bande de santé de la console signalent les options de la colonne Sous-type que le runner n'écrit pas — « Improvement » à côté d'« Amélioration », « Security » à côté de « Sécurité » —, avec le nombre de tickets sur chacune : une vue Notion filtrée sur l'une manquait les autres. La console propose de réécrire ces tickets vers l'option du runner, puis de retirer les options vidées du select. Une option qui ne désigne aucun sous-type reste à trancher à la main.
- Réglages prennent toute la largeur de la page, comme son en-tête et les autres pages : sur un grand écran, les cartes ne s'arrêtent plus à 1 024 px en laissant une bande vide à droite.
- Les refus du serveur s'affichent en français dans une console réglée en français : objectifs, récurrences, brief d'un projet, ménage et réglages (« Rien à modifier. », « Une passe est en cours — réessayez une fois qu'elle sera terminée. », « « Bug » apparaît deux fois. »…), au lieu de la phrase anglaise du serveur. Une réponse sans message dit « Le serveur a répondu 500 » plutôt que « 500 ». Un refus que la console ne connaît pas reste affiché tel que le serveur l'a écrit.
- Les gestes de la console qui effacent demandent d'abord, et chaque bouton réseau dit où il en est : « Faire le ménage » (Réglages › Général) ouvre une confirmation qui rappelle la règle de rétention et ce qui peut partir au plus, « Jeter » la file des messages en attente demande confirmation puis dit « Messages jetés », et une erreur sur cette file porte un titre au-dessus du message. « Resynchroniser maintenant » fait tourner son icône et se désactive pendant la relecture, puis dit « Tableau relu ».
- La console ne relit plus Notion à chaque page ouverte : le tableau de bord, la page Objectifs, les statistiques et la recherche d'idées reprennent le board que la console a lu il y a moins de `web.poll_seconds` (15 s par défaut), au lieu de refaire chacun la même requête sur la base des tickets — et de relire tous les runs, l'historique et le journal de synchro pour habiller les mêmes cartes. Un ticket créé, déplacé ou modifié depuis la console fait relire Notion à la demande suivante. Deux lectures simultanées à l'ouverture ne font plus chacune une lecture complète : la seconde attend la première. Ouvrir le tableau de bord puis les statistiques coûte une requête Notion au lieu de deux.
- Une clé mal orthographiée dans `config.toml` n'est plus ignorée sans un mot : `ponos doctor` et le bandeau de santé de la console avertissent, en jaune, « config.toml, ligne 4 : runner.max_concurent n'est pas une clé connue — vouliez-vous dire max_concurrent ? », pour une clé comme pour une table inconnue (`[runer]`) ou une clé d'une table imbriquée (`[notify.telegram]`). La configuration n'est pas refusée pour autant, la valeur par défaut s'applique toujours, et les secrets qu'une ancienne version écrivait dans le fichier ne sont pas signalés.

### Fixed
- **La limite des 95 % de l'abonnement retient de nouveau le runner.** Elle lisait le cache que Claude Code remplit pour `/usage`, et seule une session interactive le rafraîchit : celui de cette machine datait du 19/11, ses deux fenêtres étaient « remises à zéro » depuis longtemps, et `ponos status` affichait 0 % pendant que l'abonnement en comptait 16 et plus. Ponos interroge maintenant l'endpoint d'usage de l'abonnement lui-même, avec la connexion que le CLI garde déjà (lue, jamais écrite), au plus toutes les trois minutes. **Une lecture de plus de 15 minutes, ou qui échoue, veut dire « inconnu », jamais 0 %** : `ponos status`, `ponos doctor` et la console disent « consommation inconnue — dernière lecture le 19/11 15:44 », une notification le dit une fois, et le runner continue — mais la limite s'applique dès la première lecture fraîche. `ponos status` et Réglages › Crédits montrent la session de 5 h et la semaine, avec leur pourcentage, leur remise à zéro et l'heure de la lecture. Le seuil se règle dans Réglages › Crédits (« S'arrêter à 95 % », de 50 à 100), qui écrit `runner.credit_reserve_percent` (100 moins ce seuil) — la clé revient dans `config.toml`.
- Un clic sur une notification de bureau ouvre la page du ticket au premier plan, même quand le démon est parti avant la session graphique (lancé au démarrage par systemd, il n'a alors ni `DISPLAY` ni `WAYLAND_DISPLAY`). L'ouverture emprunte à `systemctl --user show-environment` `DISPLAY`, `WAYLAND_DISPLAY`, `XDG_CURRENT_DESKTOP` et `XDG_SESSION_TYPE` quand ils lui manquent, et reçoit le jeton d'activation que GNOME envoie avec le clic (`XDG_ACTIVATION_TOKEN`, et `DESKTOP_STARTUP_ID` pour X11) : sous Wayland, la fenêtre ne reste plus derrière les autres. `ponos logs --service` dit les variables empruntées et si l'ouverture avait un jeton. Voir [Troubleshooting](guide/troubleshooting.md).

- Console : la fenêtre « Lancer N tickets ? » ne déborde plus quand les titres sont longs. La liste et les boutons *Annuler* / *Lancer* restent dans le cadre, sur ordinateur comme sur mobile ; chaque titre passe à la ligne sur deux lignes au plus, avec le titre complet au survol. Le correctif est dans la fenêtre de confirmation elle-même (sa colonne ne s’élargit plus avec son contenu) : aucune autre confirmation ne peut déborder de la même façon.

- Chaque mise à jour n'efface plus Piper (ni Playwright) : les extras facultatifs sont **déclarés** dans `[install] extras` de `config.toml` (`["voice", "browser"]`), chaque version livre un `requirements-<extra>.txt` (export de `uv.lock` avec l'extra, hashes compris) et l'environnement de la nouvelle version les reçoit **avant** que `app` n'y pointe. Un extra impossible à installer ne bloque pas la mise à jour : `ponos doctor`, la bande de santé et une notification disent lequel manque et pourquoi. La première passe sur ce code déclare les extras déjà présents dans l'environnement en cours ou dans la version gardée pour y revenir — une installation qui avait Piper le garde sans rien faire. Nouvelle commande `ponos extras list|add|remove`, bouton *Installer la voix* (admin) dans la console quand Piper manque, et `ponos doctor` conseille `ponos extras add voice` au lieu de `pip install`. Voir « Optional extras » dans `guide/installation.md`.
- Le chat de la console ne répond plus « a message is smaller than that » (413) dès qu'une conversation passe 256 Ko : la page ne poste plus que le nouveau message, au lieu de tout le fil à chaque tour ; un autre client AG-UI peut encore envoyer l'historique complet (jusqu'à 32 Mo), et un corps vraiment trop gros reçoit une phrase claire, en français dans la console.
- Le ménage automatique garde enfin le disque propre : chaque session reçoit un `TMPDIR` à elle sous `~/.cache/ponos/tmp/<session>`, supprimé à sa fin, et la passe quotidienne retire ce qui traîne après `tmp_retention_hours` (24) ainsi que les anciens `tmp*` de `~/.cache` et de `~` intacts depuis 2 h ; elle élague Docker (`docker_prune` : images, cache de build et volumes qu'aucun conteneur n'utilise, jamais un conteneur en marche) et retire les dossiers de `worktrees/` sans dépôt ni ticket. `ponos doctor` montre les tmp et ce que Docker peut rendre, et `ponos clean --force` ne liste plus, ni n'arrête, le worktree d'un ticket en cours.
- La bande de santé du tableau de bord accorde le nombre de tickets des options de sous-type que le runner n'écrit pas (« sur 1 ticket », « sur 6 tickets », plus « sur 6 ticket(s) »), et, en français, met les noms qu'elle cite entre « … » plutôt qu'entre “…” (« Propriétés manquantes : « Type », « Sous-type » »).
- `ponos init` et l'étape Notion de l'assistant distinguent un jeton refusé (401) d'une page non partagée (404) : un jeton faux renvoie au « Secret d'intégration interne » de notion.so/profile/integrations, et seul le 404 conseille le menu « Connections ».
- Une installation neuve a son dossier de travail : `install.sh` crée `runner.workspace_root` (`~/workspace` par défaut), et `ponos doctor` ne le compte plus en erreur juste après l'installation. Le récapitulatif de la première connexion le crée aussi s'il manque, au lieu de dire « OK » sur un dossier que `doctor` venait de dire absent.
- L'assistant de première connexion, lu en français, ne laisse plus passer les phrases du serveur : « gh is not installed », « no Notion token yet… », « Claude Code is not installed », « notion.token … must be set », le statut « Failed » du premier ticket. Chacune est traduite, et ce qu'elle a de technique (réglage, commande, chemin) passe derrière un « Détails ».
- Une installation neuve n'est plus ramenée de `main` à la dernière release par sa première mise à jour : `install.sh` clone en `--depth 1`, l'historique qui relie le tag à la version installée manquait, et v0.2.0 passait pour plus récente que la pointe de `main` — puis `ponos run` refusait la `ponos.db` que cette pointe venait de migrer, et `ponos update` répondait « already on the newest version ». La vérification complète maintenant l'historique d'un clone superficiel, une fois, avant de comparer ; `ponos doctor` ne propose plus de « mise à jour » vers une version plus ancienne.
- La page Sessions ne laisse plus « Fetch Error : the sessions are managed from their page » dans la console du navigateur à chaque ouverture : la liste que la console demande à toute ressource est vide plutôt qu'une erreur. Un e2e ouvre chaque page du menu et échoue sur toute erreur ou tout avertissement de la console.
- La cloche liste tous les tickets que son badge compte : un ticket non lu plus ancien que les 50 dernières lignes n'était plus dans la liste, si bien que le badge pouvait annoncer 5 non lus quand le panneau n'en montrait que 2. Les tickets qui attendent passent maintenant en tête, même anciens, puis les lus, les plus récents d'abord.
- Un ticket bloqué sur son type (`ticket.kind-unsure`) ne repose plus la même question en boucle : la question propose un bouton par type candidat (« Rédaction », « Action externe »…), et la réponse — ce bouton, son numéro ou une phrase qui nomme un seul type, fautes de frappe tolérées (« readction ») — est écrite dans la colonne Type à la passe suivante, qui lance le ticket sans le reclassifier. Le bouton « Relancez tel quel » devient « Relancer tel quel ».
- Un lien vers un ticket supprimé, ou que l'intégration ne voit pas, ne montre plus l'erreur brute de Notion, en anglais, sous un 502 : `GET /api/tickets/<id>` répond 404 « no ticket with id … », traduit, et la page dit « Ce ticket n'existe pas, ou Ponos n'y a pas accès (l'intégration Notion doit être ajoutée à la page). » avec « Retour au tableau », sans « Réessayer » ni seconde requête ; la phrase de Notion reste dans `ponos.log`.
- Les cartes *Prêt* ne portent plus toutes l'encart « en attente : la prochaine lecture du tableau par la passe en cours » : l'attente ordinaire d'un ticket prêt — la prochaine lecture du tableau, le prochain passage de la minuterie, toutes les places prises — n'est plus répétée sur chaque carte, l'en-tête « En cours N/max » la dit une fois. Une carte ne dit pourquoi elle attend que si c'est anormal ou actionnable : crédit, réserve, plafond du jour, minuterie arrêtée, date planifiée, session encore dessus.
- Sur un téléphone (375 px), la navigation ne coupe plus ses libellés : la première entrée de la barre du bas s'appelle « Tableau » au lieu de « Tableau d… », et la barre du haut ne montre plus le fil d'Ariane qu'elle tronquait (« Tableau … », « Récurren… », « Réglages › ») — le titre de la page dit déjà où l'on est. Le bureau ne change pas.
- Repliée, la bande « N points à corriger » du tableau de bord ne recouvre plus la ligne du runner : elle était posée par-dessus, et masquait « N sessions · N tickets en cours » et la minuterie (entièrement à 1440 px, tout sauf « traités · dépensés » sur un téléphone). La bande et la ligne sont maintenant l'une sous l'autre, à toutes les largeurs.
- Un canal Slack ou Telegram illisible n'écrit plus la même erreur dans `ponos.log` à chaque passe, soit toutes les 10 s — elle en faisait 95 % et la rotation n'y gardait plus que huit jours : l'erreur est écrite une fois, puis de nouveau quand elle change, et « readable again » quand elle disparaît. Et `[notify.slack] channel` accepte le nom du canal (`infra` ou `#infra`) : il est cherché une fois par `conversations.list` (portée `channels:read`, `groups:read` pour un canal privé) et son identifiant gardé ; un nom qu'aucun canal visible ne porte est dit tel quel, dans `ponos doctor` comme dans le journal.
- Une session tuée hors de la console (depuis un terminal, par exemple) n'est plus reprise d'office en `--resume` quand on voulait l'abandonner : après la pause de `runner.relaunch_delay_seconds`, Ponos relit le ticket et ne relance que s'il est toujours *En cours* et que personne n'a demandé l'arrêt. Un ticket passé en *Annulé* pendant la pause y reste, et un « Arrêter » ou « Abandonner » cliqué pendant ce temps finit la session comme le bouton Arrêter.
- Un ticket Code qui ne commite rien, au worktree propre, dont le verdict dit que le changement était déjà fait — « Rien à changer : #142 a déjà réparé dev », « déjà corrigées sur main par #63 », une PR ou un commit fusionné qu'il nomme — ou qu'il a traité d'autres PR (rebasées, corrigées, fusionnées), n'est plus bloqué en `session.no-commit` : il passe *In review* avec son compte rendu dans la page. Un travail fait dans la Search Console de Google ou dans Master Tickets compte comme fait hors du dépôt, et va en *Done*. Une session qui dit avoir modifié du code sans le commiter reste bloquée.
- Une base de récurrences sans colonnes `Type` ni `Sous-type` (construite avant elles) n'est plus seulement signalée par `ponos doctor` : la bande de santé propose de les ajouter (bouton Configurer), avec les options des tickets, et `doctor` rappelle que `ponos init` le fait aussi. En attendant, une récurrence dont le projet déclare un dépôt fait naître ses tickets en *Code* au lieu de les laisser au classement, qui lisait un long brief comme de la *Rédaction*.
- Une connexion Claude expirée (« Failed to authenticate: OAuth session expired and could not be refreshed ») n'est plus lue comme une session sans réponse qui bloque chaque ticket l'un après l'autre : le ticket revient dans *Ready* sans blocage, rien d'autre n'est lancé, une seule notification demande de reconnecter Claude (`claude auth login`), et la première passe où `claude auth status` répond connecté reprend le travail toute seule.
- Le coût d'une session que la base refuse d'écrire (base verrouillée, migrée par une autre version…) n'est plus perdu en silence : l'erreur est écrite dans `ponos.log` avec sa trace, la dépense attend dans `spending.owed` à côté de `ponos.db`, le plafond `budget.daily_usd` la compte quand même, et la passe suivante l'écrit dans la base.
- Une pull request de Ponos rejouée sur `main` régénère aussi `frontend/src/lib/api-types.d.ts` : `.ponos.toml` le déclare comme fichier généré, et son build lance `npm run types` (après `uv sync`, pour FastAPI) avant `npm run build`. Une route ajoutée sur `main` ne laisse plus les types de la branche en retard sur le schéma, que la CI frontend refusait (« Les types de l'API sont ceux du schéma »).
- Un ticket Rédaction, Action externe ou Publication dont la session s'arrête sur sa question porte le Blocage `session.question`, comme un ticket Code, et non plus `session.no-answer` (« la session s'est arrêtée sans écrire sa réponse ») : celui-ci est gardé pour une session qui n'a écrit ni ANSWER.md ni question, et `ponos history` comme les comptes par cause ne mélangent plus les deux.
- Ce que l'outil Bash de Claude lance pendant un ticket — Vitest, Playwright, `pnpm dev` — s'arrête avec la session : chaque commande de cet outil ouvre sa propre session Unix, hors du groupe de processus que Ponos arrêtait, et un serveur de dev tournait encore des heures après la fin du ticket. À la fin de chaque session, tout processus dont le répertoire de travail est dans le worktree du ticket reçoit SIGTERM, puis SIGKILL deux secondes plus tard.
- Un run interrompu par un redémarrage de la machine, un `systemctl stop` ou un plantage ne reste plus ouvert pour toujours dans le journal (`status` et `ended_at` vides) : la passe suivante, sous le verrou, le clôt en *failed* sur `worktree.interrupted`, à l'heure de sa dernière étape. Un run dont la session est encore vivante n'est pas touché.
- `ponos doctor` et la bande de santé ne signalent plus « Laissé en marche » pour les processus et les conteneurs d'une session encore en cours (son `claude`, ses serveurs MCP, son serveur de dev, jusqu'au `ponos doctor` qu'elle lance) : seuls ceux d'un worktree sans session vivante restent signalés, et le vrai résidu d'un ticket fini ne se perd plus dans une vingtaine d'avertissements pendant une passe.
- Une passe ne dure plus des jours : elle cesse de prendre de nouveaux tickets dès qu'une nouvelle version est publiée (vérifiée au rythme de `runner.update_interval_seconds`, sans l'installer) ou après 30 minutes, laisse finir les sessions en cours, puis se termine. La passe suivante installe la mise à jour avant de réclamer quoi que ce soit, et la fin de l'unité systemd nettoie ce que les sessions ont laissé tourner. Une passe de 24 h avait tourné sur le code de la veille, et fusionné des pull requests sans le correctif qui les aurait retenues ; une passe dure désormais 30 minutes plus, au plus, la durée d'une session (`runner.timeout_minutes`). Les tickets prêts restent dans *Ready* pour la passe suivante.
- Les boutons « Copier » de la console (commandes MCP et de mise à jour, identifiants de ticket et de projet, chemins, diagnostic) copient aussi depuis une console ouverte en HTTP par son adresse sur le réseau local ou une IP, où le navigateur n'offre pas de presse-papiers : la page copie alors le texte elle-même. Quand rien n'y arrive, un message « Copie impossible : sélectionnez le texte » le dit, au lieu d'un bouton qui ne faisait rien.
- Une récurrence calculée à partir d'une date donnée dans un autre fuseau — un *Last run* en UTC, ou une heure gardée avec son décalage d'avant le passage à l'heure d'hiver — ne tombe plus une heure à côté : la date est d'abord ramenée à l'heure de la machine, et le même instant donne la même prochaine occurrence, pour les cadences comme pour les lignes cron.
- En français, les nombres comptés posés sur un ticket prennent le singulier à 0 : « 0 commit », « 0 étape », « 0 minute », et non plus « 0 commits ». La règle de pluriel suit maintenant la langue ; l'anglais garde « 0 commits ».
- Le badge « conflit » d'une carte reste jusqu'à ce que la page soit modifiée de nouveau : la console le cherchait dans les 200 dernières lignes du journal de synchronisation, où chaque statut vu et chaque passe écrivent aussi, et sur un board actif un conflit de quelques heures en sortait sans que personne l'ait traité. Elle demande maintenant au journal le dernier conflit de chaque ticket, par un index.
- Un ticket remis en Ready (ou en Bloqué) après un plantage, un reboot ou un `kill` ne montre plus sa dernière étape sur sa carte : la passe suivante vide la colonne Progress en même temps qu'elle écrit le statut. Elle gardait « Bash · npm test », et la carte d'un ticket en attente semblait encore en cours d'exécution — seule la fin normale d'une session la vidait.
- « Mettre à jour » n'est plus accepté d'un téléphone relayé par `tailscale serve` ou par un proxy sur la machine : `POST /api/update` et `/api/update/cancel` ne regardaient que l'adresse du pair, `127.0.0.1` pour toute requête relayée. Une requête qui porte un en-tête de proxy (`X-Forwarded-For`, `Forwarded`…) reçoit maintenant 403, et la console ouverte ainsi montre la commande `ponos update` au lieu du bouton.
- Une base Objectifs aux colonnes en anglais (`Criterion`, `Due`, `Status`, `Projects`) se lit partout comme la console l'affiche : le prompt d'un ticket reçoit le critère et l'échéance de son objectif, et les idées d'un projet voient ses caps. Le runner et les idées ne lisaient que `Critère`, `Échéance`, `Statut` et `Projets` ; une seule liste de noms sert maintenant aux trois.
- Deux consoles sur la même adresse — la démo sur 8791 et la vraie sur 8787, un e2e, deux installations — ne se déconnectent plus l'une l'autre : le cookie de connexion porte le port dans son nom (`ponos_token_8787`). Celui d'avant, `ponos_token`, est encore lu et redonné sous le nouveau nom : une session en cours n'est pas perdue à la mise à jour.
- Une adresse que la console n'a pas — `/objectifs`, un lien périmé — ne répond plus `{"error": "no such route: …"}` en JSON brut sur une page noire : le navigateur reçoit la page de la console (en 404), qui dit « Page introuvable » et propose ses vues. Les noms évidents des vues, en français comme en anglais (`/objectifs`, `/projets`, `/reglages`, `/tickets`, `/sessions`…), y mènent directement. Les routes `/api/*` gardent leur 404 JSON.
- Journal d'une session : « Étapes précédentes » ne lit plus qu'une page à la fois — un double clic ajoutait deux fois les mêmes étapes. Le bouton est désactivé, avec un indicateur de chargement, le temps de la lecture ; une lecture qui échoue le dit (« Les étapes précédentes n'ont pas pu être lues ») au lieu de ne rien faire, et une étape déjà affichée ne l'est pas deux fois.
- Objectifs : « Nouvel objectif » n'est plus proposé dans un espace sans base Objectifs — le formulaire, une fois rempli, se faisait refuser à l'enregistrement. La liste vide le dit (« Aucun objectif. », ajoutez une base dans Notion) et, avec une base, propose le bouton « Nouvel objectif » au lieu de renvoyer vers Notion.
- Deux enregistrements simultanés de la configuration — deux onglets des réglages, ou un onglet et la CLI — ne s'effacent plus l'un l'autre : chacun attend son tour sous un verrou (`.config.toml.lock`), là où le second remplaçait le fichier par une copie faite avant le premier, dont les changements disparaissaient sans un mot. Et `ponos init` comme `ponos notify pair` n'écrivent plus `config.toml` en place : ils passent par le même enregistrement que la console, qui remplace le fichier d'un coup et garde l'ancien dans `config.toml.bak` — une coupure en pleine écriture ne laisse plus une configuration tronquée qui empêche le runner de démarrer.
- `uninstall.sh` défait tout ce que `install.sh` a posé : sur un Mac, les agents launchd `app.ponos.run` et `app.ponos.web` sont déchargés puis supprimés (ils continuaient de relancer un binaire effacé) ; la console lancée en arrière-plan sans systemd ni launchd est arrêtée (`install.sh` garde son PID dans `web/serve.pid`) ; le gestionnaire `ponos://` et son association `xdg-mime`, les icônes `hicolor` et les drop-ins `ponos*.service.d` sont retirés ; et les portes Tailscale (serve et Funnel) sont fermées par `ponos tailscale disable` avant que le binaire disparaisse.
- L'audit technique d'octobre 2026 n'est plus publié sur the-ponos.app : il était rangé sous `docs/`, la racine du site, et servi tel quel à `/audit-technique-2026-10.md`. Il vit maintenant dans `notes/`, et un test refuse tout Markdown sous `docs/` comme toute entrée à sa racine que le site ne sert pas exprès.
- Une récurrence dont l'occurrence n'a pas pu être prise ne crée plus de ticket : quand Notion refuse d'écrire `Next` et `Last` sur sa ligne (erreur 5xx, page verrouillée) ou que `Next` est une colonne calculée (formule, rollup) que le runner ne peut pas écrire, `Next` restait dans le passé et chaque passe recréait le même ticket. L'occurrence attend maintenant que l'écriture passe, et `ponos doctor` signale une colonne `Next`, `Last` ou `Last ticket` non inscriptible.
- Un ticket renommé entre deux tentatives reprend sa branche : elle est retrouvée par l'identifiant court du ticket (localement, sinon sur `origin`), quel que soit son titre actuel. Jusqu'ici, le nouveau titre donnait une nouvelle branche — le ticket échouait sur l'ancien worktree (« still holds work from an earlier attempt ») ou repartait de la base en ouvrant une seconde pull request.
- Deux tickets du même dépôt lancés ensemble (`max_concurrent_per_project` vaut 2) ne se disputent plus son `.git` : `fetch`, la création et la suppression des worktrees, le `prune`, la suppression d'une branche et le rejeu d'une branche poussée attendent leur tour, dépôt par dépôt. Ils échouaient de temps à autre sur « cannot lock ref », « could not lock config file », ou un `prune` qui retirait une worktree en cours de création.
- Une session coupée par `timeout_minutes`, arrêtée ou relancée ne coûte plus 0 $ dans le rapport et l'historique : le coût, les tours et la durée annoncés par son dernier événement sont gardés, et une session relancée après avoir été tuée — ou repartie de zéro faute de pouvoir être reprise — additionne ce qu'ont coûté ses deux tentatives au lieu de ne garder que la seconde.
- Une réponse de plus de 100 blocs n'est plus publiée à moitié dans Notion : quand un lot est refusé en cours d'écriture, les blocs déjà écrits sont retirés avant que le ticket passe en Échec. La tentative suivante écrivait jusqu'ici sa réponse entière sous une réponse tronquée.
- Un ticket dont la réclamation ou la fusion échoue sur le board (une erreur 400 de Notion, par exemple) échoue seul : la passe ne s'arrête plus en attendant les sessions encore en cours — parfois des heures, verrou tenu — sans enregistrer leur résultat, qui manquait alors dans `ponos history` et dans le plafond quotidien. Elle continue de remplir les places et d'enregistrer chaque fin.
- Une réponse MCP envoyée en lot (une liste JSON-RPC) masque enfin les secrets du coffre, comme une réponse seule : un client MCP, même en lecture seule, pouvait lire en clair dans `get_task` ou `list_tasks` une valeur que la console remplace par `***`.
- La fenêtre d'un ticket ne propose plus de choisir son objectif sur un board sans colonne « Objectif » : le sélecteur n'y apparaît plus, au lieu d'échouer sur un message d'erreur à chaque choix. Comme dans le formulaire « Nouveau ticket », il n'est là que si le board peut relier un ticket à un objectif.
- La page Objectifs se met à jour toute seule : un objectif créé, modifié ou archivé dans un autre onglet, un ticket lié depuis sa fenêtre, ou un ticket d'un objectif qui change de colonne (passé en Done, par exemple) relit la liste et la page ouverte d'un objectif — « n sur m tickets faits » avance sans recharger la page. Jusqu'ici, les objectifs n'étaient relus qu'en naviguant.
- Modifier un objectif sans priorité n'y écrit plus 50 : une priorité laissée vide dans le formulaire ne touche plus la colonne. Et un objectif dont la colonne « Priorité » est encore un select (« High ») s'enregistre de nouveau : la console lit sa priorité en score de 0 à 100 (« High » vaut 75) au lieu de refuser le mot.
- Un nouvel objectif créé sans statut prend le statut par défaut de la base au lieu d'échouer quand sa colonne « Statut » est de type Statut (Notion refusait un statut vide), et le formulaire propose les statuts de la base plutôt qu'une liste écrite en dur, en minuscules, qui doublait les options d'une colonne select (« atteint » à côté de « Atteint »). Si l'écriture de ses colonnes échoue, la ligne tout juste créée repart à la corbeille : réessayer ne fait plus de doublon.
- Une configuration écrite par un ancien Ponos, avec `agent = "Agent"` sous `[notion.properties]`, ne laisse plus un bandeau « points à corriger pour que les tickets partent » en permanence : le réglage `role`, dont le nom par défaut est aussi « Agent », s'efface quand la configuration donne déjà cette colonne à un réglage qui n'est pas une relation, et le runner ne demande plus à Notion une page d'agent à chaque ticket repris. Quand `role` est écrit en toutes lettres sur une colonne texte, la vérification « Plusieurs réglages désignent la même propriété » propose « Corriger », qui écrit `role = ""` dans `config.toml` après confirmation. Le titre du bandeau ne parle plus de tickets qui ne partent pas quand il n'y a que des avertissements, et le détail d'une propriété de mauvais type (« “Agent” (rich_text ≠ relation) ») ne reste plus en anglais.
- Le sélecteur de modèle de la conversation se lit enfin : le nom du modèle OpenRouter ou Claude s'affiche en entier sur sa propre ligne, l'identifiant technique (complet au survol) et le prix (« $0.29 / $1 par million de tokens ») passent dessous en petit et en gris, et le menu, plus large, ne dépasse plus de l'écran.
- Une récurrence se rattache enfin à un projet depuis la console : son formulaire, à la création comme à l'édition, n'avait pas de champ Projet, si bien que chacun de ses tickets naissait sans projet et revenait en document — une récurrence de code ne s'écrivait que dans Notion. Le projet se choisit comme pour un nouveau ticket, parmi ceux qui ont une page, et une récurrence créée depuis la liste filtrée sur un projet est d'emblée celle de ce projet.
- Une PR validée mais en retard sur sa base n'est plus fusionnée dans la seconde qui suit son rejeu : juste après le push, GitHub n'a encore déclaré aucun check, et cette liste vide passait pour « rien de rouge » — sur un dépôt sans protection de branche, le commit rejoué arrivait sur `main` sans avoir été testé. Sur un dépôt qui a une CI (`.github/workflows`), le ticket reste maintenant en *Validé* et la passe suivante fusionne ce que la CI a vu.
- Les permissions par défaut d'une installation neuve ne sont plus celles du mainteneur : plus de Dokploy, de compte GitHub ni de prénom d'une personne en particulier dans `[permissions]`, dans `config.example.toml` ni dans le prompt de chaque session (« l'utilisateur » à la place). Un ticket visant le mauvais dépôt se règle pour le propriétaire GitHub du projet et ceux que `[github]` nomme. Un `config.toml` qui a déjà écrit ses listes les garde tel quel.
- Une réponse publiée dans Notion n'est plus tronquée : un bloc de code ou un paragraphe de plus de 1 900 caractères (un `ANSWER.md`, une récurrence, le contexte d'un ticket) perdait tout ce qui dépassait, sans un mot. Le texte est maintenant découpé en morceaux dans le même bloc, puis continue dans les blocs suivants au-delà de 100 morceaux.
- Le plafond quotidien (`budget.daily_usd`) compte enfin toutes les sessions payées : celles qui nomment, classent ou donnent un sous-type à un ticket, celle qui répare la CI d'une PR, et celles dont le ticket n'a jamais eu sa ligne d'historique (Notion injoignable, runner planté juste après) passaient à côté. Chaque session est maintenant inscrite à sa fin, dans une table que lit le plafond ; l'historique du jour est repris à la mise à jour. Une publication à validation forcée additionne aussi ses deux sessions (préparation et publication) dans la colonne *Cost* et dans l'historique, au lieu de ne garder que la seconde.
- `ponos status` et `ponos history` ne s'arrêtent plus sur une trace Python quand `ponos.db` a été écrit par une version plus récente : `status` affiche le reste et dit, en une ligne rouge à la place des derniers tickets, de lancer `ponos update` (code de sortie 1) ; toute commande qui tombe sur une base illisible le dit en une ligne `error:` sur stderr, avec le même code.
- Une publication validée dont le post était parti ne revient plus en *Ready* quand Notion tombe juste avant l'écriture de « Done » : la note qui dit « pris dans Validé » n'est plus effacée qu'une fois le statut final écrit, et une coupure réseau ne l'efface plus. Au passage suivant, le ticket passe en *Bloqué* avec la question « publication interrompue » au lieu d'être publié une seconde fois.
- Un ticket sorti de *Ready* pendant sa préparation (clone, sessions de nommage, de classification ou de sous-type : plusieurs minutes) n'est plus lancé. Le runner remarquait déjà le déplacement et n'écrivait pas « En cours » par-dessus, mais démarrait quand même la session, qui pouvait ouvrir une PR pour un ticket annulé ; il l'abandonne maintenant, sans commentaire d'échec, et le dit dans le journal.
- Une erreur du board dans les étapes de tête d'une passe n'arrête plus tout le runner : une base Récurrences retirée de l'intégration (404), ou un ticket « En cours » ou « En revue » dont la page refuse l'écriture, coûtent une ligne de journal, et les tickets Ready démarrent quand même. Dans le ménage des tickets abandonnés et la clôture des PR fusionnées, un ticket refusé n'empêche plus de traiter les autres. Un réseau injoignable arrête toujours la passe, comme avant.
- Le code d'une branche ne migre plus la base de l'installation (`~/.local/state/ponos/ponos.db`), quel que soit le point d'entrée : la garde ne couvrait que `python -m ponos` lancé sans `XDG_STATE_HOME`, et un lanceur qui le pointait sur `~/.local/state` — ou un import direct de `ponos.db` depuis une session — l'emmenait à un schéma qu'aucune version installée ne savait plus ouvrir. Lancé depuis un checkout, Ponos lit encore cette base quand elle est déjà au schéma de son code, mais refuse de la créer ou de la migrer.
- Les objectifs s'écrivent depuis la console : « Nouvel objectif » ouvre un formulaire aligné sur la base Objectifs (nom, description, « Terminée quand », échéance, statut, priorité, projets), chaque champ d'un objectif se modifie depuis sa carte ou son détail, ses tickets se lient et se délient depuis l'objectif ou, d'un ticket, par le choix de son objectif sous le titre, et l'archivage (corbeille de Notion) demande confirmation. L'avancement se recompte après chaque écriture, et une écriture refusée s'affiche telle quelle. Un tableau de fichiers Markdown a désormais, lui aussi, son dossier `goals/`.
- Sur mobile, la barre de navigation du bas affiche ses libellés en entier (« Dashboard », « Récurrences », « Objectifs », « Sessions ») au lieu de les tronquer.
- Une version fusionnée sur `main` reçoit son tag et sa release toute seule : la 0.2.0 était restée sans tag, donc sans release GitHub ni image `:0.2.0` / `:latest`. La CI pose désormais le tag `v<version>` quand il manque et lance le workflow de release.
- Une récurrence se supprime depuis la console : une corbeille sur chaque ligne de la liste, sur chaque carte, dans la fenêtre de la récurrence et dans la fiche du calendrier, après confirmation, et une sélection multiple pour en retirer plusieurs d'un coup. La page part dans la corbeille du board (Notion ou dossier `trash/`), plus aucun ticket n'en naît, et ceux déjà créés restent en place.
### Security

- **Breaking** — **Les secrets de Ponos ne vivent plus que dans son coffre.** Le jeton et le mot de passe de la console, les jetons Telegram et Slack, les clés Anthropic et OpenRouter, le jeton GitHub et les GitHub Apps (`PONOS_GITHUB_APPS`) sont scellés dans `vault.db` (AES-256-GCM, la clé du coffre de Réglages › Coffre-fort), dans une table à part que ni un projet ni une session ne peuvent recevoir — au lieu de `secrets.env`, en clair. Les écrans de la console qui posent un jeton (Réglages, première connexion, GitHub) écrivent dans le coffre, et nulle part ailleurs. Au premier lancement de cette version, ce que `config.toml` portait encore et **tout** `secrets.env` (les lignes du fournisseur `env` de `[vault]` et `BW_SESSION` comprises) passent dans le coffre — le mot de passe en digest scrypt —, puis `secrets.env` est supprimé ; un nom que le coffre a déjà n'est pas écrasé. Ni `secrets.env` ni `PONOS_SECRETS` ne sont plus lus. L'environnement reste une source, pour l'image Docker et le template Dokploy : le coffre gagne sur lui, sauf pour le mot de passe de la console. Sans la clé du coffre, Ponos démarre avec les secrets de l'environnement seuls, et une sauvegarde de secret est refusée ; `ponos doctor` dit ce que garde le coffre et signale un `secrets.env` ou un secret de `config.toml` restés en clair. Voir [Configuration](guide/configuration.md#configuration).
- **Un lien vers la page de consentement MCP ne suffit plus à faire lancer une session.** L'inscription d'un client est ouverte et son nom est libre : un client nommé « Claude » pouvait envoyer le code n'importe où, la page ne montrait que ce nom, l'écriture y était cochée d'avance, et `create_task` acceptait `status: "ready"` — une session Claude Code avec tous les droits, sur le brief de l'expéditeur du lien. La page montre maintenant l'hôte où la clé part et dit quand un client n'a encore jamais été autorisé, l'écriture n'est plus cochée par défaut, le texte dit qu'une tâche à qui l'on répond relance sa session, et une tâche créée par MCP reste toujours en brouillon : on la passe en ready depuis la console.
- L'inscription OAuth du connecteur MCP (`/oauth/register`), ouverte sans authentification et publiée par Funnel, ne fait plus grossir `ponos.db` sans fin : une adresse inscrit au plus vingt clients par heure, la suivante reçoit `429` avec `Retry-After`. Et le ménage quotidien oublie les codes et jetons expirés depuis un jour, et les clients inscrits par le réseau qui n'ont plus aucune clé (jamais autorisés, ou muets au-delà de leurs 90 jours) ; ceux tirés avec `ponos mcp token` restent.
- Un connecteur MCP ne garde plus son accès à travers une déconnexion globale : `ponos service run --sign-out-everywhere` reprend aussi les clés de tous les clients connectés par OAuth (claude.ai, Claude Desktop…), dont le refresh token de 90 jours, renouvelé à chaque usage, ne s'éteignait jamais. Les jetons tirés avec `ponos mcp token` restent, comme le jeton de la console, et la commande les nomme avec la ligne `ponos mcp revoke` qui les reprend. Et un refresh token déjà renouvelé qui revient — copié et utilisé avant le connecteur, ou après lui — révoque toutes les clés de son client au lieu d'être seulement refusé.
- Les pièces jointes du chat — captures d'écran collées comprises — sont écrites en `600` dans des dossiers `700`, et non plus avec l'umask (`664`, dossiers `775`) : seul le `700` de `~/.local/state` les protégeait, ce qui ne tient plus quand `XDG_STATE_HOME` pointe ailleurs, ni dans l'image, où `/data` est en `755`. Chaque lancement ferme le dossier d'état et les dossiers à sa racine (`700`) ; `ponos doctor` et la bande de santé signalent ce qui y reste lisible par d'autres comptes (hors worktrees, clones de vos dépôts) et proposent de le resserrer.
- `ponos service run` n'écrit plus le jeton de la console dans sa sortie, qui part dans `journalctl --user -u ponos-web` et dans `docker logs` — lisibles par quiconque a accès à la machine ou au Dokploy : une console ouverte par jeton (`web.token`, `PONOS_WEB_TOKEN`) affiche `http://…/?token=…` et renvoie à `ponos service run --print-token`, au démarrage comme quand le port est déjà pris.
- La limite de tentatives de la console ne se contourne plus en faisant varier `X-Forwarded-For` : l'en-tête n'était cru que d'un pair local ou privé, mais n'importe lequel — le port Docker publié (la passerelle du pont), un autre conteneur du réseau Dokploy qui joint la console sans Traefik, une machine du LAN — pouvait annoncer une nouvelle adresse à chaque essai et n'attendait jamais. Il n'est plus lu que d'un proxy déclaré dans `web.trusted_proxies` (cette machine par défaut, d'où relaie `tailscale serve`), ou par `PONOS_WEB_TRUSTED_PROXIES` dans un conteneur ; sinon l'adresse comptée est celle du pair. Derrière Traefik, déclarez son adresse — sans elle, les erreurs de tous les visiteurs se comptent ensemble. `ponos doctor` signale une entrée qui n'est ni une adresse ni un réseau.
- Une session Claude ne reçoit plus les secrets propres au runner : le mot de passe et le jeton de la console, les jetons de Notion, de Telegram et de Slack, les clés Anthropic et OpenRouter et le jeton GitHub de Ponos sont retirés de l'environnement qu'elle hérite — en Docker, un `env` lancé par une session les écrivait en clair dans sa transcription, le ticket et la pull request. Elle garde ce que le coffre accorde à son projet et ce que son fournisseur lui donne. Chacun de ces secrets, lu dans l'environnement ou dans `secrets.env`, est aussi masqué partout où le runner écrit.
- Le journal `ponos.log`, et `serve.log` et `serve.pid` qu'`install.sh` écrit en lançant la console sans systemd, sont créés en `600` quel que soit l'umask : le premier `ponos doctor` après une installation neuve n'avertit plus que « State directory » contient des fichiers lisibles par les autres comptes.
- Les dépendances de la console ne portent plus de vulnérabilité connue (`npm audit` : 0) : la copie de KaTeX 0.16.47 qu'embarquait l'éditeur Markdown, par `remark-math` → `micromark-extension-math`, passe en 0.19.1 (pollution de prototype, GHSA-238p-pmpm-9mq7), et minimatch, sous `openapi-typescript`, en 11 (déni de service, GHSA-g3hv-75wg-m249) — deux `overrides` de `frontend/package.json`, la console elle-même inchangée.

### Changed

- `ponos.db` ne grossit plus sans fin : le ménage quotidien y applique `log_retention_days` comme aux logs — les étapes des sessions de cet âge partent (la session reste, avec son issue et son coût), comme le journal de synchronisation, les appels MCP et les transitions terminées —, puis le fichier est compacté dès qu'un quart en est libre et son `-wal` vidé. `ponos doctor` donne la taille de la base et de son `-wal`.
- Le bandeau d'état de l'installation ne refait plus toutes ses vérifications à chaque affichage du tableau : `GET /api/health` (`claude --version`, `gh auth status`, la lecture du board et de chaque projet — 10 à 25 s sur une vraie installation) garde sa réponse cinq minutes, qui revient alors en quelques millisecondes. « Revérifier » (`?fresh=true`), une correction « Configurer » et l'enregistrement des réglages vérifient de nouveau sur-le-champ.
- Ouvrir un ticket ne relit plus toute la base locale : ses sessions, son temps de travail et sa cause de blocage se cherchent par index (une migration ajoute ceux des idées, de l'historique et des notifications), quelques microsecondes au lieu de quelques millisecondes sur 20 000 sessions. `ponos logs --runs <8 caractères>` donne les sessions du dernier ticket qui finit ainsi, et plus celles de tous les tickets qui partagent ces caractères.
- Une mise à jour qui migre `ponos.db` n'empêche plus de revenir à la version précédente : avant la première migration manquante, le fichier est copié tel quel sous `ponos.db.v<N>.bak` (N, son numéro de schéma d'alors, par la sauvegarde de SQLite même pendant qu'un autre processus écrit), et seules les trois dernières copies sont gardées. `ponos doctor` nomme la plus récente et la commande qui la remet en place — y compris quand l'ancienne version refuse une base « written by a newer version ».
- L'en-tête de la console compte les tickets traités et additionne leur coût en une requête SQL (`state.totals()`, que `ponos status` partage) au lieu de décoder les 10 000 dernières lignes de l'historique à chaque lecture : ~39 ms → ~2 ms sur 10 001 lignes, et le compte comme la dépense ne plafonnent plus à 10 000 tickets. Le dashboard ne lit plus `/api/state` qu'une fois en s'ouvrant : l'état de la mise à jour, que le flux rejoue à chaque connexion, ne déclenche plus une seconde lecture.
- Les statistiques du tableau de bord se recalculent sans attendre quand on change de période ou de projet : elles reprennent le board que la console vient de lire pour sa vue en direct (âgé d'au plus deux fois `web.poll_seconds`) au lieu de refaire une requête Notion à chaque fois, et lisent l'historique dans les colonnes de `ponos.db` plutôt qu'en décodant chaque ligne. Sur une vraie console, un changement de période passe de 0,4 à 17 s (selon Notion) à une douzaine de millisecondes.

- Lire la file ne lit plus les commentaires des tickets que le runner n'a jamais touchés : seuls ceux dont la colonne `Runner` porte le nom de la machine, ou dont il se souvient d'avoir parlé sur la page, sont interrogés pour savoir si une réponse les réveille. Mesuré sur un backlog de 200 tickets jamais lancés, plus un de cette machine, un d'une autre et un connu de la mémoire des conversations : 202 requêtes de commentaires par lecture de file avant, 2 après.
- Le rapport en direct d'un ticket (le bloc « En cours » et la colonne `Progress`) s'écrit depuis un fil à part, et plus depuis la boucle qui lit la session : un Notion lent ou qui répond 429 n'arrête plus la lecture de sa sortie, donc plus la CLI derrière un tube plein pendant que son délai court. Ce qui s'accumule pendant l'attente part en une écriture quand Notion répond, dans une file bornée. Mesuré sur une session de 50 étapes en 5 s face à un Notion à 3 s par requête : la lecture passait de 377 s à 5 s.
- Un objectif terminé se clôt au lieu de partir à la corbeille : sa page propose « Atteint » et « Abandonné », qui écrivent son statut et gardent ses tickets et son décompte (« 12 sur 12 faits »). La liste des objectifs n'affiche plus par défaut que les actifs (sans statut, ou « actif ») ; le filtre de statut propose « Tous les statuts » et chaque statut pour revoir les autres. La mise à la corbeille, en retrait, s'appelle maintenant « Supprimer », et sa confirmation dit qu'il s'agit d'une suppression.

- Lier des tickets à un objectif ne fait plus qu'une requête Notion par ticket : la colonne et l'objectif sont vérifiés une fois pour le lot, aucune page n'est relue, et un ticket que Notion refuse n'arrête plus les autres — l'enregistrement dit combien n'ont pas été liés, et pourquoi. Pour 40 tickets, 41 requêtes au lieu de 89 (12 s au lieu de 27 à 300 ms la requête). La liste des objectifs compte ses tickets sur le board que la console tient déjà, au lieu de le recalculer en entier à chaque ouverture et après chaque écriture, et la fenêtre d'un ticket prend ses objectifs dans le board au lieu de demander toute la liste.
- Le choix de l'objectif d'un ticket — dans « Nouveau ticket » comme dans la fenêtre d'un ticket — ne propose plus que les objectifs encore actifs (statut vide, « Actif » ou « En cours ») : ceux atteints ou abandonnés n'y sont plus, sauf l'objectif que le ticket sert déjà. Ceux du projet choisi viennent en premier, les autres suivent. La liste des objectifs dit pour cela si chacun est actif (`active`), et les choix d'un nouveau ticket portent les projets de chaque objectif.
- Quota épuisé, le runner ne s'arrête plus tout entier jusqu'au retour des crédits : comme sous la réserve, il fusionne les pull requests validées et vertes, passe en Fait celles fusionnées et remet d'aplomb les tickets abandonnés par un plantage ; seules les sessions attendent, et les tickets prêts sont cochés « en attente de crédit ».
- Une carte « En cours » dit dans quelle phase est son ticket entre deux sessions, et depuis quand : « rebase sur main · depuis 3 min », « lance la CI en local », « attend la CI de la PR #371 », « répare la CI de la PR #371 », « résout les conflits avec main ». Elle restait jusqu'ici sur « démarrage… » pendant toute l'attente de la CI ou d'un rebase, parfois plus d'une heure. « démarrage… » ne dure plus que deux minutes sans étape de la session ; au-delà, la carte dit « la session n'a encore rien écrit · depuis 5 min ». Le runner note chaque phase dans `ponos.db` (table `phases`), que la console lit avec le tableau.
- Une pull request dont la fusion n'a pas eu lieu n'a plus pour seul geste « Rendre prêt », qui relançait une session payante : bloquée sur une CI rouge ou un refus de GitHub, sa carte propose **Réessayer la fusion** (retour dans Validé, le runner redemande la fusion à sa passe suivante, sans session) et **Renvoyer en revue** ; dans Validé, elle propose aussi **Renvoyer en revue**. La ligne de la carte dit « Pas fusionnée : CI rouge » au lieu de « laissée en relecture », qui restait affichée dans Validé, et elle est vidée quand le ticket passe en bloqué. Un ticket revalidé pendant une longue passe est fusionné par elle, plus seulement à la suivante.
- Une carte remise en « Prêt » (ou en brouillon) ne montre plus la note de son dernier passage — « Pas fusionnée, laissée en relecture : CI rouge… », « CI : pas démarrée… » — qui décrivait une autre colonne : la cellule `Progress` n'est plus dessinée sur la carte. La fenêtre du ticket la garde, comme historique daté : « Au dernier passage, le 23 oct. 2026 à 14:05 : … ».
- La ligne d'avancement d'un ticket en cours (colonne `Progress`, carte « Ponos travaille… », bloc « En cours ») suit `runner.language` : la consigne de langue donnée à la session couvre désormais aussi ce qu'elle dit entre deux étapes, en phrases courtes et complètes plutôt qu'en notes en anglais (« Now delivery around the claim. »). Le texte reste celui du modèle, affiché tel quel ; le README le dit.
- Le tableau allège la colonne « Prêt » : la ligne « en attente : son projet occupe déjà… » ne se répète plus sur chaque carte (le runner la garde dans son journal). L’en-tête « En cours » dit où en est la file, « 5/5 » : le maximum est `runner.max_concurrent`, et il vire à l’ambre quand la file est pleine.
- La conversation de la console montre ce que Ponos fait pendant qu'il le fait : ses phrases arrivent au fil de l'eau, chaque outil qu'il appelle (lecture, commande…) s'affiche avec ses arguments, son état et ce qu'il a répondu, et une commande qui échoue le dit. Une conversation rouverte depuis l'historique se relit telle qu'elle s'est déroulée. Sous le capot, le panneau est `useChat` de TanStack AI, dessiné par les composants de chat de Brand Assets, et le serveur parle AG-UI sur `/api/chat/agui` — que n'importe quel client AG-UI peut aussi appeler.
- Le template Dokploy expose tout ce qu'un serveur peut recevoir — la clé OpenRouter, les bots Telegram et Slack, le fuseau horaire (`TZ`) en plus de l'abonnement Claude, de la clé Anthropic, de GitHub et de Notion —, chaque variable avec son commentaire. Le service tourne sous l'utilisateur `ponos`, avec un plafond mémoire de 4 Go, et sa fiche du catalogue décrit Ponos tel qu'il est : un harnais qui exécute des tâches, code ou non. Le README et the-ponos.app décrivent le même parcours en trois étapes, catalogue d'abord (*Templates › Ponos › Create*), import Base64 en secours, avec un bloc « Install on a server, with Dokploy » sur le site et un bouton en tête du README.
- `ponos doctor` et la bande « État de l'installation » du tableau de bord posent désormais exactement les mêmes vérifications : tout ce que `doctor` contrôlait seul (outils, App et jeton GitHub, fournisseur Claude, coffre `[vault]`, environnement Python, notifications, console, dépôts du dossier de travail, disque, mémoire, version, base locale, secrets, validation automatique, modèles, statuts Annulé et Brouillon, types, récurrences, commentaires) apparaît aussi sur la bande, en français, avec sa cause et la marche à suivre. `doctor` les range par groupe (Tableau, GitHub, Claude, Projets, Machine, Réglages), ne compte plus deux fois un même problème, et va au bout même quand une vérification échoue au lieu de s'arrêter avant le tableau ; ses lignes en gris décrivent un réglage et n'apparaissent pas sur la bande.
- L'écran Idées s'ouvre sur l'onglet Nouvelles, pour trier sans cliquer d'abord. Un filtre déjà dans l'adresse l'emporte, « Tout » reste un choix qu'on garde, et sans idée nouvelle la liste le dit avec un lien vers « Tout ».
- Le schéma `/openapi.json` de la console décrit maintenant la réponse de chaque route qui répond du JSON — les écritures (tickets, conversation, récurrences, GitHub…), la santé de l'installation, l'historique, le journal du service et toute la première connexion — et plus seulement celle des lectures. Seules les trois routes qui servent des octets (image d'un projet, fichier du board, fichier de la conversation) n'en ont pas.
- Pour qui contribue : la classe `Api` de la console n'est plus un fichier de 2 400 lignes. Elle est assemblée, comme le `Runner`, à partir de chapitres — `web/tickets.py`, `projects.py`, `creation.py`, `removal.py`, `goals.py`, `schedules.py`, `configuration.py`, `overview.py`, `upkeep.py`, `journals.py`, `discussion.py`, `ideas.py` — sur un seul état, dans `web/base.py` ; `web/api.py` dit pourquoi. La création, la suppression d'un projet et les idées ne sont plus des objets à part qui réimportaient `Api`, et les modules nouveaux sont vérifiés par mypy en strict. Les routes, leurs réponses et le schéma `/openapi.json` n'ont pas changé.
- La fenêtre « Débloquer » (et « Décider ») finit sur la mascotte qui célèbre au lieu d'une simple coche, avec une petite apparition désactivée sous `prefers-reduced-motion`. Le bouton « Fermer ↵ » a le focus : Entrée ferme la fenêtre à la fin, et ne fait rien pendant la série.

## [0.2.0] - 2026-10-22

### Added

- Une installation en une commande, et une première connexion guidée. L'installeur vérifie la machine et
  nomme d'un coup tout ce qui manque, avec la commande qui l'installe (apt-get, dnf, pacman ou brew) ; il ne pose
  plus de question dans le terminal et lance la console, puis l'ouvre dans le navigateur. La première connexion
  commence par la langue, puis mène à un premier projet et à un ticket de démonstration créé et joué aussitôt. Le
  pas Notion vérifie le jeton, et trouve seul la page partagée avec l'intégration. Le récapitulatif ajoute une ligne
  pour la machine et lance `ponos doctor`, qui affiche la commande d'installation à côté de ce qui manque.
- « Ponos travaille » revient après un déblocage : la carte d'un ticket en cours
  montre le robot au travail, et la fenêtre du ticket rouverte — rechargement
  compris — l'affiche tant que la session tourne.
- La console a une page **Objectifs** : une carte par objectif de la base
  `Objectifs`, avec son échéance, son critère et « n sur m tickets faits »,
  filtrable par statut et par projet. L'avancement est compté sur les tickets
  du tableau, pas lu dans un rollup Notion. La fenêtre d'un ticket rattaché
  montre son objectif, en lien vers sa page, et « Nouveau ticket » propose d'en
  choisir un (facultatif, vide par défaut).
- Les idées lisent les caps du moment : la proposition d'un lot et la notation
  reçoivent, sous « Les caps du moment », le nom, le `Critère` et l'`Échéance`
  de chaque objectif actif (`Statut` vide, `Actif` ou `En cours`) — ceux dont la
  relation `Projets` contient le projet, ou tous sur l'espace de travail. La
  grille de notation ne change pas ; sans cap actif, le prompt reste celui
  d'avant, au caractère près.
- Un ticket peut pointer un objectif : la colonne `Objectif` (une relation vers
  la base `Objectifs` du workspace) met dans son prompt le nom du cap, le corps
  de sa page, son `Critère` et son `Échéance`, entre le projet et le rôle. Sans
  objectif, le prompt reste celui d'avant, au caractère près. `ponos doctor`
  signale aussi deux réglages de `[notion.properties]` qui désignent la même
  colonne — `agent = "Agent"` à côté de `role`, par exemple.
- Le choix du modèle d'un ticket (nouveau ticket, fiche, « autre modèle » d'un
  ticket bloqué, récurrences) est le sélecteur du chat : les modèles Claude, et
  avec une clé OpenRouter son catalogue avec une recherche, les modèles récents,
  le prix au million de tokens et un badge « sans outils » pour ceux que Claude
  Code ne saurait pas faire travailler. Un ticket dont le modèle est un slug
  `vendor/model` tourne sur OpenRouter ; sans clé, il se bloque en le disant
  (`access.credentials`) au lieu d'échouer dans Claude Code.
- **The blocked tickets, one after another.** "Unblock (N)" in the heading of the Blocked column — and "Decide (N)"
  in that of In review, from two cards on, in Ctrl+K too, and at `/?series=blocked` or `/?series=review` — opens
  one window over the page that goes through the column: the ticket, why it stops, its choices; one sent, the next
  comes, with "Ticket unblocked — Undo". Questions first, then missing accesses, then the rest, by priority and age;
  Skip, Previous, the arrows, J and K, 1 to 9 for the session's options; a ticket moved elsewhere leaves it as it
  happens, and the end says how many were done and offers the skipped ones again.

- **The dashboard says what is misconfigured, and mends it when it can.** An "Installation status" band opens the
  page whenever something would stop a ticket: the Notion token, the Tickets and Projects databases (shared with the
  integration, with every property and status the runner uses), GitHub (App installed or `gh` signed in, access to each
  project's repository, enough rights to push and open a pull request), Claude Code (installed, recent enough, signed
  in), each project (local folder, reachable remote, known default branch) and the machine (free disk, the runner's
  timer, Telegram or Slack when they are on). Each problem comes with its probable cause and either a "Configure"
  button — which names what it will change and changes nothing until you confirm — or the exact steps, with the link
  to follow. It is checked when the page opens and again with "Recheck", and it is not drawn while everything is green.
  `ponos doctor` prints the same checks in an "Installation health" section.

### Security

- **The console's password is kept as a scrypt digest.** `secrets.env` held it as it is typed. It holds its digest
  now, written by the Settings and the first connection; an installation from before has its line rewritten by the
  next launch, and the same password keeps signing in — nobody is asked to type it again. One browser sign-in is
  asked once after the update: the sessions given before are not readable any more.
- **Guessing the door is slowed for real.** A wrong password, installation code or token used to cost a second of
  `time.sleep` in its own thread, which twenty requests sent at once all slept together. Each address now waits
  1 s, 2 s, 4 s… up to 30 s after each failure, is locked out for 15 minutes after ten, and an attempt is counted
  before it is checked: of twenty sent at once, one is looked at and the others are told `429` with a
  `Retry-After`.
- **A sign-in lasts thirty days from its last use.** The cookie it left never ran out; it is renewed while the
  browser keeps coming back and refused a month after its last use. `ponos serve --sign-out-everywhere` signs every
  browser out at once, a running console included; the token still opens it.
- **The console's pages run only their own scripts.** A Content-Security-Policy allows the bundle's files and the
  inline lines each page carries, by their hash — the sign-in and token pages lost their `onsubmit=` for it — and
  the API answers under `default-src 'none'`. With it `Permissions-Policy`, `Cross-Origin-Opener-Policy` and
  `Cross-Origin-Resource-Policy`, and HSTS once a proxy says HTTPS.
- **A repository named on a project page is checked before `gh` sees it.** Only `owner/name` is cloned or looked
  up, after a `--`; a file beside `static/` whose name begins the same way is no longer served as one of its own.

### Changed

- **Every button and menu entry starts with a capital.** « Mettre de côté », « Rouvrir », « Rendre prêt »,
  « Relancer », « Abandonner le ticket » and the other lower-case labels of the cards, the windows and the
  views now read like « Nouveau ticket » and « Fermer » beside them — « Set aside », « Reopen », « Make ready »,
  « Run again » in English.
- **Unblock and Decide: every choice numbered, none that looks already picked, the ways out apart.** All the
  choices are outlines until one is clicked — the first was drawn full, and read as chosen. Each has its number, and
  1–9 picks it in either series, Decide included. "Abandon" and "Reject" sit last, under a rule, still behind their
  note and a Confirm.
- **Small design fixes from an audit of the real console.** A toast that stays — "New version, reload?" — sits
  above the conversation button instead of on it, so that button and the drawer's send button answer again. The
  tables' "Properties" menu, their selection and the board's drag and drop say their words in French. "1 thing to
  fix", "0 of 1 ticket done" and "older than 14 days" replace their "(s)". The Decide series no longer offers keys
  1–9 it has no option for, an empty series no longer shows a full progress bar, and on a phone the hint beside
  "The brief" no longer runs over it.
- **The console's menu is the admin layout's own.** The version, the sync, "Resync" and the theme sit at the foot of
  the sidebar rather than in the top bar, which keeps the search, the bell and whether the stream is live. On a phone
  the bottom bar holds the dashboard, the projects, the ideas and the sessions, and its "More" opens the schedules, the
  goals and Settings with that same foot — every label is read whole at 360px, and there is no sideways scroll at 390px.
  The tab names the page you are on, and the console moves to
  react-resource-view 1.2.
- **Unblocking a ticket closes its window.** Answering Ponos, pressing a quick reply or running it again as it is
  sends the ticket back to Ready and takes you back to the board; if the send fails, the window stays open with the
  error.
- **A value `config.toml` cannot hold is said, with its key and its line.** The file is read against one model per
  table (pydantic): a port that is not a number, a list where a word goes, a table written as a value used to stop the
  runner with a traceback that named nothing, or to be read as something else in silence — they now stop it, the
  console's save and `ponos doctor` with `config.toml, line 12: web.port = 'eighty' — Input should be a valid
  integer`. What the runner always forgave it still forgives: a value under a key's floor is the floor, a word that is
  none of a key's choices is the default (a typo in `update_channel` is still `release`), an amount left blank is no
  limit, and a key nobody reads is left alone. One reading changes: a switch written as text, `push = "false"`, used to
  be on — any text was — and is now off; text other than true/false, yes/no, on/off, 1/0 is refused. pydantic comes
  with the version's environment, like httpx; on an installation from before environments, the first pass on the
  machine's `python3` makes it and runs no ticket, and the next pass runs in it.
- **Every service is asked again the way Notion always was.** GitHub, OpenRouter, Telegram and Slack, the pictures and
  the console's MCP test now go through one HTTP client, httpx, with Notion's policy: four attempts, the pause a "too
  many requests" asks for (a minute at most), and a request that adds something — a message, a comment — sent again
  only when it cannot have arrived. A notification refused by Telegram for going too fast is no longer lost. httpx is
  the runner's first package: an installation updates by itself, the new version's environment holding it before the
  switch, provided the machine has `uv` or, on Debian and Ubuntu, `python3-venv`; the image installs it when it is
  built.
- **The dashboard's "Installation status" band fits on one line.** Folded by default, it keeps the count of points to
  fix and "Recheck"; unfolded, each problem is one line with its button, and a toggle of its own opens the probable
  cause, the steps and the technical detail in small print. The choice is kept in the browser. A property two settings
  name (“Agent”) is listed once, what each missing property costs and Slack's errors are translated, and the raw error
  code stays in the detail ("Slack", not "slack").
- **The runner keeps a journal, and no error disappears any more.** What the runner and the console say still goes to
  the standard output — and so to `journalctl`, word for word as before — and is now also written, dated and levelled,
  to `~/.local/state/ponos/logs/ponos.log` (turned over at 1 MB, five files kept). Every error the runner or the
  console catches leaves its whole trace there, a route that answers a 500 included, and every request that comes back
  4xx or 5xx is a line. Secrets are masked on the way in: a vault's values and anything shaped like a token. Read it
  with `ponos logs --service` (`-f` to follow), or in the console's Settings, under "What this console runs on".
- **The console runs on FastAPI and uvicorn, in the environment of its version.** Same addresses, same answers,
  same door — the token or the sign-in, the `Host` check, the `X-Ponos` header on a write, the security headers —
  now one middleware in front of every route instead of checks written by hand. What a write carries is checked
  before it is used, a malformed body is refused with a `400` that says which field, and the whole API is
  described at `/openapi.json`, behind the same token. FastAPI and uvicorn are installed in each version's `.venv`
  before the version is used, by the update itself: an installation updates on its own, as before — with uv, or
  with pip, which Debian and Ubuntu ship in `python3-venv`; a machine with neither keeps the version it has and the
  update says why. An installation still on v0.1.0, whose updates know nothing of environments, gets its `.venv`
  from the first pass of the runner after the update, and its console starts on it then — until that pass, the
  console says what it is missing. The console now starts in about 0.7 s instead of 0.3 s and holds about 58 MB instead of 34 MB.
- **A ticket's CI block fits on one line.** The list of checks is folded behind a chevron, leaving the state, the
  count of checks passed ("5/5") and the link to GitHub; a click or the keyboard opens it, and the choice is kept for
  every ticket. When the CI failed the list is open until you choose otherwise, and a folded line names the checks that
  failed.
- **The console's first load is lighter: 432 kB compressed in English, 484 kB in French, down from 486 kB for
  both.** The French dictionary is fetched only by a page that reads French, instead of by everybody, and what every
  page needs comes in 9 files instead of 19. The console's packages are up to date — Milkdown 7.22.3, Radix, Vite 8.3,
  TanStack Router — and `npm audit` no longer reports a high alert, only four low ones in the formula support Milkdown
  ships and the console does not load. React stays on 19.2: 19.3 mounts the palette and the conversation later, and a
  Ctrl+K pressed as the board appears went unheard. `PONOS_BUNDLE_STATS=1 npm run build` draws what each file of the
  bundle is made of.
- **Each installed version runs in a Python environment of its own.** `install.sh` and the automatic update make
  `~/.local/share/ponos/app-<commit>/.venv` before switching to the version, and the launcher runs it from there. The
  runner still needs nothing beyond the standard library, so nothing is downloaded; what changes is that the day a
  library is added, an update installs it there — and a version whose packages cannot be installed is never switched
  to, the one in use keeps running. An existing installation needs nothing: the update onto this version is made by
  the previous one, and the next pass creates the environment. A `python3` that cannot make one runs Ponos as before.
- **An update that adds a package goes through on Debian and Ubuntu without `python3-venv`.** Their `python3` cannot
  give an environment pip, so such an update would have been refused at every pass until somebody typed `sudo apt`.
  When the machine has neither `uv` nor `ensurepip`, `install.sh` and the update now fetch uv — the official binary,
  pinned, its SHA-256 checked — into `~/.local/share/ponos/uv`, without `sudo`, and install with it. Offline, the update
  is refused and the version in use carries on. An environment whose Python a distribution upgrade removed is made
  again on the next pass, and `ponos doctor` has an *Environment* section that says whether the `.venv` is there, runs,
  and imports every package it should — with `ponos update --environment` to make it again when it does not.
- **The repository has a `pyproject.toml`, a `uv.lock` and a lint.** `uv sync` installs the contributor's tools —
  pytest, pytest-cov, ruff — at locked versions; `uv run pytest` runs both suites (`python3 tests/run.py` still
  works without anything installed), and a new CI job runs ruff and pytest with coverage on every pull request.
  `docs/audit-technique-2026-10.md` is the technical audit that goes with it: what to change next, and in what order.

- **The Projects and Ideas lists filter the way the Dashboard does.** Their filters are buttons with their name in
  them, dashed until they ask for something and then saying what, instead of a row of labels taller than the fields
  under it. On a phone the bar wraps rather than scrolling sideways out of sight — "All types" and "Ticket" are no
  longer cut at the edge — and the Ideas filters other than the status fold behind a "Filters" button that counts
  the ones on. "Ponos, find me ideas" sits in the page's header, beside "New idea", with "Score the unscored ideas".
- **Ponos is orange, the Hermez one.** The robot, its favicon, the app icons and the Open Graph card were blue; they are
  the Hermez orange now, in both themes. The console's links, the running state, the unread dot and the recurrence summary
  take the brand's primary colour instead of the old blue, and the landing page's favicon is reloaded.
- **A ticket's priority is a score from 0 to 100.** Urgent, High, Normal and Low said little and tied often: the
  `Priority` column is now a number — 0, not important at all; 100, right now — and the ready tickets run highest
  first, the oldest first on a tie, an empty cell counting as 50. The console draws the score as a badge in a gradient,
  grey-blue towards 0, green at 25, yellow at 50, orange at 75, red at 100, on the cards, in the table and on a ticket's
  page; the board's columns are in that order too, and the search filters by score. A new ticket and a schedule are
  given theirs with a slider and a box, 50 when left empty, and anything outside 0–100 is refused, from the console as
  from the MCP `create_task` tool. `ponos init` creates the column as a number; a board still on the old select keeps
  its order — the words read as 100, 75, 50 and 25 — until its column is replaced. A repair ticket is born at 75, and a
  ticket at 75 or more is never run on the lightest model.

### Fixed

- **The bell lets go of a ticket that moved on.** A question answered, a pull request merged, a ticket the board now
  shows in another column kept its notification unread for good, and the count grew to 200 of them. Every board the
  console reads now settles them (`notifications.settle`): a notification whose ticket left the column it rang for —
  blocked or failed for a question, a red CI, a block or a failure, in review for a pull request — is read, once the
  board was edited after it or two minutes have passed. The 200 already there go the same way.
- **Ponos never merges a pull request with a red job, nor with one still running.** The check lived only on the forced
  road; a validated pull request was handed to `gh pr merge` unread, and a repository without branch protection took it
  — that is how #326 landed with its frontend job red. `merge_pull_request` now reads the checks first: a red job blocks
  the ticket (`merge.checks-failed`, the jobs named), a running one leaves it validated for the next pass. The README
  says how to protect `main` on a project; it is on for `hermez-agency/ponos` (`core (3.11)`, `core (3.13)`,
  `quality`, `frontend`, `image`).

- **The “Repair main” ticket is a Code / Bug ticket, and its pull request is merged on its own.** It was born without a
  type, so it was classified like any ticket and its green pull request waited in *In review* while every other pull
  request waited behind it. It is now created as *Code*, sub-type *Bug*, priority 75, and the pull request it opens is
  validated without you — merged once its CI is green, whatever *Force validated* says — after which the pull requests
  set aside for the red base are replayed as before.

- **An OpenRouter model in the console answers again.** Claude Code adds `/v1/messages` to the address it is given, and
  it was given `…/api/v1`: the request went to `/api/v1/v1/messages`, a 404 it reported as "issue with the selected
  model". Sessions now get the address without its `/v1` (`https://openrouter.ai/api`); transcription, the model
  catalogue and `OPENROUTER_BASE_URL` keep `/api/v1`.
- **The installed app's icon is no longer on a black square.** The console's icons were opaque PNGs on the console's
  dark grey, so Chrome's install dialog, the launcher and the taskbar drew the robot on a black square. The icons a
  system draws as they are now are the robot alone on a transparent square, with a margin. The maskable icon (cropped
  to a circle or a squircle) and the iPhone's (which fills transparency with black) keep a ground, now the brand's warm
  cream rather than the console's grey, and the manifest's colours say the same.
- **A card is dragged to another column again.** Since the move to react-resource-view 1.0, the board declared its
  tickets not updatable, and the package only lets a card be picked up, and writes its drop, where a record may be
  updated: no card moved. Each column also only knew its own cards, so a card dropped in another drawn column was
  ignored. A card now moves wherever it is picked up — its title, its foot, its body — and the ticket changes status in
  Notion through the outbox, as the "Move" menu does, put back in its column when the write is refused.

### Added

- **One command, then the browser.** The installer checks the machine first and says everything missing at once,
  each with the command that installs it here (`apt-get`, `dnf`, `pacman` or `brew`); it finds a recent enough
  Python under its versioned name, offers to install Claude Code, checks its sign-in and the free disk. It no longer
  asks for a Notion token in the terminal: it starts the console and opens it. A machine with `systemctl` but no
  user session — WSL, a container, SSH — no longer stops the script on `Failed to connect to bus`: the console is
  started in the background instead, and a Mac gets two launchd agents.
- **The first connection goes all the way to a ticket played.** It opens on the language, and gains a first
  project — a repository found on this machine, a GitHub one, or none — and a demonstration ticket created and run
  on the spot, followed until its answer is on the board. The Notion step is three gestures with a picture of
  Notion's *Connections* menu: the token is checked against Notion before it is written, and the page shared with
  the integration appears on its own, one click from having the board built under it.
- **`ponos doctor` from the console.** The summary — at the end of the first connection and atop the settings —
  gains a line for the machine itself (git, Claude Code, its sign-in, the disk, with the command that fixes each),
  and *Run the full diagnosis* shows `doctor`'s text with a button that copies it for support. `doctor` itself now
  prints the install command beside a missing tool.
- **GitHub reached with an access token, no App needed.** Settings › GitHub (and the first connection's GitHub
  step) takes a fine-grained personal access token next to the GitHub App: the console links to the token form with
  the permissions already filled in, checks what is pasted — who it is, which repositories it reaches, whether
  Contents and Pull requests are on read and write — and says exactly which permission is missing before keeping
  anything. The token goes to `secrets.env` (0600), comes from `PONOS_GITHUB_TOKEN` in a container or Dokploy, or
  from a vault item (`[github_access] token_item = "pass:ponos/github"`); it is masked wherever the runner writes and
  never sits in `config.toml`. Clone, push, pull request and comments go through the same door as the App's, and
  `[github_access] mode` puts the App or the token first. `ponos doctor` checks the token too.

- **A project's type, description and site are corrected from the console.** The "Edit the project" drawer has them
  under "The project", as the "New project" window asks for them: a project switched to Writing loses its repository
  and folder, one switched to Code needs one of the two, and a site that is not an `http(s)://` address is refused. The
  page's header says the project's short id, `#0000cafe`, with a button that copies the whole one — as a ticket's does —
  and on a phone its "…" menu stays on the line of the edit button.
- **The console on your phone, and Claude's connector, over Tailscale.** `ponos tailscale enable` installs a user unit
  that waits for the tailnet, then serves the console on `https://<machine>.<tailnet>.ts.net:8443` (tailnet only) and
  publishes through Funnel on 443 the three paths the MCP connector needs — `/mcp`, `/oauth`, `/.well-known` — and
  nothing else. A closed lid, another network or an expired login are waited out, and a configuration `tailscaled` lost
  is put back; `status`, `apply`, `watch` and `disable` (which takes both doors down) complete it. The console also
  answers 404 to any other path on a request that carries Funnel's header. Never enabled by the installer or an
  update; README: "From your phone".

- **A prompt on every change of status: the `On` column.** Write a prompt in a ticket's new `On` column and Ponos runs
  it, in a session of its own, each time the ticket's status changes — yours or the runner's — told the old status, the
  new one and the ticket (title, project, pull request, last report). One prompt for every transition, so « if it goes to
  validated, create the deployment ticket » is one line on the ticket. One execution per change, never twice after a
  restart; what an execution moves or creates never wakes a prompt in turn, and a chain of tickets made by prompts stops
  at `runner.on_max_depth` generations; each execution is capped by `budget.on_usd` (1 $) and `on_timeout_minutes`; an
  error is a comment on the ticket and never touches its status. The console shows and edits the prompt on the ticket's
  page, with the list of its executions (transition, state, cost, result). `ponos init` adds the column; a Markdown
  board reads it as an `On:` field.
- **The disk is looked after.** A worktree is removed once its ticket has been done *or cancelled* for the retention,
  and any worktree untouched for `stale_worktree_days` (30) goes whatever its ticket — never one whose ticket is in
  progress, nor one holding uncommitted changes or commits no remote has; its local branch goes when a remote holds all
  of it. Under `min_free_disk_mb` (5 GB) free, a tidy runs before a ticket starts, and if the space is still short the
  ticket stays in Ready (not Blocked) with a notification and an alert in the console. `worktree_exclude` makes new
  worktrees without big folders such as `docs/media` (sparse checkout). Settings › General now shows the free space
  and the heaviest worktrees.
- **A vault for the keys a ticket needs.** A ticket that publishes a package or redeploys a service no longer needs its
  token written in the ticket: `[vault]` in `config.toml` says where keys are read — the GNOME keyring (`secret-tool`),
  `pass`, the Bitwarden CLI or the environment and `secrets.env` — and which ones each project is given, by its Notion
  name. They reach that project's sessions, and no other's, as environment variables; the prompt names them and never
  holds them. Any value read is replaced by `***` in the comments and pages written to Notion or the Markdown board,
  the session transcripts, the runner's log, Telegram and Slack, and the console. `ponos doctor` reads each key and
  says whether it is there, without printing it.
- **The Projects page in two columns.** The list of projects is on the left — one compact line each: icon, name, type,
  tickets and last activity — under the search, the *Type* filter and *New project*; on the right, the global context
  stays folded to a few lines (*See all*, *Edit*, its character count) and, under it, the project picked in the list shows
  its repository, its folder, its brief, *+ Ticket* and its “…” menu. A project just created is picked straight away. On a
  phone the list comes first and a project picked opens full screen. *Cards* and *table* are still a tab away.
- **Create a project from the console.** *New project* — beside *cards / table* on the Projects page, and in Ctrl+K —
  opens the same kind of window as *New idea*: name, description, *Code* or *Writing*, the repository on GitHub or as a
  folder of this machine (whose `origin` fills GitHub in), the public site and the brief, which becomes the page's
  body. The console says whether the repository is already cloned here or will be at the first ticket; a name already
  taken, an address that is not GitHub's or a folder that is not a git repository are refused under their field. The
  new card comes first in the list, marked, with its *+ Ticket* ready — or *Create a first ticket* opens the ticket's
  form with the project already chosen. Works the same on a Markdown board.
- **Connect GitHub in one click.** Settings › GitHub (and the GitHub step of the first connection) creates a GitHub
  App from a manifest — on your account or an organisation's — then leads to the choice of its repositories and back
  to the console, which says « GitHub connected » and lists what the app reaches. Code tickets on those repositories
  then clone, push and open their pull requests as `{app}[bot]` with an installation token renewed on its own, even
  during a session of more than an hour — no `gh auth login` on the machine. The app's credentials join the other
  secrets in `secrets.env`; *Disconnect* deletes them. Without an app, `gh` works as before; `ponos doctor` reports the
  connection.
- **A « Sessions » entry in the menu: the history of the conversations with the workspace, and a choice of model per
  conversation.** The chat is no longer one conversation that « new conversation » buries: each is kept in `ponos.db`
  (the former `chat.json` becomes the first of the list) with a title made of its first message — renamable — the date
  of its last message, its model and, if you give it one, its project. A row reopens the conversation with its whole
  transcript and resumes the same Claude Code session; the search looks in the titles and in what was said; deleting
  asks for a box to be ticked, as for a project. A picker in the bar over the conversation changes the model, kept per
  session: `opus`, `sonnet`, `haiku` and `fable`, and — with an OpenRouter key — any model of OpenRouter's catalogue,
  searched by name, the latest used first (without a key, only Claude's, with a link to the setting). A session on an
  OpenRouter model goes through OpenRouter whatever `claude.provider` says. `web.chat_model` sets the model a new session
  starts on.
- **A schedule can be run now: a ▶ « Lancer maintenant » button on each row of the table and in the
  header of an opened schedule.** The runner writes the ticket into the ready column exactly as it
  would at the due moment, a toast says « Ticket créé » with a link to it, and `Last` is updated —
  `Next` is not touched, so the planned occurrence still happens. It works on a paused schedule too,
  without turning it on, and the button spins while it runs so a double click makes one ticket. A
  failure is shown in the toast.
- A ticket says how long Ponos worked on it. The Brief has a « Time » cell next
  to « Spent » — 12 min 30 s, 1 h 05 — that counts live while a session works,
  shows ⏸ and the reason when the ticket waits on your answer, is blocked or
  waits for credit, and opens on the working time, the time on hold and the
  number of sessions. Review and the wait in Ready are not counted. The card
  wears it beside the cost (12 min · $0.64). It is read from the runs the
  journal already keeps, so it survives a restart, and tickets from before it
  have theirs; a ticket with no run says « — » rather than a wrong figure.
- **The dashboard's statistics say whether a project moves on or mends what it broke.** The two
  charts *Created and closed* and *Open tickets* are one, *Activity*: the tickets created and
  closed as bars a day, the open ones as a line over them, the three figures of a day under the
  pointer. A *Validated* ticket now counts as closed, so the open ones are every card but *Done*,
  *Validated* and *Cancelled*. Beside it, the tickets created by type and sub-type, day by day or
  week by week, filtered by type and by project, with a *Unclassified* part for the ones with no
  sub-type yet, and the **regression rate** — bugs over bugs, features and improvements — with its
  trend against the period before and, over every project, a table of the ones that break the most.

- **A code ticket says what kind of change it is: Bug, Feature, Amélioration, Chore, Refactor,
  Perf, Docs or Sécurité.** A `Sous-type` select on the board (`ponos init` adds it, `ponos doctor`
  asks for it), ignored on the other types. Empty, the runner fills it before the ticket runs: from
  the title's prefix (`[Bug]`, `[Feature]`, `[Ops]` for a Chore…) without asking anybody, otherwise in
  the same light session that tells the type — an *Amélioration* when in doubt, said in the report,
  never a block. A value already there is never rewritten. The session is told the prefix of its
  commit (`fix:`, `feat:`, `chore:`…) and the CHANGELOG section it writes under, and a Bug is asked
  for a test that reproduces it before the fix; the pull request takes the same prefix in place of
  the title's tag. `ponos subtypes --backfill` fills the code tickets already on the board from their
  prefix alone — the done ones only with `--all`, since an edit moves their closing date; the console
  reads the prefix of a code ticket whose column is empty, so they are counted anyway. The console shows a badge of it on the card (an icon and a colour each), filters the
  board by it, offers it in *New ticket*, and counts the code tickets done by sub-type and by week,
  with the average cost and duration of each. The automatic model choice reads it too: Docs and
  Chore start one level lower, Sécurité one level higher (`runner.auto_model_subtype_*`, in the
  Settings' model table), never past the four levels.
- **Every idea has a relevance score, from 0 to 100, in colour.** A circle at the top of each card —
  in the list, the table, the pile and the idea's page — says its number in green (70 and up),
  orange (40 to 69) or red (under 40), and why in its tooltip; *Not scored* is grey. Ponos scores the
  ideas it proposes by a grid written in the prompt (impact 40, fit with the brief 25, effort against
  gain 20, originality 15); an idea written by hand is scored behind the form by the light model
  (`runner.classify_model`), and says *…* until it is. *Score the unscored ideas*, on the *Ideas*
  page, scores the ones from before, after saying how many and the most it may cost. The lists sort
  *Most relevant first* — the new ideas do by default — and filter by colour. The score is in
  `ponos.db` (migration `ideas_have_a_score`) and in what `list_ideas` answers over MCP.

- **A bell in the console's header for what asks for your attention.** A small badge counts what you
  have not seen; a click opens a dropdown over the board — newest first, an icon for the kind, the
  ticket's title, its project, how long ago — and a click on one opens that ticket's card and marks it
  read. *Mark all as read* empties the badge. It rings when a session stops on a question (the one
  that matters), a pull request is ready to read, the checks of a pull request fail, a session fails,
  or a ticket is blocked — never for a ticket taken or moved to progress. Notifications are written by
  the run into `ponos.db` (migration `notifications`), arrive on the stream like the board, so opening
  the panel asks for nothing, and read ones are forgotten after thirty days. System (push)
  notifications and a "CI is green again" ring are not part of it.
- **The console installs as an app.** Chrome, Edge and Android offer it from a small icon in the bar
  (*Install the app*); on iOS the same icon says *Share → Add to Home Screen*. It opens in a window
  of its own on the board, with the robot as its icon. A service worker keeps the console's files
  for a quick start — never the tickets, which come from the server every time — and shows a page
  that says so when the server cannot be reached. A new version is noticed by the installed app,
  which asks *New version available — Reload*. Browsers only install over HTTPS or on `localhost`.
- **A ticket in review shows whether its CI passes.** A badge on the card — running, passed or failed
  — and, in the ticket's window, the list of its checks with a link to GitHub's page for them. A
  pull request without a single check shows nothing, never a green. The runner reads the checks of
  the pull requests in review a pass at a time (every 30 seconds while one runs, every five minutes
  once settled) and keeps them in `ponos.db`, so the board stays as fast as it was; a push puts the
  state back to running, and a ticket that leaves review is no longer followed. The state is also
  written to a new `CI` select (`en cours`, `réussi`, `erreur`) that `ponos init` adds to the
  tickets board, for a Notion view to filter on.
- **The ideas list reads at a glance, and its filters live in the address.** Each card puts its title
  first, its status and type as badges, a few lines of description and who wrote it, small — and one
  button in plain sight: *Turn into a ticket*, or *Open the ticket* once it is one. Keeping, throwing
  away and making new again moved to the card's *…* menu, rewording to its pencil, and the title
  opens the whole idea beside the list. The status, project and author filters are the same, now in
  the address (`filter=…`), so a link or a reload opens the same list; *New idea* is at the top of
  the list and on an empty one, and a table sits beside the cards.
- **The projects list can be searched by name and narrowed to a type.** A search field and a *Type*
  menu (code or document) sit above the cards and the table; the words match a project's name or
  its type, whatever the case and the accents. Both live in the address (`filter=…`), so a link or
  a reload opens the same list, and when nothing matches the list says so with a button that clears
  the search.
- **A *Cancelled* status, for the tickets you give up on.** Terminal like *Done*, and apart
  from it: the runner never runs a cancelled ticket — not from *Ready*, not woken by a comment,
  not named with `ponos run --ticket` — and the statistics count it neither closed nor open,
  while what it already cost stays in the spending. In the console it is the last column of
  the board, with a hollow grey dot, cards struck through, its place in the status filter and
  in the breakdown by status; any card but a running one offers **cancel the ticket** behind
  its "…", a cancelled one **reopen** (back to the drafts), and *Abandon* or *Reject* in the
  decision panel file the ticket there. The Markdown board knows it out of the box; on Notion,
  `ponos init` adds the option to a select, and `ponos doctor` says when the board has none —
  the gesture is then simply not offered. `cancelled = "Cancelled"` names it under
  `[notion.status]`.

- **An *MCP* tab in the console's Settings explains MCP and plugs Ponos in step by step.** It says
  in a few sentences what an MCP is (the Notion one a session reads its ticket with, Ponos's own
  that Claude talks to), then walks through it: pick Claude Code, Claude desktop or another client,
  copy the command or the JSON block already filled in with this console's address (local or
  public), and press *Test the connection* — it asks `/mcp` what a client would ask first, and a
  failure names its probable cause and what to do (no public address, certificate, a proxy that
  rewrites the path or the host, an address the console does not recognise as its own). Below,
  the MCP servers Claude Code holds for the sessions, each with *connected*, *to sign in* or
  *failing*, and how to add one. No key is ever shown: `ponos mcp token` stays a terminal command.

- **A pull request red by its own fault is repaired by a session before it is blocked.** When
  the checks of a validated pull request are still red after the failed jobs were run again,
  and are not red on its base, a session is sent after them on the pull request's branch:
  it is given the names of the red checks and the end of the log of their failed jobs, fixes
  what the branch broke (not the base, no test turned off) and commits. The runner pushes the
  fix and waits for the CI: green, the merge goes on; red again, or a session that answers
  *blocked* or commits nothing, the ticket is blocked as before (`merge.checks-failed`) with
  the session's report. One attempt per ticket and per head commit, kept in `ponos.db`.
- **A red base is no longer a red pull request.** When the checks of a pull request fail on
  the newest commit of its base too, the ticket is no longer blocked (or, until now, merged
  over a red base): it is set aside in *Validated* with a line on its card — “the base is red,
  it is not this pull request” — and no new session. One ticket “Repair `<base>` of
  `<project>`” is opened, *Ready*, *High* priority, with the failing jobs and the link of the
  run, and only one while it is open. Each pass reads the base again, and the pull requests
  set aside go on by themselves once it is green. `ponos doctor` and `ponos projects` warn
  about a base with no CI run at push, or only skipped ones.
- **What a session may do alone is written down.** A `[permissions]` policy — `allowed` and
  `ask`, edited on the Execution page of the Settings with sensible defaults — is read by every
  session: redeploying a service, tagging a release or merging a validated pull request no
  longer raise a question, publishing on a public registry or sending a message to anybody but
  you always do. A session that needs a `sudo` password, an `npm login` or a code received by
  e-mail stops asking yes or no: it prepares the commands, ends blocked with `access.sudo` or
  `access.credentials`, and the ticket carries on when you answer « fait ». A ticket aimed at
  another of your repositories gets it cloned and its project created, when `allowed` says so.
- **Fewer merges blocked by the queue itself.** Conflicts in generated files and in
  `CHANGELOG.md` no longer cost a session: a replay keeps both sides of the changelog, takes the
  base's version of the files a project declares generated (`generated = [...]` and `build = "..."`
  in a `.ponos.toml` at the root of its repository), runs the build and commits its result in the
  replay — a session starts only for a conflict in hand-written code. The merges of one repository
  now wait in a line, one at a time, each pull request replayed on the base the previous merge left,
  and `runner.max_concurrent_per_project` (default 2, also in *Settings*) keeps one project from
  taking every place with pull requests that touch the same files.
- **A search over the board, and over a project's tickets.** A bar over the columns finds a
  ticket by the words of its title, of its result, of its pull request, by its short id, or by
  a pasted branch or Notion address — case and accents set aside — and filters that combine:
  type, status, priority, model, project, period, and a few switches (a pull request, waiting
  for credits, not yet synchronised, what it cost). The columns stay where they are and say how
  many cards they kept (`3 / 12`), the words found are marked on the cards, and the search lives
  in the address: a link to send, a reload that keeps it, and the table under the same search.
  **/** goes to the field, **Escape** empties it; on a phone, the filters fold behind one button.
- **A runner that survives its own bad days.** A worktree left in the middle of a rebase, a merge
  or a detached HEAD with changes (a session killed while it resolved conflicts) is saved to a
  local branch `ponos/backup/<id>-<date>`, the operation is given up, and the ticket starts again
  from its own branch — the session's prompt and the ticket say where the backup is, instead of
  "I could not make the worktree". A session killed from outside (SIGKILL/SIGTERM, or cut by a
  network outage) is resumed once after `runner.relaunch_delay_seconds`, if the network answers;
  killed again, the ticket is blocked as `session.killed` with the exact cause (the signal, the
  kernel's out-of-memory line, the network). When Notion cannot be reached (DNS, connection) the
  run ends quietly instead of failing every few seconds, and no ticket is marked failed. No
  session is started while less than `runner.min_free_memory_mb` (2048) is available; `ponos
  doctor` reports it.

- **Unblock and Decide, on the cards that wait on you.** A blocked card opens a panel that says
  why it stopped — in one sentence, under its kind: a decision to make, missing access,
  something to do by hand, credits, failing checks, a conflict, too big for one ticket — what is
  done, what is missing, and the choices that would get it moving: the session's own options,
  answer the question, it's done run it again, another model, an instruction, split into draft
  sub-tickets, abandon, or an instruction of your own. A card in review opens one with what it
  delivered, its pull request and checks, the points the session could not check, and validate,
  send back (ready-made for red checks, tests, screenshots, a rebase) or reject. Each choice
  leaves one comment the next session reads, and moves the ticket. A popover on a desktop, a
  sheet from the bottom on a phone; and `list_solutions` / `apply_solution` in the MCP connector.
  Sessions now name what they stopped on (`CATEGORY:`) and what to check (`CAVEAT:`); tickets
  blocked before that are read off their words.

- **Why a ticket stopped, as a cause you can count.** Every block or failure now carries a
  code from a catalogue (`merge.checks-failed`, `session.question`, `worktree.residue`…), with
  its family, who has to move, a label and a line of help in French and English, the gesture it
  proposes and what the runner may do about it alone. The card of a stopped ticket shows a badge
  with the family's icon, the help under it and the gesture — *answer*, *run again*, the pull
  request; the board's search filters by cause; the statistics show the blocks by cause and by
  week. The code is kept in the history and the runs (`ponos.db` migration 18, which read every
  past stop back from its sentence, French or English, and files what matched nothing as
  `unknown`), and written into a new **`Blocage`** select of the Notion board — run
  `ponos init` to add it; `ponos doctor` says when it is missing.

### Changed

- **The settings say which language of the console wins.** The two settings that were both called the console's
  language sit together and say whose they are: "in this browser", which comes first, and "by default for all", for
  every browser that has not picked one. The page is titled "Configure the runner", the breadcrumb names the page open
  ("Settings › General") rather than `config.toml`, and the cards take the column's width, the sentence under each
  field wrapping instead of being cut short.
- **The list of schedules says each rule in a sentence, and is searched like the projects.** One "Rule" column —
  "Every hour at :00", "Every Monday at 09:00" — replaces Cadence, At and Day, which had an hourly schedule run "at
  00:00" on an empty day. A schedule nothing has made yet has an empty "Last", not a dash in a badge, and a date stays
  on one line. On a phone each schedule is a card with its rule, its dates, its project and its problem, the switch and
  the run button beside its name, instead of a table cut after "Next". A search over the names, projects and rules, a
  project and on / paused filters sit over the list, in the address. The switch now writes only the tick: it used to
  send the row's other cells too, and emptied the model, the priority and the type a schedule had been given.

- **The token page looks like the console it opens.** The page that asks for the console's token (and the sign-in and
  MCP consent pages beside it) is drawn in the console's stone and orange, its card, field and button, dark unless the
  console was switched to light in this browser. It now says the token is kept as `PONOS_WEB_TOKEN` in `secrets.env` (or
  the environment) rather than in `web.token` of `config.toml`, and says so when the token a browser kept is refused —
  usually another console on the same address, a test one beside 8787, whose cookie replaced this one's.

- **A tidier console, after a page-by-page review.** The Projects page puts its projects first: the search and the
  *Type* filter are one compact row (*All types* rather than *Choose…*), the three layouts have three icons, the count of
  projects with a repository and the folder repositories are looked for are one line of small print under the list —
  said in words, not as `runner.workspace_root` — and in the cards and table layouts the global context is under the
  projects, its empty state one line and a button. *Edit the project* is in three groups (*The project*, *Where its code
  is*, *The brief*), in the words *New project* uses (*Name*, *GitHub*, *Local folder*), and refuses a repository that
  is neither `owner/repo` nor a clone URL before it is sent. *New project* says what each type means, what the site is
  for, that the brief can wait, and why its button is greyed. The board's columns, a ticket's type and its priority are
  said in the console's language everywhere — *Prêt*, *En cours*, *Rédaction*, *Urgente* — where a French console mixed
  them with English; a schedule set to every hour says that only the minutes count. Ideas and Schedules use the whole
  width, as the board and the projects do, and the Ideas filters are no longer cut at the edge. On a phone, the
  dashboard no longer scrolls sideways.

- **The image moves to `ghcr.io/hermez-agency/ponos`.** The repository now lives under the hermez-agency organisation,
  and the next release publishes its image there: `docker-compose.yml`, the Dokploy template and `release.py bump`
  point at it. The old `ghcr.io/salvadorcardona/ponos` (`0.1.0` and `latest`) stays where it is, so an existing
  installation keeps pulling it; change the `image:` line to follow the new releases.

- **The Projects page uses the whole width of the screen.** The centred column and its wide empty margins are gone, in
  the split, cards and table layouts alike: the list keeps its width, the context and the project picked take the
  rest, and the cards show up to five per row on a large screen. A phone is unchanged.

- **The New ticket window no longer says what the ticket will come back as.** The « Ce que ça donnera » card at the
  foot of its settings column is gone, whatever the type; the type and the project are still chosen the same way.

- **Sub-types are told apart by their colour, without emojis.** 🐞, ✨, ⬆️ and the others are gone from the console:
  on a card's badge, in the sub-type filter, in the forms, in the model settings and in the statistics, a sub-type is
  a coloured dot and its name — red for Bug, green for Feature, blue for Improvement, grey for Chore, violet for
  Refactor, amber for Perf, brown for Docs, orange for Security, dark grey for *Unclassified*. The dots of a legend
  are the colours of its bars, in the light theme as in the dark one. `ponos subtypes` in a terminal keeps its icons.
- **The chat shows the steps as a timeline of cards, in plain words.** No more *Show / Hide the steps* toggle: each step
  of a turn is a card, drawn as it happens (spinner, then done or failed), closed until opened, with *Expand all* /
  *Collapse all* above them. A card is titled « I check that everything works », « I look at the scheduled tasks »,
  « I read the project's code » — in the console's language, never a shell command or a tool's name (« I work on the
  project » when nothing fits), and so is the line under Ponos while it works; the command, the tool and its answer are
  in the card's body.

- **The console and the landing page wear Hermez's design system (the Portfolio theme).** Warm stone greys, the
  brand's orange for the buttons and the focus ring, headings in a very bold Bricolage Grotesque — bundled with the
  console, no font service — and the system's own face for the text; the radii are derived from one `--radius`. The
  console still opens dark, on the same stone. The status colours keep their meaning, a shade deeper in light where
  they fell under 4.5:1, and the few texts written white on a light colour in dark are now dark.
- **Desktop notifications are two short, clean lines.** The title is the verdict and the ticket, without the project
  it opens on, cut on a word around 60 characters; the body says the project and where the work is (PR #, commits,
  « answer in the page »), then the summary cut around 120 characters — no address, no price, no duration, no
  Markdown. A pull request gets a « See the PR » button beside « Open the ticket », the icon is Ponos's, and only a
  question stays on screen (« Question », « Answer in the ticket »): a failure goes away like any notification, with
  the warning icon. Notion comments and Telegram or Slack messages are unchanged.
- **A blocked ticket is answered in its discussion: the Unblock tab is gone.** The question the session stopped on is
  said once, as a bubble from Ponos — what is done, why it stops, the question in bold — with quick replies under it:
  *Yes* / *No*, one per option of a choice (in full, wrapped, never cut), *Yes, close it* when the session proposes to
  close the ticket — a duplicate, nothing to do — which files it as done with a comment, and *Run it again as it is*. A
  click answers and runs it again, as the same words typed would. One field takes the answer or an instruction, with
  the model beside it; *Run it again as it is*, *Abandon* (confirmed) and *See the session* are behind ⋯. A blocked
  ticket opens on its discussion, marked, and an old `&tab=unblock` link lands there.
- **Ponos is shown at work after you write.** From the moment a message or a quick reply is sent, the discussion shows
  the robot and *Ponos is working…* under it, until Ponos answers — or the session fails, which is said in its place.
- **The run's technical lines are discreet.** *Model chosen automatically — opus …* and the like are a small grey line
  across the discussion rather than a bubble each, and a session that committed nothing is said on the session's line
  instead of a red badge over the ticket.
- **A card in review offers one thing to do: Decide.** A pink button across the card's width, and beside
  it a « ⋯ » that holds the rest, in the order you reach for it — *Validate and publish*, *Run the agent
  again*, *Mark done* and, apart and in red, *Cancel the ticket*. Five buttons in three styles made Decide
  and validate fight for the eye. Each gesture asks what it asked before and moves the ticket where it did;
  the state of the CI moves to the line along the bottom, beside the age and the cost, red when it fails.

### Fixed

- **A desktop notification shows the orange Ponos, and the site has the icons a browser asks for.** The dock and
  notification icons had stayed on the old blue robot when the mascot went orange; `scripts/mascot.mjs` now draws them
  with the rest. the-ponos.app answers `/favicon.ico` and `/apple-touch-icon.png` instead of a 404, and an address it
  does not have lands on a page of its own rather than GitHub Pages' generic one. The repository's homepage is
  https://the-ponos.app, and `config.example.toml` lists hermez-agency beside SalvadorCardona as the code does.
- **The dashboard's "Created, by type and sub-type" counts what the Created card counts.** It opened filtered on Code,
  so a ticket with no type, or of another type, was left out and the card said no ticket was created while the
  Created card and "Created, by project" counted it. It now opens on all types, the type menu has a "No type" entry,
  and a type with no ticket says which one it is: "No Code ticket created in the period."
- **The Markdown fields of the console's forms start their text where the other fields do.** The brief of a new
  project or of the project's drawer, a new ticket's and what a schedule does each time began forty pixels to the
  right, in the gutter Crepe keeps for its block handle. In a form the text now starts at the same 12px as the title
  beside it and the handle is not drawn — `/` still opens the blocks; the full-page editors, the global context and a
  project's brief, keep their gutter and their handle.
- **A ticket without a repository no longer fails with “the runner itself broke” when its session met Claude in Chrome's
  refusal.** A browser-internal tab refused by Claude in Chrome leaves an event in the session's log whose message is a
  sentence; looking for the pull requests the session opened tripped on it (`AttributeError: 'str' object has no
  attribute 'get'`), after the work was done and before its answer reached the page. It is skipped now.

- **`main` is green again: the console's first load is back under 500 kB.** The two-column Projects page took it to
  501 kB gzipped and the core suite failed on every push. The project panel and a ticket's *Discussion* tab are now
  loaded when they are opened, which brings the first load to 491 kB.
- **Desktop notifications say what happened, where, and what to do.** The title is the event and the project (*Ponos a
  une question — Leadz*, *Ticket terminé — Adam*, *Ticket en erreur — Portfolio*), the body the ticket's name, cut on a
  word, and one sentence — never a bare « Ponos ». A ticket's later notification replaces its earlier one instead of
  stacking, and the test suite no longer posts notifications of its own on the desktop of whoever runs it (the
  « Question · t » that read « Answer in the ticket » in English).
- **The Ponos icon has no black square in notifications and the dock.** The mascot, cut out on a transparent
  background in 48, 64, 128 and 256 px, replaces the console's opaque square, and `install.sh` puts it in the icon
  theme.
- **A schedule says what its tickets are.** The Schedules database gets `Type` and `Sous-type` columns — the tickets'
  own options, added by `ponos init` and set in the schedule's window in the console — and each ticket is born with
  them, beside the project, the model and the priority. A ticket born typed is never classified: a long, well-written
  brief no longer turns a code schedule's tickets into *Writing* ones that end in *Done*.
- **A pull request opened by a session that was not on the code road is no longer lost.** When a *Writing* (or any
  non-code) session runs `gh pr create` itself, Ponos attaches the pull request to the ticket's `Pull Request` column
  and sends the ticket to review rather than done, saying so in its report — so validating it merges it, as any other.
- **`~/.local/state/ticket-runner` stops coming back in the journal.** An old directory holding nothing but empty
  folders and a console token — what an old checkout's test suite recreates — is tidied once, without a word, instead
  of « was left in place » on every command and every ten seconds.

- **An automatic validation the CI stops says which CI, and why.** With Validation automatique on for
  Code tickets, a pull request whose checks were red stayed in review with « ses vérifications échouent »
  and nothing more — on every pull request of a private repository whose GitHub Actions jobs were refused
  for the account's billing, as on one whose tests really failed. With the `gh` Ubuntu ships (2.46), which
  has no `gh pr checks --json`, the runner could not even read which checks were red: no names, no second
  run, no comparison with the base, nothing in the console's panel. It now reads them from the pull request
  itself, and the card says « CI : rouge sur `Tests`, là où `main` ne l'est pas » — or « CI : pas démarrée —
  GitHub dit : The job was not started because… », which is the account to look at, not the code. A job
  GitHub refused to start is not run again either: it would be refused the same way.
- **The Calendar view of the schedules shows every launch, not just the next one.** It drew one event
  per schedule, on the day of its `Next` — a daily schedule was one dot, an hourly one too, and
  nothing said what had already happened. It now lays out the runner's own rule forward from the very
  `Next` the list shows, in the runner's timezone (nine o'clock stays nine on either side of the
  change to winter time): a daily schedule is there every day, an hourly one is folded into a single
  « 24 lancements » event a day, a schedule that is off has no launch to come, and `Last` is drawn
  greyed as the launch that has happened. The week and the day show the whole of it, from 00:00 to
  23:00 instead of 07:00 to 21:00, and an event's window says what it is and leads to the schedule.

- **Ideas are scored again, and a scoring that fails says why.** A scoring call was stopped at 0.10 dollars
  while it costs 0.12 to 0.14, so no idea was ever scored and nothing said so. The ceiling is now 0.50 dollars
  a call, the prompt carries less (a shorter brief, fewer tickets and ideas to compare with), and a call whose
  estimate would go over the ceiling is not started. When one fails — budget, credits, unreadable answer —
  the cause is kept on the idea ("Not scored — try again", the cause in its tooltip), written to the
  console's journal, and toasted when *Score the unscored ideas* was the one that failed.

- **A ticket opens and closes in a blink on a full board.** On a board of 446 tickets, opening a card
  took about 400 ms and closing it 550 ms, because the whole board was drawn again each time — the
  open ticket was held by a component every card sat under — and because the window, by setting
  `pointer-events` on the page, made the browser compute the style of every card again. Now only the
  window is drawn, and the cards scrolled out of view are skipped by the browser: opening takes about
  80 ms and closing starts at once (the rest is the window fading out). The board no longer waits
  on a redraw to show its first tickets, either.
- **A branch's code can no longer break `ponos.db` for main.** The local database remembers
  each migration by its name, not only how many it went through: a file migrated by a branch
  whose migrations were in another order is finished by main without applying one twice —
  where it used to stop every run's journal on « table write_ups already exists ». A file
  that went through a migration this Ponos does not know is refused untouched, and
  `ponos doctor` warns when the migrations are not in the code's order. Ponos launched from a
  checkout (`PYTHONPATH=src`) no longer writes the real state unless `XDG_STATE_HOME` is set.
- **A ticket whose work was not a commit is no longer blocked for want of one.** An audit, a
  check, a deployment or a setting in production is classified as *Writing* or *External
  action*, and a classification that hesitates between *Code* and another type takes the other
  one instead of asking — and says so in its comment. A code ticket that committed nothing,
  changed nothing, and reports work done outside the repository (Dokploy, DNS, Notion…) is
  *Done* with its report in the page; one that changed code without committing it is still
  blocked.
- **A session that stops without its report is asked for it before the ticket is blocked.** No
  `ANSWER.md`, or on a code ticket no commit and no `RESULT` line: the same conversation is
  picked back up once, told to write the account of what it did and nothing more. A ticket is
  never picked up this way twice.
- **A question answered is no longer a reason to block again.** A session that answers what you
  asked in a comment and has finished is told to end `RESULT: ok`; one that says `blocked`
  without asking anything, its deliverable written, goes to review.

### Security

- **A password or a token typed in an answer no longer stays in the ticket's comments.** The console holds back a
  message that looks like one — a value after « mot de passe : », `password=` or « token est », a GitHub, npm,
  Anthropic, OpenRouter or Slack token, a private key, a password inside an address — and says so; sent again, it
  goes, masked. Whatever the runner recognises is replaced by `••••••` before it is written to Notion, shown in the console
  or relayed from Telegram and Slack: the label stays, so the next session knows something was given, never what.

### Changed

- **A new idea is written in a quick-entry window rather than a drawer the height of the screen.** « New idea »
  opens a window as tall as what it holds — a sheet up from the bottom on a phone, its button the whole width. Its
  header is whom the idea is for, a menu of the workspace and its projects (the page's own already picked) ending on
  « Propose a new project », which makes the idea a project-creation ticket and replaces the old Type select. The
  title is the largest thing in it and has the cursor; the category is four chips, pressed again to let go, and the
  sentence about Tech only shows once Tech is chosen. « Create the idea » stays greyed until there is a title,
  Ctrl+Enter (⌘+Enter) sends it from any field, and « Create another » empties the window for the next one instead
  of closing it. Same fields sent, nothing changed on the server. Screenshots in `.github/screenshots/idea-window/`.
- **A schedule is written in a window in the middle of the list, as a few clicks rather than seven fields.** « New
  schedule » no longer opens a drawer against the edge: a 620px window titled « New recurring ticket » — and « Edit the
  schedule » for one opened from the list, the same window — closed by Escape, its cross or a click beside it, the
  whole screen on a phone. The cadence is four buttons (every hour, day, week or month), the day only shows when it
  matters and in the shape it takes — seven round pills for a week, « On the [1] of the month » for a month — and the
  hour is a real time field, 09:00 by default. A blue line under them says the rule back with the date the next ticket
  is born: « Every Monday at 09:00. Next ticket: Mon 19 Oct at 09:00. » The model (Haiku, Sonnet, Opus) and the
  priority (Low, Normal, High, Urgent) are buttons too, side by side; pressed again, one lets go and the ticket takes
  the runner's. The context is now « What Ponos must do every time ». A « Turn on right away » box at the foot
  replaces « Created unticked »: left empty, the schedule is created off, as before.
- **« New ticket » is a wide dialog in two columns: the brief on the left, the settings on the right.** The title is
  one large field, the brief takes the rest of the column, and two buttons under it add a « Done when » section or a
  « Files concerned » one. The type and the priority are buttons all in view — *Auto* leaves the type to the runner,
  *Urgent* is in red — the sub-type is pills shown only for a *Code* ticket, and the model sits on one line. The lines
  of help under each field are gone: a card under the settings says what the ticket will come back as — a pull
  request on the project when it has a repository, a document otherwise, and for a code ticket its commit prefix and
  its CHANGELOG section. The « Ready to run » box became two buttons: *Draft*, and *Launch the ticket* (Ctrl/⌘+Enter).
  Below 760 px the settings go under the brief.
- **A ticket's sub-type and an idea's category keep the developers' word, in every language.** The
  console in French says « ✨ Feature », « 🔒 Security », « ⬆️ Improvement », « 🧹 Chore » — not
  *Fonctionnalité*, *Sécurité*, *Amélioration*, *Maintenance* — on the card, the ticket page, the
  board's filter, the new ticket form, the statistics and the model table of the Settings; an idea is
  sorted into UX/UI, Feature, Security or Tech. They are the words of the tickets, the pull requests
  and the commits. Icons, colours, filters and what the board stores do not change.
- **The ideas window is bigger and shows an idea whole.** Up to 44 rem wide and 85 % of the screen high on a
  desktop, full screen on a phone; the title, the description and the reason for the score are no longer cut
  — what does not fit scrolls inside the card, while the badges and the ✕ / Undo / ♥ buttons stay in view.
  Ctrl/Cmd+Z undoes, and the shortcuts are written under the buttons.

- **The chat names each step, and each step opens on its own.** Under the avatar, the line says what
  Ponos is on — « Lit src/ui/hud.ts », « Lance pnpm test » — instead of « lance une commande… », with
  the full text on hover. *Voir les étapes* lists one line per step with its state (spinner, done,
  error); each line is a button that opens the command or parameters, all closed by default except a
  failed step, which opens by itself. Long output is cut with *Voir plus*, in monospace, and nothing
  is drawn until a step is opened. What a reader opened stays open as new steps arrive. The detail
  stays in the console: nothing more goes to the Notion ticket.
- **A blocked card shows Unblock and nothing else to say it is blocked.** The orange « Question for
  you » pill that sat above the button, with the same colour and the same icon, is gone. The button
  takes the icon of the cause, and its tooltip gives the cause's name, then its line of help; the
  Unblock window is unchanged.
- **A card waiting on an answer shows only its Unblock button.** The line that explained the stop
  is gone from the card; it now sits in the button's tooltip, and the badge above still says what
  it is waiting for.

- **Board cards lose their id and their robot, and the columns widen.** The `#a56f96e3` and the
  robot's head are gone from the card — the id is still on the ticket's page — so the badge and the
  date share the first line, the badge on one line and the date no longer cut. Columns are drawn at
  least 21 rem wide instead of 17.5, which also gives titles fewer lines; the board scrolls sideways
  when they do not all fit.
- **The Unblock tab reads at the size of the discussion.** The question the run asked comes first,
  large; then why the ticket is stuck, and what is already done as its own list. Text is 16 px in
  the normal colour instead of small grey, section titles are plain headings rather than tiny
  capitals, lines stop at about 75 characters, and *Send and run again* is a full-size button
  (greyed only while its field is empty). The *Unblock* button above the tabs goes while that tab
  is the one on show.

- **The console moves to react-resource-view 0.15.** Its peers stay on 0.1 (react-data-form,
  react-mini-i18n, resource-registry): 0.15 still asks for them. On a phone, the board's columns
  keep their full height rather than scrolling inside a box, so the last cards stay clear of the
  discussion's bubble.

- ***Blocked* now comes right after *In progress* on the board.** A ticket waiting on your answer
  is a ticket in progress that stopped, so it is read beside it: the columns, the status filter and
  the MCP tools all follow the one order — ready, in progress, blocked, in review, validated,
  failed, done, cancelled.
- **Unblock is a tab of the ticket's window, not a second window beside it.** *Unblock* on a card —
  and *Decide* on one in review — used to open a panel of its own over the board, and opening the
  ticket put its window under it: two windows saying the same thing. The button now opens the
  ticket's window on an *Unblock* (or *Decide*) tab, beside *Brief*, *Discussion* and *Live*,
  with everything the panel had; on the ticket itself it only switches to the tab. The tab is
  there only while the ticket waits on you, is named in the address of the ticket's page
  (`&tab=unblock`), and goes once a choice is sent, for the discussion — or the session, when one
  starts. *Abandon* says it files the ticket as cancelled when the board has that column.
- Every confirmation window of the console — making a ticket ready, validating,
  leaving a brief or the context unsaved, saving what Markdown cannot keep,
  deleting a project — is now the same window, and answers the keyboard: it opens
  on its main button, Enter does the main thing, Escape cancels, and a small
  badge in each button says so (hidden on a touch screen). A second Enter, or
  a key held down, does nothing while the first is on its way.

- **A blocked card has one button, Unblock.** The pink *Unblock*, *answer* and *make ready*
  side by side left you to guess which one was yours; the card now carries a single
  *Unblock*, drawn the way *answer* was, and its panel picks for the cause: a question
  opens on its answer field, missing access on what is missing and *it's done, run it
  again*, any other stop on its reason and running it again. Every panel ends with a field
  for an instruction of your own and, quietly, *run it again without changes* — what *make
  ready* did. The mark at the top of the card says the cause it stopped on, when the runner
  knows it, instead of *waiting for you* above a second badge.

- **The blocks chart is folded behind *Show more*.** On the dashboard and on a project's page,
  the statistics keep to the four cards and the curves; *Blocks, by cause and week* opens under
  them with a button, and the choice is kept in the browser, one for both pages.
- **The Ideas page's buttons look like the dashboard's.** *Ponos, find me ideas* and *New idea*
  take the dashboard's tinted outline button, one look shared by every page.

## [0.1.0] - 2026-10-12

### Added

- **Install with Dokploy, in one click.** A Dokploy template, in `docker/dokploy/`: the image
  pinned to a release, the four volumes, a domain on the console, and the sign-in generated
  for you. Only a way to reach Claude is asked for — the token `claude setup-token` prints,
  now read as `CLAUDE_CODE_OAUTH_TOKEN` and named as such in the console, or an Anthropic key,
  which then becomes the provider. A container given no Notion token starts on a board of
  Markdown files, `PONOS_LANGUAGE` sets the language of the reports and of the console, and
  `/healthz` answers the image's new healthcheck. A release moves the template's pin with
  the version. See *Install with Dokploy* in the README.

- **Automatic validation, project by project.** A project's page has a new *Settings* tab,
  and its first setting is *Its own automatic validation*. Off, the project follows the global
  switches, shown read only with a link to them. On, it gets its own Code, Publication, Writing
  and External action switches — started from the global ones — and its tickets follow them even
  against the global ones: merge unread on a personal project, keep the review on a client's.
  Kept in the runner's local database, so a restart keeps them. The report of a ticket validated
  automatically now says whose decision it was, the project's setting or the global one, and
  *Settings › Automatic validation* lists the projects that decide for themselves. A failed or
  blocked ticket is still never validated.

- **An *Ideas* page.** A new entry in the menu lists every idea — the workspace's and each
  project's, new, kept, thrown or turned into tickets — as cards with the title, the
  description, the *Ticket* / *New project* badge, the project's icon and name (or *Workspace*)
  and the idea's state. Filter by state and by project; *Keep*, *Throw away*, *Back to new* and
  *Turn into a ticket*, which writes the draft to Master Tickets in the idea's project.
  *Ponos, find me ideas* is there too, for the project picked in the filter, and its swipe cards
  now show the project's icon and name.

- **A "+ Ticket" button on every project, on its card and on its row.** It opens the dashboard's
  *New ticket* dialog with the project already chosen — a project with no repository
  included, whose ticket comes back as a document — without opening the project's page. The
  type is left to the runner, which deduces it from the project. A project only the
  configuration names has no page for a ticket to point at, and has no button.

- **The console from your phone, over Tailscale.** `tailscale serve --bg 8787` and
  `web.url = "https://<machine>.<tailnet>.ts.net"` in `[web]`: the console stays on
  `127.0.0.1`, and now answers that name — that one exactly — instead of a 421. Any other
  name is still turned away; with `web.url` empty, nothing changes.
- **The global context sits at the top of the Projects page.** *Context* is gone from the
  menu: the text every ticket is told first, for all the projects, is the first block of
  *Projects* — folded to a few lines in Markdown, *See all* to read it, *Edit* to write it in
  place with the same editor and the same save, and a warning before leaving with something
  unsaved. Empty, it offers to be written. `/?view=console/context/list` and `/?page=context`
  lead there, and a project's *Brief* tab links back to it (*Inherits the global context ↑*).
  Nothing changes in the API or in `context.md`.
- **Ponos in Claude by its address alone, as Leadz.** Paste `https://<your console>/mcp` in
  claude.ai or Claude Desktop, click *Connect*, *Allow*: nothing to copy. In Claude Code,
  `claude mcp add --transport http ponos http://127.0.0.1:8787/mcp`, then *Authenticate* —
  `ponos mcp token` is only for a client that cannot sign in. A new tool, `whoami`, says whose
  console it is, which client and with which access; every tool now has a title Claude shows,
  and the connector its name, its sentence and the robot. Behind a proxy or a tunnel that does
  not say it serves HTTPS, *Web console › Public address* (`web.url`) keeps the addresses
  claude.ai reads in `https://`; `ponos mcp` prints the address to paste, `ponos doctor`
  checks it. A first `GET` without a key now gets the `401` that offers *Connect*, and a
  client that says where it runs (`Origin`) is no longer refused for it. Connectors added
  before keep working. See README, *Connect Ponos to Claude*.

- **A project's brief is edited where it is read.** The *Brief* tab of a project has a
  *Modifier* button that opens the same Notion-like editor as the context and the tickets,
  with *Enregistrer* and *Annuler*; Ctrl+S saves, Escape leaves when nothing changed, and
  leaving the tab or the page with unsaved changes asks first. The brief is written where
  the runner reads it, so the next ticket of the project is told the new version. Nothing is
  overwritten silently: if the brief changed in Notion since the editor was opened, the
  console says so and offers to reload it; if the page holds what Markdown cannot keep
  (toggles, tables, mentions, embedded databases, bold and links…), it lists them and asks
  before saving.

- **Delete a project from the console**, from the list (the “…” menu of a card or a row) and
  from its page. A dialog names the project, counts its tickets, says what happens and asks
  for its name. The page goes to the Notion trash (restorable for 30 days, the toast links
  to it), the project disappears from the console at once and the runner takes none of its
  tickets any more, so no tokens are spent on it. Its ready and in-progress tickets are
  blocked with a comment (or trashed too, if you tick it); the repository, the local folder
  and the branches are never touched, its throwaway worktrees are cleaned, its ideas are
  deleted and its spending stays in the statistics. Refused while a session runs on one of
  its tickets. No bulk deletion: react-resource-view has no row selection to build it on.

- **Ponos from claude.ai, from Claude Code, from a phone: an MCP server.** The console
  answers MCP at `/mcp`: list the projects and the tasks (those waiting for you among them),
  open one with its discussion and its question, see what the runner is doing and what it
  spent, project by project — and, with the `write` scope, create a task (draft or ready, by
  the same road as *New ticket*), answer a blocked one and sort the ideas. Nothing starts a
  run, runs a command, changes a setting or deletes anything. claude.ai connects through
  OAuth (registration, consent with the console's password, PKCE), Claude Code with a token
  from `ponos mcp token`; a read-only client sees no tool that writes; every write is
  journalled with its client, and `ponos mcp list` / `revoke` show and take back the keys.
  See README, *Driving it from Claude: the MCP server*.

- **The sidebar's head, redone.** The mark and the name now sit on one axis in a head as tall as
  the bar over the page, with the same line under it so the two continue each other; the name
  takes a brand weight, and the mark is a link back to the dashboard, lit on hover and focus.

- **Every idea, on a project's page.** A project has an *Ideas* tab: all its ideas — thrown away
  and turned into tickets included — with a count per status, filters by status and by author,
  and on each one *Keep*, *Throw away*, *Back to new*, *Turn into a ticket* and *Edit*. *New idea*
  writes one by hand (title, description, project already picked), and it is never proposed
  again by Ponos. Every idea says who wrote it — Ponos with its mascot, or you by your GitHub name
  and picture — and who last reworded it. The deck's *Kept / Thrown* tab becomes *All ideas*, the
  same list. Keeping an idea and turning it into a ticket are now two things; swiping right in
  the deck still does both, and so does the MCP server's `set_idea_state`, which gains `ticket`
  beside `keep`. Ideas kept before are shown as turned into tickets, as they were.

- **A call to action with Ponos on it.** The dashboard's ideas button is now *Ponos, find me
  ideas*, in the primary colour, with the Greek mascot on its left: its flame flickers and it
  blinks at rest, it thinks (flame beacon, sparkles) when the button is hovered or focused, and
  keeps still under `prefers-reduced-motion`. While the ideas are being found, the same mascot
  searches in the dialog.
- **The console's version names its commit, and offers the update as soon as it is out.** The
  version at the top right reads `0.1.0+1a2b3c4` — the release number and the commit running,
  read from git, so it moves with every commit; hovered, it gives the full hash, the date and
  the subject. The console asks the remote itself when it starts and every 15 minutes (not with
  `runner.auto_update = false`), and the day there is something newer an *Update* button
  appears beside the version, with how many commits behind and, hovered, their subjects. Once
  the update has restarted the console, the page reloads itself onto the new version.
- **Ideas, one card at a time.** *Find me ideas* on the dashboard, and *Find me ideas for this
  project* on a project's page, open a pile of cards — title, short description, a *Ticket* or
  *New project* badge. Swipe right to keep (the draft or the project is written to the board and
  a toast links to it), left to throw away: with a finger, the mouse, the ✕ and ♥ buttons or the
  ← and → keys; a short gesture brings the card back, *Undo* takes the last one back. Ponos waits
  while a batch is written, *Ten more* closes the pile, and a *Kept / Thrown* tab keeps the
  history, from which a thrown idea can still be kept. Full screen on a phone.
- **Ideas, ten at a time — the half underneath.** Ponos can propose ideas for the whole
  workspace (new projects, or improvements across them) or for one project, in one short
  session on a light model (`runner.ideas_model`, `haiku` by default) given the project's
  brief, its README, its latest tickets — and every idea already proposed, so that none comes
  back: a title too close to a known one is dropped before it is stored. A kept idea becomes
  a draft ticket written as What / Where / Done when / Out of scope with no model, or, for a
  new project, the project itself and a first draft ticket to frame it; a thrown-away one is
  only marked so. What each batch cost is recorded in the local database. The console's API
  has the five gestures — find, list, keep, throw away, take the last choice back — and the
  screen to swipe through them comes next.

- **`[budget]`: a daily and a per-ticket spending limit.** `budget.daily_usd` stops any new
  session once the day's sessions have cost that much (the ready tickets wait, Telegram and
  Slack are told once, the console shows a banner, midnight lifts it); `budget.per_ticket_usd`
  stops a session cleanly at the limit and puts its ticket in *blocked* with the reason. Both
  empty by default. See README, *Spending limits*.

- **Ponos in a container, on your machine or on Dokploy.** A `Dockerfile` (Python 3.13,
  git, `gh`, Node and Claude Code, run as a user that is not root) and a
  `docker-compose.yml` with four named volumes — `/data`, `/workspace`, `~/.claude`,
  `~/.config/gh` — the port exposed to the proxy rather than published, and
  `PONOS_WEB_EMAIL`, `PONOS_WEB_PASSWORD`, `GH_TOKEN`, `ANTHROPIC_API_KEY` and
  `OPENROUTER_API_KEY` from the environment. In a container nothing updates itself: the
  header says a new version is a new image. The CI builds the image and runs the
  functional suite in it; a release publishes it to `ghcr.io`. See README, *Docker* and
  *Deploying on Dokploy*.

- **`ponos run --every [seconds]`: the timer, where there is no systemd.** One run each
  interval (`runner.interval_seconds` when none is given), each in a process of its own
  that takes the run lock, and the next one started at once when the configuration
  changes. It is what the container runs beside the console.

- **`claude.provider`: who answers the sessions.** `cli` (Claude Code signed in as you —
  the only one with Claude in Chrome and the wait for credits), `api_key` (an Anthropic
  key, `claude.api_key` or `ANTHROPIC_API_KEY`) or `openrouter`. A file without it works
  as it always did; `ponos doctor` says which one is in use and whether the CLI is
  signed in, and the Settings page has a section for it.

- **The first connection, in steps.** Access, Claude provider (three cards, the key
  tried before it is written, the `claude auth login` command shown and checked),
  Notion (`ponos init` from the page), GitHub, the channels, and a summary of what the
  console runs on — one line each, ok, missing or error, each leading to the step that
  changes it. The Settings page keeps the summary at its top.

### Changed

- **The dashboard's figures and *Ponos, find me ideas* share one line.** The button is no
  longer alone on a line of its own above the strip: it sits at the strip's right end, a quiet
  outlined button with a small mascot. The three figures read the same way — the number, what
  it counts, then a quieter note, in one face and one size, a rule between them. Where the
  strip is narrow the button shows the mascot alone, its words in a tooltip, and on a phone
  the figures stack one a line.

- **Settings in six pages you can find your way in.** Twenty-two sections at one rank become
  six pages, each at its own address: *General* (state of the runner, languages, test mode,
  updates, console access, logs), *Ticket source* (where the board lives, Notion's token,
  workspace page and tickets database — every column, property, database and type name folded
  under *Advanced mapping*), *Execution*, *Models and costs* (every model choice in one place,
  the automatic choice drawn as a small level × type table), *Code and repositories* and
  *Communication*. One column of cards, a bold label, one line of help and the rest behind a
  « ? », switches for yes/no, a unit beside every number, a *Browse* button for paths, a search
  that opens the right page and unfolds what hid the field, and the `config.toml` keys hidden
  until *Show keys* is on. A token the environment gives says so. `config.toml` does not change;
  `runner.notify` is now drawn as *Notify on this computer's screen* (`notify.desktop`), which
  already fell back on it, and saving that switch removes the old line. An old link to a
  section opens the page it is on.

- **A project's page is as wide as the dashboard, and its tickets are the dashboard's list.**
  The page takes the whole width and the same margins; the *Tickets* tab draws the same
  react-resource-view list as the dashboard, kept to the project, as a board (one column per
  status) or as a table (id, title, status, priority, type, cost, last modified) with a search
  and filters on status, priority and type. The layout picked is shared with the dashboard, and
  *New ticket* opens the dashboard's form with the project already chosen. The *Brief* tab
  keeps its content, at the same width. The table has no column sorting yet: react-resource-view
  has no sort for a local source, to be asked of the library.
- **The Settings action bar, redone.** On every section, *Cancel* (secondary) and *Save*
  (primary, blue, with a spinner while it saves and a clearly greyed state when nothing
  changed) sit on the right; on the left a quiet status says *No changes*, *Unsaved changes*
  (with an accent dot), *Saved ✓* for a few seconds, or the error in red. The bar sticks to the
  bottom of the screen only while something is waiting, and the browser asks before you leave
  the page with unsaved settings. Empty fields no longer say "nothing": the instructions files
  show *Ponos's default instructions*, the others *not set*.

- **The console and the site are blue, the robot's blue.** The lime accent is gone: buttons,
  the active sidebar item, focus rings and the sign-in page take the mascot's blue (a deeper
  shade of it in the light theme, so white text stays above 4.5:1). *In progress* and the
  *Created* curve move to a cyan so an action is never mistaken for a status, and the green
  of *ready* is a true green. Cards on the board no longer carry a coloured edge on the left;
  the column and the badge say where a ticket stands.

### Fixed

- **A worktree directory left full of root-owned files no longer blocks its ticket.** The
  containers of a project (`vendor/`, `var/`, `.vite/`…) write files the runner's user cannot
  delete, so `git worktree remove` left the directory behind and the ticket came back with
  "could not create the worktree". A directory with no `.git` is now emptied — through a
  `docker run --rm … find -delete` (no shell) when it holds somebody else's files, or moved
  to `leftovers/` in the state directory when there is no Docker — both when a worktree is
  removed and when one is created. `ponos clean` empties these residues without `--force`
  and leaves every real worktree alone; `ponos doctor` counts them. A directory with a
  `.git` is never touched by it.
- **A ticket moved back to ready is played again, even by the pass that already ran it.**
  A pass refills itself and can last for hours, and it held out every ticket it had ever
  started: a ticket played, blocked and moved back to ready waited until the pass ended,
  with nothing to say why, while every new ticket went straight through. It is now held
  out only while a session of the pass is still on it, then replayed on its branch and
  pull request. Every ready card in the console says what it is waiting for, and a local
  claim whose ticket is no longer in progress is dropped at the top of the next pass.

- The model the runner chooses for a ticket with none is now written in its
  Model column, not only announced in the comment, so boards, filters and
  statistics show it. A model somebody wrote is never overwritten, and a board
  without the column goes without. A failed write is a line in the log.

- **The cost of a blocked or failed session is now written in Cost.** Only finished tickets
  recorded theirs, so those sessions were missing from the board, the history and the
  statistics.

### Security

- **Outside its machine, nobody claims a console without its installation code.** An
  unclaimed console draws a code when it starts and prints it beside its address; the
  first connection asks for it from any other address, or through a proxy, and refuses
  outright when none was drawn. Behind HTTPS (`X-Forwarded-Proto: https`) every cookie the
  console sets is `Secure`.

- **No secret in `config.toml` any more.** The Notion token, the console's token and
  password, the Telegram and Slack bot tokens and the Anthropic and OpenRouter keys are
  read from the environment or from `secrets.env` beside the configuration (`NAME=value`,
  created `600`; `PONOS_SECRETS` moves it), never from `config.toml` — which is copied into
  images, onto volumes and into tickets. The variables: `PONOS_NOTION_TOKEN`,
  `PONOS_WEB_TOKEN`, `PONOS_WEB_PASSWORD`, `PONOS_TELEGRAM_TOKEN`, `PONOS_SLACK_TOKEN`,
  `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`. The console, `ponos init` and the installer
  write a secret there; a secret an older version left in `config.toml` (or its `.bak`) is
  moved out by the next launch, which says so on stderr — or says which variable to set
  when it cannot. `ponos doctor` checks both files. The Docker documentation passes every
  secret as a Dokploy variable.

- Console, a project's page: two tabs, **Tickets** (the default — the project's tickets, and a form to add one that is attached to the project) and **Brief**; the tab is in the address (`&tab=brief`), so a reload or a pasted link comes back to it. "On this machine" now shows the clone's real path, with a button to copy it — or says the project is not cloned yet.

- **A project's page has its own statistics.** The same folding band as the
  dashboard's — same periods, same four cards, same two curves — limited to that
  project's tickets and to what their sessions spent, with the average cost of a
  closed ticket under *Spent*. The third panel is the tickets created, by column
  (*by project* means nothing for one). `/api/statistics` takes an optional
  `project`; the dashboard's figures are unchanged.

### Changed

- **The site has a domain of its own: [the-ponos.app](https://the-ponos.app/).**
  It is still the same page on GitHub Pages, now at the root of its own address;
  `cardona.digital/ponos/` and the older `cardona.digital/ticket-runner/` send
  every link, sub-pages included, to the same page there.

- **The board's first column is always the drafts, and it is the only one for
  them: *Brouillon* in French, on the left, before *Ready*.** A ticket with no
  status, one whose status is `draft`, and one under a status nobody configured
  all sit there, so no ticket is hidden and no "No status" column is drawn at
  the end. Moving a card to the drafts writes that option, or clears the status
  on a board that names none. The list view says the same, in the same order.

- **A ticket's page is three tabs again, and its session reads in broad lines.** *Brief*
  (the facts and the page), *Discussion* and *Live*: a ticket in progress opens on *Live*,
  one waiting on you on *Discussion*, any other on *Brief*, and the tab you pick is kept in
  the address. *Live* shows what the agent says, one line each; the commands, tool calls
  and errors that followed are folded under it, with how many steps, how long, and a red
  mark when one failed — *Unfold everything* opens them all, and a line you opened stays
  open while the session goes on. A finished session reads the same way.

- **The console says which model a ticket really runs on.** Where it used to read
  “Claude Code's own · default”, a ticket's page now reads `claude/opus · default`: the
  model the last session announced about itself (the journal keeps it with each run),
  else the one the ticket or the runner names, else Claude Code's own setting — and
  “Claude Code's default, unknown before the first session” when nothing can be said yet.
  Models are written `provider/model` everywhere (`claude/haiku`, `deepseek/r1`; an
  OpenRouter `vendor/model` is kept as it is) — on the card, in the table, in the list of a
  ticket's runs — with the full identifier as a tooltip on the page.

- **Claude Fable is off unless you turn it on.** It costs far more than Opus — one
  session of it cost more than a day of Opus ones — and it arrived unasked, through the
  heaviest level of the automatic choice or an escalation. With the new
  `runner.use_fable` (`false` by default, also in the console's settings, *Models and
  usage*), nothing the runner starts runs on Fable: those levels run on `opus`, an
  escalation stops there, a session begun on Fable carries on on Opus, and a `Model` of
  `fable` on a ticket or its agent runs on Opus with a line in the ticket's report that
  says why. The console's chat and every other session follow the same rule. **An
  existing `config.toml` without the key loses Fable**: add `use_fable = true` to keep
  it. `ponos doctor` says which it is.

### Added

- **A ticket with no Model no longer runs on the heaviest model by default.** The
  runner chooses one before the session starts, by rules that cost nothing: the type
  sets the level it starts from, the size and the wording move it — a title that asks
  to *remove*, *rename* or *reword* something drops to `haiku`, a bug or a feature runs on
  `sonnet`, an *audit*, a *migration*, a *refactor* or a hard bug on `opus`, and a long
  request full of them on `fable` — and an Urgent or High ticket never gets the
  lightest. The model and its one-line reason go into a comment on the ticket
  (*🧠 Model chosen automatically — haiku*). A ticket whose chosen model failed runs
  one level higher when it comes back, once, and says so. A Model written on the ticket
  or on its agent is always taken as written. `runner.auto_model` turns it off, and the
  four levels' models and each type's starting level are set in `config.toml` or in
  the console's settings (*Models and usage*); the local journal now remembers each
  run's model. Works the same on a Notion board and a Markdown one.
- **Every run, and every step of it, in the local database — and the console reads
  them from there.** Each session on a ticket is a run in `ponos.db`, each step a row
  (what the agent said, the tool and what it was pointed at, the failures, the time,
  the cost when known), written as it happens and closed on what the ticket came to.
  The ticket's **live** tab reads it a page at a time — *Earlier steps* goes back
  further — follows the run in progress, and offers every earlier run of the ticket,
  with how it ended and what it cost. The Notion page keeps only the agent's sentences
  and the result. `ponos logs <ticket> --runs` lists a ticket's runs, and `ponos logs
  <ticket>` finds its newest log through them. Notion, Markdown or both: the journal
  is the same.
- **A local database, `~/.local/state/ponos/ponos.db`, with numbered migrations.**
  The foundation for what the runner will keep about its own runs: SQLite (in
  Python's standard library, so still nothing to install), in WAL mode so the
  timer and the console can write it at once. Its schema version is applied
  forward on opening, one migration per transaction, safely when two processes
  start together; a file from a newer Ponos is refused untouched. `ponos doctor`
  checks it opens and says its schema version. Tickets stay on the board.
- **The runner's notes to itself now live in that database.** The history, the
  claims, the replay counts, the conversations, the credit waits, the Markdown
  mirror's stamps and journal, and the index of project pictures were a dozen
  JSON files; they are tables now, each brought in by its own migration. An
  installation that has the files keeps everything — same history and
  statistics, same conversations, same claims: each file is read in once on the
  first start and renamed `<name>.imported`, never deleted. Session logs stay
  files.
- **The console opens in the language you set, and the runner says everything in
  it.** A new key, `runner.app_language` (`en` or `fr`), is the language the
  console opens in and the one its sign-in and set-up pages are written in;
  empty, it follows `runner.language`, so `language = "fr"` alone puts the
  reports *and* the console in French. The FR / EN select still switches the
  console, and a choice made there stays with the browser. Both empty: nothing
  changes. The Settings page offers the key, and `ticket-runner doctor` says
  which language each is in — and warns about a name it does not speak, which
  it reads as English.
- **What the runner still said in English follows `runner.language` too**: the
  body of the pull requests it opens, the note on a branch a ticket already had,
  the line a ticket born of a schedule opens with, the « more than 300 steps »
  line of the folded block, the out-of-credit and reserve notifications, the
  button of a desktop notification, and an answer relayed from Telegram, Slack or
  the console (« Répondu depuis Telegram par Salva. Oui — vas-y… »). An answer
  relayed in English before the change still wakes its ticket. A session told a
  language is now told to ask its questions in it as well, even on a ticket
  written in another, with `RESULT:`, `ok` and `blocked` left as they are.

- **Drafts have a column of their own.** A board that already keeps an option
  for tickets still being written — Master Tickets says `draft` — can name it
  under `[notion.status]` as `draft = "draft"`: the console draws those tickets
  in a *Draft* column (*Brouillon* in French), first on the board, and
  *New ticket* with *Ready to run* off writes that status rather than none. The
  runner never picks a draft up. Optional, with no default: left out, nothing
  changes, and no status is ever created in Notion. `ticket-runner doctor`
  checks the option exists and is none of the runner's own, and the Settings
  page offers the key.
- **The runner cleans up after itself.** Once a day, a pass applies the
  retention on its own — no more `ticket-runner clean` to remember: session
  logs older than `runner.log_retention_days` (they were only dropped by a pass
  that had a ticket to run), and, with the new `runner.clean_done_worktrees`
  (on by default), the worktrees and scratch directories of tickets the board
  says have been **done** for that long, plus the scratch directories of tickets
  no longer on the board. A ticket in progress, blocked, failed or in review
  keeps its directory however old; a done ticket's worktree with uncommitted
  changes is kept; no branch is ever deleted. The settings page of the console
  shows the space taken by worktrees, logs and scratch, with a **Clean up**
  button that applies the same retention now (refused while a run is in
  progress), and `ticket-runner doctor` says both in a new *Disk* section.
- **Priority, type and model from the *New ticket* form.** Three optional
  selects, shown only for the columns the board has — Markdown boards have all
  three: the priority and the model the runner acts on, then whatever else the
  board offers, and the four types as the board spells them. An empty type is
  still deduced by the runner before the ticket runs. Under *Ready to run*, the
  form now says that ticked, a session starts at the next pass, and within how
  long; **Ctrl+Enter** (⌘+Enter) creates the ticket from any field, the brief
  included.
- **A ticket's discussion is on its page.** The ticket page has a third tab,
  *discussion*, beside *the brief* and *live*, with the number of messages on
  it: the runner's reports and questions, your answers, oldest first. You answer
  in the same message bar as the console — Enter sends, the microphone dictates.
  A ticket waiting on you — in *Blocked*, or with a question a run asked that
  nobody has answered — opens on that tab, and its card on the board says
  *waiting for you*. The bubble in the corner now opens the console on every
  page, a ticket's included, instead of quietly becoming that ticket's
  discussion.
- **Keyboard shortcuts in the console.** **Ctrl+K** (⌘K on a Mac) opens a
  command palette from any page: the pages, the projects, the tickets on the
  board, and three actions — a new ticket, the console, a resynchronisation —
  found by typing and opened with Enter; Escape closes it. **Ctrl+J** (⌘J) opens
  and closes the console, with the cursor already in its message bar, and hands
  the focus back to where it was when it closes. Both work from inside a field;
  a magnifying glass in the bar opens the palette for the mouse, and its tooltip
  and the bubble's say the keys.
- **Ponos thinks, the steps fold, and a turn can be stopped.** In the console's
  conversation with the workspace, a turn in flight shows Ponos thinking and one line
  about what the session is on — *reading api.py…*, *running the tests…*, *fixing an
  error…* — with the time spent, still under `prefers-reduced-motion`. The Bash lines and
  the Tracebacks no longer fill the conversation: they are folded under *Show the steps*,
  closed by default, whose line keeps the count, the time, the cost and a red dot for the
  steps that failed. While it answers, the arrow of the bar becomes *Stop* (or Escape from
  an empty field): the session and every command it started are ended, the conversation
  says *stopped by you* with what had been done, and the next message carries on in the
  same session.
- **Force validated, one type of ticket at a time.** Four boxes in *Settings ›
  Automatic validation* — Code, Writing, External action, Publication — or
  `force_validated_<type> = true` under `[runner]`, all off by default. Ticked,
  a ticket of that type no longer waits in *In review*: once its session has
  succeeded, a Code ticket's pull request is opened, its CI waited for and
  merged with `merge_method`, and a Publication is published straight away —
  then *Done*, with *Validated automatically (Force validated: …)* in its
  report. A merge GitHub refuses leaves the ticket in review, with the reason in
  its report and on its card. A failed, blocked or out-of-credit ticket is never
  validated, and a ticket already in review is left alone. Writing and External
  action already end in *Done*: their boxes change nothing today.

- **The console updates Ponos in one click.** The day a newer version is
  waiting, the version at the top right turns into a button: it names the
  installed version and the new one, links the release notes, and asks before
  anything happens. The update then runs with every step shown — downloading,
  installing, restarting — and the page reconnects on its own to the new
  version. A ticket in flight is never cut: the update waits for it (*Update
  after the ticket*, and can be called off meanwhile), and no ticket starts in
  between. Opened from another machine, the dialog gives `ticket-runner update`
  to copy instead.

- **The console's message bar takes photos, videos, documents and your voice.**
  *Talking to your machine* is now one rounded bar with the files above the
  words, a **+** to attach, a microphone, and a round arrow to send. A
  screenshot is pasted, a file dropped anywhere on the drawer or picked with the
  **+** — images, videos (mp4, webm, mov) and documents (pdf, txt, md, csv,
  json, docx, xlsx), up to `web.attachment_max_mb` (25 MB) each — and the
  workspace reads them from where they are kept, under the runner's state: an
  image or a PDF as it is, a video through frames `ffmpeg` takes along it (and,
  without `ffmpeg`, it says it could not see the clip). The microphone records
  (Alt+Shift+M), has the recording transcribed by OpenRouter in the runner's
  language, and puts the text in the bar to be read over before it goes —
  `web.send_after_transcription` sends it straight away. Without an OpenRouter
  key it is greyed out and says so. Your files show as thumbnails above your
  message and open in full with a click; *new conversation*, now a pen at the
  top of the drawer, deletes them, and `web.attachment_days` (7) removes what a
  conversation nobody closed left behind. `>` still runs a command, now with
  the verbs offered as you type.

- **Every project has a picture in the console.** The cover and the icon of its
  Notion page are the project's thumbnail in the list and the banner of its page
  — or its initial on a colour of its own, when it has neither. *Change the
  image* uploads a file, takes a pasted address or an emoji, and the picture
  becomes the page's cover or icon in Notion; one changed in Notion shows in the
  console at the next reading. Pictures stay on screen for as long as the
  console is open — a copy is kept on disk, since Notion's own links expire
  within the hour — and a change Notion refuses is kept and sent again rather
  than lost. On a Markdown board, the picture is a file beside the project's.

- **The console and Notion, kept in step — and saying when they are not.** The
  console reads what changed since its last read, reaching two minutes back
  (Notion's `last_edited_time` is to the minute: four moves in one minute all
  read `09:32:00`), and the whole board every five minutes and on demand; what
  the full read finds the others missed is counted and shown. A move made from
  the console is queued on disk, checked against the page first, retried with
  a growing wait, confirmed by reading the page back, and the card says
  *waiting*, *not sent* or *changed in Notion meanwhile* until it is settled.
  The bar says when the board last agreed with Notion, and its button now
  resynchronises. Every change seen, confirmed or refused is written in
  `sync.jsonl`.

- **A statistics page in the console.** *Statistics* in the menu opens on the
  last month — or seven days, three months, two dates of your own — with the
  tickets open on the last evening, closed and created over the period, and
  what the sessions spent; under them, a point per day for what came in, what
  went out, the open stock and the running spend, and the period's new tickets
  by status and by project. A closing is dated by the runner's history when the
  runner made it, and by the page's last edit in Notion otherwise; the page
  says how many of each.

- **A validated pull request that conflicts is resolved, not left to you.**
  “Pull Request has merge conflicts” used to block the ticket. Now the runner
  asks GitHub first, replays the branch onto its base in a worktree of its own,
  and hands the conflict to a session told to keep both sides — the ticket's
  work and what was merged meanwhile — to regenerate lockfiles rather than merge
  them, and to run the project's checks. The result is pushed with
  `--force-with-lease`, the pull request's CI is waited for, and the merge is
  asked again; the pull request and the ticket both say which files conflicted
  and how each was resolved, and the session's cost is added to the ticket's.
  A conflict that is a decision, checks that stay red, commits somebody else
  pushed, or a base still moving after two replays block the ticket with the
  question, and the resolution reached so far is pushed on a branch of its own.
  `runner.resolve_conflicts`, `resolve_conflicts_except`, `resolve_model` and
  `checks_timeout_minutes` configure it. See the README, “Ten tickets on one
  repository”.
- **A running ticket is followed on the ticket, not on a page of sessions.**
  The console's *Live* page listed sessions by the id of their log, and nothing
  said which ticket `24f9704c` was. A ticket's page now has a *live* tab — the
  one a ticket in progress opens on — with its session's journal as it is
  written: what the agent says drawn as prose, each tool call folded to one
  line with the worktree's path shortened to `./`, the scroll following the end
  until you scroll up. A finished ticket shows its last session there,
  read-only. On the board, a card in progress pulses, counts its steps and says
  what it is on; the runner's figures — sessions, timer, tickets handled and
  their cost — are a strip over the columns. The *Live* page and its menu entry
  are gone, and its old address leads to the board.
- **A ticket has a type, and the runner works it out when you did not.** A new
  `Type` column — *Code*, *Writing*, *External action*, *Publication* — says
  which road a ticket takes. Left empty, a short session on a light model
  classifies the ticket before it runs, writes the type into the column and the
  reason into a comment; a type you chose is never overwritten. When the guess
  is unsure, or hesitates with *External action* or *Publication*, nothing runs:
  the ticket is blocked with the question. An external action works without a
  repository, stops at its first doubt and logs what it did; a publication is
  prepared into *In review* and published only once you move it to *Validated*.
  `ticket-runner init` adds the column; a board without it runs as before. See
  [The type of a ticket](guide/board.md#the-type-of-a-ticket).

- **The console wears the robot too, and it shows what the runner is doing.**
  The mascot of the landing page is now the console's mark and favicon, and a
  face at the right of the bar that changes with the runner as it happens:
  asleep on an empty queue, thinking while a ticket is claimed, busy while a
  session types, jumping when a ticket comes back, upset when one is blocked or
  the connection drops. Every card of the board wears one in the mood of its
  column — only the ones in progress move, so a board of a hundred stays calm —
  and so do the session panels, the empty lists, the loading and error pages
  and the toasts. A seventh state, `waiting`, says a person has the next move.
  One file for both: the console bundles the landing page's own component.

- **ticket-runner has a face.** A small robot, on the landing page and in its
  favicon, whose mood follows a ticket: thinking when one is claimed, busy while
  Claude Code types, jumping when the pull request is open, sad when it is
  blocked, asleep when the queue is empty — and a bar to make it react. One SVG
  in layers, coloured by CSS variables, light and dark, still under
  `prefers-reduced-motion`; a new state is one entry in a table. See
  [Mascot](CONTRIBUTING.md#mascot).

- **The console sets itself up on the first connection, and nobody has to find a
  token again.** A token protects an installation that is already set up; a
  fresh one has nothing to protect yet, and being sent to look for a secret on
  disk before you may type your own was the wrong way round. So a console
  **nobody has claimed** — no `web.token` chosen, no email and password set —
  now serves a form rather than a door, and `http://127.0.0.1:8787` is the whole
  of the address. One press does the installation in the order somebody would
  say it: the email and password that open the console from then on, and which
  sign the browser in there and then rather than asking for what was typed a
  second ago; the Notion token and the link of the page you shared, under which
  the five databases are built by the very code `ticket-runner init` runs; the
  rules that reach every session before the project's brief and before the
  ticket; and a Telegram bot token, whose chat id is read back from the bot so
  there is nothing to look up. Everything but the first pair may be left for the
  Settings tab, and a step that fails is said in the report rather than undone —
  pages created in somebody's Notion are not a thing to roll back. That first
  pair is also what closes the page for good: the next request is asked to sign
  in. An unclaimed console is necessarily on loopback — `serve` refuses any
  other host without a token or a sign-in — so the first browser to arrive is
  somebody sitting at that machine; on a machine you share, set `web.token` or
  the sign-in before starting the console, and `serve` says which of the two
  states it is in. An installation that already works and has never had a
  password is unclaimed too: the same form, with the Notion half already done,
  at `/setup`.

- **A project is a page you open and change, in the layout that suits the
  question.** The console's Projects screen only ever read: a list of what this
  installation knows of, and a link out to Notion for anything you wanted to
  change. But a project is where every ticket of that project starts from — its
  repository, and the brief that gives an answer your voice rather than
  nobody's — so it is now a resource like the board. Click a project and you get
  its page: what it declares, how many tickets point at it, and the brief
  itself, drawn rather than shown. *Edit* opens the four fields the page holds —
  the name, the repository, the path on this machine, and the brief — and what
  is written goes to the column your page already carries, `Repository`,
  `github` or `repo`, rather than to a second one beside it. The list comes in
  **two layouts**, and the one you are on is in the address: *cards*, to
  recognise a project by its name and its shape, and *table*, to compare them —
  which of these eleven has no repository is a question a grid of cards will not
  answer. A project only `[projects]` names has no page to write to: it says so
  and points at the settings, where that line lives. The old `/?page=projects`
  still lands on the list, so a link you kept goes on working.

- **The runner stops before the subscription is spent, and leaves you a share of
  it.** A runner left to itself would chew through every window it is given, so
  the terminal you open yourself at five o'clock finds nothing left.
  `runner.credit_reserve_percent` is the share it refuses to touch — 5 by
  default, so nothing new is started past 95 % — read off the same two figures
  Claude Code's own `/usage` shows, the session window and the week, whichever
  is the more constraining. What is already running is never killed: it
  finishes, because stopping a session halfway spends what it has already cost
  and gets nothing for it. What costs no credit carries on throughout — a pull
  request you validated this morning is still merged this afternoon — and that
  is the whole difference between this line and a spent window, which stops the
  pass outright. The reading is taken again at every free place rather than once
  a pass, since the sessions in flight are what fills the window. `0` spends the
  lot, as before this existed; `50` is the most it accepts; and a reading nobody
  can take — no Claude Code store, a payload whose shape changed — is one
  warning and the old behaviour, never a runner that stopped working because it
  could not find a JSON key. The setting is a field of the console's Settings
  tab, under *The run*.

- **A ticket the credit ran out under is ticked, not moved to a column of its
  own.** *Blocked* is the column that means **you** are needed — the agent asked
  a question and is waiting for an answer — and letting "come back at six" into
  it made the one column anybody has to open stop saying anything. But an eighth
  column was the wrong answer to that: nothing *happened* to the ticket, and
  moving it says something did. So the tickets database gains a checkbox,
  **Waiting for credit**: the ticket stays exactly as ready — or as validated —
  as it was, ticked while the window is spent and unticked by the write that
  claims it. The pass that has credit again takes the ticked ones *before*
  anything else, because they are the ones already half done. It picks their
  session back up rather than beginning the ticket over — the conversation is
  sent one message saying the window rolled over and its own half-done work is
  still on disk, not the whole frame a second time, and a session Claude Code no
  longer has falls back to a fresh one. What was queued behind a spent session
  is ticked the same way rather than sitting in *Ready* looking like a runner
  gone quiet. Being a property and not a status option is also what makes it
  reach a board built before it: `ticket-runner init` adds it to an existing
  database, where an option on a real `status` can only be typed in by hand.
  Without it nothing breaks — the credit is waited out silently, as before.

- **Ten tickets on one repository stop making nine conflicts.** The base branch
  does not wait for a session: the first merge lands, and every session still
  running is opening a pull request against a `main` of an hour ago. The branch
  is now replayed onto its base between the commits and the push, so what opens
  is a pull request on top of what the repository holds *now* — and a rebase
  that hits a conflict changes nothing: the branch goes back as the session left
  it, the pull request opens all the same, and the conflict is written on the
  ticket instead of being discovered on GitHub. The same gesture answers a
  *validated* merge GitHub refuses for being behind: the branch is replayed,
  pushed with a lease on the very commit that was replayed, and the merge is
  asked once more before the ticket is called stuck. A refusal a rebase cannot
  answer — a check still red, a review still missing, a branch policy — is left
  exactly as it came. `runner.rebase = false` gives back the old behaviour.

- **A machine that answers to two GitHubs.** `gh` only ever has one account
  active, so a pull request on the other one used to be refused for reasons that
  read like a bug: a repository GitHub says does not exist, a merge nobody is
  allowed to make. A new `[github]` table says which owner is worked under which
  account — `"northwind" = "dev-northwind"` — and everything that leaves the
  machine about that repository, the clone, the push, the pull request, the
  merge, the question “has this been merged yet?”, goes out under it. Log each
  account in once with `gh auth login` and they stay signed in side by side; no
  token is written into the configuration, it is asked of `gh` when it is
  needed. An owner nobody names is worked under whichever account `gh` is signed
  in as, so one GitHub means nothing to configure — and a line naming an account
  `gh` does not know is not a ticket's problem: the command runs as the active
  account, and `ticket-runner doctor` says the line is dead. The table is a
  section of the console's Settings tab, *Your GitHub accounts*.

- **The runner can live without Notion: the board as Markdown files.** One line —
  `storage.mode = "markdown"` — and projects, the standing context, the schedules
  and the tickets are read and written as files, properties in a YAML
  frontmatter and the content as Markdown under it, in a directory you can put
  under git. Nothing reaches the network: no token to create, no page to share,
  no integration to grant capabilities to, and `ticket-runner doctor` stops
  asking Notion who you are. Everything after that is unchanged — the queue, the
  claim, the worktree, the session, the report, the discussion on a ticket — for
  the reason this was worth doing at all: the runner now talks to a board
  through one interface (`store.py`), and which board answered is decided in one
  place. `notion` stays the default and behaves exactly as it always has.

- **The console can see every project, rewrite the standing context, and write a
  schedule.** Three screens, and they are what makes a Markdown-only
  installation self-sufficient. *Projects* lists every project this installation
  knows of — the board's own and the ones only `[projects]` names — with what
  each declares and where it landed on this disk. *Context* shows the text that
  reaches every ticket before the ticket itself, as the agent gets it, and saves
  it: it replaces rather than appends, because a context is a value, not a
  history. *Schedules* is no longer read-only — a row opens into a form for the
  six columns a schedule is written in, never the three a pass writes back, and
  a new schedule is created unticked whatever the form said.

- **Notion and Markdown, kept in step.** `storage.mode = "both"` reconciles the
  two before every pass and writes to both in between, so a ticket claimed at
  14:02 is not still reading *Ready* in the files while a session works on it. A
  page changed on both sides since the last reconciliation is a conflict:
  `storage.conflict = "newest"` keeps the later edit and writes the other into
  `~/.local/state/ticket-runner/sync.jsonl` with both timestamps and the name of
  the side that won. Nothing is ever deleted — a page that disappeared on one
  side is journalled and left alone on the other — and a page that never existed
  on the other side is created there, which is what makes the switch work from a
  board that is already full. `ticket-runner sync` does it on demand,
  `ticket-runner sync --journal` says what past ones did.

- **A project created from its GitHub link alone is cloned, not refused.** Until
  now, a `Repository` property that matched none of the clones under
  `workspace_root` put the project back with "no repository could be found" —
  and the only way out was to go and `git clone` it yourself. Now the first
  ticket that needs it makes the clone: `gh repo clone` where `gh` is there, so
  a private repository comes down under the same authentication the pull
  requests go out under, plain `git clone` otherwise, into `workspace_root`
  under the repository's own name. The ticket then runs in it exactly as in one
  you had all along, and its comment says where the folder came from. Nothing
  else changed: every way of matching a clone you already have is still tried
  first, a remote two clones answer to is still a question rather than a third
  copy, and only the run about to work on a ticket downloads anything —
  `ticket-runner projects`, `ticket-runner next` and a dry run read the board
  and fetch nothing.

- **The console opens with an email and a password, not with a token.** Set
  `web.email` and `web.password` — in the configuration, in the *This console*
  section of the Settings tab, or in `TICKET_RUNNER_WEB_EMAIL` and
  `TICKET_RUNNER_WEB_PASSWORD` for a server where a secret has no business being
  written down, the environment winning over the file — and
  `http://127.0.0.1:8787` becomes a bookmark that works: the page asks for the
  two instead of for a token you had to find again on every browser. The cookie
  it leaves is derived from them rather than drawn, so a console that restarts
  does not sign you out, and changing the password signs out every browser at
  once. Setting the two also unlocks a non-loopback bind, exactly as a token
  does, and deserves the same suspicion — behind that port sits
  `bypassPermissions`, and a wrong answer costs a second on purpose. The token
  does not go away: it stays what a script carries, what `serve --print-token`
  prints, and what the dev server's proxy borrows. It just stops being what
  *you* carry.

- **The console speaks French, and asks nobody which.** It reads the browser first —
  `Accept-Language` is a setting somebody actually made — and where that says nothing
  useful the time zone answers for it: a machine on Europe/Paris opens in French. The
  select at the right of the bar, under the flag, is how you disagree with the guess, and
  the choice is kept in `localStorage` like the theme. It holds everywhere: the menu, the
  pills in the bar, a ticket's page, the discussion under it, and the settings tab down to
  the sentence under each of its seventy fields. What stays in its own language is what
  belongs to somebody else — a ticket's title and the columns of your board are Notion's,
  the output of `> status` is the CLI's, and a report a run wrote follows `runner.language`
  as it always did. English is unchanged: it is the language the console is written in, and
  a console nobody switches is the console it was.

- **An OpenRouter key, and every other model comes within reach.** `openrouter.key`
  in the configuration — or the *Every other model* section of the console's
  Settings tab, where it is a secret like any other — and every session the
  runner starts carries it as `OPENROUTER_API_KEY`. Nothing about the runner
  changes: the key is simply *there*, so a ticket can have a GPT write the copy,
  a model transcribe an audio file or another make the video, and pay for it,
  without the runner having to know what any of those are. The second switch,
  `openrouter.route_sessions = true`, runs the sessions themselves on it: Claude
  Code then talks to OpenRouter rather than to Anthropic, and every model named
  — a ticket's Model column, an agent's, `runner.model` — becomes an OpenRouter
  slug, `openai/gpt-5` or `anthropic/claude-sonnet-4.5`. Two things travel with
  that one, and the README says so where it is offered: the CLI is authenticated
  by a token instead of as you, so Claude in Chrome does not load, and the bill
  is OpenRouter's rather than the subscription's, so there is no window left for
  `runner.wait_for_credits` to wait for.

- **The runner waits for the credits instead of failing on them.** A Claude
  subscription is metered in windows, and a spent one used to cost a whole
  board: every ticket the runner touched came back as a failure with a log to
  read, and by the time the credits returned there was nobody left to put any of
  them back. Now a session that dies on the quota puts the ticket back where it
  was taken from — *ready* for work, *validated* for a publication, branch and
  worktree untouched — and nothing at all is started until the window rolls
  over. The wait lasts as long as Claude Code said it would, or a quarter of an
  hour when it did not say; `ticket-runner status` and the console's header both
  show how much of it is left. `runner.wait_for_credits = false` brings back the
  old behaviour, which is what an `ANTHROPIC_API_KEY` runner wants.

- `runner.language`, and the runner answers in it. `"fr"` — or `"FR"`, or
  `"fr-FR"`, or `"français"` — and every report under a ticket, every question a
  blocked one asks and every line that reaches Telegram or Slack comes back in
  French. The setting also travels into every prompt, so the summary at the top
  of a report, the document a ticket with no repository produces and the answers
  given in the comments follow it too; commit messages and code keep the
  language the repository already uses. Empty stays English *and* keeps meaning
  "nobody decided": each session goes on answering in the language of the ticket
  it was given, exactly as before.

- **A schedule's context is written from the console, and every Markdown field
  is an editor.** The page body of a schedule — the brief copied into every
  ticket it makes — was the one part of a row the console could not touch: the
  form wrote its columns, and the text meant opening Notion. It is the last
  field of that form now, read from a new `GET /api/schedules/<id>`. And the
  four places the console writes Markdown — that context, the standing
  context, a project's brief, a new ticket — are no longer a text area but
  [Milkdown](https://milkdown.dev)'s Crepe: `/` for a block, a handle to drag
  one, a bar over a selection, `#` and `-` turned into what they mean as they
  are typed. Markdown is its model rather than an export of it, so what reaches
  Notion or a Markdown board is the text that was typed. It is fetched the first
  time such a field opens, not with the console.

### Changed

- **A ticket opens in a window over the board.** A click on a card — or on a
  ticket's title in the table — no longer leaves the board: the ticket is drawn
  in a window in the middle of the screen, the whole screen on a phone, with
  its short id and title at the top and two buttons beside them, one to its
  full page and one to close. The cross or Escape puts you back on the board
  where you were. The page itself keeps its address, so a shared link, the
  palette and a notification still open it, and a middle click on a card still
  opens it in a tab. The table's *read* button goes: its title is the way in.

- **A ticket run again is no longer briefed on its earlier runs.** Each run
  leaves its live block on the page, and a ticket sent back to *Ready* — a
  retry, an unblocking — used to hand all of them to its next session: tokens
  paid for steps already taken, and old sentences an agent could read as
  instructions. The brief is now read without them, wherever a page is read as
  one — a ticket's session, its reply to a comment, a conflict to resolve, an
  agent, a project, a schedule — and Notion is not even asked what they hold.
  The console's view of a ticket leaves them out too, and opens a request
  lighter for each of them. The report a run ends on — the pull request, the
  answer written into the page — stays part of the brief. On a Markdown board
  the story of a run is now written between `<!-- ponos:live -->` and
  `<!-- /ponos:live -->` and left out the same way; one written before this
  version has no fence and is still read.

- **A ticket's live block holds only what the agent says.** The page no longer
  gets a bullet per command, file read or edit between the agent's sentences,
  nor a line per failed tool call, nor a rule between paragraphs: only the
  prose, one paragraph after the other. The toggle's title still counts every
  step and the time spent, the `Progress` column still shows the current one,
  and the detail stays in `ponos logs -f` and the console. The three-hundred
  ceiling now counts paragraphs, so a long session no longer loses its last
  words to its tool calls.
- **A ticket's page says everything at the top, and has no tabs any more.** The
  grid always shows the type (as the board spells it: Code, Writing, External
  action, Publication), the model and the cost, beside the project, priority and
  creation date — a ticket without a model of its own shows the one
  `runner.model` gives it, marked *default*, and a cost not known yet reads "—"
  instead of hiding the cell; the duration, the pull request and the session
  follow when there are some. Under it the brief is always on screen, and *live*
  and *discussion* fold beneath it: the session is open while a run is going,
  with its green dot and its step count in the heading, and the discussion is
  counted and opens by itself when the ticket waits on you.
- **Renamed to Ponos — everywhere, not just on the cover.** The product had
  taken the name; now the rest follows: the repository is
  `SalvadorCardona/ponos`, the command is `ponos`, the Python package is
  `ponos`, the variables are `PONOS_*`, the systemd units are `ponos.timer`,
  `ponos.service` and `ponos-web.service`, the session links are `ponos://`,
  and everything on disk lives under `~/.config/ponos`, `~/.local/state/ponos`
  and `~/.local/share/ponos`. The site moves to
  [cardona.digital/ponos](https://cardona.digital/ponos/); the old address
  redirects. **Nothing is lost on the way**, and an installation moves over in
  one step:

  1. From a terminal of your own — not from a ticket, whose session runs under
     the service this stops — run `sh scripts/migrate-to-ponos.sh` from a
     checkout of this version (or simply `install.sh` again). It waits for the
     pass in progress, stops `ticket-runner.timer` and `ticket-runner-web`,
     removes their units, and installs Ponos.
  2. On its first launch, Ponos moves `~/.config/ticket-runner` and
     `~/.local/state/ticket-runner` under the new name — history, worktrees
     (git is told where they went), the Claude Code sessions filed under them,
     the console's sign-in — and says so in one line. Paths in `config.toml`
     that pointed into them are rewritten; nothing else in the file is.
  3. Rename your own `TICKET_RUNNER_*` variables to `PONOS_*` when it suits
     you: until then the old ones are read, with one warning saying which.

  The automatic update cannot cross this one on its own — the version
  installed checks a new one by importing the old package name, and refuses
  it — so it keeps running the previous version, safely, until step 1.

  **Kept for the transition, and removed in 0.3.0:** a hidden `ticket-runner`
  command that says it was renamed and runs `ponos`, the old variables, the
  move of the old directories, old `ticket-runner://` links and the console
  cookie and preferences of a browser signed in before the rename, and the
  tickets whose Runner column or reports still carry the old name — still
  recognised as this machine's. Old commits, pull requests and releases keep
  the name they were made under.

- **A blocked ticket asks a real question, in four lines at most.** The comment
  used to be the session's last sentence in one block, under the same footer
  every time — *an answer here or on your phone, yes, no, or a sentence* — and
  never said what “yes” would do. Now the session chooses the kind of answer it
  needs and the runner lays it out, one line per idea: what is done, with its
  link; why it stops, in your words; then the question — *yes / no*, a numbered
  choice of two to four options on one line, or a free question that says what
  to give. The footer and the pointer to the folded block are gone; the checks
  and the logs stay in that block. `2`, *la 2*, *la deuxième*, an option's own
  words, *oui* or a sentence are all understood, and the next run is told the
  question and the option you chose — whether you answered in Notion, from
  Telegram or Slack, or in the console. The same lines reach your phone, links
  in a comment are clickable in Notion, and it all follows `runner.language`.

- **Notion takes one band on the site, not four rows.** *Your board in
  Notion* is now a sentence and the `init` command beside a single window that
  chains the three films — his report on the ticket, a text written into it, the
  card dragged to *Validated* — under three steps you can click, each with its
  line of caption. The window opens as the band comes on screen; with reduced
  motion it waits on the board, with its play button. Notion's own *Made for
  Notion* badge, served from the site, says it works with Notion. The band is a
  third of the old height.

- **The site shows the real console right after its promise.** The section
  under the hero is *The whole loop, in four gestures*, and it is a film of the
  console itself rather than a board drawn for the page: a ticket written in
  *New ticket*, taken by Ponos with its card saying each step live, back in
  *In review* with what it cost, then validated. Light or dark as the page is,
  fetched only as the section comes near, still under its poster with a play
  button when motion is unwelcome; the four gestures under it light up as the
  film reaches them, and on a phone the film is shown larger and follows the
  card. `node scripts/film-console.mjs` films it again, on a demonstration
  board, without a Claude Code session.
- **A project's repository reads at a glance, and its brief has room.** On the
  Projects page, a card says its repository as `owner/repo` — a link to it on
  GitHub — rather than a clone URL cut after `https://github.c…`, and its
  folder by its last two parts (`…/workspace/opoil`), whole in the tooltip; the
  two facts sit one under the other so they line up. The table and a project's
  page say the repository the same way. The count at the top reads "14 of 17
  projects have a repository". The drawer a project opens in is 640px wide
  instead of 384px (still the whole screen on a phone), its first line wraps
  before the close button, and the example in "Where it is" is translated.
- **A ticket's page only says what the ticket has.** The grid under the
  status draws a fact when the ticket has a value for it: a board without a
  duration, due-date or agent column no longer shows "Took —", "Scheduled —",
  "Taken by —" on every ticket. How long a session took is read from its log
  when the board has no duration column, so a finished ticket says it. The
  priority is said once, in the grid, not again as a tag above it. The status
  reads as the board heads its column — its dot and its name with a capital —
  rather than as a coloured lower-case word that looked like a link. The header
  calls the ticket by its short id, `#a49e1a7b`, as the board does, with a
  button that copies the full one, and a long title takes a second line, its
  whole text on hover.
- **The console opens without downloading itself again.** Its files used to be
  sent whole and uncompressed on every load — 1.3 MB each time a tab was opened
  or reloaded. They are now named after what they hold, kept by the browser for
  a year and gzipped on the way out: the first load is about 410 kB, a second
  one fetches only the page, and an update is still seen on the next load, with
  no cache to clear.
- **An open console costs a fraction of what it did while tickets run.** The
  board reaches a tab whole once, when it connects, and then only as the tickets
  that changed, appeared or went: a step more on a ticket in flight is a card
  of a few hundred bytes on the stream, where it used to be the whole board —
  some 360 KB on a board of 475 tickets, about 170 MB an hour per open tab. A
  board that did not move sends nothing; only the cards that moved are drawn
  again; and a tab that missed a change, or reconnects after one, is given the
  whole board again rather than a board that drifted.
- **No click on a card starts a paid session without asking.** Sending a ticket
  back to Ready — which the next pass turns into a session — now asks first from
  every column, as "run again" already did in review: on a Validated ticket the
  dialog also says its validation is withdrawn. On Done, where almost every card
  lives, the gesture moved behind a "…" menu instead of a button on each card.
  On a Ready card, "hold → Blocked" is now **set aside**, whose tooltip says the
  runner no longer touches it.
- **The site says what Ponos is, and that Notion is optional.** Under the
  headline, one line: a harness around Claude Code that runs your tasks on your
  machine — code, writing, actions, posts. A new *What it does* section shows the
  four kinds of task, an example ticket each, then the tickets that come back on
  their own, the console's chat with your machine and projects that are only a
  name and a brief. The console is presented as Ponos's own board, over a folder
  of Markdown files. Notion, GitHub, Telegram · Slack and OpenRouter each get a
  card in *Integrations*, all optional, and Notion's films and its `init`
  command live there now. The installation shows the board as Markdown files
  first: the installer still asks for a Notion token, and Enter skips it. The
  page's description, its Open Graph card, `llms.txt` and the top of the README
  say the same.

- **The settings say what they do.** Every label, every sentence under a field
  and every section of *Settings* was rewritten in plain words, English and
  French, with its unit: *Tickets in parallel*, *Time limit per ticket
  (minutes)*, *Share kept for your own use (%)*. The sections follow what you
  are trying to do — *Running tickets*, *Models and usage*, *Repositories and
  pull requests*, *Automatic validation*, *Notifications*, *Answers in
  comments*… — instead of where a key sits in the file: the models are no
  longer spread over four of them, and the old desktop switch moved to
  *Notifications*. A choice shows what each value does (*One commit (squash)*,
  *Read only (plan)*), the key a field writes is printed under it, and the
  settings few people need fold away behind *Show the advanced settings*. No key
  changed: `config.toml` reads as it did. Two sentences that said something
  false are gone — `attach_sessions` files a session under its project for
  `claude --resume`, it does not make a link, and the board's storage mode said
  it took effect once “restart”, untranslated.

- **Ponos dresses Greek.** The antenna and its bulb are a small orange flame
  set on his head, the `>_` on his chest and the pink cheeks are gone, and he
  wears an ivory tunic with a terracotta sash and a gold brooch — on the site,
  its header, the console, the README, the favicon and the Open Graph card. The
  flame does what the bulb did: it wavers at rest, pulses while he thinks,
  burns high and flickers while he works, bounces when a ticket comes back,
  droops red when one is blocked, and is down to an ember when he sleeps. Under
  40 pixels it is one fatter orange shape, so it still reads in a browser tab.
- **A click on a project opens its form.** In the console's list of projects —
  a card, or a name in the table — the form comes up at once in a drawer over
  the list, instead of the project's page and then its *Edit* button. Escape,
  the cross or a click beside it close it; *Save* closes it and the list says
  the new name without a reload; on a phone it takes the whole screen. The
  project's page stays, one link away at the top of the drawer and behind the
  button under each card: it is where the pictures are changed and the brief
  is read as it reads.

- **The console's top bar no longer has a Ponos at its right end.** It says the
  stream, the version and the sync with Notion, then the two buttons — nothing
  else. The runner's mood is still on the mark, Ponos beside his name, at the
  top of the menu (and in the bar, on a phone).

- **The top of the site says what Ponos is.** The line under the headline
  names Notion, where the ticket is written, Claude Code, which does it on
  your machine, and what comes back — a pull request or a text, merged or
  published on your word. Beside it, where Ponos stood alone, a small picture
  plays the loop: a ticket in Notion goes *Ready*, Ponos works it with a few
  lines of his log, and pull request #96 opens — held at its end when motion
  is unwelcome, and under the text on a phone. *See it in 60 seconds* is the
  main button, the install command comes after the buttons and shows whole,
  and the line below says what it needs: Claude Code, and Notion or a folder
  of Markdown files. The count of sessions is gone from the public page.

- **The picture at the top of the site reads as the loop.** Three numbered
  steps — *Write the ticket*, *Ponos does it*, *You decide* — instead of three
  grey captions. The third is a decision: what came back fits on one line, a
  pull request or a post ready for X in turn, under the two buttons the
  console offers on a ticket in review, *Validate* and *Run again*, and an
  arrow goes from *Run again* back to Ponos — he picks it up with your note.
  Ponos's log is one line anyone can read, *Working on it…* then *Done*, and
  the ticket of the first step stays *Ready*. Without motion, the picture rests
  on the decision, both buttons on show.

### Fixed

- **The cost of a blocked or failed session is now written in Cost.** Only finished tickets
  recorded theirs, so those sessions were missing from the board, the history and the
  statistics.

- **A forced merge that is only late no longer sticks in review.** With
  `force_validated_code`, a pull request overtaken while its CI ran — behind
  its base or in conflict with it, as two tickets on one repository do to each
  other — or whose CI is still running when `checks_timeout_minutes` runs out
  now goes to *Validated* instead of *In review*: the next pass replays it,
  resolves its conflict if it has one, and merges it, with nobody moving it and
  no session's place held while it waits. Its report and card say the merge was
  postponed and why (⏸️ *Waiting*). A check red on this pull request only, or a
  refusal about a review or the branch's rules, still waits in review; so does
  everything on a board with no *Validated* column.
- **The e2e of a ticket's discussion no longer fails when it runs while the gestures e2e has a ticket set aside**: it looks for the mark on the card of the ticket that asked a question, instead of counting every Blocked card on the shared board.
- **A queue of validated pull requests no longer blocks itself.** Ten pull
  requests validated on one repository move its base on their own: each merge
  leaves the others behind — and conflicting, when they all touch the
  changelog or the console's built files — so the third or fourth in line was
  replayed twice and blocked as "`main` keeps moving faster than its pull
  request can be replayed onto it" (three tickets in five minutes on
  01/10/2026). A replay is no longer held against a ticket when the runner
  itself merged into that repository since the ticket's last replay: its count
  starts again. A base moved by anyone else still stops after two replays.

- **The console's browser tests pass again, in parallel, and two at a time.**
  For anyone changing the console: `npm run test:e2e` gives the chat tests a
  server of their own, so a turn they leave running no longer meets the
  shortcut tests' Escape, and both servers take free ports
  (`TICKET_RUNNER_E2E_PORT` pins them) — two worktrees no longer fight over
  8790. CI also runs them when only the console's server changed.
- **A session no longer kills itself with `pkill -f`.** The prompt went on
  `claude`'s command line, and it holds the ticket's page — the last run's
  trace included. A ticket that quoted `vite --port 5199` had its session run
  `pkill -f "vite --port 5199"`, match its own command line, and die with exit
  code 137; other sessions carrying the same words could go with it. The
  prompt now always reaches the session on its standard input, never as an
  argument, so `ps` shows nothing of a brief to the other users of the machine
  either. The instructions of a code ticket also ask to stop a server by its
  PID or its port (`fuser -k 5199/tcp`) rather than by a pattern.

- **A ticket opens at once.** Its page stayed empty two to five seconds while
  the console read the whole ticket from Notion — and read it two or three
  times per opening. The title, the column, the project and the cost are drawn
  straight from the board, and only the brief waits, read once per opening.
  The console also keeps a ticket's page while its `last_edited_time` holds:
  opening it again costs one Notion request instead of one per block, and a
  brief edited in Notion is read again at the next opening.
- **A red CI no longer blocks a ticket for what is not its fault.** Once a
  pull request's conflicts were resolved, the slightest red check sent the
  ticket to *Blocked* with nothing but “CI: red.” — a flaky end-to-end test or
  a `main` already red was enough, and every ticket merged at that moment
  stopped on it. The failed GitHub Actions jobs are now run again once before
  anything is concluded, and a check still red is compared with the newest
  commit of the base branch: red there too, it was inherited, and the pull
  request is merged all the same, its report saying which check and why. Only
  a check red here and not on the base still blocks — and the report names it.
  The same reading applies to a type whose validation is forced.
- **A pass started during an update no longer dies on a mixture of two
  versions.** The update rewrote the installation in place, and a pass the
  timer started at that moment imported some files already new and others
  still old — `ImportError: cannot import name 'SLOTS'`, and the service marked
  failed. Each version is now installed in a directory of its own
  (`app-<commit>`), checked there, and `app` is switched onto it in one step;
  the launcher reads the link once when it starts, so a pass runs whole on one
  version, and the previous one stays on disk for going back. `install.sh`
  installs the same way; an existing installation is moved to it by its next
  update.
- **Amounts, numbers and plurals are written in the console's language.** The
  same cost read "$1.36" on a card, "2724.82 $" in the strip at the top and
  "$2627" in the statistics, and a count had no thousands separator or said
  "6 ticket(s)". In French the console now writes « 2 734,75 $ », « 1 178 »
  and « 1 ticket » / « 6 tickets » ; in English "$2,734.75", "1,178" and
  "6 tickets" — no "(s)" left anywhere.

- **The console fits a phone.** The bar along the bottom held six pages in a
  row wider than the screen, scrolling sideways without saying so —
  *Statistics* cut in two, *Settings* out of sight. It now holds the board,
  the projects, the schedules and **More**, which opens the other three, and
  fits a 360px screen. At the top, the two green dots without a word and the
  missing version are one pill, *live*, that a tap opens on the stream, the
  last read of Notion and the version. The bubble no longer sits over the end
  of a page — a card's link, a token's *forget*, the top of a chart — and a
  section's *Save* is no longer hidden behind the bottom bar. The settings
  lose the blank band over their tabs, which also covered the section's name,
  and a list's icon lines up with its name rather than with its sentence.

- **A tab closed mid-request no longer fills the console's journal.** Closing
  or reloading the console while it was answering left two Python tracebacks
  in `journalctl` each time — the broken pipe, then the 500 the console tried
  to write on the same closed connection — and they hid the real errors. A
  client that has gone is now let go in silence; a route that fails still
  answers 500 with its message.
- **A picture in a Notion brief shows on the ticket's page.** A capture
  pasted into a ticket came out on the console as a bracketed English sentence
  ending in an S3 address cut off its signature — a link that answered 403.
  The page now draws the picture with its caption, and a click opens it full
  size; a file or a PDF is a link that opens, and the console says it in its
  own language. What the session reads still names the file, by its caption
  or its name, without the dead address.

- **The console in French no longer slips into English.** The pages of a long
  list say « Affichage de 1 à 30 sur 475 résultats », with a single ellipsis
  between the page numbers instead of four dots; a ticket Notion has no title
  for is « (ticket sans titre) »; and the *By status* card of the statistics
  names the columns as the board does — « Done », not « done ».
- **The schedules list no longer shows a next date in the past.** A schedule
  turned off said *paused* instead of the date the last pass left on it — weeks
  old, for a row that will not fire — and one that is on and due shows the current minute,
  since it fires on the next pass. The cadence is drawn in the console's
  language (*Toutes les heures*, *Quotidienne*…) while the board keeps
  `Hourly`; the count reads *1 active sur 2*; and on a phone the table keeps
  the name, the cadence, the switch, the next date and the edit pencil on the
  screen, the other columns being a tap away in the form.

- **Markdown in the console reads as text, not as its source.** A numbered
  list is counted — 1, 2, 3 — even when it was written « 1. 1. 1. », as every
  Notion brief is, and a list that starts at 3 still starts at 3; a table is
  drawn as a table, with its head, and scrolls sideways when it is wider than
  the screen; a bold or an italic may hold a bit of code or a link without its
  asterisks showing. In a ticket's brief and in the workspace's chat alike.
- **The way back to the settings leads to the settings.** "Settings" in the
  bar's breadcrumb, and an address such as `/?view=console/settings` typed by
  hand, opened a page that said "Something went wrong" and nothing else; they
  now open the settings. The top of the page says what it is once — no more
  "← Settings", a second title and "#config" over "Configure the runner."
- **Tickets abandoned on a board without a Runner column come back.** The
  runner signs a ticket it claims in that column, and only put back the ones
  it had signed — so on a board without it, a ticket left *in progress* by a
  reboot or a crash stayed there for good. Without the column, every ticket
  in progress that no run is holding goes back to *Ready* (one machine per
  board, then); with it, nothing changes, and another machine's tickets are
  still left alone.

- **A missing column is said, not swallowed.** `ticket-runner doctor` checks
  every column the runner works with — the optional ones too — and counts as
  a problem each one that is missing or of the wrong type, with what it
  switches off; `ticket-runner init` adds them. And a run that writes to a
  column the board does not have says so once, instead of dropping the value
  without a word.

- **An update that does not start is taken back.** A version is started by a
  Python of its own before it is kept; if it fails to import, or its launcher
  and units cannot be written, the installation returns to the commit it
  replaced instead of leaving a runner that dies before its first ticket.

- **The version no longer shows ↑ for an update already installed.** The check
  was written before the update it announced and read for the hour after; the
  header now compares it with what is actually on disk.

- **Every page of the console scrolls again.** Since the console moved to the
  admin layout, a page taller than the screen — a ticket and its session log,
  the settings, a long board — stopped at its bottom edge: no wheel, no
  touchpad, no scroll bar, no Page Down. The page scrolls as a whole now, under
  a bar and a menu that stay where they are; a dialog still holds it still
  while it is open, and lets it go when it closes. `npm run test:e2e` in
  `frontend/` checks it in a browser.

- **Blocked tickets were missing from the console on a board where `failed` and
  `blocked` are one status.** The console drew one column for both, the first,
  and put the tickets in the second — three tickets blocked in Notion, none on
  the console. A status now lands in the first column that carries it.

- **A run no longer writes its verdict over a status you changed by hand.** The
  page is read again before a status is written; a ticket moved during the
  session keeps your column, the run says so in its log and in the journal, and
  the console marks the card.

- **The Markdown mirror no longer loses the second edit of a Notion minute.**
  Its stamps carry a fingerprint of the page's properties, not only an edit
  time Notion rounds to the minute.

- **The console no longer drags on a board with years of Done.** The Done
  column draws its thirty most recent tickets and a *Show more* button under
  them; its heading still counts every one. The projects page no longer reads
  the whole tickets database to count what each project holds — the console
  counts the tickets it already has — and the schedules page draws its rows
  without waiting for the list of projects. `node scripts/measure-console.mjs`
  times it on a board of 350 tickets.

- **What an audit found, closed.** A `ticket-runner://` link could hand ssh an
  option (`?host=-oProxyCommand=…`): the host and the session id are now checked
  and ssh gets the host after `--`. The console no longer offers `run`, `update`
  or `clean`, and a command that outlives its three minutes takes its whole
  process group with it. `clean --force` takes the run lock and never acts on a
  repository that does not list the directory as its worktree. The run lock is
  never deleted nor emptied before it is held; the state files are written
  whole; the console's token, the copies of the configuration, the session logs
  and the history are created private. Notion reads that time out are retried
  and end as a Notion error, a `429` waits what it is told, and a write that may
  have landed is never sent twice. A ticket that raises fails on its own instead
  of ending the pass, and a git command past its timeout is a failed command. A
  prompt too long for one argument reaches the session on stdin. And `serve`
  starts on a fresh installation, token or not, as its first connection promised.

- **Telegram and Slack can listen to named people only.** `allowed_users` in
  `[notify.telegram]` and `[notify.slack]`; empty keeps the old behaviour, and
  `ticket-runner doctor` warns about a group or a channel where anybody can
  answer — an answer can wake a ticket.

- **An update puts the console on the code it just installed.** A run is a
  process that ends, so the version that lands between two passes is the version
  the next pass runs. The console is not: it is started once and answers for
  weeks, with the Python it was given at boot — while serving the page off the
  disk, which the update has just replaced. The two drifted apart, and the
  browser is where it showed: a console up since the evening before drew the
  project list, and opening a project answered `no such route:
  /api/projects/<id>` — the page was the morning's, the server it asked was the
  day before's, and all the page said was that the project could not be read. An
  update now restarts the console onto the code it installed, and never starts
  one somebody had stopped.

- **A project that cannot be read says what the server answered.** The page had
  one sentence for every failure, which made a route that had moved and a
  project that is gone look the same. What the server said is under it now, in
  its own words.

- **A ticket's page says how long the run took, and which machine took it.** The
  runner has always written both back to the board, and the console drew
  neither: a ticket home from a session said what it had cost and never how long
  it had taken, and a board two machines share never said which of them had the
  ticket in hand. Both are on the page now, beside the spend, and the *took*
  column is in the table layout of the board — where it is read in words rather
  than in minutes: `23 min`, `1 h 02`.

- **A board that is not Notion's stops offering links to Notion.** On a Markdown
  board a ticket's page is a file on this disk, and every card carried an
  outward link pointing at it with `file://` — an address a browser declines to
  follow from a console served over HTTP, without saying so. The link is offered
  where it leads somewhere, as a project's already was. The board no longer
  opens on "Notion holds the board" either, the live pane no longer says there
  is "no Notion in the way", and a form that saves says *Written* rather than
  *Written to Notion* — the same toast answers a project written to Notion, a
  project written to a file, and a setting written to `config.toml`.

- **A row of the board's table layout opens its ticket.** The table drew eight
  columns and offered no way into any of them: a ticket picked out there had to
  be found again on the cards. Every row now has the same *open* the projects
  have.

- **The board comes back in the layout you left it in.** What was fixed for the
  projects was true of the board too — the *table* you switched to was gone on
  the next reload and gone again on the way back from a ticket. It is in the
  address now, and the links back to the board carry it.

- **A pane stops printing where you are twice.** The bar above every pane says
  the path; Live, Schedules, Context and Settings each said it again on the line
  under it.

- **A ticket's discussion opens at its first comment.** Three comments opened
  with the first one cut in half and a screen of nothing under the last: what
  you had written was pinned to the top of the scroller, which is what a live
  conversation wants and not what a discussion read oldest-first is.

- **A brief written by hand reads as prose.** A paragraph wrapped over three
  lines — which is what a Markdown board holds, and what anybody typing into a
  ticket writes — was drawn as three paragraphs with a gap between each. Lines
  under one another are one paragraph again; a blank line is what ends one.

- **An empty board says so, in the language the console is in.** It said "No
  results yet — nothing matched your search", in English, on a page where nobody
  had searched for anything.

- **A date on the board is a date.** A ticket scheduled for a day showed
  `2026-09-19T00:00+02:00` on its card, on its page and in the table, beside an
  "il y a 7 h" written like a human. It now reads `19 sept. 2026`, and a
  scheduled hour is kept where there is one.

- **A link to a pane opened with the console's token lands on that pane.** The
  token is moved out of the address and into a cookie as soon as it arrives, so
  it does not sit in the history and in every screenshot — but everything beside
  it went with it, and `/?token=…&view=console/projects/list` opened on the
  board. What was carried is now carried back, the token excepted: a link to the
  projects, to a ticket, to one section of the settings is a link you can send
  to yourself with the token on it.

- **The projects come back in the layout you left them in.** The two layouts of
  the Projects screen — cards and table — moved on screen and nowhere else: a
  reload, or the way back from a project, put you on the cards whichever one you
  had picked. The layout is in the address now, and the links back to the list
  carry it.

- **The brief of a project stops asking for a message.** The empty box under
  *The brief* offered “Votre message…”, which is what a chat box says and not
  what the field is: a page of standing instructions every ticket of that
  project is told before it is told the ticket. The repository and the path on
  this machine are cut to the width of a card rather than shown whole, and are
  now readable in full by resting on them.

- **A project on a Markdown board no longer offers a link to Notion.** Its page
  is a file on this disk, and the page's outward link pointed at it with
  `file://` — an address a browser declines to follow from a console served over
  HTTP, without saying so. The link is offered where it leads somewhere.

- **A branch is replayed on a machine that has no git identity of its own.** A
  rebase writes commits, and git refuses to write one where it cannot tell who
  is writing — a CI runner, a container, a server nobody ever configured. The
  replay failed there on that, the failure read as the branch refusing to move,
  and the ticket landed in Blocked saying the pull request would not merge:
  true, and not the reason. The runner now lends git an identity where it finds
  none, and leaves alone the machine that has one — the replay of your own
  branch is still committed under your name.

### Changed

- **The product is called Ponos.** The robot gave it his name: the site, the
  README, the console's sidebar and tab, the messages on Telegram and Slack,
  the desktop notifications and the words `ticket-runner doctor` and the
  welcome screen print all say Ponos, and the site opens on a one-minute video
  of a ticket going from *Ready* to *Done*. Nothing to change on your side:
  the command, the Python package, the repository, the configuration and state
  paths, the `TICKET_RUNNER_*` variables, the systemd units and the
  `ticket-runner://` links keep the name they were installed under.
- **The robot has a name — Ponos — and the site looks like the console.**
  Ponos, after the Greek god of toil, is the one who does the tedious part:
  the console says so when you hover him (*Ponos is taking a ticket*, *Ponos
  prend un ticket*), and the site opens on him and on one promise — *Write the
  ticket. It comes back done.* The site now tells the loop in six sections
  instead of seventeen, and everything it used to explain lives in the README,
  which opens the same way. It takes its colours, faces and radius from the
  console's own tokens, in light and in dark, with a switch; the command, the
  package and the repository keep the name ticket-runner.

- **The robot is cuter, and still reads at 24 pixels.** A big round head on a
  small round body, stubby arms and legs, big eyes with lights in them, pink
  cheeks and a mouth; softer colours, with a gloss and a soft shadow. Every
  state has its face — a pout and a tear when a ticket is blocked, a snoring
  mouth asleep, an open smile on a hop that squashes when it lands. Under 40
  pixels — a card, a toast, the bar, the favicon — it is only its face, drawn
  larger. `--robot-cheek` and `--robot-glint` join the colour variables; see
  [Mascot](CONTRIBUTING.md#mascot).
- **The console is drawn in react-resource-view's admin layout.** The menu, the
  bar and the page's heading are the package's own now, around the same pages:
  the board, a ticket, *Live*, the projects, the schedules, the context and the
  settings. On a phone the menu runs along the bottom edge. The stream's dot,
  the version, *Refresh* and the light moved from the foot of the menu to the
  end of the bar; the menu no longer folds to a rail of icons. The old
  `/?page=live` and `/?page=context` addresses still land where they did, and
  the board follows the stream again without a reload — a card moved from
  another tab or from Notion now moves on the one you are looking at.

- **An installation updates to releases, not to every commit of `main`.** The
  runner followed the branch it was installed from, so anything merged into
  `main` was running everywhere within the hour, before anybody had called it a
  version. It now follows the newest `vX.Y.Z` tag, updates nothing while there
  is none — and says so in the journal — and never takes an installation that is
  already ahead of the tag back to it. `runner.update_channel = "main"` keeps the
  old behaviour; `ticket-runner doctor` says which one is followed.

- **The bar says where you are, and the discussion opens from a bubble.** The
  top of every page carried a row of pills — the timer and its interval, a run
  in flight, how many tickets had been handled and for how many dollars, a
  version waiting — and the language the console reads in. All of it was true
  and none of it was worth the room: a state you cannot act on, repeated over
  every page, is noise with a border around it. The bar is now the path and
  nothing else. What a run is doing is what *Live* is for; the version, and the
  day a newer one is waiting, sit at the foot of the menu beside the stream's
  own dot; and the language moved to *Settings → This console*, which is where
  somebody looking for a setting looks — it is still this browser's alone and
  never reaches `config.toml`. The conversation moved with it: instead of a
  second column taking half the screen whether or not there was anything in it,
  an entry in the menu to reach it on a phone and a switch in the bar to fold
  it away, there is **a bubble in the bottom corner** that opens a drawer over
  the page — the ticket's discussion when a ticket is open, the workspace's own
  everywhere else. The page keeps its full width until you ask for it.

- **Schedules is a list and a calendar, and a row is turned off from the list
  itself.** The page was drawn by hand — its own cards, its own form, its own
  way of writing "in 6 days" — on a console whose board, projects and settings
  are all drawn by the view package. It is now a resource like them, in the two
  layouts that page actually wants. *Table* compares them, and `Active` is the
  one cell you can type in: **unticking a row in the list stops it**, with no
  form to open and nothing deleted, which is the gesture this whole feature was
  built around. *Calendar* answers the only question a schedule really has —
  when the next one lands — by laying the occurrences out over a day, a week or
  a month, in your language and starting the week where your language does;
  clicking one says what it will make. *New schedule* and the pencil on a row
  write the six columns a schedule is written in, and still never `Next`,
  `Last` or the ticket the last occurrence made: those are what a pass writes
  back. `/?page=schedules` keeps working and lands on the list.

- **The menu is a name and a count.** Each of the seven entries carried a
  sentence under its name — how many tickets were ready, how many turns the
  conversation had, whether the timer was on — so a menu of seven addresses was
  fourteen lines to read, saying in the smaller type what each page says at the
  top of itself. An entry is now its name, and a number beside it where
  something is waiting there: the tickets on the board, the sessions writing
  right now. The timer is on the *Live* page, which is the page about what the
  runner is doing.

- **The settings are a page per section, and a link you can send.** The Settings
  tab was one column of collapsibles that drew all seventy fields at once, open
  or folded, and redrew every one of them at every keystroke. `config.toml` is
  now a resource with a single record, and each section of the file is a
  sub-page of it: the tab you are on is in the address, so
  `/?view=console/settings/read/config/notify` is a link to the notification
  settings that opens where you left it. Only the section you are looking at is
  drawn; what you typed in one you left is kept and given back when you come
  back to it. The tabs are built from what the server says the file holds, so a
  section the runner gains is a sub-page the day it is described. `[projects]`
  and `[github]` — the two mappings you add rows to rather than fields you fill
  — are tables of their own under that page, with the "add" dialog and the
  confirmation before a row goes, which retires the one hand-rolled table of
  inputs the console still had.

- **What a session says in the console is read, not parsed.** Both transcripts —
  the workspace's and a ticket's — showed a message exactly as it was written,
  so an answer arrived as its own source: `##` in front of the headings,
  asterisks around the emphasised words, a fence around the command it wanted
  you to run. They now draw the markdown they are handed: headings, lists
  nested as deep as they were written, the boxes a checklist ticks, quotes,
  fenced code, and a word behind a link. The surface it is said on is
  shadcn/ui's own chat bubble rather than one this console styled by hand, so a
  problem still reads red, the workspace still reads as a card, and your own
  turns still carry the accent. A ticket's page, which was already drawn this
  way, gains the same additions.

- **A report is a notification now, and it is three lines long.** The comment
  the runner writes under a ticket *is* what Notion pushes to your phone, cut
  after two or three lines — and it used to spend its first forty-four
  characters on `ticket-runner@salva-Inspiron-16-Plus-7620 — ` and the five
  after that on `done.`, so the notification stopped roughly where the
  information began. It now opens on a mark and a verdict that says what is
  expected of you — **To review**, **To read**, **Stuck**, **Failed**,
  **Waiting**, **Merged**, **Published** — followed by the figures that place
  it: `✅ To review — PR #12 · 3 commits · 18 minutes · $1.20`. Under it, one
  sentence, cut at two hundred characters whatever the session wrote, and the
  link on its own line. A blocked ticket puts the **question** on that first
  line, because that is the thing to read. Nothing is lost: which machine ran
  it was always in the board's *Runner* column, the session is a click in its
  *Session* column, and the command that resumes it — with the log path and the
  worktree kept — is folded into the block the run already writes its steps
  into, which on a failed run is renamed `⚠️ Trace` and is the only place it
  appears. On a run that went right it appears nowhere, because nobody has ever
  needed to resume a session that finished. The desktop notification and the
  Telegram or Slack message now say the same words as the comment rather than
  words of their own, and the folded block's title follows `runner.language`
  like everything else. Two things the runner used to recognise itself by the
  signature — a ticket that wakes on your answer, and the console's
  reading of a discussion — read the mark instead, and the reports already on
  your board keep being recognised by their old signature.
- **A pass fills its free places as they free, instead of running a batch and
  waiting.** `max_concurrent` used to be the size of the first handful: the
  tickets that happened to be ready at the pass's first second were prepared,
  and the pass then waited for every one of them before ending — so a ticket
  made ready at 14:10 waited for the two-hour session that started at 14:04,
  and for the timer after it, however many places were sitting empty. Measured
  on a real board: a pass with two tickets, one done in minutes and one still
  running twenty minutes later, while four tickets reached the ready column and
  not one agent was started. `max_concurrent` is now a number of **places**: a
  session that ends frees one, the board is read again on the spot, and the
  ticket that goes in is whichever is top of the queue *then* — same priority,
  date and age order as at the start. The pass ends when nothing is ready and
  nothing is in flight, and each ticket is written into `ticket-runner history`
  as it finishes rather than at the end. Nothing changed about the run lock or
  the timer: it is the pass that became continuous, not the number of runs. Two
  consequences worth knowing — `ticket-runner run --limit 3` means three
  tickets for that pass, not three at a time; and a comment *addressed* to the
  runner during a long pass is still answered by the next pass, because
  answering starts a session of its own, while an answer to a blocked ticket —
  typed in Notion, Telegram or Slack — is picked up by the pass itself at the
  next freed place.
- **A place nothing ever took is filled too, and that is what makes
  `max_concurrent = 2` mean two.** Filling a place when a session *ended* left
  the ordinary case out: tickets arrive one at a time, so the first one starts,
  the second place stays empty, and the pass then had nothing to do but wait for
  the session in flight before reading the board again. Nobody else could read
  it either — the run lock is the pass's until it ends, and the timer that fires
  every interval meets it and leaves — so one ticket in progress meant one
  ticket at a time, however many places you had allowed. A pass now looks at the
  board for as long as it holds an empty place, every `interval_seconds`: the
  same cadence the timer reads it on, so a board watched every ten seconds
  starts a second ticket within ten seconds of it being made ready, and one
  watched every half hour behaves exactly as if the runner had been idle.
  Nothing else moved — a full pool still asks the ready column for nothing and
  costs it not one extra request, `--limit` still caps the pass and not the
  width, and a spent subscription still stops the pass from starting anything at
  all.
- **A ticket you validate is carried out at once, and not when the sessions in
  flight are over.** The *Validated* column was settled at the top of a pass and
  never looked at again, so everything accepted while the pass ran waited for
  it: a pull request validated at 14:20 was merged when the two-hour session
  started at 14:04 ended — and on a board where something is nearly always in
  progress, that is a column of finished work standing still behind work that
  has nothing to do with it. A pass now reads that column for as long as it
  lasts, every `interval_seconds`, **whether or not a place is free**: a merge
  costs no place at all — two `gh` calls in the pass's own thread — so it
  happens at 14:20 even with every session running, and a publication, which is
  a session, takes the next place that frees, ahead of the ready column. What is
  in progress goes on being in progress: nothing is interrupted, no session is
  started beyond `max_concurrent`, and a validated ticket taken by the pass is
  held out of the next reading so that nothing is ever published twice.
  `--limit` counts tickets off the ready column and has never counted these.
- The web console has been redrawn. Every page opens the same way — where you
  are, said as a path; a heading you can read from across the room; and the one
  line that says what the page is for — and the accent is a lime, so the button
  worth pressing is the only thing on the screen wearing it. A ticket's card
  says its id and its age before it says anything else, and states its project
  and its cost along the bottom; a ticket's page states its metadata as a ruled
  grid instead of a row of pills. Sessions open on the three numbers you came
  for: how many are writing, how often the timer comes round, what has been
  spent.
- Forms read as forms. Every field the console draws — its own on the settings
  tab, and the ones react-data-form builds for a new ticket — sits in a filled
  box with its label against it and its explanation under it. The settings tab
  gains a list of its sections down the left, which says what the file holds,
  which parts are open, and how many of your unsaved changes are hiding in a
  part you folded away; a field you have touched says so.
- Reports read like sentences rather than like a row of fields. What used to be
  `Branch \`x\` · 3 commit(s) · <url>` followed by three lines of session
  machinery is now “3 commits on \`x\`, and the pull request is waiting to be
  read: <url>”, a line saying what the run took and cost, and the resume command
  last — where you look on the rare day something went wrong, rather than first.
  Durations are rounded to the minute, prices to the cent.
- The web console's board is now the board: the columns your Notion board has,
  under its own names, and a card dragged into one moves the ticket. The
  *table* tab shows the same tickets as rows. A new ticket is written in a form
  over the board rather than in a strip above it.
- A card opens a page of its own — the brief, the report a run appended, the
  notes in between, read from the Notion page — with the ticket's terminal
  beside it, in place of the workspace console. The *Ticket* entry of the menu
  is gone: the page is where the card takes you, and it has an address
  (`/?view=console/tickets/read/<id>`) a reload or a link comes back to. Every
  page does — `/?page=live`, `/?page=settings`.
- The board, the ticket page and the form are one declaration for
  [react-resource-view](https://github.com/SalvadorCardona/react-resource-view)
  and [react-data-form](https://github.com/hermez-agency/react-data-form);
  the two transcripts are shadcn's `message` and `message-scroller`. A switch at
  the right of the header folds the second column away, for a board that wants
  the width.
- The board opens on one heading instead of two, and a new ticket is written in
  a panel. react-resource-view 0.7.0 draws a list's header itself — the board's
  icon, its name and the line that says what it is for, with the *board* and
  *table* switch and **New ticket** on the same row — so the console has given
  up writing its own above it. The form for a new ticket slides in from the
  right of the screen, and up from the bottom on a phone, rather than landing in
  a dialog in the middle of it: a brief is written at full height with the board
  still there behind it, and the panel closes itself once the ticket is written.
- `doctor` says how the console is opened. “We set up a sign-in and the page
  still asks for a token” had no answer anywhere but in the configuration file:
  the sign-in only exists once `web.email` *and* `web.password` are both set,
  and the token never goes away in any case — it stays what a script and
  `serve --print-token` carry. A *Console* section now names the address and
  which of the two doors it opens on, and calls out half a sign-in — an email
  without a password, which is not a way in — where the only sign of it used to
  be a login page that never appeared.

### Added

- Tickets that come back on their own. A fifth database, *Schedules*, where one
  row describes a ticket and how often it is born — `Cadence` (Hourly, Daily,
  Weekly, Monthly), `At`, `Day`, and the `Active` tick that turns it on — with
  the body of its page as the brief, copied into every ticket it makes. When the
  moment comes, the runner writes the ticket into the ready column and steps
  back: same column, same queue, same session, same pull request. Monday's
  dependency review is written once instead of being retyped every Monday.
  Two rules are the whole point of it: **catching up creates one occurrence, not
  the missed ones** — a machine off for three days wakes up owing one ticket and
  not twelve — and **an occurrence still open blocks the next one**, so a
  schedule stuck on a question does not fill the board with copies of itself.
  `ticket-runner init` builds the database, on a bare page or on a board that
  predates it; `ticket-runner schedules` says what repeats and when it next
  does; `ticket-runner schedules --run "<name>"` makes its ticket on the spot;
  `ticket-runner list` now shows the whole calendar, the tickets waiting for a
  date and the ones not written yet. Optional throughout: a workspace with no
  schedules page has nothing that repeats, `doctor` is green on it, and
  `runner.schedule = false` turns everything off without a row being unticked.
- The web console shows what comes back on its own. A *Schedules* page in the
  menu — `/?page=schedules` — reads the calendar the way `ticket-runner
  schedules` reads it: what repeats, at what rhythm, when the next ticket is due
  and when the last one was made, with a way through to the ticket that
  occurrence produced. A row nobody can read says what is wrong with it rather
  than showing a date it does not have, and `runner.schedule = false` is said at
  the foot of the page — a browser was the one place that switch could not be
  seen, and a calendar of ticked rows that never fire reads as one that works.
  Nothing is written from here: a schedule is a Notion page, and its name is the
  link to it. The page asks Notion when you open it rather than living on the
  event stream, so a tab left open on the board never polls that database.
- `GET /api/tickets/<id>`: one ticket, with the page under it flattened the way
  the runner reads it before a run.
- `GET /api/schedules`: the Schedules database as the console draws it, with
  what makes each row unreadable spelled out rather than raised.
- The official `shadcn` skill, vendored under `.claude/skills/shadcn`, so a
  session working on the console composes from the same kit.

### Fixed

- A project whose `Path` points nowhere is no longer refused when the same page still
  names its repository. Rename a clone on disk and the page keeps the old path, while
  its `Repository` column stays right — the runner used to stop at the first wrong
  declaration and never read the second, blocking every ticket of that project with
  `project not found on disk`. Each way is now tried in turn, and the ticket runs on
  what the first working one finds; its comment says which declaration is out of
  date, and `ticket-runner projects` shows the project with a `!` rather than a tick
  until you correct it. A repository renamed on GitHub is found too: `gh` is asked what
  the old name is called now, and that is what the clones are matched against. What a
  fallback may find is deliberately narrow — only a clone whose `origin` remote is the
  one declared, never one whose folder is merely named like the project, and never one
  of two clones that answer to the same remote. A project none of its declarations lead
  to is still put back, and the comment now lists every way that was tried and why each
  one failed, instead of the first disappointment alone.

- A desktop notification now takes you to the ticket it names: clicking it
  opens that ticket's Notion page, where before a click did nothing and you
  had to go and find the title on the board. `notify-send` cannot do it — it
  never hands back the identifier a desktop answers a click with, and on GNOME
  it refuses `--action` outright — so a notification with a page behind it is
  posted over D-Bus and followed by a detached process, which waits for the
  click and then goes quiet. A machine missing `gdbus`, `dbus-monitor` or
  `xdg-open`, or a desktop that does not do notification actions, gets exactly
  the notification it got before.
- `ticket-runner init` can build the Tickets database on a bare page again. It
  declared the *Project* and *Agent* relations in a shape the Notion API
  rejects, so on 8 September 2026 a fresh page stopped at `POST /databases:
  400 body failed validation. Fix one:` — and said nothing after the colon,
  since only the first line of the error was shown, then claimed nothing was
  half-built when the workspace and the Projects and Agents databases already
  were. The relations are now spelled the way the API accepts; when the API
  refuses something, `init` prints every line of its answer; and the advice
  says what is true: what was built is kept, run the same command again.
- The runner no longer goes quiet after a run that failed. On 7 September 2026
  a Notion timeout failed a run, the timer was restarted, and nothing ran for
  the next two hours: the timer counted from the boot and from the service's
  last activation, had neither to count from, and sat *enabled* with no next
  run — `status` showed a green tick the whole time. The timer now also counts
  from its own start (`OnActiveSec`), so it always has a next run. `status` and
  `doctor` read that next run rather than `is-enabled`, and a timer that has
  none is a red line, not a tick; the console's badge says *stalled*. And
  `status` no longer reports a run in progress on the strength of a `run.lock`
  a dead process left behind: it asks the lock itself, which the kernel drops
  with the process. **An existing installation keeps its old unit, and the fault
  with it, until `ticket-runner enable` is run again** — which now restarts the
  timer rather than leaving an active one as it was, since a reload alone does
  not revive a starved timer.
- A ticket that has run before is picked up instead of being refused. Its branch
  is named after it, so a session that failed, or a pull request nobody merged,
  left a branch that answered `branch ticket/… already exists — ticket already
  handled?` on every pass afterwards — the ticket was stuck until somebody ran
  `ticket-runner clean --force` by hand. That branch is now checked out again,
  replayed on top of the newest base, and the session carries on from what it
  already holds: the agent is told it is continuing somebody's work, the ticket's
  comment says what was reused and what it was rebased onto, and the push that
  follows forces with a lease, since the history under it was replayed. A rebase
  that conflicts is undone rather than left half-applied — the session still runs,
  and the conflict is a line in the comment. Two things still stop the ticket, and
  both should: a branch another worktree has checked out, and a directory holding
  commits or changes that were never anywhere else.

### Added

- A date on a **validated** ticket is honoured too, so the board schedules what is
  finished and not only what is to be done: the post you wrote on Monday and accepted on
  Tuesday goes out on Thursday at 18:00, on its own, rather than on the pass that follows
  your click. The ticket waits in its column until the moment comes, and a pull request
  waits the same way — one column, one rule. `ticket-runner list` shows what *Validated*
  is holding back beside the ready tickets waiting for their date, and a pass counts them
  both.

- A ticket nobody got round to titling is named by the runner when it becomes
  ready: a very short session reads what the page says and writes a title back
  into Notion, so the board shows it too — and the branch reads
  `ticket/retirer-le-shader-…` instead of one more `untitled-ticket`. A ticket
  that already has a title keeps it and costs nothing extra, and one with
  nothing on the page still comes back with the question rather than a name
  invented for it.
- A terminal for one ticket, in the console: click a card and the **Ticket** tab

- The console is a React application. Its page is rebuilt on TypeScript, Vite,
  Tailwind and [shadcn/ui](https://ui.shadcn.com), and it has a light theme now —
  a switch in the header, dark still what it opens on. Nothing about how it is
  installed or served changed: what ships is the built bundle, committed beside
  the Python that serves it, so a machine still needs `python3` and `git` and no
  Node at all. Its source lives in `frontend/`.
- A menu down the left of the console, in place of the row of tabs — and it says
  more than the tabs could: how many tickets are ready and how many are in
  review, which ticket the Ticket pane is holding, how many sessions are writing
  right now. `Ctrl-B` folds it to a rail of icons; on a phone it is a drawer.
- The repository declares the shadcn MCP server in `.mcp.json`, so an agent
  working here can search the registry and add a component without leaving the
  session.
- A terminal for one ticket, in the console: click a card and the **Ticket** pane

  shows everything said on it — the runner's reports, your answers, the ones you
  gave from Telegram — with a field to say the next thing and, while it runs, its
  session's steps scrolling underneath. What you type is a comment on the ticket,
  written into the thread the runner last spoke in: answering its question runs
  the ticket again, and naming it asks it for words instead.
- Addresses in the console are links. An answer, the output of a command, a step
  of a session or a comment on a ticket that carries a URL is one click away,
  rather than something to read out loud into another tab.
- A ticket moved to *Ready* becomes a Claude Code session: a disposable git
  worktree, a branch, commits, and a pull request — or, for a project with no
  repository, a document written back into the Notion page itself.
- A projects database, a context page and an agents database, so a ticket knows
  which repository it belongs to, who the work is for, and who handles it.
- A discussion on a ticket: a comment under one of the runner's reports is
  answered in the thread by something that has read the ticket and the code.
- Telegram and Slack: a ticket the agent will not guess at asks its question
  where you already are, and one word answers it.
- `ticket-runner serve` — the web console: the board live, the CLI in a browser,
  and a chat with the whole workspace.
- Progress written as the session runs, at a ten-second cadence: a bullet per
  command run and per file touched, and what the agent says as a paragraph of
  its own — whole, in its own markdown, and never cut to the length of a bullet.
- Self-update: a run asks once an hour whether the installed code is still the
  newest, and updates itself between two runs.
- `ticket-runner history` shows what each ticket cost and how long it took.
- A dated ticket waits for its date.
- An architecture diagram, generated by [archify](https://github.com/tt-a1i/archify)
  from `diagrams/ticket-runner.architecture.json`: a still in the README and an
  interactive `diagrams/architecture.html` whose nodes link to the code they are
  drawn from.
- A *Validated* column: the answer to the question *In review* asks. Move a
  ticket there and the runner does the last thing it needs — it merges its pull
  request (`runner.merge_method`, `squash` by default), or, when there is none,
  runs a session that publishes what the ticket already holds: the post, the
  mail, the announcement. Then *Done*, which now means out in the world rather
  than merely finished. A run that dies mid-publication comes back as a question
  rather than redoing the work, publications of one pass run side by side, and
  `--dry-run` says what it would merge or publish without touching anything.
  Optional: a board without the column behaves exactly as before, and
  `ticket-runner init` adds it.
- A **Settings** tab in the web console: `config.toml` drawn as a page, every
  key of it, written back into that very file one line at a time — the comments
  around it survive, and the console picks the change up without a restart. A
  blank field says nothing and shows the default it falls back on; tokens are
  never sent to the browser, only *set, ending in …f3a2*; and a save is all of
  it or none of it, on a copy that has to load before it takes the file's place.
- A release and versioning system: this changelog, `scripts/release.py`, the
  `release` workflow, and the `/release` command Claude uses to cut one.
- `ticket-runner`, typed alone, presents itself: the product, the version it is
  running, an update waiting if there is one, and the commands — rather than an
  argparse usage block. The web console prints the same version beside its name
  in the header, so a browser tab left open says which runner it is talking to.

### Changed

- **The web console starts on its own.** Its unit was installed and left
  stopped, so the board only existed for as long as you remembered to type
  `ticket-runner serve` in a terminal you then had to leave open. It is now
  armed with the timer — by `install.sh` on a new machine, by `ticket-runner
  enable` on one that already has the runner — so `http://127.0.0.1:8787` is up
  after a boot with nothing to type, and the installer prints the address with
  the token in it rather than leaving it in a state file. What it opens is
  loopback and nothing else, which is what makes it a reasonable default;
  widening `web.host` is still the decision it always was. `TR_NO_WEB=1 sh
  install.sh` installs the unit and leaves it stopped, `ticket-runner disable`
  stops both — from a terminal, the console's own command line refusing the one
  command that would cut it off mid-answer — and `ticket-runner serve` on a
  machine where the console is already listening says where it is instead of
  failing on the port.
- The console's scroll bars are the console's own: thin, rounded, the colour of
  its panels, and only really visible under the pointer. The browser's — pale,
  wide, and drawn for a white page — turned up in every part of the console
  that scrolls, which is nearly all of it: the board, the transcript, a
  session's steps, the settings. The dropdowns and the caret follow the same
  dark now.

### Fixed

- `ticket-runner clean --force` removes the branch of every worktree it
  removes. A branch is named after its ticket, so a failed session left one
  behind that made every later attempt answer `branch ticket/… already exists`:
  the ticket was stuck for good, and `clean` — which only ever removed the
  directory — did not help. It does now, and it stops where something would be
  lost: a branch with commits of its own, one whose pull request is still open,
  or a worktree with uncommitted changes is kept, named in the output with the
  reason and with the command that drops it once you have looked.
