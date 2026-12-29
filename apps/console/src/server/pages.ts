/**
 * The pages a browser sees before it is in — those of `web/server.py`: the token's gate, the
 * sign-in, an invitation, and the consent an MCP client asks for.
 *
 * Drawn here rather than by the bundle, which is behind this door. So they carry their own
 * style, a copy of the console's tokens, and reach for nothing that is not on this machine.
 * Dark unless this browser chose light in the console, read before the first paint.
 */

import type { Asked, Form } from "@ponos/db"
import { LANGUAGES, understood } from "@ponos/core"

import { DUNES, DUNES_FIRST, DUNES_SCRIPT } from "./dunes.ts"
import { type Reaction, robot } from "./robot.ts"
import { GUARD_HEADER } from "./way-in.ts"

export type PageLanguage = ReturnType<typeof understood>

/** A grain too faint to see, over the gradient: a screen has too few dark blues to draw one without bands. */
const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='g'%3E" +
  "%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='" +
  "0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .07 0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23g)'/%3E%3C/svg%3E\")"

/**
 * The hour before dawn, or just after it in light: the console's night down to a horizon in
 * the orange of Ponos, who stands on it. Every word is on the card, never on the background.
 * `--dunes` are the colours of `dunes.ts`; `--sky` is the gradient seen where it cannot draw.
 */
const STYLE = `<style>
 :root{--background:#dfe7f5;--foreground:#0b1020;--card:#fff;--muted:#eceff6;--border:#dde2ee;--input:#7f88a3;
       --muted-foreground:#4a5370;--primary:#c2410c;--primary-hover:#a83709;--primary-foreground:#fff;--ring:#c2410c;
       --destructive:#b81f2f;--shadow:0 1px 2px rgb(11 16 32/.06),0 24px 48px -16px rgb(11 16 32/.22);
       --ground:rgb(74 32 8/.34);color-scheme:light;
       --dunes:#dfe7f5 #d3dff2 #e6ecf7 #f8ece4 #fbdcc6 #f9c8a6 #f7b48a #f28a4c;
       --sky:radial-gradient(130% 62% at 30% 112%,#f28a4c 0%,#f7b48a 34%,#fbdcc6 62%,#fbdcc600 100%),
             linear-gradient(180deg,#d3dff2 0%,#e6ecf7 46%,#f8ece4 100%)}
 .dark{--background:#070b17;--foreground:#e8ecf8;--card:#0b1020;--muted:#141b30;--border:#c8d7ff1f;--input:#64709a;
       --muted-foreground:#a0a8c4;--primary:#f2803f;--primary-hover:#f79a63;--primary-foreground:#0b0703;--ring:#f2803f;
       --destructive:#ff7d7d;--shadow:0 1px 2px rgb(0 0 0/.4),0 24px 56px -16px rgb(0 0 0/.6);
       --ground:rgb(0 0 0/.5);color-scheme:dark;
       --dunes:#060913 #0a1023 #101a38 #1a2750 #5a2a14 #a2430f #d9581a #f2803f;
       --sky:radial-gradient(130% 62% at 30% 116%,#d9581a 0%,#a2430f 26%,#5a2a14 54%,#5a2a1400 100%),
             linear-gradient(180deg,#060913 0%,#0c1530 52%,#16203f 100%)}
 *{box-sizing:border-box}
 html{background:var(--background)}
 body{position:relative;color:var(--foreground);margin:0;padding:2rem 1rem;min-height:100vh;min-height:100dvh;
      display:flex;flex-direction:column;align-items:center;justify-content:center;
      font:1rem/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
      -webkit-font-smoothing:antialiased}
 body::before{content:"";position:fixed;inset:0;z-index:-1;background:${GRAIN},var(--sky)}
 #dunes{position:absolute;inset:0;z-index:-1;width:100%;height:100%;image-rendering:pixelated}
 .ponos{position:relative;flex:none;width:10rem;margin-bottom:-.25rem}
 .ponos::after{content:"";position:absolute;z-index:-1;left:4%;right:4%;bottom:-5%;height:12%;border-radius:50%;
       background:var(--ground);filter:blur(10px)}
 ponos-robot{display:block;width:100%;aspect-ratio:1}
 form{width:100%;max-width:27rem;background:var(--card);border:1px solid var(--border);
      border-radius:1rem;padding:1.5rem;box-shadow:var(--shadow)}
 h1{font:600 1.75rem/1.2 "Space Grotesk Variable","Space Grotesk",ui-sans-serif,system-ui,sans-serif;
    letter-spacing:-.02em;margin:0 0 .5rem}
 p{color:var(--muted-foreground);margin:0 0 1rem;font-size:.9375rem}
 label{display:block;font-size:.9375rem;font-weight:500;margin:1.25rem 0 .5rem}
 input{width:100%;height:3rem;background:transparent;border:1px solid var(--input);
       color:inherit;border-radius:.5rem;padding:0 .875rem;font:inherit;outline:none}
 input:focus-visible{border-color:var(--ring);box-shadow:0 0 0 3px color-mix(in srgb,var(--ring) 40%,transparent)}
 button{width:100%;height:3rem;background:var(--primary);color:var(--primary-foreground);
        border:0;border-radius:.5rem;padding:0 1rem;font:inherit;font-weight:600;cursor:pointer;
        transition:background-color .12s cubic-bezier(.2,0,0,1)}
 button:hover{background:var(--primary-hover)}
 button:focus-visible,a:focus-visible{outline:2px solid var(--ring);outline-offset:3px}
 code{background:var(--muted);padding:.125rem .375rem;border-radius:.25rem;color:var(--foreground);
      font:.875rem ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
 form>:last-child{margin-bottom:0}
 .hint{margin:.5rem 0 0;font-size:.875rem}
 .said{color:var(--destructive);margin:.625rem 0;min-height:1.25rem;font-size:.875rem;line-height:1.25rem}
 .short body{justify-content:flex-start;padding:.75rem 1rem}
 .short .ponos{width:4rem}
 .short form{padding:1rem 1.25rem}
 .short label{margin:.75rem 0 .25rem}
 .short input,.short button{height:2.75rem}
 @media (min-width:60rem){
  body{flex-direction:row;gap:clamp(3rem,8vw,8rem);padding:2rem 3rem}
  .ponos{width:clamp(16rem,28vw,26rem);margin:0}
  .ponos::after{filter:blur(22px)}
  form{padding:2rem}
  .short body{justify-content:center}
  .short .ponos{width:14rem;margin:0}
 }
 @media (prefers-reduced-motion:reduce){button{transition:none}}
</style>
`

