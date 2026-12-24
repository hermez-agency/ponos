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

import { GUARD_HEADER } from "./way-in.ts"

export type PageLanguage = ReturnType<typeof understood>

const STYLE = `<style>
 :root{--background:#f5f7fb;--foreground:#0b1020;--card:#fff;--muted:#eceff6;--border:#dde2ee;--input:#c9d0e0;
       --muted-foreground:#4a5370;--primary:#c2410c;--primary-foreground:#fff;--ring:#ea6a1f;
       --destructive:#b81f2f;--shadow:0 1px 2px 0 rgb(11 16 32/.064);color-scheme:light}
 .dark{--background:#05070d;--foreground:#e8ecf8;--card:#0b1020;--muted:#141b30;--border:#c8d7ff1f;--input:#252e4b;
       --muted-foreground:#8b93b0;--primary:#f2803f;--primary-foreground:#0b0703;--ring:#f2803f;
       --destructive:#ff6b6b;--shadow:0 1px 2px 0 rgb(0 0 0/.4);color-scheme:dark}
 body{background:var(--background);color:var(--foreground);margin:0;display:grid;place-items:center;min-height:100vh;
      font:14px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
      -webkit-font-smoothing:antialiased}
 form{box-sizing:border-box;width:min(26rem,92vw);background:var(--card);border:1px solid var(--border);
      border-radius:.525rem;padding:1.5rem;box-shadow:var(--shadow)}
 h1{font:600 1.25rem/1.2 "Space Grotesk Variable","Space Grotesk",ui-sans-serif,system-ui,sans-serif;
    letter-spacing:-.03em;margin:0 0 .375rem}
 p{color:var(--muted-foreground);margin:0 0 1.25rem;font-size:.875rem}
 label{display:block;font-size:.875rem;font-weight:500;margin:1rem 0 .375rem}
 input{width:100%;box-sizing:border-box;height:2.25rem;background:transparent;border:1px solid var(--input);
       color:inherit;border-radius:.375rem;padding:.25rem .75rem;font:inherit;outline:none}
 input:focus-visible{border-color:var(--ring);box-shadow:0 0 0 3px rgb(234 106 31/.5)}
 button:focus-visible,a:focus-visible{outline:none;box-shadow:0 0 0 3px rgb(234 106 31/.5)}
 button{margin-top:1.25rem;width:100%;height:2.25rem;background:var(--primary);color:var(--primary-foreground);
        border:0;border-radius:.375rem;padding:0 1rem;font:inherit;font-weight:500;cursor:pointer}
 button:hover{opacity:.9}
 .dark button{border:1px solid var(--primary);color:color-mix(in oklab,var(--primary) 25%,white);
       background:color-mix(in oklab,var(--primary) 45%,transparent)}
 .dark button:hover{opacity:1;background:color-mix(in oklab,var(--primary) 55%,transparent)}
 code{background:var(--muted);padding:.1rem .35rem;border-radius:.225rem;color:var(--foreground);
      font:.8125rem ui-monospace,Menlo,Consolas,monospace;overflow-wrap:anywhere}
 .said{color:var(--destructive);margin:.9rem 0 0;min-height:1.2em}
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

function page(title: string, body: string, language: PageLanguage, style = ""): string {
  return (
    `<!doctype html>\n<html lang="${language}" class="dark">\n<meta charset="utf-8">` +
    '<meta name="viewport" content="width=device-width,initial-scale=1">\n' +
    `<title>${attribute(title)} · Ponos</title>\n${THEME}${STYLE}${style}${body}`
  )
}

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
  <button type="submit">${say("Open the console")}</button>
  <p class="said" role="alert">${escaped(said)}</p>
</form>
<script>
document.getElementById('door').addEventListener('submit', function (event) {
  event.preventDefault();
  location = '/?token=' + encodeURIComponent(this.t.value.trim());
});
</script>
`,
    language,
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
  <button type="submit">${say("Open the console")}</button>
  <p class="said" id="said" role="alert"></p>
