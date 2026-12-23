/* The French of the settings, as `web/settings.py` describes the file.

   Apart from `french.ts`, as `health-french.ts` is, and fetched by the pages
   that draw a setting — the settings themselves, their search, and a
   project's own settings — when they are drawn in French: the first load of a
   French page is held to a budget (tests/test_release.py), and these are the
   label, the help, the units and the choices of every key of `config.toml`,
   which no other page says. The titles of the six pages stay in `french.ts`:
   the package draws them in its tabs, before any of these pages has loaded.
   A sentence the console also says somewhere else stays there too.

   Held to `web/settings.py` by the test suite, with `french.ts`: a setting
   whose sentence is rewritten in Python and in neither file would quietly go
   back to English. Same rule as there: the English sentence is the key. */

export const SETTINGS_FRENCH: Record<string, string> = {
  // The Memory page (components/console/memory-list.tsx).
  "What Ponos remembers for this project. Its sessions are told the accepted ones, and the global ones below.":
    "Ce que Ponos retient pour ce projet. Ses sessions reçoivent les souvenirs acceptés, et les globaux plus bas.",
  "{{count}} memories shared by all the projects": "{{count}} souvenirs partagés par tous les projets",
  "{{project}}'s sessions are told these too. They are changed in":
    "Les sessions de {{project}} les reçoivent aussi. Ils se modifient dans",
  "Context › Memory": "Contexte › Mémoire",
  Person: "Personne",
  "Preference or instruction": "Préférence ou consigne",
  Reference: "Référence",
  "From a ticket": "D'un ticket",
  "From a conversation": "D'une conversation",
  "Typed by hand": "Saisi à la main",
  "Imported from the assistant's files": "Importé des fichiers de l'assistant",
  "The memory was not saved": "Le souvenir n'a pas été enregistré",
  "The fact": "Le fait",
  "One short fact: a preference, a decision, a constraint, a reference.":
    "Un fait court : une préférence, une décision, une contrainte, une référence.",
  Scope: "Portée",
  "All the projects": "Tous les projets",
  "That did not work": "Cela n'a pas marché",
  "Memory deleted": "Souvenir supprimé",
  Refused: "Refusé",
  Accept: "Accepter",
  Refuse: "Refuser",
  "What Ponos remembers from one session to the next. Sessions are told the accepted memories of their project and the global ones.":
    "Ce que Ponos retient d'une session à l'autre. Les sessions reçoivent les souvenirs acceptés de leur projet et les souvenirs globaux.",
  "Memories imported from the assistant's files": "Souvenirs importés des fichiers de l'assistant",
  "Import {{count}} file(s) of the assistant": "Importer {{count}} fichier(s) de l'assistant",
  "Add a memory": "Ajouter un souvenir",
  "Search the memory": "Chercher dans la mémoire",
  "Filter by scope": "Filtrer par portée",
  "Filter by type": "Filtrer par type",
  "Filter by state": "Filtrer par état",
  "Every scope": "Toutes les portées",
  "Every type": "Tous les types",
  "Every state": "Tous les états",
  Accepted: "Accepté",
  Waiting: "En attente",
  "Waiting for your word": "En attente de ton accord",
  "No session reads these until you accept them.": "Aucune session ne les lit tant que tu ne les as pas acceptés.",
  "Nothing is remembered yet.": "Rien n'est retenu pour l'instant.",
  "Accept the proposals without waiting": "Accepter les propositions sans attendre",
  "A session's proposal then reaches the next prompts at once; you read it afterwards.":
    "La proposition d'une session atteint alors tout de suite les prompts suivants ; tu la relis après coup.",
  // The Library page (components/console/library-page.tsx).
  "The file was not saved": "Le fichier n'a pas été enregistré",
  Tags: "Étiquettes",
  "What it is, and when a session needs it": "Ce que c'est, et quand une session en a besoin",
  "Tags, separated by commas": "Étiquettes, séparées par des virgules",
  "Scope: none ticked means every project": "Portée : aucun projet coché veut dire tous les projets",
  "A file of the library": "Un fichier de la bibliothèque",
  "“{{name}}” is in the library": "« {{name}} » est dans la bibliothèque",
  "“{{name}}” could not be kept": "« {{name}} » n'a pas pu être gardé",
  Preview: "Aperçu",
  Download: "Télécharger",
  "File deleted": "Fichier supprimé",
  "Reference files kept for the sessions: a charter, a contract, a brief. A session is told the path of those for its project and reads them from there.":
    "Fichiers de référence gardés pour les sessions : une charte, un contrat, un cahier des charges. Une session reçoit le chemin de ceux de son projet et les lit à cet endroit.",
  "Sending…": "Envoi…",
  "Add files": "Ajouter des fichiers",
  "Search the library": "Chercher dans la bibliothèque",
  "Filter by project": "Filtrer par projet",
  "Filter by tag": "Filtrer par étiquette",
  "Every project": "Tous les projets",
  "Every tag": "Toutes les étiquettes",
  Thumbnails: "Vignettes",
  "Drop files here": "Dépose des fichiers ici",
  "No file matches.": "Aucun fichier ne correspond.",
  "The library is empty.": "La bibliothèque est vide.",
  "{{count}} file(s), {{size}} in all; up to {{limit}} MB a file (web.library_max_mb).":
    "{{count}} fichier(s), {{size}} en tout ; {{limit}} Mo au plus par fichier (web.library_max_mb).",
  // The Vault page (components/console/vault-page.tsx).
  "API key / token": "Clé d'API / jeton",
  "Login + password": "Login + mot de passe",
  "Secret note": "Note secrète",
  "entry created": "entrée créée",
  "value replaced": "valeur remplacée",
  "projects changed": "projets modifiés",
  "description changed": "description modifiée",
  "entry revoked": "entrée révoquée",
  "given to a session": "donnée à une session",
  "sealed under a new key": "rescellée sous une nouvelle clé",
  "The console's password": "Le mot de passe de la console",
  "The vault is locked": "Le coffre est verrouillé",
  "Type the console's password once to open it — the token, on a console opened with it alone.":
    "Tapez une fois le mot de passe de la console pour l'ouvrir — le jeton, sur une console ouverte avec son seul jeton.",
  Unlock: "Déverrouiller",
  Lock: "Verrouiller",
  "Type the console's password.": "Tapez le mot de passe de la console.",
  "Wrong password.": "Mot de passe incorrect.",
  "The vault locked itself": "Le coffre s'est reverrouillé",
  "Nothing typed is lost: unlock it, and the change goes on.":
    "Rien de ce qui a été saisi n'est perdu : déverrouillez-le, et la modification reprend.",
  "Unlocked · locks again after {{minutes}} min without action": "Déverrouillé · se reverrouille après {{minutes}} min sans action",
  "Locked after {{minutes}} min without action: the password is asked at the next change":
    "Reverrouillé après {{minutes}} min sans action : le mot de passe sera demandé à la prochaine modification",
  "The vault could not be locked": "Le coffre n'a pas pu être verrouillé",
  "No project on the board yet.": "Aucun projet sur le tableau pour l'instant.",
  User: "Utilisateur",
  Password: "Mot de passe",
  Value: "Valeur",
  "{{name}} is kept: its sessions see {{variables}}": "{{name}} est gardée : ses sessions voient {{variables}}",
  "New entry": "Nouvelle entrée",
  "Give the entry a name, in letters or digits: UMAMI, say.": "Donne un nom à l'entrée, en lettres ou en chiffres : UMAMI, par exemple.",
  "{{variable}} is Ponos's own and never given to a project: choose another name.":
    "{{variable}} est réservé à Ponos et n'est jamais donné à un projet : choisis un autre nom.",
  "This name is already given by the entry {{name}}: choose another one.":
    "Ce nom est déjà donné par l'entrée {{name}} : choisis-en un autre.",
  "Type the user name.": "Indique le nom d'utilisateur.",
  "The password needs at least {{count}} characters: shorter, Ponos could not mask it in what a session writes.":
    "Le mot de passe doit faire au moins {{count}} caractères : plus court, Ponos ne pourrait pas le masquer dans ce qu'écrit une session.",
  "The value needs at least {{count}} characters: shorter, Ponos could not mask it in what a session writes.":
    "La valeur doit faire au moins {{count}} caractères : plus courte, Ponos ne pourrait pas la masquer dans ce qu'écrit une session.",
  "{{expires}} is not a date: write it YYYY-MM-DD.": "{{expires}} n'est pas une date : écris-la AAAA-MM-JJ.",
  "{{url}} is not the address of a site: it starts with https://.":
    "{{url}} n'est pas l'adresse d'un site : elle commence par https://.",
  "An entry is one of {{kinds}}.": "Une entrée est de l'un de ces types : {{kinds}}.",
  Kind: "Type",
  "Variable name": "Nom de la variable",
  "Projects allowed": "Projets autorisés",
  "Its sessions, whatever the project — including projects added later.":
    "Ses sessions, quel que soit le projet — y compris les projets ajoutés plus tard.",
  "Choose at least one project, or tick Every project.": "Choisis au moins un projet, ou coche Tous les projets.",
  "Expires on (optional)": "Expire le (facultatif)",
  ticket: "ticket",
  "Keep in the vault": "Garder dans le coffre",
  "The value could not be replaced": "La valeur n'a pas pu être remplacée",
  "{{name}}: value replaced": "{{name}} : valeur remplacée",
  "The projects could not be changed": "Les projets n'ont pas pu être modifiés",
  "The entry could not be revoked": "L'entrée n'a pas pu être révoquée",
  "{{name}} is revoked": "{{name}} est révoquée",
  "The end of the value": "La fin de la valeur",
  "no project: given to no session": "aucun projet : donnée à aucune session",
  "created {{created}}, changed {{updated}}": "créée {{created}}, modifiée {{updated}}",
  "last given {{when}}": "dernière utilisation {{when}}",
  "never given yet": "jamais utilisée",
  "expires {{when}}": "expire le {{when}}",
  "Replace the value of {{name}}": "Remplacer la valeur de {{name}}",
  "The old value is gone for good: it is not shown, and cannot be read back.":
    "L'ancienne valeur disparaît pour de bon : elle n'est pas affichée et ne peut pas être relue.",
  Replace: "Remplacer",
  "Projects allowed for {{name}}": "Projets autorisés pour {{name}}",
  "Only the sessions of these projects are given it.": "Seules les sessions de ces projets la reçoivent.",
  "History of {{name}}": "Historique de {{name}}",
  "Revoke {{name}}?": "Révoquer {{name}} ?",
  "Deleted for good: no session is given it any more, and it cannot be brought back. What happened to it stays in the journal.":
    "Supprimée pour de bon : plus aucune session ne la reçoit, et elle ne peut pas être récupérée. Ce qui lui est arrivé reste dans le journal.",
  "Revoke {{name}}": "Révoquer {{name}}",
  "Where the key is": "Où est la clé",
  "Each entry is sealed on its own with AES-256-GCM, under a key kept apart from vault.db. A copy of vault.db alone opens nothing; somebody with the Unix account that runs Ponos can open everything.":
    "Chaque entrée est scellée à part en AES-256-GCM, sous une clé gardée hors de vault.db. Une copie de vault.db seule n'ouvre rien ; quelqu'un qui a la main sur le compte Unix qui fait tourner Ponos peut tout ouvrir.",
  "No key yet: one is drawn with the first entry — in the system keyring when secret-tool is there.":
    "Pas encore de clé : elle est tirée avec la première entrée — dans le trousseau du système quand secret-tool est là.",
  "Neither secret-tool nor PONOS_VAULT_KEY: the key is a file. A backup that holds it with vault.db holds every key — keep it out of the state's backups, or give the key in PONOS_VAULT_KEY.":
    "Ni secret-tool ni PONOS_VAULT_KEY : la clé est un fichier. Une sauvegarde qui l'emporte avec vault.db emporte toutes les clés — garde-le hors des sauvegardes de l'état, ou donne la clé dans PONOS_VAULT_KEY.",
  "In the vault": "Dans le coffre",
  "A value is never shown again: replace it, or revoke it.": "Une valeur n'est plus jamais affichée : on la remplace, ou on la révoque.",
  "Nothing in the vault yet.": "Rien dans le coffre pour l'instant.",
  "Reading the vault…": "Lecture du coffre…",
  // The card of the bell pushed to a phone (components/console/push-card.tsx).
  "Notifications on this device": "Notifications sur cet appareil",
  "Screen reader (Orca)": "Lecteur d'écran (Orca)",
  "GNOME's screen reader reads aloud and follows the focus. Ponos never turns it on by itself, and gives it back as it was after a session that drives the desktop; your own choice here wins.": "Le lecteur d'écran de GNOME lit à voix haute et suit le focus. Ponos ne l'allume jamais de lui-même, et le remet comme il était après une session qui pilote le bureau ; votre choix ici l'emporte.",
  "Now: {{state}} · service {{service}} · start-up {{startup}}": "Maintenant : {{state}} · service {{service}} · démarrage {{startup}}",
  "switched on": "allumé",
  "switched off": "éteint",
  "a session is driving the desktop": "une session pilote le bureau",
  "The bell, pushed to this phone even when the console is closed: a question, a pull request to review, a red CI, a failure or a block — once per ticket. Touching it opens the ticket's decision.":
    "La cloche, poussée sur ce téléphone même console fermée : une question, une pull request à relire, une CI rouge, un échec ou un blocage — une fois par ticket. La toucher ouvre la décision du ticket.",
  "Notify this device": "Prévenir cet appareil",
  "Send a test": "Envoyer un essai",
  "Sent: it should arrive within a few seconds.": "Envoyé : elle devrait arriver d'ici quelques secondes.",
  "The push service refused it ({{status}}).": "Le service de push l'a refusée ({{status}}).",
  "Devices notified": "Appareils prévenus",
  "A browser": "Un navigateur",
  "this one": "celui-ci",
  "Stop notifying this device": "Ne plus prévenir cet appareil",
  "This installation cannot send push notifications: the `cryptography` package is missing. Update Ponos.":
    "Cette installation ne peut pas envoyer de notifications push : le paquet `cryptography` manque. Mettez Ponos à jour.",
  "Push notifications need the console over HTTPS: Tailscale gives it a certificate (`tailscale serve`), as does a reverse proxy.":
    "Les notifications push demandent la console en HTTPS : Tailscale lui donne un certificat (`tailscale serve`), un reverse proxy aussi.",
  "On an iPhone, add the console to the home screen first (Share, then Add to Home Screen), and open it from there.":
    "Sur un iPhone, ajoutez d'abord la console à l'écran d'accueil (Partager, puis Sur l'écran d'accueil), et ouvrez-la de là.",
  "This browser cannot receive push notifications.": "Ce navigateur ne peut pas recevoir de notifications push.",
  "Notifications are refused for this site: allow them in the browser's settings, then come back here.":
    "Les notifications sont refusées pour ce site : autorisez-les dans les réglages du navigateur, puis revenez ici.",
  "Advanced mapping": "Correspondance avancée",
  "Only for a workspace whose rows differ from the ones `ponos init` creates: the titles of its databases.":
    "Seulement pour un espace dont les lignes diffèrent de celles que crée `ponos init` : les titres de ses bases.",
  Languages: "Langues",
  "What the runner writes in, and what this console opens in: the language picked in a browser comes first, the default is for every browser that has not picked one.":
    "La langue dans laquelle le runner écrit, et celle dans laquelle cette console s'ouvre : la langue choisie dans un navigateur passe en premier, celle par défaut vaut pour tous ceux qui n'en ont pas choisi.",
  "Test mode": "Mode test",
  "Try a configuration out without the runner touching anything.":
    "Essayez une configuration sans que le runner ne touche à rien.",
  "Web console access": "Accès à la console web",
  "Logs and clean-up": "Journaux et ménage",
  "How long what the sessions leave behind stays on this machine.":
    "Combien de temps ce que laissent les sessions reste sur cette machine.",
  "Where the board lives": "Où vit le tableau",
  "The integration that reads and writes your board. `ponos init <page-url>` fills this in for you.":
    "L'intégration qui lit et écrit votre tableau. `ponos init <page-url>` remplit ceci pour vous.",
  "Names of the ticket types": "Noms des types de ticket",
  "The four types, as your Type column spells them.": "Les quatre types, tels que votre colonne Type les écrit.",
  Pace: "Rythme",
  Permissions: "Permissions",
  "Nobody is there to approve: what a session may do on its own.":
    "Personne n'est là pour approuver : ce qu'une session peut faire d'elle-même.",
  "Types and classification": "Types et classification",
  "A ticket's type decides how it is worked. An empty type is guessed before the ticket runs; a type you chose is never changed.":
    "Le type d'un ticket décide comment il est traité. Un type vide est deviné avant que le ticket tourne ; un type que vous avez choisi n'est jamais changé.",
  "Provider and default model": "Fournisseur et modèle par défaut",
  "Automatic model choice": "Choix automatique du modèle",
  "Each type of ticket starts at a level, its size and wording move it, and each level runs on its model. A Model on the ticket or its agent is always kept.":
    "Chaque type de ticket part d'un niveau, sa taille et sa formulation le déplacent, et chaque niveau tourne sur son modèle. Un Modèle sur le ticket ou son agent est toujours gardé.",
  Credits: "Crédits",
  "How much of your subscription the runner may spend, and what it does at the limit.":
    "Combien de votre abonnement le runner peut dépenser, et ce qu'il fait à la limite.",
  "Specialised models": "Modèles spécialisés",
  "The short jobs that are not a ticket's own work, each on a model of its own.":
    "Les petites tâches qui ne sont pas le travail d'un ticket, chacune sur son propre modèle.",
  Repositories: "Dépôts",
  "Where your git repositories are found — and cloned, when one is missing.":
    "Où vos dépôts git sont trouvés — et clonés, quand il en manque un.",
  "Branches and pull requests": "Branches et pull requests",
  "From the branch a ticket starts on to the merge of its pull request.":
    "De la branche sur laquelle un ticket part jusqu'à la fusion de sa pull request.",
  Conflicts: "Conflits",
  "When a validated pull request no longer merges cleanly.":
    "Quand une pull request validée ne fusionne plus proprement.",
  "Each ticket works in a copy of its repository of its own, thrown away after.":
    "Chaque ticket travaille dans sa propre copie de son dépôt, jetée ensuite.",
  Telegram: "Telegram",
  "A bot that writes to you, and reads what you answer.": "Un bot qui vous écrit, et lit ce que vous répondez.",
  "A bot in a channel of yours, which writes there and reads the thread.":
    "Un bot dans l'un de vos canaux, qui y écrit et lit le fil.",
  "Look for an update every": "Chercher une mise à jour toutes les",
  "Refresh the board every": "Rafraîchir le tableau toutes les",
  "Time limit per discussion reply": "Durée maximale par réponse de la discussion",
  "Largest attached file": "Plus gros fichier joint",
  "Simultaneous discussion replies": "Réponses simultanées de la discussion",
  "Keep attached files": "Garder les fichiers joints",
  "Keep session logs": "Garder les journaux des sessions",
  "Check the board every": "Consulter le tableau toutes les",
  "Time limit per ticket": "Durée maximale par ticket",
  "Share kept for your own use": "Part gardée pour votre usage",
  "Wait for CI before merging": "Attendre la CI avant de fusionner",
  "Update progress every": "Mettre à jour l'avancement toutes les",
  "Look for new comments every": "Chercher de nouveaux commentaires toutes les",
  "Time limit per answer": "Durée maximale par réponse",
  "e.g. you@example.com": "p. ex. vous@exemple.fr",
  "its URL or its identifier": "son URL ou son identifiant",
  "e.g. `sonnet`": "p. ex. `sonnet`",
  "Claude Code's own default": "le défaut de Claude Code",
  "the ticket's own model": "le modèle du ticket",
  "the repository's default branch": "la branche par défaut du dépôt",
  "e.g. Website, Newsletter": "p. ex. Site, Newsletter",
  "found by `ponos notify --pair`": "trouvé par `ponos notify --pair`",
  "e.g. C0123456789": "p. ex. C0123456789",
  "this machine": "cette machine",
  "Integration token": "Jeton d'intégration",
  "Workspace page": "Page de l'espace de travail",
  "Word that asks for an answer": "Mot pour demander une réponse",
  "Write it in a ticket's comment — `@claude what is blocking?` — and the runner answers in the thread instead of working. The integration's own name works too.":
    "Écrivez-le dans un commentaire de ticket — `@claude qu'est-ce qui bloque ?` — et le runner répond dans le fil au lieu de travailler. Le nom de l'intégration marche aussi.",
  "Tickets database (without a workspace page)": "Base des tickets (sans page d'espace de travail)",
  "Only if the workspace page is empty: the tickets database on its own, by URL or identifier.":
    "Seulement si la page d'espace de travail est vide : la base des tickets seule, par son URL ou son identifiant.",
  "the console has to be restarted": "la console doit être redémarrée",
  "acme/website": "acme/website",
  ponos: "ponos",
  "How often the board is checked, how many tickets run at once, and how long each one may take.":
    "À quelle fréquence le tableau est consulté, combien de tickets tournent à la fois, et combien de temps chacun peut prendre.",
  "Repositories folder": "Dossier des dépôts",
  "Where your git repositories are, e.g. `~/workspace`. A project's repository is looked for here — and cloned here when it is missing.":
    "Là où sont vos dépôts git, par ex. `~/workspace`. Le dépôt d'un projet y est cherché — et cloné ici s'il manque.",
  "The delay between two looks for Ready tickets. 10 starts a ticket within ten seconds; a look that finds nothing costs one request.":
    "Le délai entre deux recherches de tickets prêts. 10 démarre un ticket en moins de dix secondes ; une recherche qui ne trouve rien coûte une requête.",
  "`ponos service on` writes it into the systemd timer":
    "`ponos service on` l'écrit dans la minuterie systemd",
  "Tickets in parallel": "Tickets en parallèle",
  "Tickets in parallel per project": "Tickets en parallèle par projet",
  "How many of those sessions may work on the same project at once. Pull requests written side by side on one repository touch the same files and conflict when the first one lands: 2 keeps that rare.":
    "Combien de ces sessions peuvent travailler en même temps sur un même projet. Des pull requests écrites côte à côte sur un dépôt touchent les mêmes fichiers et entrent en conflit dès que la première est fusionnée : 2 garde cela rare.",
  "How many Claude sessions run at the same time. Each is a full session: 2 suits a laptop.":
    "Combien de sessions Claude tournent en même temps. Chacune est une session complète : 2 convient à un portable.",
  "Past it, the session is stopped and the ticket fails, with the reason.":
    "Au-delà, la session est arrêtée et le ticket passe en échec, avec la raison.",
  "Memory to keep free": "Mémoire à garder libre",
  "Most load per core": "Charge maximale par cœur",
  "No session is started while the load over the last minute is above this many times the cores; the ticket waits in Ready. 1.5 on 20 cores stops at 30. 0 turns the guard off.":
    "Aucune session ne démarre tant que la charge sur la dernière minute dépasse ce nombre de fois les cœurs ; le ticket attend en Prêt. 1,5 sur 20 cœurs arrête à 30. 0 désactive la garde.",
  "e.g. 1.5": "p. ex. 1.5",
  "Test workers per session": "Workers de test par session",
  "0 shares the cores among the tickets in parallel.": "0 partage les cœurs entre les tickets en parallèle.",
  "Disk space to keep free": "Place disque à garder libre",
  "Under it, old working copies are tidied first; if the space is still short, no ticket is started and it waits in Ready. 0 turns the guard off.":
    "En dessous, les vieilles copies de travail sont d'abord nettoyées ; si la place manque encore, aucun ticket ne démarre et il attend dans Prêt. 0 désactive la garde.",
  "Drop forgotten working copies after": "Supprimer les copies de travail oubliées après",
  "A working copy untouched for this many days is deleted, whatever its ticket, unless the ticket is in progress or the copy holds work that is not pushed. 0 turns it off.":
    "Une copie de travail intacte depuis ce nombre de jours est supprimée, quel que soit son ticket, sauf s'il est en cours ou si la copie contient du travail non poussé. 0 désactive.",
  "Drop temporary folders after": "Supprimer les dossiers temporaires après",
  "Each session works in a temporary folder of its own, removed when it ends. One left behind is deleted once untouched for this many hours, and so are the tmp folders old sessions left in ~/.cache. 0 turns it off.":
    "Chaque session travaille dans un dossier temporaire à elle, supprimé quand elle se termine. Un dossier resté en place est supprimé une fois intact depuis ce nombre d'heures, comme les dossiers tmp que d'anciennes sessions ont laissés dans ~/.cache. 0 désactive.",
  "Prune Docker once a day": "Nettoyer Docker une fois par jour",
  "Once a day, remove the Docker images, build cache and volumes no container refers to. A running container and its volumes are never touched.":
    "Une fois par jour, supprime les images, le cache de build et les volumes Docker dont aucun conteneur ne se sert. Un conteneur en marche et ses volumes ne sont jamais touchés.",
  "Leave out of working copies": "Exclure des copies de travail",
  "Comma-separated folders (docs/media, for instance) that new working copies are made without, to spare the disk. A ticket that needs one runs git sparse-checkout disable.":
    "Dossiers séparés par des virgules (docs/media, par exemple) absents des nouvelles copies de travail, pour ménager le disque. Un ticket qui en a besoin lance git sparse-checkout disable.",
  "Wait before resuming a killed session": "Attente avant de reprendre une session tuée",
  "No session is started while less memory than this is available; the ticket waits in Ready. 0 turns the guard off.":
    "Aucune session ne démarre tant qu'il y a moins de mémoire disponible que cela ; le ticket attend en Prêt. 0 désactive la garde.",
  "A session killed from outside is resumed once after this delay, if the network answers.":
    "Une session tuée de l'extérieur est reprise une fois après ce délai, si le réseau répond.",
  "Language of the reports": "Langue des comptes rendus",
  "What the runner writes on tickets and sends to your phone, and the language sessions are asked to answer in. Not set: reports in English, and each session answers in the ticket's language.":
    "Ce que le runner écrit sur les tickets et envoie sur votre téléphone, et la langue dans laquelle on demande aux sessions de répondre. Non choisie : comptes rendus en anglais, et chaque session répond dans la langue du ticket.",
  "Language of the console, by default for all": "Langue de la console, par défaut pour tous",
  "The language the console opens in on every browser that has not picked its own above. Not set: the language of the reports, or else the browser's.":
    "La langue dans laquelle la console s'ouvre sur tout navigateur qui n'a pas choisi la sienne ci-dessus. Non choisie : la langue des comptes rendus, ou à défaut celle du navigateur.",
  "Test mode (changes nothing)": "Mode test (ne modifie rien)",
  "The runner says what it would do and does none of it: no branch, no commit, no write to the board. Useful while you set things up.":
    "Le runner dit ce qu'il ferait et n'en fait rien : ni branche, ni commit, ni écriture sur le tableau. Utile pendant la mise en place.",
  "What a session may do without asking": "Ce qu'une session peut faire sans demander",
  "Nobody is there to approve: anything but “Everything” leaves a session waiting until it times out.":
    "Personne n'est là pour valider : autre chose que « Tout » laisse une session attendre jusqu'à expiration.",
  "Everything, without asking (bypassPermissions)": "Tout, sans demander (bypassPermissions)",
  "Edit files, no commands (acceptEdits)": "Modifier les fichiers, sans commandes (acceptEdits)",
  "Ask each time (default)": "Demander à chaque fois (default)",
  "Read only (plan)": "Lecture seule (plan)",
  "How long each session's log stays on this machine. 0 keeps them forever.":
    "Combien de temps le journal de chaque session reste sur cette machine. 0 les garde pour toujours.",
  "Clean up after done tickets": "Faire le ménage après les tickets terminés",
  "Once a day, delete the working copies of tickets done for as many days as the logs are kept. A blocked or in-review ticket keeps its own.":
    "Une fois par jour, supprimer les copies de travail des tickets terminés depuis autant de jours que les journaux sont gardés. Un ticket bloqué ou en relecture garde la sienne.",
  "Model of a new conversation": "Modèle d'une nouvelle conversation",
  "`opus`, `sonnet`, `haiku`, `fable`, or an OpenRouter model such as `openai/gpt-5`. Empty: the model above.":
    "`opus`, `sonnet`, `haiku`, `fable`, ou un modèle OpenRouter comme `openai/gpt-5`. Vide : le modèle ci-dessus.",
  "The model above": "Le modèle ci-dessus",
  "`opus`, `sonnet` or `haiku`, for instance. Empty: Claude Code's own default. A ticket's Model column wins over it.":
    "`opus`, `sonnet` ou `haiku`, par exemple. Vide : le modèle par défaut de Claude Code. La colonne Model d'un ticket l'emporte.",
  "Choose the model when it is empty": "Choisir le modèle quand il est vide",
  "From the ticket's type, size, wording and priority: a small change runs on a light model, an audit on a heavy one. The model and the reason go in a comment. Off: the default model for every ticket. A Model on the ticket or its agent is always kept.":
    "D'après le type du ticket, sa taille, ses mots et sa priorité : une petite modification tourne sur un modèle léger, un audit sur un modèle lourd. Le modèle et la raison vont en commentaire. Désactivé : le modèle par défaut pour chaque ticket. Un Model sur le ticket ou son agent est toujours gardé.",
  "One level up after a failure": "Un cran au-dessus après un échec",
  "A ticket whose chosen model failed runs one level higher the next time, once, and says so.":
    "Un ticket dont le modèle choisi a échoué tourne un niveau plus haut la fois suivante, une seule fois, et le dit.",
  "Model for light work": "Modèle pour le travail léger",
  "A text to remove, a label to rename. Empty: the nearest level below or above.":
    "Un texte à retirer, un libellé à renommer. Vide : le niveau le plus proche, en dessous ou au-dessus.",
  "Model for standard work": "Modèle pour le travail standard",
  "A bug or a feature in one pull request.": "Un bug ou une fonctionnalité dans une seule pull request.",
  "Model for heavy work": "Modèle pour le travail lourd",
  "An audit, a refactor, a migration, a hard bug.": "Un audit, une refonte, une migration, un bug difficile.",
  "Model for the heaviest work": "Modèle pour le travail le plus lourd",
  "A long request full of heavy work.": "Une longue demande pleine de travail lourd.",
  "The level it starts from, before its size and its wording move it.":
    "Le niveau dont il part, avant que sa taille et ses mots ne le déplacent.",
  "Code tickets start at": "Les tickets Code partent de",
  "Writing tickets start at": "Les tickets Rédaction partent de",
  "External action tickets start at": "Les tickets Action externe partent de",
  "Publication tickets start at": "Les tickets Publication partent de",
  "Diagnostic tickets start at": "Les tickets Diagnostic partent de",
  Diagnostic: "Diagnostic",
  "Where a code ticket of this sub-type starts, from the level of Code.":
    "Où part un ticket Code de ce sous-type, depuis le niveau de Code.",
  "One level lower": "Un niveau plus bas",
  "Same as Code": "Comme Code",
  "One level higher": "Un niveau plus haut",
  "Bug tickets start": "Les tickets Bug partent",
  "Feature tickets start": "Les tickets Feature partent",
  "Improvement tickets start": "Les tickets Improvement partent",
  "Chore tickets start": "Les tickets Chore partent",
  "Refactor tickets start": "Les tickets Refactor partent",
  "Perf tickets start": "Les tickets Perf partent",
  "Docs tickets start": "Les tickets Docs partent",
  "Security tickets start": "Les tickets Security partent",
  "Light work": "Travail léger",
  "Standard work": "Travail standard",
  "Heavy work": "Travail lourd",
  "Heaviest work": "Travail le plus lourd",
  "Pause when the subscription limit is reached":
    "Patienter quand la limite de l'abonnement est atteinte",
  "On: the ticket waits, ticked Waiting for credit, and starts again when the usage window resets. Off: every ticket fails until then.":
    "Activé : le ticket patiente, coché En attente de crédit, et repart quand la fenêtre d'usage se renouvelle. Désactivé : chaque ticket échoue jusque-là.",
  "Stop at": "S'arrêter à",
  "Usage unknown — last read {{when}}": "Consommation inconnue — dernière lecture le {{when}}",
  "Usage unknown — never read": "Consommation inconnue — jamais lue",
  "Session (5 h)": "Session (5 h)",
  "Week": "Semaine",
  "resets {{when}}": "remise à zéro le {{when}}",
  "Read {{when}}": "Lu le {{when}}",
  "Ponos starts no new session past this share of the subscription — the session of 5 hours as much as the week. Sessions already running finish.":
    "Ponos ne lance plus de nouvelle session au-delà de ce seuil de l'abonnement, sur la session de 5 h comme sur la semaine. Les sessions en cours se terminent.",
  "% of the subscription": "% de l'abonnement",
  "Tries after a network or API cut": "Essais après une coupure réseau ou API",
  "A session cut by the network is put back in line after 5, 15 then 45 minutes, this many times at most, then the ticket stops on the real cause. 0: it stops at once.":
    "Une session coupée par le réseau est remise en file après 5, 15 puis 45 minutes, ce nombre de fois au plus, puis le ticket s'arrête sur la vraie cause. 0 : il s'arrête tout de suite.",
  "At 5, no new ticket starts past 95 % of the session or weekly limit, so you still have Claude for yourself. Running tickets finish. From 0 (use it all) to 50.":
    "À 5, aucun nouveau ticket ne démarre au-delà de 95 % de la limite de session ou de la semaine : il vous reste Claude pour vous. Les tickets en cours vont au bout. De 0 (tout utiliser) à 50.",
  "Open a pull request": "Ouvrir une pull request",
  "Once the session succeeds, on GitHub — needs `gh` installed and signed in. Opening one merges nothing.":
    "Une fois la session réussie, sur GitHub — il faut `gh` installé et connecté. L'ouvrir ne fusionne rien.",
  "Push the branch": "Pousser la branche",
  "Send the ticket's branch to the remote once it has commits. Off: the work stays on this machine.":
    "Envoyer la branche du ticket sur le dépôt distant dès qu'elle a des commits. Désactivé : le travail reste sur cette machine.",
  "Merge a validated pull request as": "Fusionner une pull request validée en",
  "Applied when you move a ticket to Validated.": "Appliqué quand vous passez un ticket en Validé.",
  "One commit (squash)": "Un seul commit (squash)",
  "A merge commit (merge)": "Un commit de fusion (merge)",
  "Commits replayed (rebase)": "Commits rejoués (rebase)",
  "Base branch": "Branche de base",
  "The branch a ticket's branch starts from, e.g. `main`. Empty: the repository's default branch.":
    "La branche d'où part la branche d'un ticket, par ex. `main`. Vide : la branche par défaut du dépôt.",
  "Resolve merge conflicts automatically": "Résoudre les conflits de fusion automatiquement",
  "Run the project's CI on this machine, in Docker, before the pull request is opened: a red one goes back to the same session to be fixed. The CI on GitHub still runs, and stays the check that counts.":
    "Lancer la CI du projet sur cette machine, dans Docker, avant l'ouverture de la pull request : rouge, elle repart vers la même session pour être corrigée. La CI de GitHub tourne toujours, et reste le contrôle qui compte.",
  "Once the session has committed, the command the project declares in its Settings tab runs — or its GitHub workflows, through `act` — and the session fixes what fails before anything is pushed. A project can turn it on or off for itself. Off: nothing changes.":
    "Une fois que la session a commité, la commande que le projet déclare dans son onglet Réglages tourne — ou ses workflows GitHub, avec `act` — et la session corrige ce qui échoue avant que rien ne soit poussé. Un projet peut l'activer ou la désactiver pour lui-même. Désactivée : rien ne change.",
  "Attempts before blocking": "Tentatives avant blocage",
  "How many times the CI runs, the first included. Still red after the last, the ticket is blocked with the reason, and no pull request is opened.":
    "Combien de fois la CI tourne, la première comprise. Encore rouge après la dernière, le ticket est bloqué avec le motif, et aucune pull request n'est ouverte.",
  "Local CIs at once": "CI locales simultanées",
  "However many tickets run side by side, this many local CIs run at a time on this machine; the next one waits for a place.":
    "Quel que soit le nombre de tickets en parallèle, ce nombre de CI locales tourne à la fois sur cette machine ; la suivante attend une place.",
  "When a validated pull request conflicts, a session resolves it, runs the project's checks, then merges. A conflict that needs a decision blocks the ticket with the question.":
    "Quand une pull request validée est en conflit, une session le résout, lance les vérifications du projet, puis fusionne. Un conflit qui demande une décision bloque le ticket avec la question.",
  "Branch name prefix": "Préfixe des noms de branche",
  "`ticket/` gives `ticket/1a2b3c4d-remove-the-header`.":
    "`ticket/` donne `ticket/1a2b3c4d-remove-the-header`.",
  "Fetch the remote before branching": "Récupérer le dépôt distant avant de créer la branche",
  "So a ticket starts from the latest code rather than last week's.":
    "Pour qu'un ticket parte du code le plus récent, et non de celui de la semaine dernière.",
  "Rebase on the base branch before pushing": "Rebaser sur la branche de base avant le push",
  "The base branch moves while a session works: the branch is replayed on top of it before the push, and a merge refused for being behind is retried once.":
    "La branche de base avance pendant qu'une session travaille : la branche est rejouée par-dessus avant le push, et une fusion refusée pour retard est retentée une fois.",
  "Projects whose conflicts are left to you": "Projets dont les conflits vous reviennent",
  "Project names, separated by commas. A conflict there blocks the ticket instead of being resolved.":
    "Noms de projets, séparés par des virgules. Un conflit y bloque le ticket au lieu d'être résolu.",
  "Model that resolves conflicts": "Modèle qui résout les conflits",
  "Model that reviews": "Modèle qui relit",
  "Reads each branch against its ticket before the push. Empty: the model the ticket was worked with.":
    "Relit chaque branche contre son ticket avant le push. Vide : le modèle avec lequel le ticket a été traité.",
  "Sign commits and pull requests as Claude": "Signer les commits et les PR comme Claude",
  "On: Claude Code ends its commits with a `Co-Authored-By: Claude` line and its pull requests with « Generated with Claude Code ». Off: neither, whatever this machine's Claude Code settings say, and what slips through is taken out of the pull request and of its squash commit.":
    "Activé : Claude Code termine ses commits par une ligne `Co-Authored-By: Claude` et ses pull requests par « Generated with Claude Code ». Désactivé : ni l'un ni l'autre, quels que soient les réglages de Claude Code sur cette machine, et ce qui passe au travers est retiré de la pull request et de son commit de squash.",
  "Replies per ticket in 24 hours": "Réponses par ticket en 24 heures",
  "Past it, the runner stops answering that ticket's comments, says so once and notifies you; write `@ponos resume` there to carry on. 0: no cap.":
    "Au-delà, le runner ne répond plus aux commentaires de ce ticket, le dit une fois et vous notifie ; écrivez-y `@ponos reprends` pour continuer. 0 : pas de plafond.",
  "Logs: ceiling": "Journaux : plafond",
  "The most the logs folder may hold. Past it, the oldest session logs are removed, down to 90 % of it — never those of a ticket in use.":
    "Ce que le dossier des journaux peut contenir au plus. Au-delà, les plus anciens journaux de session sont supprimés, jusqu'à 90 % du plafond — jamais ceux d'un ticket en cours d'usage.",
  "Computer use":
    "Computer use (bureau)",
  "Let a session read and drive the desktop's applications with Cua Driver, when no API, CLI or Claude in Chrome does the job. Off by default; a password manager, a terminal and this console are always refused.":
    "Laisser une session lire et piloter les applications du bureau avec Cua Driver, quand aucune API, CLI ni Claude in Chrome ne fait le travail. Désactivé par défaut ; un gestionnaire de mots de passe, un terminal et cette console sont toujours refusés.",
  "The one switch: off, no session is given the desktop, whatever the lists say. Every action is written in the ticket's journal — what is typed is not, only its length. Needs the `cua-driver` service: `ponos computer install`.":
    "L'interrupteur de tout : désactivé, aucune session n'a le bureau, quoi que disent les listes. Chaque action s'écrit dans le journal du ticket — ce qui est tapé non, seulement sa longueur. Demande le service `cua-driver` : `ponos computer install`.",
  "Also for tickets run in the background":
    "Aussi pour les tickets lancés en arrière-plan",
  "Off: only the console's conversations, where you see what the agent does and can stop it. On: the tickets `ponos run` picks up may drive the desktop too.":
    "Désactivé : seulement les conversations de la console, où vous voyez ce que fait l'agent et pouvez l'arrêter. Activé : les tickets pris par `ponos run` peuvent aussi piloter le bureau.",
  "Applications in the background":
    "Applications en arrière-plan",
  "One name per line. Read through their accessibility tree alone: nothing is typed, nothing is clicked by coordinates, and your mouse stays yours.":
    "Un nom par ligne. Lues par leur arbre d'accessibilité seul : rien n'est tapé, rien n'est cliqué par coordonnées, et votre souris reste à vous.",
  "Applications in the foreground":
    "Applications au premier plan",
  "One name per line. Pixels and keyboard too: it can touch whatever is in front, so name only what you accept to see driven.":
    "Un nom par ligne. Pixels et clavier aussi : cela peut toucher ce qui est devant, ne nommez donc que ce que vous acceptez de voir piloté.",
  "Self-review before pull request": "Relecture automatique avant pull request",
  "A short session reads the branch's diff against the ticket before the push, and the ticket's session is picked up once on what it finds blocking.":
    "Une courte session relit le diff de la branche contre le ticket avant le push, et la session du ticket est reprise une fois sur ce qu'elle trouve bloquant.",
  "Once the session has committed, a session in plan mode reads the diff against the ticket's done criterion and the project's CLAUDE.md. What it finds blocking goes back to the ticket's session once; then the pull request opens and says what was fixed and what was left. Its cost is added to the ticket's. A project can turn it on or off for itself.":
    "Une fois que la session a commité, une session en mode plan relit le diff contre le critère de fin du ticket et le CLAUDE.md du projet. Ce qu'elle trouve bloquant repart une fois vers la session du ticket ; puis la pull request s'ouvre et dit ce qui a été corrigé et ce qui reste. Son coût s'ajoute à celui du ticket. Un projet peut l'activer ou la désactiver pour lui-même.",
  "Before the push, a short session reads the diff against the ticket's done criterion; the ticket's session is picked up once on what it finds blocking, and the pull request says what was fixed.":
    "Avant le push, une courte session relit le diff contre le critère de fin du ticket ; la session du ticket est reprise une fois sur ce qu'elle trouve bloquant, et la pull request dit ce qui a été corrigé.",
  "Review this project's branches before their pull request":
    "Relire les branches de ce projet avant leur pull request",
  "Empty: the model the ticket was worked with.":
    "Vide : le modèle avec lequel le ticket a été traité.",
  "After a resolved conflict, or with automatic validation. 0 does not wait — GitHub still refuses a merge a required check has not passed.":
    "Après un conflit résolu, ou avec la validation automatique. 0 n'attend pas — GitHub refuse quand même une fusion qu'une vérification obligatoire n'a pas validée.",
  "Keep a failed ticket's work folder": "Garder le dossier de travail d'un ticket en échec",
  "Its worktree stays as the session left it, for you to look at. `ponos clean --force` removes them.":
    "Son worktree reste tel que la session l'a laissé, pour que vous l'examiniez. `ponos clean --force` les supprime.",
  "GitHub accounts": "Comptes GitHub",
  "Which `gh` account works for each GitHub owner, when this machine uses several — yours and a client's. Left, the owner as in the repository's URL; right, the account as `gh auth status` lists it. Sign each one in once with `gh auth login`. An owner not listed here is worked under the active account.":
    "Quel compte `gh` travaille pour chaque propriétaire GitHub, quand cette machine en utilise plusieurs — le vôtre et celui d'un client. À gauche le propriétaire tel qu'il apparaît dans l'URL du dépôt ; à droite le compte tel que `gh auth status` le liste. Connectez chacun une fois avec `gh auth login`. Un propriétaire absent d'ici est traité sous le compte actif.",
  "Code tickets": "Tickets Code",
  "The pull request is opened, its CI waited for, then merged. A merge GitHub refuses leaves the ticket in review, with the reason.":
    "La pull request est ouverte, sa CI attendue, puis elle est fusionnée. Une fusion que GitHub refuse laisse le ticket en relecture, avec la raison.",
  "Publication tickets": "Tickets Publication",
  "What was prepared is published straight away, without waiting for your review.":
    "Ce qui a été préparé est publié aussitôt, sans attendre votre relecture.",
  "Writing tickets": "Tickets Rédaction",
  "No effect today: a Writing ticket already ends in Done.":
    "Sans effet aujourd'hui : un ticket Rédaction finit déjà en Terminé.",
  "External action tickets": "Tickets Action externe",
  "No effect today: an External action ticket already ends in Done.":
    "Sans effet aujourd'hui : un ticket Action externe finit déjà en Terminé.",
  "Guess the type when it is empty": "Deviner le type quand il est vide",
  "A short session reads the ticket, writes the type in its column and the reason in a comment. Off: a ticket without a type is worked as before, from what its project holds.":
    "Une courte session lit le ticket, écrit le type dans sa colonne et la raison en commentaire. Désactivé : un ticket sans type est traité comme avant, d'après ce que contient son projet.",
  "Least confidence to act on a guess": "Confiance minimale pour suivre la déduction",
  "Below it, the ticket is blocked and asks you for its type. A doubt between Code and another type takes the other one; any other doubt involving Publication or External action blocks.":
    "En dessous, le ticket est bloqué et vous demande son type. Un doute entre Code et un autre type prend l'autre ; tout autre doute qui touche Publication ou Action externe bloque.",
  Medium: "Moyenne",
  "Model that guesses the type": "Modèle qui devine le type",
  "A light one is enough, e.g. `haiku`. Empty: Claude Code's own default.":
    "Un modèle léger suffit, par ex. `haiku`. Vide : celui de Claude Code par défaut.",
  "Ten ideas per batch, in one short session. A light one is enough, e.g. `haiku`. Empty: Claude Code's own default.":
    "Dix idées par lot, en une courte session. Un modèle léger suffit, par ex. `haiku`. Vide : celui de Claude Code par défaut.",
  "Name of the Code type": "Nom du type Code",
  "As written in your Type column.": "Tel qu'il s'écrit dans votre colonne Type.",
  "Name of the Writing type": "Nom du type Rédaction",
  "Name of the External action type": "Nom du type Action externe",
  "Name of the Publication type": "Nom du type Publication",
  "Recurring tickets": "Tickets récurrents",
  "Tickets created on their own from the Schedules database — hourly, daily, weekly or monthly. After the machine was off, one occurrence is created, never every one it missed.":
    "Des tickets créés tout seuls depuis la base Schedules — chaque heure, jour, semaine ou mois. Après une machine éteinte, une seule occurrence est créée, jamais toutes celles qu'elle a manquées.",
  "Create recurring tickets": "Créer les tickets récurrents",
  "Off: the Schedules database is ignored, and none of its rows is touched.":
    "Désactivé : la base Schedules est ignorée, et aucune de ses lignes n'est touchée.",
  "What a session may do alone": "Ce qu'une session fait seule",
  "Read by every session. What it does without asking, and what always waits for your word — so it stops asking the same question twice. One rule per line.":
    "Lu par toutes les sessions. Ce qu'elle fait sans demander, et ce qui attend toujours votre accord — pour qu'elle cesse de poser deux fois la même question. Une règle par ligne.",
  "Done without asking": "Fait sans demander",
  "One action per line, in your own words. Cleared: the session asks about everything that is not in the ticket.":
    "Une action par ligne, avec vos mots. Vide : la session demande pour tout ce que le ticket ne dit pas.",
  "Always asks you first": "Demande toujours d'abord",
  "One action per line. A session that reaches one stops and asks you.":
    "Une action par ligne. Une session qui y arrive s'arrête et vous pose la question.",
  "How the runner reaches you: this computer's screen, Telegram or Slack. A reply on Telegram or Slack becomes a comment on the ticket — which is what restarts a blocked one.":
    "Comment le runner vous joint : l'écran de cet ordinateur, Telegram ou Slack. Une réponse sur Telegram ou Slack devient un commentaire sur le ticket — ce qui relance un ticket bloqué.",
  "Send a message when a ticket is": "Envoyer un message quand un ticket est",
  "Blocked: it asks you a question. Done: its work waits for your review. Failed: there is a log to read.":
    "Bloqué : il vous pose une question. Terminé : son travail attend votre relecture. Échoué : il y a un journal à lire.",
  "Notify on this computer's screen": "Notifier sur l'écran de cet ordinateur",
  "A desktop notification when a ticket finishes.":
    "Une notification de bureau quand un ticket se termine.",
  "Read your replies": "Lire vos réponses",
  "Your replies on Telegram or Slack become comments on the ticket. Off: messages are sent, replies are ignored.":
    "Vos réponses sur Telegram ou Slack deviennent des commentaires sur le ticket. Désactivé : les messages partent, les réponses sont ignorées.",
  "Send a digest": "Envoyer un bilan",
  "The period's delivered tickets, cost, merge rate, stops and tickets waiting for you, in one message on Telegram or Slack. No Claude session, no cost.":
    "Les tickets livrés de la période, le coût, le taux de fusion, les blocages et les tickets qui vous attendent, en un message sur Telegram ou Slack. Aucune session Claude, aucun coût.",
  Never: "Jamais",
  "Digest day": "Jour du bilan",
  "The day a weekly digest is sent.": "Le jour où part un bilan hebdomadaire.",
  "Digest hour": "Heure du bilan",
  "0 to 23, this computer's clock. A computer asleep then sends it on waking.":
    "De 0 à 23, l'horloge de cet ordinateur. Un ordinateur endormi à cette heure l'envoie à son réveil.",
  "Telegram bot token": "Jeton du bot Telegram",
  "From @BotFather (/newbot). `ponos notify --pair` then finds the chat ID.":
    "Chez @BotFather (/newbot). `ponos notify --pair` trouve ensuite l'identifiant de la discussion.",
  "Telegram chat ID": "Identifiant de la discussion Telegram",
  "Only this chat is read: anybody can write to a bot.":
    "Seule cette discussion est lue : n'importe qui peut écrire à un bot.",
  "The `xoxb-…` one. Scopes: `chat:write`, and `channels:history` (`groups:history`, `im:history`) to read your replies.":
    "Celui en `xoxb-…`. Scopes : `chat:write`, et `channels:history` (`groups:history`, `im:history`) pour lire vos réponses.",
  "In Slack, ··· → View channel details, at the bottom. Then `/invite @your-bot` in the channel — the step everyone forgets.":
    "Dans Slack, ··· → Afficher les détails du canal, tout en bas. Puis `/invite @votre-bot` dans le canal — l'étape que tout le monde oublie.",
  "Live progress": "Suivi en direct",
  "What a ticket shows while its session is running, and where the session goes after.":
    "Ce qu'un ticket montre pendant que sa session tourne, et où va la session ensuite.",
  "Show progress on the ticket": "Afficher l'avancement sur le ticket",
  "The session's steps are written on the ticket's page, the latest one in its Progress column.":
    "Les étapes de la session sont écrites sur la page du ticket, la dernière dans sa colonne Progress.",
  "File sessions under their project": "Ranger les sessions dans leur projet",
  "A finished session is moved under the project's folder, so `claude --resume` there finds it. Off: it can only be resumed by its ID.":
    "Une session terminée est déplacée sous le dossier du projet, pour que `claude --resume` l'y retrouve. Désactivé : on ne peut la reprendre que par son identifiant.",
  "Machine the sessions run on (ssh)": "Machine où tournent les sessions (ssh)",
  "Only when the runner lives on a server, e.g. `me@server.example.com`: the ticket's Session link then opens the session over ssh.":
    "Seulement si le runner vit sur un serveur, par ex. `moi@serveur.example.com` : le lien Session du ticket ouvre alors la session par ssh.",
  "Answers in comments": "Réponses aux commentaires",
  "Reply under one of the runner's reports, or name it, and it answers in the thread — having read the ticket and the repository, and changing nothing.":
    "Répondez sous un compte rendu du runner, ou nommez-le, et il répond dans le fil — après avoir lu le ticket et le dépôt, sans rien modifier.",
  "Answer comments": "Répondre aux commentaires",
  "Off: comments get no answer. Answering a blocked ticket's question still starts it again.":
    "Désactivé : les commentaires restent sans réponse. Répondre à la question d'un ticket bloqué le relance toujours.",
  "Work on GitHub reviews": "Traiter les revues GitHub",
  "A review that requests changes, or a comment that opens on the word below, puts the ticket back in Ready: the session resumes on the pull request's branch, pushes, and answers in each thread.":
    "Une revue qui demande des changements, ou un commentaire qui s'ouvre sur le mot ci-dessous, remet le ticket en Ready : la session reprend sur la branche de la pull request, pousse, et répond dans chaque fil.",
  "Word that asks for work in a review": "Mot qui demande du travail dans une revue",
  "`@ponos` by default: write `@ponos rename this` in a comment on a line of the pull request.":
    "`@ponos` par défaut : écrivez `@ponos renomme ceci` dans un commentaire sur une ligne de la pull request.",
  "10 at the least.": "10 au minimum.",
  "Tickets looked at each time": "Tickets examinés à chaque fois",
  "One request each; the next ones are looked at the time after.":
    "Une requête chacun ; les suivants sont examinés la fois d'après.",
  "Somebody is waiting for it: keep it short.": "Quelqu'un l'attend : gardez-la courte.",
  "What an answer may do": "Ce qu'une réponse peut faire",
  "Run the « On » prompt of a ticket": "Exécuter le prompt « On » d'un ticket",
  "A ticket whose « On » column holds a prompt runs it, in a session of its own, at every change of its status. Off: no prompt runs.":
    "Un ticket dont la colonne « On » contient un prompt l'exécute, dans une session à part, à chaque changement de son statut. Désactivé : aucun prompt ne s'exécute.",
  "A ticket whose « On » column holds a prompt runs it at every change of its status — yours or the runner's — with the old status, the new one and the ticket.":
    "Un ticket dont la colonne « On » contient un prompt l'exécute à chaque changement de son statut — le vôtre ou celui du runner — avec l'ancien statut, le nouveau et le ticket.",
  "Look for moved statuses every": "Chercher les statuts modifiés toutes les",
  "10 at the least; one request per hundred tickets that carry a prompt.":
    "10 au minimum ; une requête par centaine de tickets qui portent un prompt.",
  "Generations of tickets created in a chain": "Générations de tickets créés en chaîne",
  "A ticket created by a prompt runs its own prompt only this many generations down. 0 stops the chain at once.":
    "Un ticket créé par un prompt n'exécute son propre prompt que jusqu'à cette génération. 0 arrête la chaîne aussitôt.",
  "Time limit per prompt": "Durée maximale par prompt",
  "The session is stopped after this long.": "La session est arrêtée au bout de ce temps.",
  "What a prompt may do": "Ce qu'un prompt peut faire",
  "Empty: the same as a ticket's session, since a prompt is there to act.":
    "Vide : comme la session d'un ticket, puisqu'un prompt est là pour agir.",
  "Like a ticket": "Comme un ticket",
  "Look again at blocked tickets": "Réexaminer les tickets bloqués",
  "A session reads why each blocked ticket stopped and whether that still holds. Only a ticket whose cause is gone goes back to ready; the reason is written on it either way. It costs a session per ticket.":
    "Une session lit pourquoi chaque ticket bloqué s'est arrêté et si cela tient toujours. Seul un ticket dont la cause a disparu repasse en prêt ; la raison est écrite dessus dans les deux cas. Cela coûte une session par ticket.",
  "Look at a blocked ticket every": "Réexaminer un ticket bloqué toutes les",
  "600 at the least.": "600 au minimum.",
  "“Read only” is the guardrail: an answer that quietly changed a repository is the last thing anybody expects.":
    "« Lecture seule » est le garde-fou : une réponse qui modifierait un dépôt en silence est bien la dernière chose qu'on attend.",
  "Who answers the sessions: Claude Code signed in as you, an Anthropic key, or OpenRouter. The first connection asks, and checks the answer works.":
    "Qui répond aux sessions : Claude Code connecté à votre compte, une clé Anthropic, ou OpenRouter. La première connexion le demande, et vérifie que la réponse fonctionne.",
  Provider: "Fournisseur",
  "Only the CLI keeps Claude in Chrome and the wait for credits. Empty: OpenRouter when its sessions are routed there, the CLI otherwise.":
    "Seul le CLI garde Claude in Chrome et l'attente des crédits. Vide : OpenRouter si ses sessions y passent, le CLI sinon.",
  "Claude Code CLI — your subscription (claude login)": "Claude Code CLI — votre abonnement (claude login)",
  "Anthropic API key — billed by the token": "Clé API Anthropic — facturée au token",
  "OpenRouter — the key of the OpenRouter section": "OpenRouter — la clé de la section OpenRouter",
  "From console.anthropic.com. Used only when the provider is the key; empty, `ANTHROPIC_API_KEY` from the environment is.":
    "Depuis console.anthropic.com. Utilisée seulement quand le fournisseur est la clé ; vide, c'est `ANTHROPIC_API_KEY` de l'environnement qui l'est.",
  "OpenRouter (other models)": "OpenRouter (autres modèles)",
  "One key for every other AI provider — a GPT, images, transcription. Sessions get it as `OPENROUTER_API_KEY`, and this console dictates with it.":
    "Une seule clé pour tous les autres fournisseurs d'IA — un GPT, des images, de la transcription. Les sessions la reçoivent sous le nom `OPENROUTER_API_KEY`, et cette console s'en sert pour la dictée.",
  "Starts with `sk-or-`, from openrouter.ai/keys. On its own it is only handed to the sessions; nothing about the runner changes.":
    "Commence par `sk-or-`, depuis openrouter.ai/keys. Seule, elle est simplement transmise aux sessions ; rien ne change pour le runner.",
  "Run the sessions through OpenRouter": "Faire passer les sessions par OpenRouter",
  "Claude Code then talks to OpenRouter instead of Anthropic: models are named the OpenRouter way (`openai/gpt-5`), the bill is OpenRouter's rather than your subscription's, and Claude in Chrome no longer loads.":
    "Claude Code parle alors à OpenRouter au lieu d'Anthropic : les modèles se nomment à la façon d'OpenRouter (`openai/gpt-5`), la facture est celle d'OpenRouter et non de votre abonnement, et Claude in Chrome ne se charge plus.",
  "Dictation model": "Modèle de dictée",
  "Turns a message dictated in the console into text.":
    "Transforme en texte un message dicté dans la console.",
  "Voice (answers read aloud)": "Voix (réponses lues à voix haute)",
  "The console reads its answers aloud with Piper, on this machine: nothing is sent to a voice service. It needs the `voice` extra (`pip install piper-tts`); a voice is downloaded the first time it is used (about 60 MB, kept in `~/.cache/ponos/voices`).":
    "La console lit ses réponses à voix haute avec Piper, sur cette machine : rien n'est envoyé à un service de voix. Il lui faut l'extra `voice` (`pip install piper-tts`) ; une voix se télécharge à sa première utilisation (environ 60 Mo, gardée dans `~/.cache/ponos/voices`).",
  "Read answers aloud": "Lire les réponses à voix haute",
  "Off: the voice mode and the Listen buttons are greyed out in the console.":
    "Désactivé : le mode vocal et les boutons Écouter sont grisés dans la console.",
  "French voice": "Voix française",
  "A Piper voice name, e.g. `fr_FR-siwis-medium` or `fr_FR-upmc-medium`.":
    "Un nom de voix Piper, par ex. `fr_FR-siwis-medium` ou `fr_FR-upmc-medium`.",
  "English voice": "Voix anglaise",
  "A Piper voice name, e.g. `en_US-lessac-medium` or `en_GB-alan-medium`.":
    "Un nom de voix Piper, par ex. `en_US-lessac-medium` ou `en_GB-alan-medium`.",
  "Speaking speed": "Vitesse de parole",
  "100 is the voice's own pace; 130 is a little faster. 50 at the least.":
    "100 est l'allure de la voix ; 130 est un peu plus rapide. 50 au minimum.",
  "API address": "Adresse de l'API",
  "Only for a gateway of your own that speaks the same API.":
    "Seulement pour une passerelle à vous qui parle la même API.",
  "The server behind this page. It can run code on this machine as you, so it only listens to this machine unless you set a token or a sign-in.":
    "Le serveur derrière cette page. Il peut exécuter du code sur cette machine en votre nom : il n'écoute donc que cette machine, sauf si vous fixez un jeton ou une connexion.",
  "Listen address": "Adresse d'écoute",
  "`127.0.0.1`: this machine only. Any other address needs a token, or an email and a password, below. Safer still: an ssh tunnel, `ssh -L 8787:127.0.0.1:8787 <this machine>`.":
    "`127.0.0.1` : cette machine seulement. Toute autre adresse demande un jeton, ou une adresse e-mail et un mot de passe, plus bas. Plus sûr encore : un tunnel ssh, `ssh -L 8787:127.0.0.1:8787 <cette machine>`.",
  Port: "Port",
  "The console is then at `http://127.0.0.1:<port>`.":
    "La console est alors à l'adresse `http://127.0.0.1:<port>`.",
  "Console token": "Jeton de la console",
  "Empty: one is drawn once and kept in `~/.local/state/ponos/web/token`. Needed to listen beyond this machine.":
    "Vide : un jeton est tiré une fois et gardé dans `~/.local/state/ponos/web/token`. Nécessaire pour écouter au-delà de cette machine.",
  "the console has to be restarted, and this page reopened with the new token":
    "la console doit être redémarrée, et cette page rouverte avec le nouveau jeton",
  "Public address": "Adresse publique",
  "Where the console is reached from elsewhere, `https://…` behind a proxy or a tunnel. The Claude connector is this address followed by `/mcp`.":
    "L'adresse où la console est jointe depuis ailleurs, `https://…` derrière un proxy ou un tunnel. Le connecteur Claude est cette adresse suivie de `/mcp`.",
  "Trusted proxies": "Proxys de confiance",
  "One address or network per line: the proxies believed about whom they relay, so that a wrong password is counted against the visitor. Behind Traefik, its address. Anybody else is counted by its own.":
    "Une adresse ou un réseau par ligne : les proxys crus sur qui ils relaient, pour qu'un mauvais mot de passe soit compté au visiteur. Derrière Traefik, son adresse. Tout autre pair est compté à sa propre adresse.",
  "Sign-in email": "Adresse e-mail de connexion",
  "With a password, the console asks for the two instead of the token. `PONOS_WEB_EMAIL` wins over it.":
    "Avec un mot de passe, la console demande les deux au lieu du jeton. `PONOS_WEB_EMAIL` l'emporte.",
  "Sign-in password": "Mot de passe de connexion",
  "`PONOS_WEB_PASSWORD` wins over it. Changing it signs every browser out; the token keeps working, for scripts.":
    "`PONOS_WEB_PASSWORD` l'emporte. Le changer déconnecte tous les navigateurs ; le jeton continue de marcher, pour les scripts.",
  "The assistant may launch tickets": "L'assistant peut lancer des tickets",
  "The console's assistant, and any MCP client allowed to write, may put tickets in Ready — after showing them and what they are likely to cost, and waiting for your yes. Off: it only creates drafts, launched from here.":
    "L'assistant de la console, et tout client MCP autorisé à écrire, peut passer des tickets en prêt — après les avoir montrés avec leur coût estimé, et attendu votre « oui ». Éteint : il ne crée que des brouillons, lancés d'ici.",
  "Library: largest file (MB)": "Bibliothèque : fichier le plus lourd (Mo)",
  "The most a file of Context → Library may weigh. Those files are kept for good and read by the sessions; a heavier one is refused before it is sent.":
    "Le poids maximal d'un fichier de Contexte → Bibliothèque. Ces fichiers sont gardés pour de bon et lus par les sessions ; un fichier plus lourd est refusé avant l'envoi.",
  "Send a dictated message right away": "Envoyer un message dicté aussitôt",
  "Off: the transcription waits in the field, to be read over first. Dictation needs the OpenRouter key.":
    "Désactivé : la transcription attend dans le champ, pour être relue d'abord. La dictée demande la clé OpenRouter.",
  "Only while this page is open. 5 at the least.":
    "Seulement tant que cette page est ouverte. 5 au minimum.",
  "For the discussion with the workspace, in this console.":
    "Pour la discussion avec l'espace de travail, dans cette console.",
  "Conversations answering at the same time. Past this, a message waits for a place; each reply is a Claude session.":
    "Conversations qui répondent en même temps. Au-delà, un message attend une place ; chaque réponse est une session Claude.",
  "Per file sent in the discussion. A larger one is refused, with the reason.":
    "Par fichier envoyé dans la discussion. Un fichier plus gros est refusé, avec la raison.",
  "Copies of what you sent in the discussion, deleted after this or with “new conversation”.":
    "Les copies de ce que vous avez envoyé dans la discussion, supprimées après ce délai ou avec « nouvelle conversation ».",
  "The runner can update itself between two checks of the board.":
    "Le runner peut se mettre à jour entre deux consultations du tableau.",
  "Update automatically": "Mettre à jour automatiquement",
  "Installs the newest version as soon as there is one.":
    "Installe la version la plus récente dès qu'il y en a une.",
  Follow: "Suivre",
  "Releases are versions that were tested; the branch brings every change as soon as it lands.":
    "Les versions publiées ont été éprouvées ; la branche apporte chaque changement dès qu'il arrive.",
  "Releases (vX.Y.Z tags)": "Les versions publiées (tags vX.Y.Z)",
  "Every commit of the installed branch": "Chaque commit de la branche installée",
  "3600 is an hour. 60 at the least.": "3600, c'est une heure. 60 au minimum.",
  "Custom instructions": "Consignes personnalisées",
  "The instructions each session is given, each replaceable by a file of your own. Empty: the built-in ones.":
    "Les consignes données à chaque session, chacune remplaçable par un fichier à vous. Vide : celles d'origine.",
  "Instructions for a ticket with a repository": "Consignes pour un ticket avec dépôt",
  "The path to a Markdown or text file.": "Le chemin d'un fichier Markdown ou texte.",
  "Instructions for a ticket without one": "Consignes pour un ticket sans dépôt",
  "Instructions for publishing a validated ticket": "Consignes pour publier un ticket validé",
  "Names of the board's columns": "Noms des colonnes du tableau",
  "Change these only if your board's columns are named differently. Leaving Blocked empty while renaming Failed means one column for both.":
    "À changer seulement si les colonnes de votre tableau portent d'autres noms. Laisser Bloqué vide en renommant Échoué, c'est une seule colonne pour les deux.",
  "The tickets the runner picks up.": "Les tickets que le runner prend en charge.",
  "Where a ticket goes while it is worked on.": "Là où va un ticket pendant qu'il est traité.",
  "Work done, waiting for your review.": "Travail fait, en attente de votre relecture.",
  "You accepted it: the runner merges, or publishes.":
    "Vous l'avez accepté : le runner fusionne, ou publie.",
  "Finished and closed.": "Fini et clos.",
  "Something broke; a log says what.": "Quelque chose a cassé ; un journal dit quoi.",
  "The runner asked you a question and is waiting.":
    "Le runner vous a posé une question et attend.",
  "Given up on: never run, counted neither done nor open.":
    "Laissé tomber : jamais lancé, compté ni terminé ni ouvert.",
  "Optional: the option your board already has for tickets still being written. Never picked up. Empty: a draft has no status.":
    "Facultatif : l'option que votre tableau a déjà pour les tickets en cours d'écriture. Jamais pris en charge. Vide : un brouillon n'a pas de statut.",
  "Names of the ticket properties": "Noms des propriétés des tickets",
  "Required.": "Obligatoire.",
  "Relation to the Projects database.": "Relation vers la base Projects.",
  "Written by the runner: which machine took the ticket.":
    "Écrite par le runner : quelle machine a pris le ticket.",
  "Written by the runner when one is opened.":
    "Écrite par le runner quand une pull request est ouverte.",
  "Written by the runner: the link that reopens the session.":
    "Écrite par le runner : le lien qui rouvre la session.",
  "This ticket's model, over the default one.":
    "Le modèle de ce ticket, prioritaire sur celui par défaut.",
  "A score from 0 to 100: the highest Ready ticket goes first.":
    "Un score de 0 à 100 : le ticket prêt le plus haut passe en premier.",
  "Written by the runner, in dollars.": "Écrit par le runner, en dollars.",
  "Written by the runner, in minutes.": "Écrite par le runner, en minutes.",
  "Written by the runner: what the session is doing.":
    "Écrit par le runner : ce que fait la session.",
  "Scheduled for": "Programmé pour",
  "Plan first": "Plan d'abord",
  "A date here holds the ticket until then.": "Une date ici retient le ticket jusque-là.",
  "Ticked while the subscription limit is reached.":
    "Cochée tant que la limite de l'abonnement est atteinte.",
  "Ticked, the first session proposes a plan and waits for a yes.":
    "Cochée, la première session propose un plan et attend un oui.",
  "A prompt run at every change of the ticket's status; empty, nothing runs.":
    "Un prompt exécuté à chaque changement de statut du ticket ; vide, rien ne s'exécute.",
  "Code, Writing, External action or Publication; empty, it is guessed.":
    "Code, Rédaction, Action externe ou Publication ; vide, il est deviné.",
  "Block cause": "Cause du blocage",
  "Written by the runner: why a stopped ticket stopped, as a code.":
    "Écrite par le runner : pourquoi un ticket arrêté s'est arrêté, sous forme de code.",
  "Written by the runner: the state of the pull request's checks while it is in review.":
    "Écrite par le runner : l'état des checks de la pull request tant qu'elle est en relecture.",
  "Bug, Feature, Amélioration… on a code ticket; empty, it is deduced.":
    "Bug, Feature, Amélioration… sur un ticket Code ; vide, il est déduit.",
  "Relation to the Agents database: who handles the ticket.":
    "Relation vers la base Agents : qui traite le ticket.",
  "Relation to the Goals database: what the ticket is for.":
    "Relation vers la base Objectifs : ce à quoi sert le ticket.",
  After: "Après",
  "Relation to other tickets: not started before they are done.":
    "Relation vers d'autres tickets : pas démarré avant qu'ils soient faits.",
  "Schedule: cadence": "Récurrence : cadence",
  "Hourly, Daily, Weekly or Monthly.": "Hourly, Daily, Weekly ou Monthly.",
  "Schedule: time": "Récurrence : heure",
  "The hour, written 09:00.": "L'heure, écrite 09:00.",
  "Schedule: day": "Récurrence : jour",
  "Monday… or 1 to 31.": "Monday… ou 1 à 31.",
  "Schedule: active": "Récurrence : active",
  "Unticked: paused, nothing deleted.": "Décochée : en pause, rien n'est supprimé.",
  "Schedule: next run": "Récurrence : prochaine occurrence",
  "Written by the runner.": "Écrite par le runner.",
  "Schedule: last run": "Récurrence : dernière occurrence",
  "Schedule: last ticket": "Récurrence : dernier ticket",
  "Written by the runner: what the last occurrence created.":
    "Écrit par le runner : ce qu'a créé la dernière occurrence.",
  "The titles the runner looks for under your workspace page. Only Tickets is required; the others change nothing by their absence.":
    "Les titres que le runner cherche sous votre page d'espace de travail. Seule Tickets est obligatoire ; les autres ne changent rien par leur absence.",
  "Where a ticket's repository is found.": "Là où l'on trouve le dépôt d'un ticket.",
  "Agents database": "Base des agents",
  "The roles a ticket can be handled by.": "Les rôles qui peuvent traiter un ticket.",
  "Goals database": "Base des objectifs",
  "What a ticket is for, read into its prompt.":
    "Ce à quoi sert un ticket, lu dans son prompt.",
  "Context page": "Page de contexte",
  "Who the work is for, read by every session.":
    "Pour qui le travail est fait, lu par chaque session.",
  "Schedules database": "Base des récurrences",
  "Recurring tickets; absent, nothing recurs.":
    "Les tickets récurrents ; absente, rien ne se répète.",
  "How clones, pushes and pull requests reach GitHub: a GitHub App, or a personal access token. The token itself is pasted in the GitHub tab, which checks it; it is never kept in this file.":
    "Comment les clones, les pushes et les pull requests atteignent GitHub : une GitHub App, ou un jeton d'accès personnel. Le jeton se colle dans l'onglet GitHub, qui le vérifie ; il n'est jamais gardé dans ce fichier.",
  "Reach GitHub with": "Atteindre GitHub avec",
  "Empty: the App when one is connected and reaches the repository, then the token, then the `gh` accounts. Choosing one puts it first.":
    "Vide : l'App quand elle est connectée et atteint le dépôt, puis le jeton, puis les comptes `gh`. En choisir un le met en premier.",
  "GitHub App — installed on the repositories you pick": "GitHub App — installée sur les dépôts que vous choisissez",
  "Access token — a fine-grained token you create": "Jeton d'accès — un jeton à granularité fine que vous créez",
  "A fine-grained token with Contents and Pull requests on read and write. The GitHub tab checks it before keeping it; here it is kept as typed. Empty, `PONOS_GITHUB_TOKEN` from the environment is used.":
    "Un jeton à granularité fine avec Contents et Pull requests en lecture et écriture. L'onglet GitHub le vérifie avant de le garder ; ici il est gardé tel que saisi. Vide, c'est `PONOS_GITHUB_TOKEN` de l'environnement qui est utilisé.",
  "pass:ponos/github": "pass:ponos/github",
  "Keep the token in a vault": "Garder le jeton dans un coffre-fort",
  "Instead of Ponos's vault: where another vault holds it, e.g. `pass:ponos/github` or `keyring:ponos-github`. The token can also come from `PONOS_GITHUB_TOKEN` in the environment.":
    "Au lieu du coffre-fort de Ponos : là où un autre coffre le garde, p. ex. `pass:ponos/github` ou `keyring:ponos-github`. Le jeton peut aussi venir de `PONOS_GITHUB_TOKEN` dans l'environnement.",
  "Finding ideas on a schedule":
    "Recherche d'idées planifiée",
  "Ponos proposes ideas without being asked, while the console runs. The button on the Ideas page keeps working whatever is set here; the same settings are in its Settings window.":
    "Ponos propose des idées sans qu'on le lui demande, tant que la console tourne. Le bouton de la page Idées marche quoi qu'on règle ici ; les mêmes réglages sont dans sa fenêtre Réglages.",
  "Off: only the button finds ideas.":
    "Désactivé : seul le bouton cherche des idées.",
  "Never — only when asked":
    "Jamais — seulement sur demande",
  "At what time":
    "À quelle heure",
  "For every day and every week, in this machine's timezone: 09:00.":
    "Pour chaque jour et chaque semaine, dans le fuseau de cette machine : 09:00.",
  "For every week.":
    "Pour chaque semaine.",
  "Every":
    "Toutes les",
  "For “Every N hours”: counted from the last pass.":
    "Pour « Toutes les N heures » : comptées depuis la dernière passe.",
  "Five fields — minute hour day month weekday — with `*`, lists, ranges and steps: `0 9 * * 1-5` is weekdays at nine.":
    "Cinq champs — minute heure jour mois jour de la semaine — avec `*`, listes, plages et pas : `0 9 * * 1-5` veut dire les jours ouvrés à neuf heures.",
  "All of them includes the ones added later. A project's own page can still turn it off, or on.":
    "Tous inclut ceux ajoutés plus tard. La page d'un projet peut toujours le désactiver, ou l'activer.",
  "The selected projects":
    "Les projets sélectionnés",
  "Project ids or names, separated by commas. The Ideas page's window lists them with check boxes.":
    "Identifiants ou noms de projets, séparés par des virgules. La fenêtre de la page Idées les liste avec des cases à cocher.",
  "Ideas for the workspace":
    "Idées pour l'espace de travail",
  "Ideas that belong to no project, and may propose a project of its own.":
    "Les idées qui ne relèvent d'aucun projet, et peuvent proposer un projet à part entière.",
  "Ideas per pass and per project":
    "Idées par passe et par projet",
  "Ten by default, twenty at the most.":
    "Dix par défaut, vingt au plus.",
  "Skip a project that has this many new ideas":
    "Sauter un projet qui a déjà autant d'idées nouvelles",
  "New ideas nobody has sorted yet. The skip is written in the journal. 0: never skipped.":
    "Des idées nouvelles que personne n'a encore triées. Le saut est écrit dans le journal. 0 : jamais sauté.",
  "Most a pass may spend":
    "Le plus qu'une passe puisse dépenser",
  "In dollars, read between two projects. Empty: no ceiling.":
    "En dollars, lu entre deux projets. Vide : pas de plafond.",
  "e.g. 1.50":
    "p. ex. 1.50",
  "Tell me about new ideas":
    "Me prévenir des nouvelles idées",
  "One message on your channels after a pass that found some.":
    "Un message sur vos canaux après une passe qui en a trouvé.",
  "Time allowed for a project's setup": "Temps alloué à la préparation d'un projet",
  "The command a project declares in its Settings tab (or `.ponos/setup.sh`) runs in the fresh worktree before the session; past this, it is stopped and the ticket is blocked.":
    "La commande qu'un projet déclare dans son onglet Réglages (ou `.ponos/setup.sh`) tourne dans le worktree neuf avant la session ; au-delà, elle est arrêtée et le ticket bloqué.",

  /* -- what only the settings pages say, the GitHub and MCP tabs and a project's own settings among them -- */
  "Language of the console, in this browser": "Langue de la console, dans ce navigateur",
  "This browser's, and this browser's only: it is not written to the file, and it comes before the default below.":
    "Celle de ce navigateur, et de lui seul : elle ne s'écrit pas dans le fichier, et passe avant la langue par défaut ci-dessous.",
  "Configure the runner": "Configurez le runner",
  "default · {{value}}": "Défaut · {{value}}",
  "Ponos's default instructions": "Consignes par défaut de Ponos",
  "not set": "non renseigné",
  "set · ends {{preview}}": "renseigné · finit par {{preview}}",
  "takes effect once": "prend effet une fois que",
  "Saved ✓": "Enregistré ✓",
  "Show the advanced settings ({{count}})": "Afficher les réglages avancés ({{count}})",
  "Hide the advanced settings": "Masquer les réglages avancés",
  "Search the settings": "Rechercher un réglage",
  "Settings found": "Réglages trouvés",
  "No setting by that name.": "Aucun réglage de ce nom.",
  "Show keys": "Afficher les clés",
  "More about “{{label}}”": "En savoir plus sur « {{label}} »",
  "Given by the environment variable `{{name}}`.": "Donné par la variable d'environnement `{{name}}`.",
  Show: "Afficher",
  "Keep it": "Le garder",
  "Shows what you type: the saved one never leaves this machine.":
    "Affiche ce que vous tapez : celui enregistré ne quitte jamais cette machine.",
  Browse: "Parcourir",
  "Up one folder": "Dossier parent",
  "An empty folder.": "Un dossier vide.",
  "{{count}} more — type the rest of the path.": "{{count}} de plus — tapez la suite du chemin.",
  "Choose this folder": "Choisir ce dossier",
  "Reading the folder…": "Lecture du dossier…",
  "Model per level, and where each type of ticket starts":
    "Le modèle de chaque niveau, et où chaque type de ticket commence",
  Level: "Niveau",
  "Each column is a type of ticket: the dot is the level it starts at, before its size and wording move it. An empty model is the nearest level's.":
    "Chaque colonne est un type de ticket : le point est le niveau où il commence, avant que sa taille et sa formulation le déplacent. Un modèle vide est celui du niveau le plus proche.",
  "The runner as it stands on this machine.": "Le runner tel qu'il est sur cette machine.",
  "Configuration file": "Fichier de configuration",
  "Its key in config.toml": "Sa clé dans config.toml",
  "Its name, in Ponos's vault or the environment":
    "Son nom, dans le coffre-fort de Ponos ou l'environnement",
  "one setting": "un réglage",
  "{{count}} settings": "{{count}} réglages",
  "Saved {{how}}: {{names}}.": "Enregistré {{how}} : {{names}}.",
  "Takes effect once {{after}}.": "Prend effet une fois que {{after}}.",
  "Nothing to save — the file already said that.":
    "Rien à enregistrer — le fichier le disait déjà.",
  "Not saved: {{why}}": "Non enregistré : {{why}}",
  "does that token reach your board?": "est-ce que ce jeton atteint votre tableau ?",
  "send yourself a test message": "envoyez-vous un message de test",
  "Whether you review a ticket before it is validated. A type switched on never waits for you: once the session succeeds, the runner validates it itself and says so. A failed or blocked ticket is never validated.":
    "Si vous relisez un ticket avant qu'il soit validé. Un type activé ne vous attend jamais : une fois la session réussie, le runner le valide lui-même et le dit. Un ticket en échec ou bloqué n'est jamais validé.",
  "{{free}} free of {{total}} on this disk": "{{free}} libres sur {{total}} sur ce disque",
  "Low disk space: under {{minimum}} free — no ticket is started until room is back.":
    "Disque presque plein : moins de {{minimum}} libres — aucun ticket ne démarre avant le retour de la place.",
  "Heaviest working copies: {{list}}": "Copies de travail les plus lourdes : {{list}}",
  "worktrees {{worktrees}} · logs {{logs}} · scratch {{scratch}}":
    "worktrees {{worktrees}} · journaux {{logs}} · scratch {{scratch}}",
  "Nothing is tidied on its own: logs are kept forever.":
    "Rien n'est nettoyé tout seul : les journaux sont gardés pour toujours.",
  "Tidied once a day: logs, and done tickets’ folders, older than {{count}} day.":
    "Nettoyé une fois par jour : journaux et dossiers des tickets terminés de plus de {{count}} jour.",
  "Tidied once a day: logs, and done tickets’ folders, older than {{count}} days.":
    "Nettoyé une fois par jour : journaux et dossiers des tickets terminés de plus de {{count}} jours.",
  "Logs older than {{count}} day are dropped once a day.":
    "Les journaux de plus de {{count}} jour sont supprimés une fois par jour.",
  "Logs older than {{count}} days are dropped once a day.":
    "Les journaux de plus de {{count}} jours sont supprimés une fois par jour.",
  "Clean up": "Faire le ménage",
  "Cleaning up…": "Ménage en cours…",
  "Clean up now?": "Faire le ménage maintenant ?",
  "What the daily tidy would remove goes now, for good: it cannot be undone. {{rule}}":
    "Ce que le ménage quotidien supprimerait part maintenant, pour de bon : rien ne pourra être rétabli. {{rule}}",
  "At most: working copies {{worktrees}}, logs {{logs}}.":
    "Au plus : copies de travail {{worktrees}}, journaux {{logs}}.",
  "{{folders}} and {{logs}} removed, {{freed}} freed.": "{{folders}} et {{logs}} supprimés, {{freed}} libérés.",
  "{{count}} folder": "{{count}} dossier",
  "{{count}} folders": "{{count}} dossiers",
  "{{count}} log": "{{count}} journal",
  "{{count}} logs": "{{count}} journaux",
  "Code, by sub-type": "Code, par sous-type",
  "Where each sub-type of a code ticket starts, from Code's level":
    "Où part chaque sous-type d'un ticket Code, depuis le niveau de Code",
  "A code ticket starts at Code's level, moved by its sub-type — never past the lightest or the heaviest level, and never to Fable, which only a ticket's own Model brings in.":
    "Un ticket Code part du niveau de Code, déplacé par son sous-type — jamais au-delà du niveau le plus léger ni du plus lourd, et jamais jusqu'à Fable, que seul le Model d'un ticket fait entrer.",
  "Local CI before pull request": "CI locale avant pull request",
  Review: "Relecture",
  "Connect GitHub": "Connecter GitHub",
  "Connect another account": "Connecter un autre compte",
  "Organisation (optional)": "Organisation (facultatif)",
  "Empty: your personal account": "Vide : votre compte personnel",
  "GitHub could not be reached": "GitHub n'a pas pu être joint",
  "One click creates a GitHub App for this console, then GitHub asks which repositories it may reach. Tickets then clone, push and open their pull requests as the app — no gh auth login, no token to paste.":
    "Un clic crée une GitHub App pour cette console, puis GitHub demande quels dépôts elle peut atteindre. Les tickets clonent, poussent et ouvrent alors leurs pull requests au nom de l'app — sans gh auth login, sans jeton à coller.",
  "Not connected: tickets use gh, as signed in on this machine.":
    "Non connecté : les tickets utilisent gh, tel qu'il est connecté sur cette machine.",
  "Your browser has to reach this console for GitHub to bring you back: this machine’s address is enough. For an organisation, give its name — you need to be one of its owners.":
    "Votre navigateur doit joindre cette console pour que GitHub vous y ramène : l'adresse de cette machine suffit. Pour une organisation, donnez son nom — il faut en être l'un des propriétaires.",
  "Asking GitHub…": "Question à GitHub…",
  "Connected as {{app}} on {{accounts}}.": "Connecté en tant que {{app}} sur {{accounts}}.",
  "The app exists, but it is installed nowhere yet: choose its repositories.":
    "L'app existe, mais elle n'est encore installée nulle part : choisissez ses dépôts.",
  "Every repository of {{account}}": "Tous les dépôts de {{account}}",
  "Repositories of {{account}}": "Dépôts de {{account}}",
  "No repository yet.": "Aucun dépôt pour l'instant.",
  "Add repositories": "Ajouter des dépôts",
  "Disconnect": "Déconnecter",
  "Disconnect {{app}}?": "Déconnecter {{app}} ?",
  "Its keys are deleted from this machine, and tickets go back to gh for its repositories. The app stays on GitHub until you delete it there.":
    "Ses clés sont supprimées de cette machine, et les tickets reviennent à gh pour ses dépôts. L'app reste sur GitHub jusqu'à ce que vous l'y supprimiez.",
  "The app could not be disconnected": "L'app n'a pas pu être déconnectée",
  "{{app}} is disconnected: its keys are deleted from this machine. The app itself still exists on GitHub — delete it there:":
    "{{app}} est déconnectée : ses clés sont supprimées de cette machine. L'app elle-même existe toujours sur GitHub — supprimez-la là-bas :",
  "Token of {{login}} ({{kind}}): {{count}} repository reached, {{writable}} writable.":
    "Jeton de {{login}} ({{kind}}) : {{count}} dépôt atteint, dont {{writable}} en écriture.",
  "Token of {{login}} ({{kind}}): {{count}} repositories reached, {{writable}} writable.":
    "Jeton de {{login}} ({{kind}}) : {{count}} dépôts atteints, dont {{writable}} en écriture.",
  "Missing: {{permission}} — {{level}}": "Manque : {{permission}} — {{level}}",
  "Create a fine-grained token on GitHub": "Créer un jeton à granularité fine sur GitHub",
  "— the form opens with the permissions already filled in.":
    "— le formulaire s'ouvre avec les permissions déjà remplies.",
  "Under Repository access, pick the repositories tickets may work on.":
    "Sous Repository access, choisissez les dépôts sur lesquels les tickets peuvent travailler.",
  "Needed: Contents and Pull requests on read and write, Metadata on read-only.":
    "Nécessaire : Contents et Pull requests en lecture et écriture, Metadata en lecture seule.",
  "Paste it here. It is checked, then sealed in Ponos's vault — never in the configuration, never in a ticket.":
    "Collez-le ici. Il est vérifié, puis scellé dans le coffre-fort de Ponos — jamais dans la configuration, jamais dans un ticket.",
  "Access token": "Jeton d'accès",
  "Check and keep the token": "Vérifier et garder le jeton",
  "The token could not be forgotten": "Le jeton n'a pas pu être oublié",
  "Kept in {{source}}.": "Gardé dans {{source}}.",
  "Kept in Ponos's vault.": "Gardé dans le coffre-fort de Ponos.",
  "Forget the token?": "Oublier le jeton ?",
  "It is deleted from this machine, and tickets go back to the App or gh. The token itself stays valid on GitHub until you revoke it there.":
    "Il est supprimé de cette machine, et les tickets reviennent à l'App ou à gh. Le jeton lui-même reste valide sur GitHub jusqu'à ce que vous l'y révoquiez.",
  Forget: "Oublier",
  "Forget the token": "Oublier le jeton",
  "Replace the access token": "Remplacer le jeton d'accès",
  "Or use an access token": "Ou utiliser un jeton d'accès",
  "Quicker than an App: a fine-grained token limited to the repositories you pick. Prefer the App for an organisation, for several people, or when you want tokens that expire on their own; the token suits one person and a first try.":
    "Plus rapide qu'une App : un jeton à granularité fine limité aux dépôts que vous choisissez. Préférez l'App pour une organisation, pour plusieurs personnes, ou si vous voulez des jetons qui expirent d'eux-mêmes ; le jeton convient à une personne et à un premier essai.",
  "Hide the summary": "Masquer le récapitulatif",
  "Go through the first connection again": "Refaire la première connexion",
  "Change": "Modifier",
  "Its own review setting": "Avoir son propre réglage de relecture",
  "This project's switches apply to its tickets, whatever the global settings say.":
    "Les interrupteurs de ce projet s'appliquent à ses tickets, quoi que disent les réglages globaux.",
  "Off: this project follows the global settings.": "Désactivé : ce projet suit les réglages globaux.",
  "The global settings that apply, read only.": "Les réglages globaux qui s'appliquent, en lecture seule.",
  "Change them in the global settings": "Les modifier dans les réglages globaux",
  "A project can have its own review setting, in the Settings tab of its page.":
    "Un projet peut avoir son propre réglage de relecture, dans l'onglet Réglages de sa page.",
  "Projects with their own, whatever these switches say:": "Projets qui ont le leur, quoi que disent ces interrupteurs :",
  "None does today.": "Aucun n'en a pour l'instant.",
  "No public address is set, so there is nothing to reach from elsewhere.": "Aucune adresse publique n'est définie : il n'y a rien à joindre depuis l'extérieur.",
  "Fill in “Public address” in the General settings, then come back.": "Renseignez « Adresse publique » dans les réglages Général, puis revenez ici.",
  "Nothing answers at {{address}}: the console is not running there, or the port is not the one it listens on.": "Rien ne répond à {{address}} : la console n'y tourne pas, ou le port n'est pas celui qu'elle écoute.",
  "Start the console, check the port in the General settings — and for a public address, the proxy or the tunnel in front of it.": "Démarrez la console, vérifiez le port dans les réglages Général — et, pour une adresse publique, le proxy ou le tunnel placé devant.",
  "{{address}} did not answer in time.": "{{address}} n'a pas répondu à temps.",
  "Check that the machine is on and the proxy or the tunnel is up, and that a firewall lets the connection through.": "Vérifiez que la machine est allumée, que le proxy ou le tunnel fonctionne et qu'aucun pare-feu ne bloque la connexion.",
  "The name in {{address}} does not lead anywhere.": "Le nom de {{address}} ne mène nulle part.",
  "Check the spelling of the “Public address”, and that its DNS record points to this machine.": "Vérifiez l'orthographe de l'« Adresse publique » et que son enregistrement DNS pointe vers cette machine.",
  "The certificate of {{address}} is not trusted.": "Le certificat de {{address}} n'est pas reconnu.",
  "Renew it or let your proxy issue one: Claude refuses an address whose certificate it cannot verify.": "Renouvelez-le ou laissez votre proxy en émettre un : Claude refuse une adresse dont il ne peut pas vérifier le certificat.",
  "The address answers, but not with Ponos: there is nothing at /mcp.": "L'adresse répond, mais pas avec Ponos : il n'y a rien à /mcp.",
  "The address probably leads to another service. Point the proxy to this console, whole, without rewriting the path.": "L'adresse mène probablement à un autre service. Faites pointer le proxy vers cette console, en entier, sans réécrire le chemin.",
  "The console refused the name it was reached by (421).": "La console a refusé le nom par lequel on l'a jointe (421).",
  "The proxy has to pass the name it serves on — the “Public address” — as the Host header.": "Le proxy doit transmettre le nom qu'il sert — l'« Adresse publique » — dans l'en-tête Host.",
  "Something answers at {{address}}, but not as an MCP server would.": "Quelque chose répond à {{address}}, mais pas comme un serveur MCP.",
  "Check that the address ends in /mcp and that nothing in front of the console rewrites its answers.": "Vérifiez que l'adresse se termine par /mcp et que rien devant la console ne réécrit ses réponses.",
  "The console reads itself under another address than the one you reached it by: {{seen}}.": "La console se connaît sous une autre adresse que celle par laquelle vous l'avez jointe : {{seen}}.",
  "Set the “Public address” to exactly the address you paste, with its https://, and restart the console if it was changed.": "Réglez l'« Adresse publique » exactement sur l'adresse que vous collez, avec son https://, et redémarrez la console si vous l'avez modifiée.",
  "Unexpected answer from {{address}} (HTTP {{status}}).": "Réponse inattendue de {{address}} (HTTP {{status}}).",
  "Look at what stands in front of the console — a proxy, a login page — and let /mcp through.": "Regardez ce qui se trouve devant la console — un proxy, une page de connexion — et laissez passer /mcp.",
  "The connection failed.": "La connexion a échoué.",
  "Probable cause: {{cause}}": "Cause probable : {{cause}}",
  "What to do: {{todo}}": "À faire : {{todo}}",
  "Testing…": "Test en cours…",
  "Test the connection": "Tester la connexion",
  "Ponos answers at {{address}} and asks for a key, as it should: a client can connect.": "Ponos répond à {{address}} et demande une clé, comme il se doit : un client peut s'y connecter.",
  "The test itself could not run.": "Le test n'a pas pu s'exécuter.",
  "Check that the console is still running, then try again.": "Vérifiez que la console tourne toujours, puis réessayez.",
  "Claude desktop": "Claude desktop",
  "Another client": "Un autre client",
  "Plug Ponos into a client": "Brancher Ponos à un client",
  "Three steps. The address below is this console’s own: nothing to look up.": "Trois étapes. L'adresse ci-dessous est celle de cette console : rien à chercher.",
  "Choose your client": "Choisissez votre client",
  "Reached from": "Joint depuis",
  "Elsewhere (public address)": "L'extérieur (adresse publique)",
  "Paste it": "Collez-le",
  "In a terminal, add the server:": "Dans un terminal, ajoutez le serveur :",
  "the command": "la commande",
  "the address": "l'adresse",
  "the configuration block": "le bloc de configuration",
  "Then, in Claude Code, type /mcp, choose ponos and Authenticate: the browser opens, you accept, and that is all. No key to copy.": "Ensuite, dans Claude Code, tapez /mcp, choisissez ponos puis Authenticate : le navigateur s'ouvre, vous acceptez, et c'est tout. Aucune clé à copier.",
  "In Claude: Settings, Connectors, Add custom connector. Paste this address:": "Dans Claude : Paramètres, Connecteurs, Ajouter un connecteur personnalisé. Collez cette adresse :",
  "The connector is reached by Anthropic’s servers, hence the public address.": "Le connecteur est joint par les serveurs d'Anthropic, d'où l'adresse publique.",
  "A connector needs an address reachable from the Internet, and none is set: fill in “Public address” in the General settings to use it.": "Un connecteur demande une adresse joignable depuis Internet, et aucune n'est définie : renseignez « Adresse publique » dans les réglages Général pour l'utiliser.",
  "Or, for the desktop app on this machine, add this block to claude_desktop_config.json (it needs Node.js):": "Ou, pour l'application de bureau sur cette machine, ajoutez ce bloc à claude_desktop_config.json (Node.js est requis) :",
  "The address of the server (Streamable HTTP):": "L'adresse du serveur (Streamable HTTP) :",
  "A client that cannot sign in by itself needs a key. Draw one in a terminal on the machine that runs Ponos — it is shown once, and never here:": "Un client qui ne sait pas se connecter seul a besoin d'une clé. Tirez-en une dans un terminal sur la machine qui fait tourner Ponos — elle s'affiche une seule fois, et jamais ici :",
  "The client sends it as the header Authorization: Bearer <key>. “ponos mcp revoke” takes it back.": "Le client l'envoie dans l'en-tête Authorization: Bearer <clé>. « ponos mcp revoke » la retire.",
  "Check that it answers": "Vérifiez qu'il répond",
  "Before you try from the client, make sure the console is reachable at this address.": "Avant d'essayer depuis le client, assurez-vous que la console est joignable à cette adresse.",
  "In the client, the first call to try is “whoami”: it says whose console it is and whether the key reads or writes.": "Dans le client, le premier appel à essayer est « whoami » : il dit de quelle console il s'agit et si la clé lit ou écrit.",
  "Clients that connected:": "Clients connectés :",
  "no live key": "aucune clé active",
  "No client has connected yet.": "Aucun client ne s'est encore connecté.",
  "Connected": "Connecté",
  "To sign in": "À authentifier",
  "Failing": "En échec",
  "MCP servers of the sessions": "Serveurs MCP des sessions",
  "The ones Claude Code holds for the sessions Ponos starts: your own, and those of the project the console runs in.": "Ceux que Claude Code tient pour les sessions que Ponos lance : les vôtres, et ceux du projet dans lequel tourne la console.",
  "Asking Claude Code…": "Interrogation de Claude Code…",
  "Claude Code is not installed on this machine, so there is nothing to list. Install it, then check again.": "Claude Code n'est pas installé sur cette machine : il n'y a rien à lister. Installez-le, puis revérifiez.",
  "Claude Code did not answer. Try “claude mcp list” in a terminal to see why.": "Claude Code n'a pas répondu. Essayez « claude mcp list » dans un terminal pour voir pourquoi.",
  "No MCP server is configured yet.": "Aucun serveur MCP n'est encore configuré.",
  "Add one": "En ajouter un",
  "In a terminal, from the folder of the project that needs it (or with --scope user for all of them):": "Dans un terminal, depuis le dossier du projet qui en a besoin (ou avec --scope user pour tous) :",
  "Replace <name> and <address> with those the service gives. For a server that runs a command: claude mcp add <name> -- npx -y <package>. Then check again here.": "Remplacez <name> et <address> par ceux que le service donne. Pour un serveur qui lance une commande : claude mcp add <name> -- npx -y <package>. Puis revérifiez ici.",
  "What is an MCP?": "C'est quoi un MCP ?",
  "An MCP (Model Context Protocol) is a plug that lets Claude use a tool or a service: read a page, open an issue, drive a browser. Each service offers its own, and Claude uses the ones it is given.": "Un MCP (Model Context Protocol) est une prise qui permet à Claude d'utiliser un outil ou un service : lire une page, ouvrir une issue, piloter un navigateur. Chaque service propose le sien, et Claude utilise ceux qu'on lui branche.",
  "For Ponos it works both ways. The sessions it starts use MCPs: a browser, GitHub, the services a project names.":
    "Pour Ponos, cela marche dans les deux sens. Les sessions qu'il lance utilisent des MCP : un navigateur, GitHub, les services qu'un projet nomme.",
  "And Ponos has one of its own: plugged into Claude, it lets you list your tasks, create one or answer a blocked ticket from a conversation, without opening the console.": "Et Ponos a le sien : branché à Claude, il vous laisse lister vos tâches, en créer une ou répondre à un ticket bloqué depuis une conversation, sans ouvrir la console.",
  "Reading the addresses…": "Lecture des adresses…",
  "Docker detected": "Docker détecté",
  "Docker missing": "Docker absent",
  "The local CI can be turned on.": "La CI locale peut être activée.",
  "Run the local CI before the pull request": "Lancer la CI locale avant la pull request",
  "The project's CI runs on this machine, in Docker, once the session has committed; a red one goes back to the session to be fixed before anything is pushed. The CI on GitHub still runs.":
    "La CI du projet tourne sur cette machine, dans Docker, une fois que la session a commité ; rouge, elle repart vers la session pour être corrigée avant que rien ne soit poussé. La CI de GitHub tourne toujours.",
  "This project's own choice, against the global setting.": "Le choix propre à ce projet, contre le réglage global.",
  "Follows the global setting, in Code and repositories.": "Suit le réglage global, dans Code et dépôts.",
  "CI command": "Commande de CI",
  "Run in each fresh worktree before the session starts, so that it finds its dependencies installed. A command that fails blocks the ticket, without starting a session.":
    "Lancée dans chaque worktree neuf avant la session, pour qu'elle trouve ses dépendances installées. Une commande qui échoue bloque le ticket, sans lancer de session.",
  "Setup command": "Commande de préparation",
  "Ticket id prefix": "Préfixe des ids de ticket",
  "The public id of a ticket is this prefix and a number that follows, like PON-142. The tickets already numbered keep their ids; the next ones take the new prefix.":
    "L’id public d’un ticket est ce préfixe et un numéro qui se suit, comme PON-142. Les tickets déjà numérotés gardent leur id ; les suivants prennent le nouveau préfixe.",
  Prefix: "Préfixe",
  "The tickets without a project share one prefix, which is not changed.":
    "Les tickets sans projet partagent un même préfixe, qui ne se change pas.",
  "Two to six capitals or digits, a letter first, and not another project's.":
    "De deux à six majuscules ou chiffres, une lettre d’abord, et pas celui d’un autre projet.",
  "The tickets ticked « Plan d'abord » start with a session that only plans, and their code waits for your yes. Tick it here for this project's tickets on their first run, from a priority or for some sub-types.":
    "Les tickets cochés « Plan d'abord » commencent par une session qui ne fait que planifier, et leur code attend votre oui. Cochez-la ici pour les tickets de ce projet à leur premier passage, à partir d'une priorité ou pour certains sous-types.",
  "From a priority of": "À partir d'une priorité de",
  "A score from 0 to 100. Empty: no priority plans first.":
    "Un score de 0 à 100. Vide : aucune priorité ne planifie d'abord.",
  "Or of these sub-types": "Ou de ces sous-types",
  "This board has no « Plan d'abord » box to tick by hand: `ponos init` adds it.":
    "Ce board n'a pas de case « Plan d'abord » à cocher à la main : `ponos init` l'ajoute.",
  "Run from the root of the worktree, e.g. `npm ci`. Empty: the repository's `.ponos/setup.sh`, if it has one.":
    "Lancée depuis la racine du worktree, par exemple `npm ci`. Vide : le `.ponos/setup.sh` du dépôt, s'il en a un.",
  "Run from the root of the repository, e.g. `make ci`. Empty: the GitHub workflows, through `act` when it is installed.":
    "Lancée depuis la racine du dépôt, par exemple `make ci`. Vide : les workflows GitHub, avec `act` s'il est installé.",
  "Project notes": "Notes du projet",
  "What sessions learned about this project. A kept note is told to every ticket of the project, after its brief; a proposal comes from a blocked ticket that was answered, then delivered.":
    "Ce que les sessions ont appris sur ce projet. Une note gardée est dite à chaque ticket du projet, après son brief ; une proposition vient d'un ticket bloqué, répondu puis livré.",
  "Proposed by a session": "Proposées par une session",
  "Kept notes": "Notes gardées",
  "No note kept yet.": "Aucune note gardée pour l'instant.",
  "Add a note": "Ajouter une note",
  "A durable fact about the project": "Un fait durable sur le projet",
  "Add": "Ajouter",
  "Ideas on a schedule":
    "Idées planifiées",
  "Ponos can look for ideas for this project on its own, at the times set in the Ideas page's Settings. The button on this page works whatever is set here.":
    "Ponos peut chercher des idées pour ce projet de lui-même, aux heures réglées dans les Réglages de la page Idées. Le bouton de cette page marche quoi qu'on règle ici.",
  "Find ideas for this project on the schedule":
    "Chercher des idées pour ce projet selon le planning",
  "No schedule is set: only the button finds ideas.":
    "Aucun planning n'est réglé : seul le bouton cherche des idées.",
  "This project's own choice, whatever the general settings say.":
    "Le choix propre à ce projet, quoi que disent les réglages généraux.",
  "Follows the general settings.":
    "Suit les réglages généraux.",
  // The accounts of a shared console — see web/accounts.py.
  "Reader": "Lecteur",
  "Member": "Membre",
  "Admin": "Administrateur",
  "sees the board, the tickets and the projects, and changes nothing": "voit le tableau, les tickets et les projets, et ne change rien",
  "writes, launches, answers and validates tickets": "écrit, lance, répond et valide les tickets",
  "also changes the settings, the vault, the forced validation and the accounts": "change aussi les réglages, le coffre, la validation forcée et les comptes",
  "The invitation could not be drawn": "L'invitation n'a pas pu être créée",
  "Invite somebody": "Inviter quelqu'un",
  "Ponos sends no email: copy the link and give it yourself. It makes one account, within a week.": "Ponos n'envoie aucun e-mail : copiez le lien et donnez-le vous-même. Il crée un compte, dans la semaine.",
  "Role of the invitation": "Rôle de l'invitation",
  "Draw a link": "Créer un lien",
  "the invitation": "l'invitation",
  "Copy the link": "Copier le lien",
  "Shown once: the console keeps only what checks it.": "Montré une seule fois : la console ne garde que de quoi le vérifier.",
  "{{name}} is now {{role}}": "{{name}} est désormais {{role}}",
  "The role could not be changed": "Le rôle n'a pas pu être changé",
  "The account could not be deleted": "Le compte n'a pas pu être supprimé",
  "{{name}} has no account any more": "{{name}} n'a plus de compte",
  "The console's own sign-in, in its configuration: the first admin.": "La connexion propre à la console, dans sa configuration : le premier administrateur.",
  "this console's sign-in": "connexion de la console",
  "Role of {{name}}": "Rôle de {{name}}",
  "Delete the account of {{name}}?": "Supprimer le compte de {{name}} ?",
  "Every browser signed in as {{name}} is signed out at once. What they did stays in the tickets' history, under their name.": "Chaque navigateur connecté en tant que {{name}} est déconnecté aussitôt. Ce qui a été fait reste dans l'historique des tickets, sous ce nom.",
  "Delete the account": "Supprimer le compte",
  "Delete the account of {{name}}": "Supprimer le compte de {{name}}",
  "The invitation could not be withdrawn": "L'invitation n'a pas pu être retirée",
  "A link for a {{role}}": "Un lien pour un {{role}}",
  "drawn {{when}}, good until {{until}}": "créé {{when}}, valable jusqu'au {{until}}",
  "Withdraw": "Retirer",
  "Who has an account": "Qui a un compte",
  "What each of them writes on a ticket from the console is signed with their name.": "Ce que chacun écrit sur un ticket depuis la console est signé de son nom.",
  "Nobody else has an account yet.": "Personne d'autre n'a encore de compte.",
  "Links not taken yet": "Liens pas encore utilisés",
  "“{{name}}” is ready. Paste this address into the tool — it is shown once.": "« {{name}} » est prêt. Colle cette adresse dans l'outil — elle n'est montrée qu'une fois.",
  "Copy the address": "Copier l'adresse",
  "From outside this machine, replace the start of the address by the one the tool can reach: the public address, or the Tailscale Funnel one.": "Depuis l'extérieur de cette machine, remplace le début de l'adresse par celui que l'outil peut joindre : l'adresse publique, ou celle de Tailscale Funnel.",
  "Done": "Terminé",
  "New trigger": "Nouveau déclencheur",
  "Templates take their values from the JSON received: {{title}}, {{url}}. {{either}} takes the first one that is filled in.": "Les gabarits puisent dans le JSON reçu : {{title}}, {{url}}. {{either}} prend le premier qui est rempli.",
  "Name": "Nom",
  "Tool": "Outil",
  // A project's settings: what it is (project-identity.tsx), and the titles of the tab.
  "Automations": "Automatisations",
  "Danger zone": "Zone sensible",
  "Saved, its repository and its local folder are forgotten: its tickets come back as a document.":
    "Une fois enregistré, son dépôt et son dossier local sont oubliés : ses tickets reviennent sous forme de document.",
  "Say where its code is in the card below: the type is saved with it.":
    "Indiquez où est son code dans la carte ci-dessous : le type s’enregistre avec.",
  "GitHub repository": "Dépôt GitHub",
  "Open the repository": "Ouvrir le dépôt",
  "Set by an administrator, who alone can change it.":
    "Fixé par un administrateur, qui seul peut le changer.",
  "Archive or delete": "Archiver ou supprimer",
  "Archive the project": "Archiver le projet",
  "Back in the list and the pickers; its ideas and its schedules start again.":
    "De retour dans la liste et les sélecteurs ; ses idées et ses récurrences reprennent.",
  "It leaves the console for good. What becomes of its tickets is asked first.":
    "Il quitte la console pour de bon. Le sort de ses tickets est demandé avant.",
  "The tickets without a project go here: it can be neither archived nor deleted.":
    "Les tickets sans projet arrivent ici : il ne peut être ni archivé ni supprimé.",
  "Project": "Projet",
  "Arrives as": "Arrive en",
  "Draft": "Brouillon",
  "Ready": "Prêt",
  "Priority (0–100)": "Priorité (0–100)",
  "Tickets an hour, at most": "Tickets par heure, au plus",
  "A Ready ticket starts a session at once, on text anybody could have sent to the tool. Keep Draft unless you trust the source.": "Un ticket Prêt lance une session aussitôt, sur un texte que n'importe qui a pu envoyer à l'outil. Garde Brouillon sauf si tu fais confiance à la source.",
  "Title template": "Gabarit du titre",
  "Brief template": "Gabarit du brief",
  "Create the trigger": "Créer le déclencheur",
  "{{count}} tickets": "{{count}} tickets",
  "Revoked": "Révoquée",
  "Revoke": "Révoquer",
  "Incoming triggers": "Déclencheurs entrants",
  "A tool — Sentry, GitHub Actions, PagerDuty, anything that posts JSON — calls an address, and a ticket is born. The same event twice makes one ticket; a key makes a limited number an hour; a revoked key answers 404.": "Un outil — Sentry, GitHub Actions, PagerDuty, tout ce qui poste du JSON — appelle une adresse, et un ticket naît. Le même événement deux fois n'en fait qu'un ; une clé en crée un nombre limité par heure ; une clé révoquée répond 404.",
  "Keys": "Clés",
  "No trigger yet.": "Aucun déclencheur pour l'instant.",
  "Reading the triggers…": "Lecture des déclencheurs…",
  "Browser for external tickets": "Navigateur des tickets externes",
  "Ponos's own browser is Chromium driven by Playwright on this machine, one profile per project, and it signs in with the logins of the vault without the model ever seeing their password. It needs the `browser` extra (`pip install playwright`, then `python -m playwright install chromium`). Claude in Chrome acts in your own Chrome.": "Le navigateur de Ponos est un Chromium piloté par Playwright sur cette machine, un profil par projet, qui se connecte avec les logins du coffre sans que le modèle voie jamais leur mot de passe. Il demande l'extra `browser` (`pip install playwright`, puis `python -m playwright install chromium`). Claude in Chrome agit dans votre propre Chrome.",
  "Browser of external tickets": "Navigateur des tickets externes",
  "A diagnostic ticket investigates « X does not work » without changing anything, then writes the tickets that fix it. It always reads the repository and Ponos; declare here what else it may read.":
    "Un ticket Diagnostic enquête sur « X ne marche pas » sans rien modifier, puis écrit les tickets qui le corrigent. Il lit toujours le dépôt et Ponos ; déclarez ici ce qu'il peut lire d'autre.",
  "Fix tickets straight to Ready": "Tickets de correction directement en Prêt",
  "They start as soon as the diagnostic is closed, each after the ones it depends on.":
    "Ils partent dès que le diagnostic est fermé, chacun après ceux dont il dépend.",
  "Off: they are created as drafts, for you to read before they run.":
    "Désactivé : ils sont créés en brouillon, pour que vous les relisiez avant qu'ils tournent.",
  "Admin MCP servers": "Serveurs MCP d'administration",
  "Their names in `claude mcp list`, separated by commas. Only their tools that read are called.":
    "Leurs noms dans `claude mcp list`, séparés par des virgules. Seuls leurs outils de lecture sont appelés.",
  "Production addresses": "Adresses de production",
  "Read with GET requests only, separated by commas.": "Lues en requêtes GET seulement, séparées par des virgules.",
  "SSH hosts": "Hôtes SSH",
  "Read-only commands only. The vault entry holds what opens the machine; empty, the keys this machine already has.":
    "Des commandes de lecture seulement. L'entrée du coffre porte ce qui ouvre la machine ; vide, les clés que cette machine a déjà.",
  "SSH address": "Adresse SSH",
  "Vault entry": "Entrée du coffre",
  "What it is": "Ce que c'est",
  "the console": "la console",
  "Remove this host": "Retirer cet hôte",
  "Add a host": "Ajouter un hôte",
  "What a project uses when its settings do not say; a ticket names the other one with a line `Browser: chrome` or `Browser: ponos` in its body.": "Ce qu'utilise un projet dont les réglages ne disent rien ; un ticket nomme l'autre par une ligne `Browser: chrome` ou `Browser: ponos` dans sa description.",
  "Ponos's browser": "Navigateur de Ponos",
  "Claude in Chrome": "Claude in Chrome",
  "Without a window": "Sans fenêtre",
  "Off: Chromium opens a visible window, to watch a session or to debug one. It needs a display.": "Désactivé : Chromium ouvre une fenêtre visible, pour regarder une session ou la déboguer. Il faut un écran.",
  "signed in by Ponos's browser": "connexion par le navigateur de Ponos",
  "sign-in failed": "connexion échouée",
  "sign-in stopped on a second factor": "connexion arrêtée sur un deuxième facteur",
  "sign-in refused": "connexion refusée",
  "Site (sign-in page)": "Site (page de connexion)",
  "Ponos's browser signs in here with it, and types it on no other site.": "Le navigateur de Ponos s'y connecte avec, et ne le tape sur aucun autre site.",
  "The site could not be changed": "Le site n'a pas pu être modifié",
  "Site of {{name}}": "Site de {{name}}",
  "site changed": "site modifié",
  removed: "retiré",
  "Site (optional)": "Site (facultatif)",
  "Where it is managed or renewed — a dashboard, a settings page.": "Là où elle se gère ou se renouvelle — un tableau de bord, une page de réglages.",
  "Its sessions see it as {{variable}}.": "Ses sessions la reçoivent en {{variable}}.",
  "Open {{site}} in a new tab": "Ouvrir {{site}} dans un nouvel onglet",
  "This is not the address of a site: it starts with https:// (or http://), like https://dokploy.example.com.":
    "Ce n'est pas l'adresse d'un site : elle doit commencer par https:// (ou http://), comme https://dokploy.example.com.",
  "Site": "Site",
  "Browser": "Navigateur",
  "Where this project's external tickets act. Ponos's browser keeps one profile per project and signs in with the vault's logins without the model seeing their password; a second factor or a CAPTCHA is finished here, by you.": "Là où agissent les tickets externes de ce projet. Le navigateur de Ponos garde un profil par projet et se connecte avec les logins du coffre sans que le modèle voie leur mot de passe ; un deuxième facteur ou un CAPTCHA se termine ici, par vous.",
  "Not installed on this machine: {{why}}. External tickets use Claude in Chrome until it is (ponos doctor).": "Pas installé sur cette machine : {{why}}. Les tickets externes passent par Claude in Chrome en attendant (ponos doctor).",
  "Signed in to": "Connecté à",
  "No site yet.": "Aucun site pour l'instant.",
  "Reset the profile of {{project}}?": "Réinitialiser le profil de {{project}} ?",
  "Its cookies are deleted: every site is signed out, and the next ticket signs in again.": "Ses cookies sont effacés : chaque site est déconnecté, et le prochain ticket se reconnecte.",
  "Reset": "Réinitialiser",
  "The profile could not be reset": "Le profil n'a pas pu être réinitialisé",
  "Every site of {{project}} is signed out": "Tous les sites de {{project}} sont déconnectés",
  "Sign in here": "Se connecter ici",
  "Opens the address in a browser on this project's profile, which you drive below: what you sign in to stays for its tickets.": "Ouvre l'adresse dans un navigateur sur le profil de ce projet, que vous pilotez ci-dessous : ce à quoi vous vous connectez reste pour ses tickets.",
  "Open the page": "Ouvrir la page",
  "The browser could not be opened": "Le navigateur n'a pas pu être ouvert",
  "The browser did not take it": "Le navigateur ne l'a pas pris",
  "Opened here": "Ouvert ici",
  "Ticket {{ticket}}": "Ticket {{ticket}}",
  "Stopped on {{what}}": "Arrêté sur {{what}}",
  "What the browser shows": "Ce que montre le navigateur",
  "Text to type where the cursor is": "Texte à taper là où est le curseur",
  "Type it": "Taper",
  "Press Enter": "Entrée",
  "Done, close it": "Terminé, le fermer",
  // The Skills page (components/console/skills-page.tsx).
  "The skill was not saved": "La skill n'a pas été enregistrée",
  "Skill name": "Nom de la skill",
  "skill-name": "nom-de-la-skill",
  "What it is for": "À quoi elle sert",
  "What it is for, and when Claude should use it.": "À quoi elle sert, et quand Claude doit l'utiliser.",
  "SKILL.md": "SKILL.md",
  "All the sessions": "Toutes les sessions",
  "Only some projects": "Certains projets seulement",
  "Files beside the SKILL.md": "Fichiers à côté du SKILL.md",
  "Remove {{name}}": "Retirer {{name}}",
  "Attach files": "Joindre des fichiers",
  "Files can be attached once the skill is saved.": "Les fichiers se joignent une fois la skill enregistrée.",
  Active: "Active",
  Inactive: "Inactive",
  "{{count}} file(s)": "{{count}} fichier(s)",
  "The repository of {{projects}} already has this skill: the repository's wins, this one is not placed there.":
    "Le dépôt de {{projects}} a déjà cette skill : celle du dépôt gagne, celle-ci n'y est pas posée.",
  Disable: "Désactiver",
  Enable: "Activer",
  "Delete {{name}}": "Supprimer {{name}}",
  "The skill and its files are deleted. The next sessions no longer receive it.":
    "La skill et ses fichiers sont supprimés. Les prochaines sessions ne la reçoivent plus.",
  "Skill deleted": "Skill supprimée",
  "Skill imported": "Skill importée",
  "Import a folder": "Importer un dossier",
  "Import a .zip": "Importer un .zip",
  "New skill": "Nouvelle skill",
  "The Claude Code skills Ponos gives its sessions. Each is put in the worktree of a ticket under .claude/skills, for every session or for some projects. The ones for every session also go to the console's assistant, in its workspace.":
    "Les skills Claude Code que Ponos donne à ses sessions. Chacune est posée dans le worktree d'un ticket, sous .claude/skills, pour toutes les sessions ou pour certains projets. Celles de toutes les sessions vont aussi à l'assistant de la console, dans son dossier de travail.",
  "No skill yet.": "Aucune skill pour l'instant.",
  "In the repositories": "Dans les dépôts",
  "Skills the projects' repositories already hold. Read only: they are changed in their repository.":
    "Les skills que les dépôts des projets ont déjà. En lecture seule : elles se changent dans leur dépôt.",
  "Guards": "Garde-fous",
  "None.": "Aucun.",
  "Refused before the tool runs, with the reason given to the agent. The file's rules and this repository's own (.ponos.toml).":
    "Refusé avant que l'outil s'exécute, avec la raison donnée à l'agent. Les règles du fichier et celles de ce dépôt (.ponos.toml).",
  "Refused before the tool runs, with the reason given to the agent. The file's rules; add this repository's own in its .ponos.toml.":
    "Refusé avant que l'outil s'exécute, avec la raison donnée à l'agent. Les règles du fichier ; ajoutez celles de ce dépôt dans son .ponos.toml.",
  "Read only": "Lecture seule",
  "Forbidden": "Interdits",
  "Forbidden commands": "Commandes interdites",
  "Push to the default branch": "Push sur la branche par défaut",
  "Force push": "Push forcé",
  "Branch deletion": "Suppression de branche",
  "refused": "refusé",
  "allowed": "autorisé",
  "Latest refusals": "Derniers refus",
  "Nothing refused yet.": "Rien de refusé pour l'instant.",
  // The Export & import page — transfer-page.tsx.
  "config.toml, without its secrets": "config.toml, sans ses secrets",
  "and their own settings: validation, models, rights": "et leurs réglages : validation, modèles, droits",
  "the standing context and the agents": "le contexte permanent et les agents",
  "Memories": "Mémoires",
  "every scope": "toutes portées",
  "Goals": "Objectifs",
  "Recurrences": "Récurrences",
  "imported switched off": "importées désactivées",
  "Ideas": "Idées",
  "Skills": "Skills",
  "and their files": "et leurs fichiers",
  "Tickets": "Tickets",
  "mission, result, journal, status, comments and history": "mission, résultat, journal, statut, commentaires et historique",
  "Conversations": "Conversations",
  "with the assistant": "avec l'assistant",
  "Settings": "Réglages",
  "Projects": "Projets",
  "Context": "Contexte",
  "{{name}} downloaded.": "{{name}} téléchargé.",
  "Export": "Exporter",
  "This Ponos in one archive, to import on another machine, after a reinstallation, or to keep.":
    "Ce Ponos dans une archive, à importer sur une autre machine, après une réinstallation, ou à garder.",
  "Never exported, whatever is ticked: the vault and every secret — API keys, tokens, passwords, session cookies. The archive lists their names only, to know what to type again.":
    "Jamais exportés, quoi qu'on coche : le coffre-fort et tous les secrets — clés d'API, jetons, mots de passe, cookies de session. L'archive n'en liste que les noms, pour savoir quoi ressaisir.",
  "Exporting…": "Export…",
  "{{imported}} imported, {{ignored}} already here": "{{imported}} importés, {{ignored}} déjà là",
  "{{count}} in the archive — {{imported}} to import, {{ignored}} already here":
    "{{count}} dans l'archive — {{imported}} à importer, {{ignored}} déjà là",
  "{{count}} conflict, left as it is here:": "{{count}} conflit, laissé tel qu'il est ici :",
  "{{count}} conflicts, left as they are here:": "{{count}} conflits, laissés tels qu'ils sont ici :",
  "To type again, in Context → Vault or the settings:": "À ressaisir, dans Contexte → Coffre-fort ou les réglages :",
  "Importing…": "Import…",
  "Replace and import": "Remplacer et importer",
  "Import": "Importer",
  "An archive of Ponos's Export. Nothing starts on its own: ready and running tickets arrive as drafts, recurrences switched off.":
    "Une archive de l'Export de Ponos. Rien ne se lance tout seul : les tickets prêts et en cours arrivent en brouillon, les récurrences désactivées.",
  "Drop a ponos-export-….zip here": "Déposez ici un ponos-export-….zip",
  "Choose a file": "Choisir un fichier",
  "Exported by Ponos {{version}} on {{date}}.": "Exporté par Ponos {{version}} le {{date}}.",
  "How": "Comment",
  "Merge": "Fusionner",
  "add what is missing, replace nothing; conflicts are left as they are":
    "ajouter ce qui manque, ne rien remplacer ; les conflits restent tels quels",
  "empty the ticked categories first; the database is copied beside itself before":
    "vider d'abord les catégories cochées ; la base est copiée à côté d'elle avant",
  "Replace what this Ponos holds?": "Remplacer ce que contient ce Ponos ?",
  "The ticked categories are emptied, then filled with the archive's. A copy of the database is taken first.":
    "Les catégories cochées sont vidées, puis remplies avec celles de l'archive. Une copie de la base est prise avant.",
  "Imported. Nothing was started: move the tickets and switch the recurrences back on yourself.":
    "Importé. Rien n'a été lancé : déplacez vous-même les tickets et réactivez les récurrences.",
  "The database as it was:": "La base telle qu'elle était :",
  "Spending limits":
    "Plafonds de dépense",
  "Ceilings in dollars. The amounts are the ones the Claude CLI reports: on a subscription, they are not necessarily what you pay.":
    "Des plafonds en dollars. Les montants sont ceux que le CLI Claude affiche : avec un abonnement, ce n'est pas forcément ce que vous payez.",
  "Most a day may cost":
    "Coût maximal d'une journée",
  "In dollars. Past it, nothing new starts until midnight; you are told at 80 % and when it is reached. Empty: no limit.":
    "En dollars. Au-delà, rien de nouveau ne démarre avant minuit ; vous êtes prévenu à 80 % puis quand il est atteint. Vide : sans plafond.",
  "Most a session may cost":
    "Coût maximal d'une session",
  "In dollars. Handed to each session, which stops cleanly at it. Empty: no limit.":
    "En dollars. Donné à chaque session, qui s'arrête proprement à ce montant. Vide : sans plafond.",
  "no limit":
    "sans plafond",
  "No daily limit: nothing stops a day that runs away.":
    "Aucun plafond par jour : rien n'arrête une journée qui s'emballe.",
  "No spending limit: nothing stops a day or a session that runs away.":
    "Aucun plafond de dépense : rien n'arrête une journée ou une session qui s'emballe.",
  "Proposed daily limit: ${{proposed}} — the highest ordinary day of the last 30 (${{highest}}) plus 20 %, rounded up to the next $5.":
    "Plafond par jour proposé : {{proposed}} $ — la journée ordinaire la plus chère des 30 derniers jours ({{highest}} $) plus 20 %, arrondie aux 5 $ supérieurs.",
  "Days with spending counted: {{days}}. Outliers set aside, above ${{fence}}: {{discarded}}.":
    "Journées avec dépense comptées : {{days}}. Journées aberrantes écartées, au-dessus de {{fence}} $ : {{discarded}}.",
  "Not enough history to propose a daily limit yet.":
    "Pas encore assez d'historique pour proposer un plafond par jour.",
}