const THEME = `<script>try{document.documentElement.classList.toggle('dark',localStorage.getItem('ponos-theme')!=='light')}catch(e){}</script>
`

/** The key is the English: a sentence nobody translated is drawn as it was written. */
const FRENCH: Readonly<Record<string, string>> = {
  "token": "jeton",
  "sign in": "connexion",
  "Token": "Jeton",
  "Email": "E-mail",
  "Password": "Mot de passe",
  "Open the console": "Ouvrir la console",
  "Sign in to open the console.": "Connectez-vous pour ouvrir la console.",
  "wrong email or password": "e-mail ou mot de passe incorrect",
  "This console needs its token. <code>ponos service run --print-token</code> prints it, and it is kept in {where}.":
    "Cette console demande son jeton. <code>ponos service run --print-token</code> l'affiche, et il est gardé dans {where}.",
  "<code>PONOS_WEB_TOKEN</code> of Ponos's vault": "le <code>PONOS_WEB_TOKEN</code> du coffre-fort de Ponos",
  "the <code>PONOS_WEB_TOKEN</code> environment variable":
    "la variable d'environnement <code>PONOS_WEB_TOKEN</code>",
  "The token this browser kept is not this console's: another console at this address may have replaced it.":
    "Le jeton gardé par ce navigateur n'est pas celui de cette console : une autre console à la même adresse l'a peut-être remplacé.",
  "connect": "connecter",
  "<strong>{client}</strong> asks to reach this Ponos.":
    "<strong>{client}</strong> demande l'accès à ce Ponos.",
  "Read the tasks, the projects, the ideas and what the runner is doing":
    "Lire les tâches, les projets, les idées et ce que fait le runner",
  "Allowing sends the key to <strong>{host}</strong>.": "Autoriser envoie la clé à <strong>{host}</strong>.",
  "This client has never been allowed here before.": "Ce client n'a encore jamais été autorisé ici.",
  "Write: create tasks, launch them once you said yes, answer the blocked ones, sort the ideas":
    "Écrire : créer des tâches, les lancer après votre « oui », répondre aux tâches bloquées, trier les idées",
  "A task answered or launched starts a session, with every right on this machine. A task is only launched once you said yes, and never if the settings say the assistant may not.":
    "Une tâche à qui l'on répond, ou qu'on lance, démarre une session, avec tous les droits sur cette machine. Une tâche n'est lancée qu'après votre « oui », et jamais si les réglages l'interdisent à l'assistant.",
  "No tool runs a command, changes the settings or deletes anything.":
    "Aucun outil ne lance de commande, ne modifie les réglages ni ne supprime quoi que ce soit.",
  "Allow": "Autoriser",
  "Refuse": "Refuser",
  "wrong token": "jeton incorrect",
  "too many attempts — try again in {seconds} s": "trop de tentatives — réessayez dans {seconds} s",
  "This console has not been set up yet.": "Cette console n'est pas encore configurée.",
  "invitation": "invitation",
  "You are invited to this console as {role}. Say who you are, and choose a password.":
    "Cette invitation vous ouvre la console en tant que {role}. Dites qui vous êtes, et choisissez un mot de passe.",
  "Name": "Nom",
  "It signs what you write on tickets.": "Il signe ce que vous écrivez sur les tickets.",
  "Create my account": "Créer mon compte",
  "This invitation is not valid any more: it was used, withdrawn, or it is more than a week old. Ask for another link.":
    "Cette invitation n'est plus valable : elle a servi, a été retirée, ou date de plus d'une semaine. Demandez un autre lien.",
  "reader": "lecteur",
  "member": "membre",
  "admin": "administrateur",
}

