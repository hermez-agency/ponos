"""The settings pages: fields, disk, MCP clients, triggers, vault and browser."""

from __future__ import annotations

from typing import Any, Literal

from .base import Shape, omitted

# -- settings ------------------------------------------------------------------


class SettingField(Shape):
    name: str
    kind: Literal["text", "path", "int", "bool", "choice", "events", "lines", "secret"]
    label: str
    help: str
    choices: list[str]
    options: dict[str, str] = omitted()
    """A choice's value and the words it is shown in — the file keeps the value."""
    advanced: bool = omitted()
    """Folded under "advanced settings" until somebody asks for them."""
    fallback: Any
    after: str
    stated: bool
    value: str | float | bool | list[str] | None
    preview: str = omitted()
    variable: str = omitted()
    """A secret's name, in Ponos's vault or the environment — never config.toml."""
    unit: str = omitted()
    """What a number counts — "seconds", "days" — drawn beside its box."""
    placeholder: str = omitted()
    """What an empty box says when there is no default to show."""
    environment: str = omitted()
    """The variable the runner reads this from instead of the file, when it is set."""
    grid: Literal["", "level", "type", "subtype"] = omitted()
    """A cell of the model table: the model of a `level`, where a `type` starts, or how a `subtype`
    moves it."""
    short: str = omitted()
    """The word heading its row or its column in that table."""
    unavailable: str = omitted()
    """Why it cannot be turned on on this machine — Docker missing — or empty when it can."""


class SettingSection(Shape):
    key: str
    title: str
    blurb: str
    pairs: str
    group: str
    """The page this card is on."""
    fold: str
    """The folded block it sits in, if any."""
    layout: str
    """`grid` for the model table; empty for a column of fields."""
    fields: list[SettingField]


class SettingGroup(Shape):
    """One of the six pages of the settings."""

    key: str
    title: str
    blurb: str


class SettingFold(Shape):
    """A folded block at the end of a page — the board's names, for one."""

    key: str
    title: str
    blurb: str


class Entry(Shape):
    name: str
    folder: bool


class Folder(Shape):
    """A folder of the runner's machine, for a path field to pick from."""

    folder: str
    parent: str
    """Empty at the root."""
    entries: list[Entry]
    more: int
    """How many more there were than the list holds."""


class Pair(Shape):
    """One row of a `name = value` table: a project and its path, an owner and its
    GitHub account. Which table it belongs to is the section's `pairs`."""

    name: str
    value: str


class Docker(Shape):
    """Whether Docker is installed on the runner's machine, and whether its daemon answers."""

    available: bool
    installed: bool


class OwnValidation(Shape):
    id: str
    name: str


class UsageWindow(Shape):
    name: Literal["five_hour", "seven_day"]
    percent: float
    resets_at: float
    """When it rolls over, in seconds since the epoch — 0 when it is not said."""


class Usage(Shape):
    """What the subscription said last, beside the line that stops the runner."""

    windows: list[UsageWindow]
    read_at: float
    """When it was read, in seconds since the epoch."""
    last_read: float
    """When it was last read at all — 0 if never; what to say when `windows` is empty."""


class BudgetProposal(Shape):
    daily_usd: float
    days: int
    """The ordinary days counted."""
    discarded: int
    """The days set aside, above `fence`."""
    highest: float
    """The highest ordinary day."""
    fence: float


class Limits(Shape):
    daily_usd: float
    """0 is no limit."""
    per_ticket_usd: float
    proposal: BudgetProposal | None
    """What the last 30 days propose for `daily_usd` — None without enough of them."""


class Settings(Shape):
    path: str
    usable: bool
    problem: str
    groups: list[SettingGroup]
    folds: list[SettingFold]
    sections: list[SettingSection]
    github: list[Pair]
    docker: Docker = omitted()
    """Whether Docker answers here, which the local CI needs."""
    own_validation: list[OwnValidation] = omitted()
    """The projects that decide their automatic validation for themselves."""
    budget: Limits = omitted()
    """The spending limits, and the one proposed."""
    usage: Usage = omitted()
    """The subscription's two windows, as last read — empty `windows` when nobody knows."""


class Saved(Shape):
    saved: list[str]
    after: list[str]


class Sizes(Shape):
    worktrees: int
    logs: int
    scratch: int


class Worktree(Shape):
    name: str
    size: int


class Disk(Shape):
    """The room the runner takes on this machine — see cleanup.py."""

    sizes: Sizes
    worktrees: list[Worktree]
    free_mb: float | None
    disk_mb: float | None
    min_free_disk_mb: float
    short: bool
    stale_worktree_days: int
    total: int
    measured_at: str
    tidied_at: str
    retention_days: int
    logs_max_mb: int
    clean_done_worktrees: bool


