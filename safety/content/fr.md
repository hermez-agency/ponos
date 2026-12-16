---
name: Sécurité
title: Ce qui protège ton code — et tes comptes — quand Claude Code travaille seul
description: Ponos fait travailler Claude Code sans personne pour le surveiller : le cadre est donc écrit dans le code plutôt que demandé dans un prompt. Rien n'est fusionné ni publié sans ton oui, un worktree jetable par ticket, des hooks qui refusent les actions interdites, des clés jamais dans le ticket, une console sur 127.0.0.1 — et ce qu'il ne garantit pas.
---
Un agent de code qui travaille pendant que tu dors n'est utile que si ce qu'il fait pendant ce temps peut se défaire. La réponse de Ponos n'est pas « fais confiance au modèle » : chaque ticket te revient avant que quoi que ce soit quitte ta machine, et les règles qui comptent sont appliquées par le programme, là où une session ne peut pas les négocier. Les voici une par une, ce qu'elles font vraiment, et où elles s'arrêtent.

## Rien ne part sans ton oui

Une fusion, un post, un e-mail : le runner n'en fait aucun tant qu'une personne n'a pas passé le ticket en *Validé*. Une session ne peut pas y mettre un ticket, et aucune clé de configuration ne fusionne une pull request comme `open_pull_request` en ouvre une — [merging is the only gesture](https://the-ponos.app/docs/tickets/#merging-is-the-only-gesture) (en anglais).

- **Valider, c'est valider le commit que tu as lu.** La tête de la pull request est notée quand le ticket passe *À relire*. Si un autre commit est arrivé depuis, Ponos ne fusionne pas : le ticket revient *À relire*, son commentaire nomme les deux commits, et ton prochain *Validé* porte sur le nouveau.
- **Un check rouge n'est jamais fusionné.** Avant chaque fusion, le runner lit les checks de la pull request : un job en échec bloque le ticket et le nomme, un job encore en cours le laisse en *Validé* jusqu'à la fin. Ponos ne demande jamais à GitHub une fusion automatique (`--auto`) : une fusion qui tombe en silence vingt minutes plus tard est une fusion que personne n'a regardée — [Validated, and what it sets off](https://the-ponos.app/docs/tickets/#validated-and-what-it-sets-off) (en anglais).
- **Une publication est préparée, pas publiée.** Le post ou l'e-mail est écrit dans le ticket, mot pour mot ; il part quand tu le valides, pas avant.

{{shot use-cases/code | La fenêtre du ticket dans la console Ponos, À relire : son résultat liste les fichiers modifiés et donne le lien de la pull request, CI verte, coût 0,84 $. | Un ticket de code revenu *À relire* : ce qui a changé, la pull request et sa CI. Rien n'est fusionné tant que tu ne l'as pas passé en *Validé*.}}

## Un worktree jetable par ticket

