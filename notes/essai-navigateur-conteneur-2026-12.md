# Essai : Chromium + Playwright MCP dans un conteneur (PON-739, 10/12/2026)

Ticket 1/7 du plan « Ponos en conteneur ». L'essai est dans
`docker/browser-spike/` ; ce compte rendu dit ce qui marche, ce qui casse,
les options retenues, les mesures, et ce que ça change aux tickets 2 à 7.

Versions : Debian bookworm, Chromium 156.0.8078.129 (paquet Debian),
`@playwright/mcp` 0.0.86 (Playwright 1.66 alpha), Node 22, TigerVNC 1.12
(`Xvnc`), XFCE 4.18, noVNC 1.3 et websockify 0.10 (paquets Debian). Docker
29.10, sur la machine de Salvador.

## Verdict

L'architecture tient. Un Chromium affiché sur l'écran virtuel, lancé par
Playwright MCP sur un profil persistant, se pilote depuis Claude Code comme
depuis un autre client MCP ; une personne le voit en direct par noVNC et
prend la main (souris, clavier, accents, copier-coller dans les deux sens) ;
les cookies survivent à l'arrêt et à la recréation du conteneur ; deux
utilisateurs du même profil sont refusés avec un message net. Un seul vrai
piège, corrigé dans l'essai : le verrou orphelin d'un conteneur tué (voir
plus bas). Reste à faire : la connexion réelle à LinkedIn et X, avec
Salvador.

## Les options qui marchent

`--browser` seul ne suffit pas dans une image Debian :

| Lancement | Résultat |
| --- | --- |
| `--browser chrome` | `Chromium distribution 'chrome' is not found at /opt/google/chrome/chrome` — il faut Google Chrome (amd64 seulement) |
| `--browser chromium` | `Browser "chrome-for-testing" is not installed` — il faut le téléchargement de Playwright (`npx @playwright/mcp install-browser chrome-for-testing`) |
| `--browser chromium --executable-path /usr/bin/chromium` | marche |

Retenu : le Chromium de Debian (mises à jour de sécurité par apt, amd64 et
arm64), décrit dans `playwright-mcp.json` et lancé par

```sh
playwright-mcp --config /opt/spike/playwright-mcp.json \
  --user-data-dir /data/profiles/<profil> --output-dir /tmp/mcp-output
```

avec `DISPLAY=:1` et dans la configuration `browserName: chromium`,
`executablePath: /usr/bin/chromium`, `headless: false`,
`args: [--start-maximized, --disable-blink-features=AutomationControlled]`,
`ignoreDefaultArgs: [--enable-automation]` et surtout
`contextOptions.viewport: null`. Sans ce dernier, la page reste en 1018×768
dans une fenêtre plein écran : la personne qui reprend la main voit une page
tronquée. `navigator.webdriver` vaut déjà `false` avec Playwright MCP 0.0.86
sans aucune option : les deux réglages anti-automatisation sont redondants,
gardés par prudence.

Transport : **stdio** (`docker exec -i <conteneur> /opt/spike/mcp.sh`) — un
serveur par session, qui ferme le navigateur en partant. En HTTP (`--port`),
une session cliente qui ne se termine pas garde le navigateur ouvert, et tout
autre client du même serveur est refusé jusqu'au redémarrage du serveur.

## Ce qui a été vérifié

1. **Image** : construite en 2 min 30. Voir les mesures.
2. **Chromium affiché** sur `Xvnc :1` (1600×1000), fenêtre maximisée, dans le
   bureau XFCE.
3. **Pilotage** : depuis Claude Code (`claude -p --mcp-config`, serveur en
   stdio) — formulaire httpbin rempli (texte, bouton radio, case), envoyé, JSON
   de réponse relu, cookie posé et relu : 23 s. Depuis deux autres clients :
   l'inspecteur MCP (`@modelcontextprotocol/inspector --cli`, liste des 25
   outils) et un client Python d'une cinquantaine de lignes, en HTTP comme en
   stdio (navigation, `browser_snapshot`, `browser_evaluate`). Rien ne dépend
   de Claude.