class Cleaned(Disk):
    """What a tidy asked from the console removed, and the room left after it."""

    removed: int
    logs: int
    freed: int


class McpClient(Shape):
    id: str
    name: str
    scope: str


class McpOverview(Shape):
    """The addresses the console's MCP server is reached at, and who holds a key — never a key."""

    local: str
    public: str
    """Empty while `web.url` is not set."""
    clients: list[McpClient]


class Trigger(Shape):
    """Un déclencheur entrant, sans sa clé : elle n'est dite qu'à sa création."""

    id: str
    name: str
    preset: str
    project: str
    project_name: str
    kind: str
    subtype: str
    priority: int
    status: str
    title: str
    brief: str
    per_hour: int
    created_at: str
    revoked: bool
    last_at: str
    count: int


class TriggerPreset(Shape):
    key: str
    name: str
    title: str
    brief: str
    kind: str
    subtype: str


class TriggerProject(Shape):
    id: str
    name: str


class Triggers(Shape):
    """Les déclencheurs, les préréglages que le formulaire propose, et les projets."""

    hooks: list[Trigger]
    presets: list[TriggerPreset]
    projects: list[TriggerProject]
    per_hour: int


class TriggerCreated(Shape):
    hook: Trigger
    key: str
    """L'unique fois où la clé est dite."""


class TriggerRevoked(Shape):
    id: str


class VaultEntry(Shape):
    """Une entrée du coffre de Ponos, sans sa valeur : aucune route ne la renvoie."""

    id: str
    name: str
    kind: Literal["token", "login", "note"]
    variables: list[str]
    """Les variables qu'une session reçoit : le nom, ou `<NOM>_USER` et `<NOM>_PASSWORD`."""
    projects: list[str]
    description: str
    expires: str
    created: str
    updated: str
    print: str
    """La fin de la valeur, quatre caractères au plus — rien sous douze."""
    url: str
    """L'adresse du site de l'entrée (http ou https) : où un login se connecte — le navigateur de
    Ponos ne le tape nulle part ailleurs —, où une clé se gère ou se renouvelle."""
    url_variable: str
    """La variable où une session reçoit cette adresse, `<NOM>_URL` — vide sans adresse."""
    last_used: str
    last_ticket: str
    last_project: str


class VaultKey(Shape):
    """Où la clé maîtresse est gardée — jamais la clé."""

    source: Literal["", "keyring", "env", "file"]
    where: str


class Vault(Shape):
    """Le coffre : ses entrées, où est sa clé, et les projets qu'une entrée peut viser."""

    entries: list[VaultEntry]
    key: VaultKey
    projects: list[str]
    reserved: list[str]
    """Les variables qui sont à Ponos (et tout `PONOS_*`) : jamais le nom d'une entrée, que la page refuse pendant la frappe."""
    proven: bool
    """Le coffre est déverrouillé pour ce navigateur : une écriture n'a pas à redemander le mot de passe."""
    relocks_after: int
    """Les secondes sans action après lesquelles il se reverrouille."""


class VaultLock(Shape):
    """Le coffre de ce navigateur, déverrouillé ou non, après `/api/vault/unlock` ou `/lock`."""

    proven: bool
    relocks_after: int


class VaultMoment(Shape):
    action: Literal[
        "created",
        "replaced",
        "projects",
        "described",
        "url",
        "revoked",
        "read",
        "rotated",
        "login",
        "login-failed",
        "login-second-factor",
        "login-refused",
    ]
    by: str
    ticket: str
    project: str
    detail: str
    """Ce que l'adresse est devenue, pour `url` — vide si elle a été retirée."""
    at: str


class VaultHistory(Shape):
    entries: list[VaultMoment]


class BrowserProfile(Shape):
    """One project's profile in Ponos's browser."""

    slug: str
    """The file it is kept under."""
    project: str
    """The project it belongs to, "" when no known project has that name any more."""
    sites: list[str]
    updated: str


class BrowserLive(Shape):
    """A browser running now: a session's, or one opened for a person."""

    id: str
    project: str
    ticket: str
    url: str
    title: str
    at: str
    person: bool
    """Opened from the console, for somebody to drive."""
    waiting: str
    """What it stopped on — a second factor, a CAPTCHA — "" otherwise."""


class Browser(Shape):
    """Ponos's browser: whether it is installed, its profiles, and the browsers running."""

    missing: str
    """Why it cannot start here, "" when it can."""
    install: list[str]
    """The commands that install it into Ponos's Python."""
    profiles: list[BrowserProfile]
    live: list[BrowserLive]


class BrowserOpened(Shape):
    id: str
