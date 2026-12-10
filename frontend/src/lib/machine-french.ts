/* The French of the Machine page: its doors, the desktop and the terminal
   (`machine-page.tsx`, `machine-desktop.tsx`, `machine-terminal.tsx`).

   Apart from `french.ts`, as `ticket-french.ts` is, and fetched when one of
   them is drawn: the first load of a French page is held to a budget
   (tests/test_release.py), and the board itself says none of these. Same
   rule as there: the English sentence is the key. */

export const MACHINE_FRENCH: Record<string, string> = {
  // The page.
  "The desktop of the machine Ponos runs on, and a shell in it.":
    "Le bureau de la machine sur laquelle tourne Ponos, et un shell dedans.",
  "Reading the machine…": "Lecture de la machine…",
  "The machine opens from this machine or the tailnet only":
    "La machine ne s'ouvre que depuis cette machine ou le tailnet",
  "This page is reached from {{address}}. Open the console through Tailscale, or on the machine itself, to reach the desktop and the terminal.":
    "Cette page est atteinte depuis {{address}}. Ouvrez la console par Tailscale, ou sur la machine elle-même, pour atteindre le bureau et le terminal.",
  Desktop: "Bureau",
  Terminal: "Terminal",
  "The container's screen, with the browsers the sessions drive: sign in, get past a captcha, look.":
    "L'écran du conteneur, avec les navigateurs que pilotent les sessions : se connecter, passer un captcha, regarder.",
  "No desktop here: the console runs outside the container, whose screen it would show.":
    "Pas de bureau ici : la console tourne hors du conteneur, dont elle montrerait l'écran.",
  "Open the desktop": "Ouvrir le bureau",
  "Open the {{name}} profile": "Ouvrir le profil {{name}}",
  "Held by a session, for {{ticket}}": "Tenu par une session, pour {{ticket}}",
  "Held by {{who}} since {{when}}": "Tenu par {{who}} depuis le {{when}}",
  "Give back": "Rendre",
  "{{name}} is given back.": "{{name}} est rendu.",
  "The profile was not given back": "Le profil n'a pas été rendu",
  "A shell as the user Ponos runs as, in the workspace. It is hung up when the terminal is closed.":
    "Un shell sous l'utilisateur de Ponos, dans le workspace. Il est raccroché quand le terminal est fermé.",
  "Open a terminal": "Ouvrir un terminal",
  "Latest openings": "Dernières ouvertures",
  "Nobody has opened the machine from here yet.": "Personne n'a encore ouvert la machine d'ici.",
  "the console's token": "le jeton de la console",
  // The confirmation.
  "Open the machine's desktop?": "Ouvrir le bureau de la machine ?",
  "Open the {{name}} profile on the desktop?": "Ouvrir le profil {{name}} sur le bureau ?",
  "Open a terminal on the machine?": "Ouvrir un terminal sur la machine ?",
  "It gives full control of the machine: the vault's keys, the repositories, and every account signed in on its browsers. The opening is written down, with your name and your address.":
    "Cela donne le contrôle total de la machine : les clés du coffre, les dépôts, et chaque compte connecté dans ses navigateurs. L'ouverture est consignée, avec votre nom et votre adresse.",
  "Open it": "Ouvrir",
  "The code of your authenticator app": "Le code de votre application d'authentification",
  "The machine did not open": "La machine ne s'est pas ouverte",
  // The desktop.
  "Connecting to the desktop…": "Connexion au bureau…",
  Disconnected: "Déconnecté",
  "Resize the desktop to this window": "Redimensionner le bureau à cette fenêtre",
  "Resize the desktop to this window — for everyone, the sessions' browsers included. Off, it is scaled to fit.":
    "Redimensionner le bureau à cette fenêtre — pour tout le monde, navigateurs des sessions compris. Sinon, il est mis à l'échelle.",
  Clipboard: "Presse-papiers",
  "Text copied on the desktop appears here; text put here is pasted on the desktop with its own Ctrl+V.":
    "Le texte copié sur le bureau apparaît ici ; le texte mis ici se colle sur le bureau avec son propre Ctrl+V.",
  "Copied on the desktop": "Copié sur le bureau",
  "Nothing copied on the desktop yet.": "Rien de copié sur le bureau pour l'instant.",
  "Copy here": "Copier ici",
  "To send to the desktop": "À envoyer au bureau",
  "Text for the desktop's clipboard": "Texte pour le presse-papiers du bureau",
  "Send to the desktop": "Envoyer au bureau",
  "Type on the desktop": "Taper sur le bureau",
  "Text to type where the cursor is": "Texte à taper là où est le curseur",
  "Type it": "Taper",
  "Close the desktop": "Fermer le bureau",
  "The connection to the desktop was lost.": "La connexion au bureau a été perdue.",
  "The desktop is closed.": "Le bureau est fermé.",
  "Back to the machine": "Retour à la machine",
  // The terminal.
  "Starting the shell…": "Démarrage du shell…",
  "Close the terminal": "Fermer le terminal",
  "— the shell is closed —": "— le shell est fermé —",
  // « Unblock on the machine », from a card a page stopped: `machine-unblock.tsx`.
  "Unblock “{{title}}” on the machine?": "Débloquer « {{title}} » sur la machine ?",
  "Ponos takes the ticket's browser profile for you — no session opens it meanwhile — opens it on the machine's desktop at the page that stopped it, and shows the desktop here. It gives full control of the machine; the opening is written down, with your name and your address.":
    "Ponos réserve pour vous le profil de navigateur du ticket — aucune session ne l'ouvre pendant ce temps —, l'ouvre sur le bureau de la machine à la page qui l'a arrêté, et affiche le bureau ici. Cela donne le contrôle complet de la machine ; l'ouverture est consignée, avec votre nom et votre adresse.",
  "Unblock on the machine — {{profile}}": "Débloquer sur la machine — {{profile}}",
  "A page stopped the session in the {{profile}} profile": "Une page a arrêté la session dans le profil {{profile}}",
  "Get past it on the desktop below, then click « I'm done, run it again ».":
    "Passez-la sur le bureau ci-dessous, puis cliquez sur « J'ai fini, relancer ».",
  "I'm done, run it again": "J'ai fini, relancer",
  "Unblocked on the machine: run again": "Débloqué sur la machine : relancé",
  "The ticket stays blocked.": "Le ticket reste bloqué.",
  "The ticket was not run again": "Le ticket n'a pas été relancé",
  "The {{name}} profile stays yours for {{minutes}} minutes": "Le profil {{name}} reste à vous pendant {{minutes}} minutes",
  "The ticket stays blocked. The same button shows the desktop again.":
    "Le ticket reste bloqué. Le même bouton réaffiche le bureau.",
  // What the doors refuse with (app.py, machine.py): see `machine.ts`.
  "say which door: desktop or terminal": "dites quelle porte : le bureau ou le terminal",
  "the machine opens from this machine or the tailnet only, not from {{address}}":
    "la machine ne s'ouvre que depuis cette machine ou le tailnet, pas depuis {{address}}",
  "there is no desktop here": "il n'y a pas de bureau ici",
  "the code is wrong, or already used": "le code est faux, ou déjà utilisé",
  "no such profile": "ce profil n'existe pas",
  "there is no desktop to open it on": "il n'y a pas de bureau où l'ouvrir",
  "Chromium is not installed": "Chromium n'est pas installé",
  "a session holds it, for {{ticket}}": "une session le tient, pour {{ticket}}",
  "{{who}} holds it": "{{who}} le tient",
  "Chromium did not start: {{error}}": "Chromium n'a pas démarré : {{error}}",
  "the page's address is not a web address": "l'adresse de la page n'est pas une adresse web",
  "only a blocked ticket is unblocked on the machine": "seul un ticket bloqué se débloque sur la machine",
  "this ticket was not stopped by a page in a browser": "ce ticket n'a pas été arrêté par une page dans un navigateur",
  "the block names no browser profile": "le blocage ne nomme aucun profil de navigateur",
  "no browser profile is named {{profile}}": "aucun profil de navigateur ne s'appelle {{profile}}",
  "nobody holds a browser profile for this ticket any more": "plus personne ne tient de profil de navigateur pour ce ticket",
}
