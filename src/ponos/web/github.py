"""The console's half of « Connect GitHub »: the trip out, and the two ways back.

(A personal access token is the other way to connect, and a much shorter one:
`save_token` checks what was pasted and keeps it — see `github_token`.)

The page posts a form to GitHub — a form, and not a request of ours, because it
is the person who creates the app, signed in to GitHub in their own browser.
What comes back is two redirections, and neither carries the console's cookie:
it is `SameSite=Strict`, and a navigation that started on github.com is not
the console's own. So the way back is not checked by the cookie.

- **The callback is checked by its `state`.** Drawn when the page asked, kept in
  this process, good for an hour and once (see `github_app.take_state`): a code
  that comes back with any other is refused before GitHub is asked anything.
  What it does with a good one is fetch the app's credentials, keep them in
  `secrets.env`, and send the browser on to the installation page.
- **The installation's return needs nothing checked.** It writes nothing: which
  repositories the app reaches is asked of GitHub with the app's own key, not
  read off the address. It only leads back into the console — through a page
  of its own that moves on by itself, so that the console is opened by a
  navigation of its own origin and the cookie goes with it.

**Back to where it was started.** The button sits in the Settings and in a step
of the first connection, and the `state` carries which (`github_app.ORIGINS`):
with the form to GitHub, then on the installation page's address, which GitHub
hands back to the setup URL. The address picks one of two pages of this console,
so nothing there needs to be believed. A return without it — an installation
changed from GitHub itself — goes to the first connection while that one is
unfinished (`setup.unfinished`), and to the Settings otherwise.
"""

from __future__ import annotations

import html
import socket
from typing import TYPE_CHECKING, Any
from urllib.parse import quote

from .. import github_app, github_token
from . import setup

if TYPE_CHECKING:
    from .api import Api

# Where the browser lands once GitHub is done with it, by where it started.
SETTINGS = "/?view=console/settings/read/config/github-app"
STEPS = "/setup?step=github"


def _origin(state: str) -> str:
    return github_app.origin_of(state) or ("setup" if setup.unfinished() else "settings")


def _back_to(origin: str) -> str:
    return STEPS if origin == "setup" else SETTINGS


def status() -> dict[str, Any]:
    apps = github_app.describe()
    for app in apps:
        # « Add repositories » is pressed in the Settings, and comes back to them.
        app["install_url"] += "?state=settings"
    return {"apps": apps, "token": github_token.describe()}


def save_token(api: Api, payload: dict[str, Any]) -> dict[str, Any]:
    """Check the token that was pasted, and keep it when a code ticket can work with it.

    A token that GitHub refuses, or that lacks a permission, is not kept: the
    answer says what it lacks, and the one already there is left alone. The
    value is never part of an answer.
    """
    try:
        checked = github_token.check(str(payload.get("token", "")))
    except github_token.GithubTokenError as error:
        raise ValueError(str(error)) from error
    if checked["ok"]:
        github_token.save(str(payload["token"]))
        # Pasting a token is choosing it: the App, if one is connected too, no longer comes first.
        api.save_settings({"settings": {"github_access.mode": "token"}})
    return {"saved": checked["ok"], **checked}


def forget_token(api: Api) -> dict[str, Any]:
    """Drop the token from this machine. GitHub still has it: the answer says where to revoke it."""
    if not github_token.forget():
        raise LookupError("no token is kept here")
    if github_token.access().mode == "token":
        api.save_settings({"settings": {"github_access.mode": ""}})
    return {"forgotten": True, "tokens_url": "https://github.com/settings/personal-access-tokens"}


def connect(console: str, organisation: str = "", origin: str = "settings") -> dict[str, Any]:
    """What the page posts to GitHub, for this console's address."""
    try:
        installation = socket.gethostname().split(".")[0]
    except OSError:
        installation = ""
    setup.leaving_for_github(origin == "setup")
    return github_app.begin(console, organisation, installation, origin)


def disconnect(slug: str) -> dict[str, Any]:
    """Forget an app here. Deleting it is GitHub's: the answer says where."""
    held = {app.slug: app for app in github_app.apps()}
    app = held.get(slug)
    if not app or not github_app.forget(slug):
        raise LookupError(f"no GitHub app {slug} is connected here")
    return {"forgotten": slug, "settings_url": app.settings_url}


def callback(code: str, state: str) -> tuple[int, str]:
    """GitHub's return with the app: where to send the browser, or why not.

    Returns a status and a location (303) or a page (400, 502).
    """
    origin = _origin(state)
    back = _back_to(origin)
    if github_app.take_state(state) is None:
        where = (
            "the GitHub step of the first connection"
            if origin == "setup"
            else "Settings › GitHub › Connect GitHub"
        )
        return 400, page(
            "This link has expired",
            "It was used already, or it is more than an hour old. Start again from the "
            f"console: {where}.",
            back=back,
        )
    try:
        app = github_app.convert(code)
    except github_app.GitHubAppError as error:
        return 502, page("GitHub did not give the app", str(error), back=back)
    github_app.save(app)
    return 303, f"{app.install_url}?state={origin}"


def installed(setup_action: str = "", state: str = "") -> str:
    """The page the installation's return shows, on its way back into the console."""
    github_app.reread_installations()
    back = _back_to(_origin(state))
    joined = "&" if "?" in back else "?"
    target = f"{back}{joined}github={quote(setup_action or 'install')}"
    return page("GitHub connected", "Back to the console…", target)


def page(title: str, text: str, then: str = "", back: str = "/") -> str:
    """A page of its own, without the bundle — and moving on, when it has somewhere to go.

    Without `then` it stays, to be read, and its link leads `back`.
    """
    moving = f'<meta http-equiv="refresh" content="0;url={html.escape(then)}">' if then else ""
    link = f'<p><a href="{html.escape(then or back)}">Ponos</a></p>'
    return (
        '<!doctype html><html><head><meta charset="utf-8">'
        f"<title>{html.escape(title)}</title>{moving}"
        "<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem}</style>"
        f"</head><body><h1>{html.escape(title)}</h1><p>{html.escape(text)}</p>{link}</body></html>"
    )
