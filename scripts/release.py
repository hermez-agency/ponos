#!/usr/bin/env python3
"""Cutting a release, in the four gestures that make one.

    python3 scripts/release.py current           what version this tree is
    python3 scripts/release.py notes [VERSION]   the changelog entry, on stdout
    python3 scripts/release.py bump  KIND        promote Unreleased, write the version
    python3 scripts/release.py check [VERSION]   everything that must be true before a tag
    python3 scripts/release.py publish [VERSION] the GitHub release, from the tag
    python3 scripts/release.py tag     [VERSION] the tag of a version main carries, if it has none

The version lives in `__version__`, in `src/ponos/__init__.py` — and is copied
into `pyproject.toml`, which the Python tools require to say one; `bump` writes
both and `check` refuses a tree where they differ. The notes live in exactly one
place, `CHANGELOG.md`. Everything else is derived: the tag is `v` and the version, the
release title is the name and the version, the release body is the changelog
section. Nothing here invents a number or writes prose; it moves what a human
already wrote into the shapes git and GitHub want.

`bump` is the only verb that changes a file, and it changes both of them at
once: a version written without its changelog entry, or an entry promoted
without its version, is the failure mode this script exists to make impossible.

The Dokploy template in `docker/dokploy/` pins the image of a version — never
`latest` — and `bump` moves that pin with `__version__`, so the tagged tree
points at the very image its tag publishes. `check` refuses a pin that lags.

`tag` asks GitHub what ci.yml said of the very commit it is about to tag, and
gives no tag to one that is not green: a tag is what installations update to,
and one whose suite fails gets neither a release nor an image.

`publish` is idempotent. It is run twice on purpose — once by the release
workflow when the tag lands, and once by hand when Actions is not the one
doing it — and the second run finds the release already there and says so.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INIT = ROOT / "src" / "ponos" / "__init__.py"
PYPROJECT = ROOT / "pyproject.toml"
CHANGELOG = ROOT / "CHANGELOG.md"
BLUEPRINT = ROOT / "docker" / "dokploy"

# Where the Dokploy template says its version: the image it pulls, and the
# catalogue entry, which Dokploy requires to match it.
PINS = {
    "docker-compose.yml": re.compile(r"(image: ghcr\.io/hermez-agency/ponos:)([^\s]+)"),
    "meta.json": re.compile(r'("version": ")([^"]+)(")'),
}
NAME = "ponos"

# X.Y.Z, with room for the -rc.1 nobody has needed yet but everybody eventually does.
VERSION = re.compile(r"^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$")

# "## [0.2.0] - 2026-08-31", "## [0.2.0] — 2026-08-31", "## [Unreleased]".
# The dash is whichever one the hand that wrote the line reached for.
HEADING = re.compile(r"^##\s+\[(?P<version>[^\]]+)\]\s*(?:[-–—]\s*(?P<date>.+?))?\s*$")

UNRELEASED = "Unreleased"


class Problem(Exception):
    """Something a human has to decide about. Printed, never raised at them."""


# -- the version -------------------------------------------------------------


def parse(version: str) -> tuple[int, int, int, str]:
    match = VERSION.match(version.strip())
    if not match:
        raise Problem(f"{version!r} is not a version: expected X.Y.Z, optionally X.Y.Z-rc.1")
    major, minor, patch, pre = match.groups()
    return int(major), int(minor), int(patch), pre or ""


def next_version(current: str, kind: str, first: bool = False) -> str:
    """`patch`, `minor`, `major` — or an explicit version, which wins over all three.

    An explicit version has to move *forward*: releasing 0.1.0 again, or going
    back to it, is a mistake that only shows up once the tag is published.

    `first` is the one exception, and it happens once in a repository's life.
    Before anything has been released, `__version__` is not the last release —
    there isn't one — it is the number the tree is being prepared under. Asking
    for exactly that number is then the right request, and the only way to cut a
    first release under the version the code already claims.
    """
    major, minor, patch, _ = parse(current)
    if kind == "major":
        return f"{major + 1}.0.0"
    if kind == "minor":
        return f"{major}.{minor + 1}.0"
    if kind == "patch":
        return f"{major}.{minor}.{patch + 1}"
    parse(kind)
    if order(kind) < order(current) or (order(kind) == order(current) and not first):
        raise Problem(f"{kind} does not come after {current} — a release only moves forward")
    return kind


def order(version: str) -> tuple[int, int, int, int, str]:
    """Sortable. A prerelease comes *before* the release it leads to."""
    major, minor, patch, pre = parse(version)
    return (major, minor, patch, 0 if pre else 1, pre)


def read_version(init: Path | None = None) -> str:
    text = (init or INIT).read_text(encoding="utf-8")
    match = re.search(r'^__version__\s*=\s*"([^"]+)"', text, re.MULTILINE)
    if not match:
        raise Problem(f"no __version__ in {init or INIT}")
    return match.group(1)


def write_version(version: str, init: Path | None = None) -> None:
    path = init or INIT
    text = path.read_text(encoding="utf-8")
    text, count = re.subn(
        r'^__version__\s*=\s*"[^"]+"',
        f'__version__ = "{version}"',
        text,
        count=1,
        flags=re.MULTILINE,
    )
    if count != 1:
        raise Problem(f"no __version__ to rewrite in {path}")
    path.write_text(text, encoding="utf-8")


# The `version = "..."` of the `[project]` table: the first one in the file.
PROJECT_VERSION = re.compile(r'^(version\s*=\s*")([^"]+)(")', re.MULTILINE)


def read_project_version(pyproject: Path | None = None) -> str:
    match = PROJECT_VERSION.search((pyproject or PYPROJECT).read_text(encoding="utf-8"))
    return match.group(2) if match else ""


def write_project_version(version: str, pyproject: Path | None = None) -> None:
    path = pyproject or PYPROJECT
    text, count = PROJECT_VERSION.subn(
        lambda match: match.group(1) + version + match.group(3),
        path.read_text(encoding="utf-8"),
        count=1,
    )
    if count != 1:
        raise Problem(f"no version to rewrite in {path}")
    path.write_text(text, encoding="utf-8")


def read_pins(blueprint: Path | None = None) -> dict[str, str]:
    """The version each file of the Dokploy template pins."""
    found = {}
    for name, pattern in PINS.items():
        match = pattern.search(((blueprint or BLUEPRINT) / name).read_text(encoding="utf-8"))
        found[name] = match.group(2) if match else ""
    return found


def write_pins(version: str, blueprint: Path | None = None) -> None:
    for name, pattern in PINS.items():
        path = (blueprint or BLUEPRINT) / name
        text, count = pattern.subn(
            lambda match: match.group(1) + version + "".join(match.groups()[2:]),
            path.read_text(encoding="utf-8"),
            count=1,
        )
        if count != 1:
            raise Problem(f"no version to rewrite in {path}")
        path.write_text(text, encoding="utf-8")


# -- the changelog -----------------------------------------------------------


def sections(text: str) -> list[tuple[str, str, str]]:
    """Every `## [...]` section, in the order the file has them: (version, date, body)."""
    found: list[tuple[str, str, str]] = []
    lines = text.splitlines()
    starts = [(i, m) for i, line in enumerate(lines) if (m := HEADING.match(line))]
    for position, (index, match) in enumerate(starts):
        end = starts[position + 1][0] if position + 1 < len(starts) else len(lines)
        body = "\n".join(lines[index + 1 : end]).strip("\n")
        found.append((match.group("version"), (match.group("date") or "").strip(), body))
    return found


def released(text: str) -> list[tuple[str, str, str]]:
    return [entry for entry in sections(text) if entry[0] != UNRELEASED]


def notes_for(text: str, version: str) -> str:
    for name, _date, body in sections(text):
        if name == version:
            if not body.strip():
                raise Problem(f"the {version} section of CHANGELOG.md is empty")
            return body.strip()
    raise Problem(f"CHANGELOG.md has no [{version}] section")


def promote(text: str, version: str, date: str) -> str:
    """Turn `## [Unreleased]` into `## [version] - date`, and open a fresh Unreleased.

    Refuses an empty Unreleased: a release with no notes is a tag, and a tag is
    not what anybody came here for.
    """
    for name, _date, _body in sections(text):
        if name == version:
            raise Problem(f"CHANGELOG.md already has a [{version}] section")
    for name, _date, body in sections(text):
        if name == UNRELEASED:
            if not body.strip():
                raise Problem("nothing under [Unreleased] — there is no release to cut")
            break
    else:
        raise Problem("CHANGELOG.md has no [Unreleased] section to promote")

    lines = text.splitlines(keepends=True)
    for index, line in enumerate(lines):
        match = HEADING.match(line.rstrip("\n"))
        if match and match.group("version") == UNRELEASED:
            lines[index] = f"## [{UNRELEASED}]\n\n## [{version}] - {date}\n"
            return "".join(lines)
    raise Problem("CHANGELOG.md has no [Unreleased] section to promote")  # unreachable


# -- git and gh --------------------------------------------------------------


def git(*arguments: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *arguments], cwd=ROOT, capture_output=True, text=True, check=False, timeout=120
    )


def out(*arguments: str) -> str:
    return git(*arguments).stdout.strip()


def tag_exists(tag: str) -> bool:
    """Locally *and* on the remote: a tag somebody else pushed is just as published.

    A remote that cannot be reached is not an answer, and answering "no" to it
    would let `check` bless a tag that already exists. It says so instead.
    """
    if out("tag", "--list", tag):
        return True
    try:
        looked = git("ls-remote", "--exit-code", "--tags", "origin", tag)
    except subprocess.SubprocessError as error:
        raise Problem(f"origin could not be asked whether {tag} exists: {error}") from error
    if looked.returncode not in (0, 2):
        raise Problem(f"origin could not be asked whether {tag} exists: {looked.stderr.strip()}")
    return looked.returncode == 0


def gh(*arguments: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["gh", *arguments], cwd=ROOT, capture_output=True, text=True, check=False, timeout=120
    )


def asked(*arguments: str) -> object:
    looked = gh(*arguments)
    if looked.returncode != 0:
        raise Problem(f"GitHub could not be asked about CI: {looked.stderr.strip()}")
    return json.loads(looked.stdout)


def ci_problem(commit: str) -> str:
    """Why CI has not passed `commit`, or "" when every job of it has.

    Job by job rather than the run's own verdict: the `release` job of ci.yml
    asks from inside the run, which has none yet.
    """
    runs = asked(
        "run", "list", "--workflow", "ci.yml", "--event", "push",
        "--commit", commit, "--limit", "1", "--json", "databaseId",
    )  # fmt: skip
    if not isinstance(runs, list) or not runs:
        return f"ci.yml has not run on {commit[:8]}"
    viewed = asked("run", "view", str(runs[0]["databaseId"]), "--json", "jobs")
    assert isinstance(viewed, dict)
    jobs = [job for job in viewed["jobs"] if job["name"] != "release"]
    red = [job["name"] for job in jobs if job["conclusion"] != "success"]
    if red or not jobs:
        return f"CI is not green on {commit[:8]}: {', '.join(red) or 'no job'}"
    return ""


# -- the verbs ---------------------------------------------------------------


def command_current(arguments: argparse.Namespace) -> int:
    print(read_version())
    return 0


def command_notes(arguments: argparse.Namespace) -> int:
    version = arguments.version or read_version()
    print(notes_for(CHANGELOG.read_text(encoding="utf-8"), version))
    return 0


def command_bump(arguments: argparse.Namespace) -> int:
    current = read_version()
    text = CHANGELOG.read_text(encoding="utf-8")
    version = next_version(current, arguments.kind, first=not released(text))
    date = dt.date.today().isoformat()
    text = promote(text, version, date)
    CHANGELOG.write_text(text, encoding="utf-8")
    write_version(version)
    write_project_version(version)
    write_pins(version)
    print(f"{current} → {version}  ({date})")
    print(f"  {INIT.relative_to(ROOT)}")
    print(f"  {PYPROJECT.relative_to(ROOT)}")
    print(f"  {CHANGELOG.relative_to(ROOT)}")
    print(f"  {BLUEPRINT.relative_to(ROOT)}/")
    print("\nthe site's /changelog/ is built from it: python3 scripts/build_blog.py")
    print(f"review the diff, commit it with docs/, then: {sys.argv[0]} check")
    return 0


def command_check(arguments: argparse.Namespace) -> int:
    """Everything that must be true before a tag exists. Says all of it, not the first."""
    version = arguments.version or read_version()
    problems: list[str] = []

    try:
        parse(version)
    except Problem as error:
        problems.append(str(error))

    if version != read_version():
        problems.append(f"__version__ is {read_version()}, not {version}")

    if read_project_version() != version:
        problems.append(
            f"pyproject.toml says {read_project_version() or 'no version'}, not {version}"
        )

    for name, pinned in read_pins().items():
        if pinned != version:
            problems.append(
                f"{BLUEPRINT.relative_to(ROOT)}/{name} pins {pinned or 'nothing'}, not {version}"
            )

    text = CHANGELOG.read_text(encoding="utf-8")
    try:
        notes_for(text, version)
    except Problem as error:
        problems.append(str(error))

    newest = released(text)
    if newest and newest[0][0] != version:
        problems.append(
            f"the newest released section of CHANGELOG.md is [{newest[0][0]}], not [{version}]"
        )

    tag = f"v{version}"
    try:
        if tag_exists(tag):
            problems.append(f"{tag} already exists — releasing it again would move a published tag")
    except Problem as error:
        problems.append(str(error))

    if out("status", "--porcelain"):
        problems.append("the working tree has uncommitted changes")

    branch = out("rev-parse", "--abbrev-ref", "HEAD")
    if branch != arguments.branch:
        problems.append(f"on {branch}, not {arguments.branch} (--branch says otherwise)")

    for problem in problems:
        print(f"  ✗ {problem}")
    if problems:
        return 1
    print(f"  ✓ {NAME} {version} is ready to tag as {tag}")
    return 0


def command_publish(arguments: argparse.Namespace) -> int:
    """Create the GitHub release for a tag that already exists. Twice is fine."""
    version = arguments.version or read_version()
    tag = f"v{version}"

    reference = os.environ.get("GITHUB_REF_NAME", "")
    if reference and reference != tag:
        print(f"  ✗ the tag being built is {reference}, but __version__ says {tag}")
        print("    the tag was placed on a commit that does not carry its own version")
        return 1

    body = notes_for(CHANGELOG.read_text(encoding="utf-8"), version)

    if (
        subprocess.run(
            ["gh", "release", "view", tag], cwd=ROOT, capture_output=True, text=True, check=False
        ).returncode
        == 0
    ):
        print(f"  · {tag} is already released — nothing to do")
        return 0

    created = subprocess.run(
        ["gh", "release", "create", tag, "--title", f"{NAME} {version}", "--notes-file", "-"],
        cwd=ROOT,
        input=body,
        capture_output=True,
        text=True,
        check=False,
    )
    if created.returncode != 0:
        print(f"  ✗ gh release create: {created.stderr.strip() or created.stdout.strip()}")
        return 1
    print(f"  ✓ {created.stdout.strip() or tag}")
    return 0


def command_tag(arguments: argparse.Namespace) -> int:
    """Give a version merged on main the tag nobody pushed. A tag already there is not an error.

    This is what the `release` job of ci.yml runs on every push to main, so a
    version reaches its tag whoever merged it. It never moves a tag: a version
    that has one is left alone, and one that does not pass `check`, or whose
    commit CI has not passed, gets none.
    """
    version = arguments.version or read_version()
    tag = f"v{version}"
    if tag_exists(tag):
        print(f"  · {tag} already exists — nothing to do")
        return 0
    if command_check(arguments) != 0:
        return 1
    problem = ci_problem(out("rev-parse", "HEAD"))
    if problem:
        print(f"  ✗ {problem}")
        return 1
    created = git("tag", "-a", tag, "-m", f"{NAME} {version}")
    if created.returncode != 0:
        raise Problem(f"git tag {tag}: {created.stderr.strip()}")
    pushed = git("push", "origin", tag)
    if pushed.returncode != 0:
        raise Problem(f"git push origin {tag}: {pushed.stderr.strip()}")
    print(f"  ✓ {tag} pushed")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="scripts/release.py", description=f"Cut a {NAME} release."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    current = subparsers.add_parser("current", help="the version this tree carries")
    current.set_defaults(function=command_current)

    notes = subparsers.add_parser("notes", help="the changelog entry for a version")
    notes.add_argument("version", nargs="?")
    notes.set_defaults(function=command_notes)

    bump = subparsers.add_parser("bump", help="promote Unreleased and write the new version")
    bump.add_argument("kind", help="patch | minor | major | X.Y.Z")
    bump.set_defaults(function=command_bump)

    check = subparsers.add_parser("check", help="what must be true before the tag")
    check.add_argument("version", nargs="?")
    check.add_argument("--branch", default="main", help="the branch a release is cut from")
    check.set_defaults(function=command_check)

    publish = subparsers.add_parser("publish", help="the GitHub release, from an existing tag")
    publish.add_argument("version", nargs="?")
    publish.set_defaults(function=command_publish)

    tag = subparsers.add_parser("tag", help="tag the version main carries, if it has no tag")
    tag.add_argument("version", nargs="?")
    tag.add_argument("--branch", default="main", help="the branch a release is cut from")
    tag.set_defaults(function=command_tag)

    return parser


def main(argv: list[str] | None = None) -> int:
    arguments = build_parser().parse_args(argv)
    try:
        return int(arguments.function(arguments))
    except Problem as error:
        print(f"  ✗ {error}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
