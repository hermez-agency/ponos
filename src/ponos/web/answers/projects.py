"""The projects and what each one decides for itself."""

from __future__ import annotations

from typing import Literal

from pydantic import Field

from .base import Shape, TicketKind, omitted

# -- the board -----------------------------------------------------------------


class Picture(Shape):
    """One of a project's two pictures, as the console draws it.

    `src` is the console's own address for the image, never the board's: the
    server keeps a copy and serves that.
    """

    kind: Literal["image", "emoji", ""]
    src: str = omitted()
    emoji: str = omitted()
    url: str = omitted()
    """The address a pasted picture lives at — somebody else's, so not a secret."""
    pending: bool = omitted()
    """Chosen here, and not yet taken by the board."""
    error: str = omitted()
    """Why the board did not take it — it is tried again at the next reading."""
    conflict: Literal["board", "console", ""] = omitted()
    """Changed on both sides between two readings: which side's picture won."""


# -- projects ------------------------------------------------------------------


class Project(Shape):
    id: str
    """Empty for a project the configuration names and the board has never heard of."""
    name: str
    kind: str
    url: str
    repository: str = omitted()
    """What the project page declares, when it declares anything."""
    path: str = omitted()
    description: str = omitted()
    """What it does, in a sentence, and its public address — the page's columns, empty when it has
    none."""
    site: str = omitted()
    configured: str = omitted()
    """The `[projects]` entry of the configuration, where there is one."""
    located: str = omitted()
    """Where the clone really is on this machine — said only by the project's own page, empty when
    there is none."""
    source: Literal["board", "config"] = omitted()
    """Where this row came from: the board, or the file on this machine."""
    cover: Picture = omitted()
    """The banner of its page, and the mark in front of its name. See `Picture`."""
    icon: Picture = omitted()
    builtin: bool = omitted()
    """« Sans projet », where the tickets without a project go: never deleted, never given a
    repository. See `projectless.py`."""
    shelved: bool = omitted()
    """Archived — put away, not deleted: hidden from the lists and the pickers, no ideas and no
    schedule for it, its tickets kept. See `projects.SHELVED`."""


class ProjectCheck(Shape):
    """What a repository and a folder turn out to be, asked while a new project is written."""

    repository: str = omitted()
    """The repository as it will be kept: `https://github.com/owner/name`."""
    cloned: str = omitted()
    """Where this machine already has its clone; empty, it is cloned at the first ticket."""
    repository_error: str = omitted()
    path: str = omitted()
    origin: str = omitted()
    """The folder's `origin` remote — a GitHub address when it is GitHub's."""
    path_error: str = omitted()


class Pictures(Shape):
    """What a picture's change answers: both pictures of the project, as they now are."""

    id: str
    cover: Picture
    icon: Picture


class ProjectDetail(Project):
    """One project, opened: the row, and what is written on its page."""

    content: str
    version: str


class ProjectBrief(Shape):
    """A project's brief as the editor opens it, and what saving it would not keep."""

    content: str
    version: str
    """What `saveProject` is handed back as `base`: refused if the page no longer says it."""
    losses: dict[str, int]
    """What a save would drop of the page, by kind and count — empty: a page is its Markdown."""


class ValidationField(Shape):
    """One switch of the automatic validation, worded as the global card words it."""

    kind: TicketKind
    name: str
    """The global setting's key, `runner.force_validated_code`."""
    label: str
    help: str


class ByKind(Shape):
    """One switch for each type of ticket.

    A diagnostic's is always off: it closes by itself once its fix tickets are
    written, and there is nothing of it to validate.
    """

    code: bool
    publication: bool
    writing: bool
    external: bool
    diagnostic: bool


class Validation(Shape):
    own: bool
    """Whether the project has its own switches; false, the file's apply."""
    values: ByKind
    """What applies to its tickets: its own switches, or the file's."""
    global_: ByKind = Field(alias="global")
    """The file's, whatever the project says."""
    fields: list[ValidationField]


class ProjectIdeas(Shape):
    """Whether ideas are found for a project on a schedule — see idea_schedule.py."""

    enabled: bool
    """What applies to it: its own word, or the file's."""
    own: bool
    """Whether the project says so itself, against the file saying for it."""
    schedule: str
    """`runner.ideas_schedule`, so the page can say that nothing is scheduled at all."""


class ProjectLocalCi(Shape):
    """Whether a project's CI runs on this machine before its pull request — see local_ci.py."""

    enabled: bool
    """What applies to it: its own word, or the file's."""
    own: bool
    """Whether the project says so itself, against `runner.local_ci` saying for it."""
    global_: bool = Field(alias="global")
    """`runner.local_ci`, whatever the project says."""
    command: str
    """What runs its CI; empty, its GitHub workflows through `act` when it is installed."""
    docker: bool
    """Whether Docker answers on this machine."""
    unavailable: str
    """Why it cannot be turned on here, or empty when it can."""