/** The language a browser reads, from its `Accept-Language`: the first tag spoken here. */
export function languageOf(header: string): PageLanguage {
  const tags = header.split(",").map((part) => (part.split(";")[0] ?? "").trim())
  return understood(tags.find((tag) => LANGUAGES.some((known) => known === tag.split("-")[0]?.toLowerCase())) ?? "")
}

export function words(language: PageLanguage): (text: string) => string {
  return (text) => (language === "fr" ? FRENCH[text] : undefined) ?? text
}

function escaped(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

export function attribute(text: string): string {
  return escaped(text).replaceAll('"', "&quot;").replaceAll("'", "&#x27;")
}

/** A sentence with its blanks filled, each once: what fills one is never read as another. */
export function filled(sentence: string, values: Readonly<Record<string, string>>): string {
  return sentence.replace(/\{(\w+)\}/g, (blank, name: string) => values[name] ?? blank)
}

interface Drawn {
  /** What the robot shows as the page opens. */
  state?: Reaction
  style?: string
}

function page(title: string, body: string, language: PageLanguage, { state = "idle", style = "" }: Drawn = {}): string {
  return (
    `<!doctype html>\n<html lang="${language}" class="dark">\n<meta charset="utf-8">` +
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n' +
    // Already given to anybody, where the `/favicon.ico` a browser asks for by itself is not.
    '<link rel="icon" href="/static/pwa/icon-192.png">\n' +
    `<title>${attribute(title)} · Ponos</title>\n${DUNES_FIRST}${THEME}${STYLE}${style}<body>\n${DUNES}${robot(state)}${body}${DUNES_SCRIPT}`
  )
}

/** The way in, once open: long enough for the robot's smile to be painted, too short to be waited for. */
const OPENS = "react('success'); setTimeout(() => { location = '/'; }, 120);"

/** Asked for the token. `where` is HTML: where this machine keeps it. `said`, why one did not open. */
export function gatePage(language: PageLanguage, where: string, said = ""): string {
  const say = words(language)
  const needs = say(
    "This console needs its token. <code>ponos service run --print-token</code> prints it, and it is kept in {where}.",
  )
  return page(
    say("token"),
    `<form id="door">
  <h1>Ponos</h1>
  <p>${filled(needs, { where })}</p>
  <label for="t">${say("Token")}</label>
  <input id="t" name="t" autofocus autocomplete="off" spellcheck="false">
  <p class="said" role="alert">${escaped(said)}</p>
  <button type="submit">${say("Open the console")}</button>
</form>
<script>
document.getElementById('door').addEventListener('submit', function (event) {
  event.preventDefault();
  react('thinking');
  location = '/?token=' + encodeURIComponent(this.t.value.trim());
});
</script>
`,
    language,
    { state: said ? "error" : "idle" },
  )
}

/** The same door, with a lock somebody can remember. It posts: a form could not set the guard's header. */
export function signInPage(language: PageLanguage): string {
  const say = words(language)
  return page(
    say("sign in"),
    `<form id="door">
  <h1>Ponos</h1>
  <p>${say("Sign in to open the console.")}</p>
  <label for="email">${say("Email")}</label>
  <input id="email" name="email" type="email" autofocus autocomplete="username" spellcheck="false">
  <label for="password">${say("Password")}</label>
  <input id="password" name="password" type="password" autocomplete="current-password">
  <p class="said" id="said" role="alert"></p>
  <button type="submit">${say("Open the console")}</button>
</form>
<script>
const WRONG = ${JSON.stringify(say("wrong email or password"))};
const TOO_MANY = ${JSON.stringify(say("too many attempts — try again in {seconds} s"))};
async function enter(form){
  const said = document.getElementById('said');
  said.textContent = '';
  react('thinking');
  try {
    const answer = await fetch('/api/login', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', '${GUARD_HEADER}': '1'},
      body: JSON.stringify({email: form.email.value, password: form.password.value}),
    });
    if (answer.ok) { ${OPENS} return; }
    react('error');
    const body = await answer.json().catch(() => ({}));
    said.textContent = answer.status === 401 ? WRONG
      : answer.status === 429 ? TOO_MANY.replace('{seconds}', answer.headers.get('Retry-After') || '1')
      : (body.error || WRONG);
  } catch (error) {
    react('error');
    said.textContent = String(error);
  }
}
document.getElementById('door').addEventListener('submit', function (event) {
  event.preventDefault();
  enter(this);
});
</script>
`,
    language,
  )
}

/**
 * The door an invitation opens. `role` is what the link is for, "" for one that opens nothing
 * any more. The code stays in the address: the page is the same for every invitation.
 */
export function invitePage(language: PageLanguage, role: string): string {
  const say = words(language)
  if (!role) {
    const over = say(
      "This invitation is not valid any more: it was used, withdrawn, or it is more than a week old. Ask for another link.",
    )
    return page(say("invitation"), `<form>\n  <h1>Ponos</h1>\n  <p>${over}</p>\n</form>\n`, language, { state: "error" })
  }
  const invited = say("You are invited to this console as {role}. Say who you are, and choose a password.")
  return page(
    say("invitation"),
    `<form id="door">
  <h1>Ponos</h1>
  <p>${escaped(filled(invited, { role: say(role) }))}</p>
  <label for="name">${say("Name")}</label>
  <input id="name" name="name" autofocus autocomplete="name" maxlength="60" required>
  <p class="hint">${say("It signs what you write on tickets.")}</p>
  <label for="email">${say("Email")}</label>
  <input id="email" name="email" type="email" autocomplete="username" spellcheck="false" required>
  <label for="password">${say("Password")}</label>
  <input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required>
  <p class="said" id="said" role="alert"></p>
  <button type="submit">${say("Create my account")}</button>
</form>
<script>
const TOO_MANY = ${JSON.stringify(say("too many attempts — try again in {seconds} s"))};
async function enter(form){
  const said = document.getElementById('said');
  said.textContent = '';
  react('thinking');
  try {
    const answer = await fetch('/api/invite', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', '${GUARD_HEADER}': '1'},
      body: JSON.stringify({
        code: new URLSearchParams(location.search).get('code') || '',
        name: form.name.value, email: form.email.value, password: form.password.value,
      }),
    });
    if (answer.ok) { ${OPENS} return; }
    react('error');
    const body = await answer.json().catch(() => ({}));
    said.textContent = answer.status === 429
      ? TOO_MANY.replace('{seconds}', answer.headers.get('Retry-After') || '1')
      : (body.error || String(answer.status));
  } catch (error) {
    react('error');
    said.textContent = String(error);
  }
}
document.getElementById('door').addEventListener('submit', function (event) {
  event.preventDefault();
  enter(this);
});
</script>
`,
    language,
  )
}

/** Every page here is served `no-referrer`, and a form posted under that policy says `Origin: null`. */
const CONSENT_STYLE = `<meta name="referrer" content="same-origin">
<style>
 .ponos{width:6rem}
 form{max-width:34rem}
 strong{color:var(--foreground);font-weight:600}
 .scopes{border:1px solid var(--border);background:var(--muted);border-radius:.5rem;padding:1rem;margin:0 0 1rem}
 .scopes p{margin:.25rem 0 0 1.875rem;font-size:.875rem}
 .scope{display:flex;gap:.75rem;align-items:flex-start;margin:0;font-size:1rem}
 .scope+.scope,.scopes p+.scope{margin-top:1rem}
 .scope input{flex:none;width:1.125rem;height:1.125rem;margin:.1875rem 0 0;accent-color:var(--primary)}
 .scope input:disabled{accent-color:auto}
 .fresh{margin:0 0 1rem}
 .quiet{background:transparent;color:var(--muted-foreground);margin-top:.5rem}
 .quiet:hover{background:var(--muted);color:var(--foreground)}
 @media (min-width:60rem){.ponos{width:clamp(12rem,18vw,17rem)}}
</style>
<script>
// A client may be a program on this machine: it takes the answer, and this page stays where it was.
addEventListener('submit', (event) => {
  if (event.submitter && event.submitter.value === 'deny') return;
  react('thinking');
  setTimeout(() => react('idle'), 4000);
});
</script>
`

const CARRIED = [
  "response_type",
  "client_id",
  "redirect_uri",
  "code_challenge",
  "code_challenge_method",
  "scope",
  "state",
  "resource",
]

export interface Consent {
  asked: Asked
  /** The request itself, in hidden fields: checked again in full when the form comes back. */
  params: Form
  /** What the browser has to give, "" when it is already in. */
  needs: "" | "password" | "token"
  /** Whether this client was ever let in before. */
  known: boolean
  said: string
}

/** Which client asks for what, and the door to sign in by when the browser is out. */
export function consentPage(language: PageLanguage, { asked, params, needs, known, said }: Consent): string {
  const say = words(language)
  const hidden = CARRIED.filter((name) => params[name])
    .map((name) => `<input type="hidden" name="${name}" value="${attribute(params[name] ?? "")}">`)
    .join("")
  // Left unticked: writing is what can start a session on this machine.
  const write = asked.scopes.includes("write")
    ? `<label class="scope"><input type="checkbox" name="write" value="1"> ${say(
        "Write: create tasks, launch them once you said yes, answer the blocked ones, sort the ideas",
      )}</label><p>${say(
        "A task answered or launched starts a session, with every right on this machine. A task is only launched once you said yes, and never if the settings say the assistant may not.",
      )}</p>`
    : ""
  const doors = {
    "": "",
    password:
      `<label for="email">${say("Email")}</label>` +
      '<input id="email" name="email" type="email" autocomplete="username" spellcheck="false" required>' +
      `<label for="password">${say("Password")}</label>` +
      '<input id="password" name="password" type="password" autocomplete="current-password" required>',
    token:
      `<label for="token">${say("Token")}</label>` +
      '<input id="token" name="token" autocomplete="off" spellcheck="false" required>',
  }
  // The name is the client's own word; where the code goes is not, and the host alone says it:
  // `https://claude.ai@evil.example/` goes to evil.example.
  const client = attribute(asked.client.name)
  const host = attribute(new URL(asked.redirectUri).host)
  const fresh = known ? "" : `<p class="said fresh">${say("This client has never been allowed here before.")}</p>`
  return page(
    say("connect"),
    `<form method="post" action="/oauth/authorize">
  <h1>Ponos</h1>
  <p>${filled(say("<strong>{client}</strong> asks to reach this Ponos."), { client })}</p>
  <p>${filled(say("Allowing sends the key to <strong>{host}</strong>."), { host })}</p>
  ${fresh}
  ${hidden}
  <div class="scopes">
  <label class="scope"><input type="checkbox" checked disabled> ${say("Read the tasks, the projects, the ideas and what the runner is doing")}</label>
  ${write}
  </div>
  <p>${say("No tool runs a command, changes the settings or deletes anything.")}</p>
  ${doors[needs]}
  <p class="said" role="alert">${attribute(said)}</p>
  <button type="submit" name="decision" value="allow">${say("Allow")}</button>
  <button type="submit" name="decision" value="deny" class="quiet" formnovalidate>${say("Refuse")}</button>
</form>
`,
    language,
    { state: said ? "error" : "idle", style: CONSENT_STYLE },
  )
}

/** A request the consent page cannot even show: said, and sent nowhere. */
export function consentRefused(language: PageLanguage, why: string): string {
  const say = words(language)
  return page(say("connect"), `<form><h1>Ponos</h1><p class="said">${attribute(say(why))}</p></form>\n`, language, { state: "error" })
}