- **Ton dépôt n'est jamais touché.** Chaque ticket a son propre `git worktree`, sur sa propre branche. Ta copie de travail, tes fichiers non commités et ta branche courante restent exactement comme tu les as laissés, et deux tickets d'un même projet avancent en même temps.
- **L'agent commite, le runner publie.** Pousser la branche et ouvrir la pull request viennent après, une fois qu'il y a des commits — jamais depuis la session.
- **Un ticket qui n'est pas du code ne pousse rien.** Une rédaction, une action externe, une publication ou un diagnostic n'a pas de branche : chaque `git push` et chaque `gh pr create` que sa session tente est refusé.
- **Un ticket en échec ne fait tomber que lui.** Son worktree est gardé pour l'autopsie, et la session se rouvre exactement où elle s'est arrêtée (`claude --resume`) — [what protects your code](https://the-ponos.app/docs/safety/#what-protects-your-code) (en anglais).

## Des garde-fous dans le code, pas dans le prompt

Ce qu'un prompt demande, une session peut l'oublier ; ce qu'un hook `PreToolUse` de Claude Code refuse, elle ne peut pas. Avant chaque outil, Ponos confronte l'appel aux `[guards]` de ton `config.toml` et du `.ponos.toml` du projet — lu sur la branche de base, pas sur celle du ticket : la branche qui réécrit les règles n'est pas celle qui les applique.

```toml
# .ponos.toml, à la racine du dépôt
[guards]
read_only = ["LICENSE", "**/package.json"]
forbidden = [".env", "secrets/**"]
commands = ["terraform\\s+destroy"]
```

Des chemins lus mais jamais écrits, des chemins ni lus ni écrits, des commandes cherchées dans chaque appel Bash, et trois gestes git — un push sur la branche par défaut, un push forcé, la suppression d'une branche — refusés sauf si `allow_git` les nomme. L'agent reçoit la raison et change de méthode ; le refus s'écrit dans le journal du ticket, et les réglages du projet listent les règles et les derniers refus.

{{shot safety/guards | La carte Garde-fous des réglages d'un projet dans la console Ponos : chemins en lecture seule et interdits, commandes interdites, gestes git refusés, et les derniers refus avec leur ticket. | Les garde-fous d'un projet, et ce qu'ils ont refusé : un push sur `main`, une écriture dans `.env`, un push forcé, une modification de `package.json` — chacun arrêté avant que l'outil ne tourne.}}

## Tes clés ne passent jamais par un ticket

Un ticket est une page du tableau, un prompt, une transcription et parfois une pull request — le pire endroit pour un jeton. Les clés restent donc là où elles vivent déjà : le trousseau GNOME, `pass`, Bitwarden, l'environnement, ou le coffre de Ponos (*Contexte → Coffre-fort*), où chaque entrée est scellée à part en AES-256-GCM, sous une clé gardée hors du fichier.

- **Un projet reçoit les clés qui lui sont accordées, et aucune autre.** Elles arrivent à ses sessions en variables d'environnement ; le prompt donne leurs noms, jamais leurs valeurs. Les variables de Ponos lui-même ne sont jamais données à un projet.
- **Une valeur lue est une valeur masquée.** Chaque valeur lue — et chaque valeur du coffre de Ponos, donnée ou non — est remplacée par `••••` avant de sortir : commentaires, résultats, transcriptions, journal, Telegram et Slack, réponses de la console, ce qui est passé à `gh` pour une pull request.
- **La console prévient avant que tu en colles une.** Un message qui ressemble à un jeton est retenu une fois, avec la raison, avant de devenir un commentaire — [keys a ticket may use](https://the-ponos.app/docs/configuration/#keys-a-ticket-may-use-the-vault) (en anglais).

{{shot safety/vault | L'onglet Coffre-fort de la console Ponos : quatre entrées, chacune avec son nom de variable, les projets qui la reçoivent et sa description, sans aucune valeur affichée. | Le coffre de Ponos : quel projet reçoit quelle clé. Une valeur n'est jamais réaffichée — remplacée ou révoquée, jamais relue.}}

## Une console qui reste sur ta machine

Tout ce qui peut parler à la console peut lancer une session Claude Code en ton nom : sa porte est donc étroite exprès — [what is behind that port](https://the-ponos.app/docs/console/#what-is-behind-that-port) (en anglais).

- **Elle écoute sur `127.0.0.1`.** Liée à une autre adresse sans jeton ni connexion, elle refuse plutôt que de servir, et un mot de passe ou un jeton faux fait attendre plus longtemps l'essai suivant.
- **Host et Origin sont vérifiés.** L'en-tête `Host` doit nommer l'adresse par laquelle on a joint la console — ce qui empêche une page hostile de faire pointer son propre domaine sur 127.0.0.1 — et une écriture exige un en-tête qu'un formulaire d'une autre origine ne peut pas poser, depuis une page de l'origine de la console.
- **Depuis ton téléphone, par Tailscale — jamais Funnel.** `tailscale serve` relaie la console à l'intérieur de ton tailnet seulement ; une requête arrivée par Funnel n'atteint que les routes du connecteur MCP, rien d'autre. La seule porte que `ponos tailscale` ouvre sur Internet est ce connecteur pour Claude, derrière sa connexion OAuth — [from your phone, and from Claude](https://the-ponos.app/docs/console/#from-your-phone-and-from-claude-ponos-tailscale) (en anglais).

## Les actions externes : un journal, et l'arrêt au premier doute

Un ticket qui agit hors de tout dépôt — une zone DNS, les réglages d'un service — reçoit trois règles en plus des autres : **s'arrêter au premier doute** (un compte dont il n'est pas sûr, une valeur que le ticket ne donne pas, un écran qui ne ressemble pas à ce que dit le ticket), faire ce que le ticket demande et rien d'irréversible qu'il ne nomme pas, et rendre le journal de ce qui a vraiment été fait : chaque action, où, la valeur avant et après, la preuve, et ce qui a été vérifié ensuite.

Un ticket ambigu n'est pas deviné non plus : il s'arrête sur une question — oui ou non, un choix, ou une réponse libre — à laquelle tu réponds depuis ton téléphone. Et un ticket interrompu au milieu d'une publication n'est jamais refait en silence : il s'arrête et demande si la chose est partie.

{{shot use-cases/external-action | La fenêtre du ticket dans la console Ponos, Terminé : son résultat est un tableau de trois enregistrements DNS avec leur valeur avant, après, et la vérification qu'ils répondent. | Le résultat d'une action externe : chaque enregistrement, avant et après, et comment il a été vérifié.}}

## Ce que Ponos ne garantit pas

- **Ce n'est pas un bac à sable.** Les sessions tournent en `bypassPermissions` par défaut — personne n'est là pour approuver une commande — : dans son worktree, une session peut lancer tout ce que ton utilisateur peut lancer. L'isolement, c'est le worktree et les garde-fous, pas un conteneur.
- **Les garde-fous sont un filet, pas une prison.** Une commande Bash peut écrire un fichier de cent façons ; le hook repère les gestes courants. Un hook qui ne peut pas lire ses règles laisse la session continuer plutôt que d'arrêter le ticket.
- **Un worktree ne protège pas un compte sur lequel la machine peut écrire.** Une publication ou une action externe se sert des accès que la machine a déjà — un serveur MCP, une CLI connectée, une clé. Lis le ticket avant de le valider : valider, c'est la frontière de confiance.
- **Masquer ne dé-pousse rien.** Une clé commitée dans une branche reste dans son historique, et une valeur de moins de six caractères est trop courte pour être masquée — elle n'est donc pas donnée à une session du tout.
- **Tu peux couper ton propre oui.** La *Relecture* peut valider un type de ticket, un projet ou un ticket sans t'attendre ; elle est coupée par défaut — [validated without waiting](https://the-ponos.app/docs/tickets/#review-validated-without-waiting-for-you) (en anglais). Le ticket qui répare un `main` rouge est fusionné sans attendre, une fois sa CI entièrement verte.
- **CI verte veut dire : les checks que tu as.** Un dépôt sans CI est fusionné sur ton seul oui, et une fusion faite à la main, c'est à ton dépôt de l'arrêter : protège aussi la branche `main`.

## FAQ

### Claude Code peut-il pousser sur main à travers Ponos ?
Pas par défaut : un push sur la branche par défaut, un push forcé et la suppression d'une branche sont refusés par un hook avant que la commande ne tourne, sauf si ta configuration les autorise. Et le runner ne pousse que la branche du ticket, puis fusionne sa pull request une fois que tu l'as validée.

### Que se passe-t-il si la pull request change après ma relecture ?
Elle n'est pas fusionnée. Le runner compare la tête de la pull request à celle notée quand le ticket est passé en relecture ; si elles diffèrent, le ticket revient *À relire* en nommant les deux commits, et ton prochain *Validé* porte sur le nouveau.

### Un ticket voit-il mes clés d'API ?
Une session voit les clés accordées à son projet, en variables d'environnement, et son prompt ne fait que les nommer. Chaque valeur lue est masquée avant d'atteindre le ticket, la console, ton téléphone ou une pull request.

### Puis-je ouvrir la console depuis mon téléphone sans l'exposer ?
Oui : `tailscale serve` la relaie dans ton tailnet, ou un tunnel `ssh -L` fait de même depuis un terminal. Une requête arrivée par Tailscale Funnel n'obtient aucune page de la console, seulement le connecteur MCP pour Claude, derrière sa connexion.

### Peut-on le laisser tourner sans surveillance ?
Il est fait pour ça, dans les limites ci-dessus : rien ne sort de tes dépôts ni de tes comptes sans ton oui, une session qui doute s'arrête et demande, et un ticket en échec ne fait tomber que lui. Ce qu'il ne fait pas, c'est enfermer la session : lance-le sous un utilisateur dont tu lui confierais les accès.