4. **noVNC** : le bureau s'ouvre dans un navigateur, on voit la session agir.
   Pendant qu'une session tenait la page, clic dans un champ et frappe au
   clavier, collage d'un texte posé dans le presse-papiers de noVNC (Ctrl+V
   dans la page), copie d'un texte de la page relue dans le panneau de noVNC ;
   la session a ensuite relu les trois valeurs. Les accents (é à ç € ù),
   envoyés comme de vraies touches, arrivent intacts. Le presse-papiers passe
   par `vncconfig -nowin`, lancé à côté de `Xvnc`.
5. **Persistance** : un cookie (`Max-Age` 30 jours) relu après
   `docker stop`/`start`, puis après `docker rm` et un nouveau conteneur sous
   un autre nom d'hôte. Dans les deux sens entre un Chromium ouvert à la main
   (lanceur du bureau, `--password-store=basic` comme Playwright) et une
   session.
6. **Verrou** : voir la section suivante.
7. **Mesures** : voir plus bas.

## Le verrou d'un profil

- Deux serveurs MCP sur le même profil, ou un Chromium ouvert à la main puis
  une session : le second est refusé tout de suite (moins de 5 s) par
  `Error: Browser is already in use for /data/profiles/test, use --isolated to
  run multiple instances of the same browser`. Même message pour un second
  client du même serveur HTTP.
- Une session qui tient le profil et une personne qui ouvre le lanceur : la
  fenêtre s'ouvre dans le navigateur de la session (Chromium transmet à
  l'instance déjà ouverte), sans erreur.
- **Le piège** : Chromium nomme son verrou d'après le nom d'hôte
  (`SingletonLock -> spike-other-392`). Un conteneur tué navigateur ouvert,
  puis recréé (autre nom d'hôte, comme après `docker compose up` sur une
  nouvelle image), et Chromium croit le profil pris par « another computer » :
  il ouvre sur l'écran une boîte « Unlock Profile and Relaunch / Quit » et
  attend un clic. La session MCP reste suspendue sans aucune erreur (coupée
  par mon délai de 2 min). Corrigé deux fois dans l'essai : `start.sh`
  efface les `Singleton*` des profils au démarrage (aucun Chromium ne tourne
  encore), et `compose.yaml` fixe `hostname:`. Vérifié : le profil s'ouvre en
  2 s après la correction.
- **Les cookies s'écrivent en différé** : Chromium les pose sur disque toutes
  les 30 s environ. Un `kill` juste après une connexion l'a perdue ; une
  fermeture après 40 s l'a gardée. Une connexion faite à la main doit se
  terminer par la fermeture de la fenêtre (×), et un arrêt du conteneur doit
  laisser à Chromium le temps de se fermer.

## Mesures

| Quoi | Valeur |
| --- | --- |
| Image décompressée | 1,74 Go |
| Image compressée (`docker save \| gzip -1`) | 448 Mo |
| RAM au repos (bureau, Xvnc, noVNC) | 160 à 225 Mo |
| RAM avec Chromium ouvert, deux onglets (connexion LinkedIn et X) | 780 Mo |
| Démarrage d'une session jusqu'à la première page | 1,5 à 2 s |

La somme des RSS des processus Chromium dit 1,8 Go, mais compte plusieurs
fois la mémoire partagée : le chiffre du cgroup (`docker stats`) est le bon.
Deux profils ouverts en même temps : compter 1,5 Go.

## Signes de détection, sans compte

- Pages de connexion de LinkedIn et de X : affichées normalement, sans
  captcha ni vérification à l'arrivée.
- bot.sannysoft.com : tout passe (`webdriver`, plugins, `window.chrome`,
  permissions…) sauf le rendu WebGL, `ANGLE (… SwiftShader …)` — pas de GPU
  dans le conteneur, un signe classique de machine virtuelle.
