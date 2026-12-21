"""What the sessions are given to read: context, memories, library and skills."""

from __future__ import annotations

from .base import Shape


class Context(Shape):
    """The standing context: what reaches every ticket before the ticket itself."""

    text: str
    page: str
    """The page it is written on, "" where the workspace has none."""
    editable: bool


class Memory(Shape):
    """One thing Ponos remembers — see memory.py."""

    id: int
    text: str
    kind: str
    """person, preference, project or reference."""
    scope: str
    """"" for every project, else the project's id."""
    scope_name: str
    source: str
    """ticket, chat or manual."""
    source_ref: str
    """The ticket or the conversation it came from; `file:<name>` for an imported file."""
    status: str
    """accepted (sessions read it), proposed (waiting) or refused."""
    created: str
    updated: str


class Memories(Shape):
    memories: list[Memory]
    kinds: list[str]
    auto_accept: bool
    """Whether a proposal is accepted without waiting."""
    importable: int
    """Memory files of the console's assistant not imported yet."""
    limit: int
    """Characters in one memory."""
    capacity: int
    """Characters of memories a prompt carries at most."""


class LibraryFile(Shape):
    """One reference file of the library — see library.py."""

    id: int
    name: str
    description: str
    tags: list[str]
    projects: list[str]
    """The ids of the projects it is for; empty for every project."""
    project_names: list[str]
    kind: str
    """image, video or document."""
    type: str
    size: int
    created: str
    updated: str
    path: str
    """Where a session reads it on this machine."""


class Library(Shape):
    files: list[LibraryFile]
    tags: list[str]
    """Every tag in use."""
    count: int
    """Files in the library, whatever the filters."""
    total: int
    """Bytes the library takes."""
    max_mb: int
    """The most a file may weigh."""


class LibraryKept(Library):
    kept: LibraryFile


class MemoriesImported(Memories):
    imported: int


class SkillFile(Shape):
    path: str
    size: int


class SkillClash(Shape):
    project: str
    project_name: str


class Skill(Shape):
    """A skill Ponos gives its sessions — see skills.py."""

    id: int
    name: str
    description: str
    enabled: bool
    scope: list[str]
    """Project ids; empty for every session."""
    files: int
    """Files beside the SKILL.md."""
    created: str
    updated: str
    scope_names: list[str]
    conflicts: list[SkillClash]
    """Projects in its scope whose repository already holds a skill of that name: theirs wins."""


class RepositorySkill(Shape):
    name: str
    description: str
    project: str
    project_name: str
    repository: str


class Skills(Shape):
    skills: list[Skill]
    repositories: list[RepositorySkill]
    """What the repositories hold, read only."""
    file_limit: int
    """Bytes in one attached file."""


class SkillOpened(Shape):
    id: int
    name: str
    description: str
    enabled: bool
    scope: list[str]
    files: int
    created: str
    updated: str
    markdown: str
    body: str
    attached: list[SkillFile]


class ContextSaved(Shape):
    ok: bool
    text: str
    """What the page now says, trimmed."""