class ProjectPreview(Shape):
    """What is started to photograph a project's pages — see preview.py; empty, nothing is."""

    command: str
    url: str
    pages: list[str]
    chrome: bool
    """Whether a Chrome is installed here to take them."""


class ProjectPlan(Shape):
    """When the project's tickets are ticked « Plan d'abord » by themselves — see planning.py."""

    priority: int | None
    """The lowest priority score planned first; none for no threshold."""
    subtypes: list[str]
    """The sub-types always planned first, by key."""
    column: bool
    """Whether the board has the checkbox to tick."""


class ProjectSelfReview(Shape):
    """Whether a project's branches are reviewed before their pull request — see review.py."""

    enabled: bool
    """What applies to it: its own word, or the file's."""
    own: bool
    """Whether the project says so itself, against `runner.self_review` saying for it."""
    global_: bool = Field(alias="global")
    """`runner.self_review`, whatever the project says."""


class ProjectBrowser(Shape):
    """The browser of a project's external tickets — see browser.py."""

    value: Literal["ponos", "chrome"]
    """What applies to it: its own word, or `[browser] default`."""
    own: bool
    """Whether the project says so itself."""
    global_: Literal["ponos", "chrome"] = Field(alias="global")
    """`[browser] default`, whatever the project says."""
    missing: str
    """Why Ponos's browser cannot start on this machine, "" when it can."""
    project: str
    """The project's name, which its profile is kept under."""
    sites: list[str]
    """The domains its profile holds cookies for: the sites it is signed in to."""


class DiagnosticHost(Shape):
    """A machine a project's diagnostics may open a shell on — see diagnostic.py."""

    address: str
    """`user@host`, a port after a colon at most."""
    entry: str
    """The vault entry that opens it; empty, the keys the machine already has."""
    label: str
    """What the machine is, for the person reading the report."""


class ProjectDiagnostic(Shape):
    """What a project's diagnostics may reach, and where their fix tickets land."""

    mcp: list[str]
    """The admin MCP servers they may ask, by name, read only."""
    hosts: list[DiagnosticHost]
    urls: list[str]
    """The production addresses they may `curl`, GET only."""
    ready: bool
    """Whether their fix tickets go straight to Ready rather than to the drafts."""
    entries: list[str]
    """The names of the vault's entries, to choose a host's from."""


class ProjectPath(Shape):
    """Where a project's repository is, by its own word — see project_settings.py."""

    value: str
    """The path the project holds itself; empty, the page's."""


class ProjectVault(Shape):
    """The keys a project's sessions are given — see vault.py."""

    entries: dict[str, str]
    """The project's own: `VARIABLE` → the item it is read from."""
    provider: str
    """Where an item is read from when it names no other provider."""


class GuardRules(Shape):
    read_only: list[str]
    forbidden: list[str]
    commands: list[str]
    push_default: bool
    force_push: bool
    delete_branch: bool


class GuardBlock(Shape):
    ticket: str
    title: str
    at: str
    text: str


class ProjectGuards(Shape):
    """What a project's sessions may not do, and what was refused lately — see guards.py."""

    rules: GuardRules
    """The file's `[guards]` and the project's own, together."""
    own: bool
    """Whether the project's `.ponos.toml` adds rules of its own."""
    blocks: list[GuardBlock]
    """The latest refusals, newest first."""


class ProjectPrefix(Shape):
    """What the project's tickets are numbered under: `PON` for `PON-142`."""

    value: str
    fixed: bool
    """True for « Sans projet », whose prefix is the same everywhere and is not chosen."""


class ProjectSettings(Shape):
    """What a project decides for itself — see project_settings.py."""

    id: str
    validation: Validation
    ideas: ProjectIdeas
    local_ci: ProjectLocalCi
    self_review: ProjectSelfReview
    setup: str
    """The command run in each fresh worktree before its session; empty, the repository's `.ponos/setup.sh` if any."""
    preview: ProjectPreview
    plan: ProjectPlan
    browser: ProjectBrowser
    diagnostic: ProjectDiagnostic
    path: ProjectPath
    vault: ProjectVault
    guards: ProjectGuards
    prefix: ProjectPrefix


class ProjectNotes(Shape):
    """What a project's sessions learned — see notes.py."""

    id: str
    kept: list[str]
    """The notes every ticket of the project is told."""
    proposed: list[str]
    """What sessions proposed and nobody has kept or thrown away yet."""
    limit: int
    """Characters in one note."""
    capacity: int
    """Characters in the kept ones together."""


class ProjectDeleted(Shape):
    """What deleting a project did, as the server counts it."""

    id: str
    name: str
    url: str
    """Where the page can be restored from; empty when the board has no such address."""
    tickets: int
    blocked: int
    trashed: int


class Projects(Shape):
    projects: list[Project]
    workspace_root: str