- Bandeau « You are using an unsupported command-line flag: --no-sandbox » :
  Playwright lance Chromium sans bac à sable dans Docker. `--sandbox` échoue
  (`Chromium sandboxing failed!`) avec le profil seccomp par défaut de Docker,
  marche avec `security_opt: seccomp=unconfined`. Le lanceur manuel ajoute
  `--test-type`, qui cache le bandeau.
- Les connexions réelles (LinkedIn, X) n'ont pas de résultat consigné : le
  ticket a été bloqué avec le lien noVNC, puis remis en *Ready* sans réponse,
  et le conteneur comme son volume de profils avaient été supprimés entre-temps.
  Elles restent à faire, de préférence sur l'image du ticket 2, à travers
  l'exit node, là où le résultat compte : `docker compose up -d --build` dans
  `docker/browser-spike/`, le lanceur « Chromium — profil test » par noVNC,
  connexion, fermeture par ×, puis une session qui relit le fil d'actualité.

## Ajustements au plan

- **2 — image** : partir de cette liste de paquets sur l'image Python
  actuelle ; ajouter `thunar` (sans lui, xfdesktop refuse d'ouvrir un
  raccourci du bureau : « requires a file manager service »). Chromium de
  Debian + `executablePath`, `@playwright/mcp` épinglé, `viewport: null`.
  Effacer les `Singleton*` des profils au démarrage. `start.sh` s'arrête si un
  des processus meurt (`wait -n`) : l'image définitive veut un superviseur qui
  relance `Xvnc`, XFCE ou websockify seul. Décider du bac à sable : profil
  seccomp de Chrome (mieux que `unconfined`) ou `--no-sandbox` assumé. Compter
  environ +1,3 Go sur l'image.
- **3 — profils comme ressources** : le verrou existe déjà et répond vite ;
  Ponos n'a qu'à le lire avant de lancer une session (`SingletonLock` présent
  et processus vivant) pour mettre le ticket en attente au lieu de le faire
  échouer. Un serveur MCP par session, en stdio, jamais un serveur HTTP
  partagé. Fermer le navigateur proprement (`browser_close`) en fin de
  session, pour que les cookies soient écrits.
- **4 — « Débloquer sur la machine »** : pas besoin de libérer le profil — la
  personne prend la main dans la fenêtre même de la session, par noVNC, et
  rend la main ; la session reprend sur la même page. Ouvrir un profil hors
  session passe par un lanceur au même `--password-store=basic`.
- **5 — page Machine** : noVNC a besoin du WebSocket de websockify ; `Xvnc`
  n'écoute que localhost et sans mot de passe (`-SecurityTypes None`), donc
  la console doit relayer ce WebSocket derrière sa propre garde.
  `resize=remote` marche (`-AcceptSetDesktopSize`) : l'écran prend la taille
  de l'onglet. Garder `vncconfig` pour le presse-papiers.
- **6 — compose et Dokploy** : `shm_size: 1gb`, `hostname:` fixe, le volume
  des profils, ports publiés sur l'adresse du tailnet seulement, et
  `security_opt` si le bac à sable est retenu. Laisser un délai d'arrêt
  suffisant (`stop_grace_period`) pour que Chromium écrive ses cookies.
- **7 — migration** : je déconseille de copier les profils du Chrome de
  bureau — ses cookies y sont chiffrés par le trousseau du bureau, le
  conteneur n'en a pas (`basic`) ; se reconnecter une fois par noVNC. Non
  vérifié dans l'essai.
- **IP résidentielle** : non testée ici (l'essai tourne déjà chez
  Salvador). Playwright MCP a `--proxy-server` (et `--proxy-bypass`) : faire
  sortir seulement les navigateurs par un proxy SOCKS chez Salvador serait
  une alternative à l'exit node, qui emmène tout le trafic du conteneur.