</form>
<script>
const WRONG = ${JSON.stringify(say("wrong email or password"))};
const TOO_MANY = ${JSON.stringify(say("too many attempts — try again in {seconds} s"))};
async function enter(form){
  const said = document.getElementById('said');
  said.textContent = '';
  try {
    const answer = await fetch('/api/login', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', '${GUARD_HEADER}': '1'},
      body: JSON.stringify({email: form.email.value, password: form.password.value}),
    });
    if (answer.ok) { location = '/'; return; }
    const body = await answer.json().catch(() => ({}));
    said.textContent = answer.status === 401 ? WRONG
      : answer.status === 429 ? TOO_MANY.replace('{seconds}', answer.headers.get('Retry-After') || '1')
      : (body.error || WRONG);
  } catch (error) {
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
    return page(say("invitation"), `<form>\n  <h1>Ponos</h1>\n  <p>${over}</p>\n</form>\n`, language)
  }
  const invited = say("You are invited to this console as {role}. Say who you are, and choose a password.")
  return page(
    say("invitation"),
    `<form id="door">
  <h1>Ponos</h1>
  <p>${escaped(filled(invited, { role: say(role) }))}</p>
  <label for="name">${say("Name")}</label>
  <input id="name" name="name" autofocus autocomplete="name" maxlength="60" required>
  <p style="margin:.375rem 0 0">${say("It signs what you write on tickets.")}</p>
  <label for="email">${say("Email")}</label>
  <input id="email" name="email" type="email" autocomplete="username" spellcheck="false" required>
  <label for="password">${say("Password")}</label>
  <input id="password" name="password" type="password" autocomplete="new-password" minlength="8" required>
  <button type="submit">${say("Create my account")}</button>
  <p class="said" id="said" role="alert"></p>
</form>
<script>
const TOO_MANY = ${JSON.stringify(say("too many attempts — try again in {seconds} s"))};
async function enter(form){
  const said = document.getElementById('said');
  said.textContent = '';
  try {
    const answer = await fetch('/api/invite', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', '${GUARD_HEADER}': '1'},
      body: JSON.stringify({
        code: new URLSearchParams(location.search).get('code') || '',
        name: form.name.value, email: form.email.value, password: form.password.value,
      }),
    });
    if (answer.ok) { location = '/'; return; }
    const body = await answer.json().catch(() => ({}));
    said.textContent = answer.status === 429
      ? TOO_MANY.replace('{seconds}', answer.headers.get('Retry-After') || '1')
      : (body.error || String(answer.status));
  } catch (error) {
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
const CONSENT_STYLE =
  '<meta name="referrer" content="same-origin">\n' +
  "<style>.scope{display:flex;gap:.5rem;align-items:baseline;font-weight:400}" +
  ".scope input{width:auto;height:auto}.quiet{background:transparent;color:var(--muted-foreground);margin-top:.4rem}</style>\n"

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
  const fresh = known ? "" : `<p class="said">${say("This client has never been allowed here before.")}</p>`
  return page(
    say("connect"),
    `<form method="post" action="/oauth/authorize">
  <h1>Ponos</h1>
  <p>${filled(say("<strong>{client}</strong> asks to reach this Ponos."), { client })}</p>
  <p>${filled(say("Allowing sends the key to <strong>{host}</strong>."), { host })}</p>
  ${fresh}
  ${hidden}
  <label class="scope"><input type="checkbox" checked disabled> ${say("Read the tasks, the projects, the ideas and what the runner is doing")}</label>
  ${write}
  <p>${say("No tool runs a command, changes the settings or deletes anything.")}</p>
  ${doors[needs]}
  <p class="said" role="alert">${attribute(said)}</p>
  <button type="submit" name="decision" value="allow">${say("Allow")}</button>
  <button type="submit" name="decision" value="deny" class="quiet" formnovalidate>${say("Refuse")}</button>
</form>
`,
    language,
    CONSENT_STYLE,
  )
}

/** A request the consent page cannot even show: said, and sent nowhere. */
export function consentRefused(language: PageLanguage, why: string): string {
  const say = words(language)
  return page(say("connect"), `<form><h1>Ponos</h1><p class="said">${attribute(say(why))}</p></form>\n`, language)
}
