# Essai : un navigateur piloté par l'IA, repris à la main, dans un conteneur

Ticket 1/7 du plan « Ponos en conteneur » (PON-739). Ce n'est pas l'image de
Ponos : Chromium, Playwright MCP, un écran virtuel (TigerVNC), un bureau XFCE
et noVNC, rien d'autre. Ce qui a été mesuré et ce que ça change au plan :
[`notes/essai-navigateur-conteneur-2026-12.md`](../../notes/essai-navigateur-conteneur-2026-12.md).

```sh
cd docker/browser-spike
docker compose up -d --build
```

- Le bureau : <http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=remote>
  (presse-papiers : le panneau à gauche de noVNC). Le lanceur « Chromium —
  profil test », sur le bureau et dans le menu Applications, ouvre le profil à
  la main.
- Playwright MCP, en stdio (une session, un serveur — c'est ainsi que Ponos le
  lancerait) :

  ```json
  {"mcpServers": {"browser-test": {"command": "docker",
    "args": ["exec", "-i", "-e", "PROFILE=test", "ponos-browser-spike", "/opt/spike/mcp.sh"]}}}
  ```

- ou en HTTP, pour un client hors du conteneur : `http://127.0.0.1:8931/mcp`.

Les profils vivent dans le volume `ponos-browser-spike-profiles`, sous
`/data/profiles/<nom>` ; `PROFILE` choisit le dossier.

| Fichier | Rôle |
| --- | --- |
| `Dockerfile` | Debian bookworm, Chromium de Debian, Node 22, `@playwright/mcp` épinglé |
| `start.sh` | l'écran, le bureau, noVNC, les verrous de profil orphelins effacés |
| `mcp.sh` | Playwright MCP sur un profil, affiché sur l'écran |
| `playwright-mcp.json` | les options de lancement retenues |
| `browser.sh`, `desktop/` | le même profil, ouvert par une personne |
| `compose.yaml` | ports sur 127.0.0.1, nom d'hôte fixe, `shm_size`, le volume |
