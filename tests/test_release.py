"""`scripts/release.py`, the build that is committed, and the pages that are published."""

from __future__ import annotations

import argparse
import ast
import base64
import contextlib
import gzip
import html
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from email.message import Message
from pathlib import Path

import release
from support import (
    FRONTEND,
    ROOT,
    Skip,
    _bare_api,
    _config,
    _environment,
    _head,
    _plain,
    _TalkClient,
    case,
)
from website import common

from ponos import __version__, state, update
from ponos import config as C
from ponos.__main__ import _status_budget, banner, build_parser, subcommands, welcome
from ponos.__main__ import main as cli_main
from ponos.web import overview as web_overview
from ponos.web import settings as web_settings


def _searched(pattern: str, text: str, flags: int = 0) -> re.Match[str]:
    """`re.search` where the test expects a match: none is a failure, said with its pattern."""
    found = re.search(pattern, text, flags)
    assert found is not None, pattern
    return found


# -- releases ----------------------------------------------------------------


@case
def the_version_and_the_changelog_never_drift() -> None:
    """The one invariant the whole release system rests on.

    `__version__` and the newest released section of CHANGELOG.md are written by
    the same command, in the same breath. If they are ever seen apart, something
    edited one of them by hand — and the release that follows would ship a
    number whose notes describe a different one.
    """
    version = release.read_version()
    release.parse(version)  # raises if it is not a version at all

    entries = release.released(release.CHANGELOG.read_text(encoding="utf-8"))
    for name, dated, body in entries:
        release.parse(name)
        assert dated, f"[{name}] has no date"
        assert body.strip(), f"[{name}] has no notes"

    order = [release.order(name) for name, _date, _body in entries]
    assert order == sorted(order, reverse=True), "the changelog runs newest first"

    if entries:
        assert entries[0][0] == version, (
            f"__version__ is {version}, the newest changelog section is [{entries[0][0]}]"
        )


@case
def a_version_main_carries_gets_the_tag_nobody_pushed() -> None:
    """0.2.0 was merged and never tagged: `tag` is what ci.yml runs so that cannot recur."""
    calls: list[tuple[str, ...]] = []
    done = subprocess.CompletedProcess([], 0, "", "")
    saved = release.tag_exists, release.command_check, release.git, release.ci_problem
    try:

        def git(*arguments: str) -> subprocess.CompletedProcess[str]:
            calls.append(arguments)
            return done

        release.git = git
        release.ci_problem = lambda commit: ""
        arguments = release.build_parser().parse_args(["tag"])

        release.tag_exists = lambda tag: False
        release.command_check = lambda arguments: 0
        assert release.command_tag(arguments) == 0
        version = release.read_version()
        assert calls == [
            ("rev-parse", "HEAD"),
            ("tag", "-a", f"v{version}", "-m", f"ponos {version}"),
            ("push", "origin", f"v{version}"),
        ], calls

        # A tag that exists is never touched, and a tree `check` refuses gets none.
        calls.clear()
        release.tag_exists = lambda tag: True
        assert release.command_tag(arguments) == 0
        release.tag_exists = lambda tag: False
        release.command_check = lambda arguments: 1
        assert release.command_tag(arguments) == 1
        assert calls == []

        # Nor does a commit CI has not passed, though its tree is in order.
        release.command_check = lambda arguments: 0
        release.ci_problem = lambda commit: "core (3.11) failed"
        assert release.command_tag(arguments) == 1
        assert not [call for call in calls if call[0] in ("tag", "push")], calls
    finally:
        release.tag_exists, release.command_check, release.git, release.ci_problem = saved


@case
def a_tag_waits_for_every_ci_job_to_be_green() -> None:
    """1.0.0 was tagged while core was red on its commit: no release, no image."""

    def said(runs: str, jobs: list[tuple[str, str]]) -> str:
        viewed = json.dumps({"jobs": [{"name": n, "conclusion": c} for n, c in jobs]})

        def gh(*arguments: str, stdin: str | None = None) -> subprocess.CompletedProcess[str]:
            answer = runs if arguments[:2] == ("run", "list") else viewed
            return subprocess.CompletedProcess([], 0, answer, "")

        release.gh = gh
        return release.ci_problem("0123456789abcdef")

    saved = release.gh
    try:
        run = '[{"databaseId": 7}]'
        # The `release` job is the one asking: still running, it does not count.
        assert said(run, [("core (3.11)", "success"), ("release", "")]) == ""
        for conclusion in ("failure", "cancelled", "skipped", ""):
            problem = said(run, [("quality", conclusion), ("image", "success")])
            assert "quality" in problem and "image" not in problem, problem
        assert said(run, [("release", "")])
        assert said("[]", [])
    finally:
        release.gh = saved


@case
def the_tag_job_runs_after_every_other_job_of_ci() -> None:
    ci = (ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    jobs = ci.split("\njobs:\n", 1)[1]
    others = set(re.findall(r"^  ([\w-]+):$", jobs, re.MULTILINE)) - {"release"}
    needs = re.search(r"^  release:\n(?:    .*\n)*?    needs: \[([^\]]+)\]$", jobs, re.MULTILINE)
    assert needs, "the release job of ci.yml needs no other job"
    assert {name.strip() for name in needs.group(1).split(",")} == others


@case
def main_tags_its_version_and_starts_the_release_workflow_itself() -> None:
    """A tag pushed with the workflow token starts nothing: ci.yml has to dispatch the release."""
    workflows = ROOT / ".github" / "workflows"
    ci = (workflows / "ci.yml").read_text(encoding="utf-8")
    assert "gh workflow run release.yml" in ci
    # The branch it names is the one actions/checkout puts a push on: with
    # `--branch HEAD`, `check` refused every push and 0.3.0 never got its tag.
    asked = re.findall(r"^\s*python3 scripts/release\.py (tag\b.*)$", ci, re.MULTILINE)
    assert len(asked) == 1, asked
    assert release.build_parser().parse_args(asked[0].split()).branch == "main", asked
    assert "workflow_dispatch" in (workflows / "release.yml").read_text(encoding="utf-8")


@case
def the_dokploy_template_pins_the_image_of_this_version() -> None:
    """Never `latest`: the image the tag of this tree publishes, and `bump` moves it."""
    version = release.read_version()
    assert release.read_pins() == {"docker-compose.yml": version, "meta.json": version}

    copy = Path(tempfile.mkdtemp())
    for name in release.PINS:
        shutil.copy(release.BLUEPRINT / name, copy / name)
    release.write_pins("9.8.7", copy)
    assert release.read_pins(copy) == {"docker-compose.yml": "9.8.7", "meta.json": "9.8.7"}
    assert json.loads((copy / "meta.json").read_text(encoding="utf-8"))["version"] == "9.8.7"


@case
def the_dokploy_template_keeps_to_the_catalogues_rules() -> None:
    """What Dokploy/templates refuses, and the variables both files must agree on."""
    import tomllib

    compose = (release.BLUEPRINT / "docker-compose.yml").read_text(encoding="utf-8")
    template = tomllib.loads((release.BLUEPRINT / "template.toml").read_text(encoding="utf-8"))
    meta = json.loads((release.BLUEPRINT / "meta.json").read_text(encoding="utf-8"))

    for refused in ("ports:", "container_name", "networks:", ":latest"):
        assert refused not in compose, f"{refused} is not allowed in a Dokploy template"
    assert re.search(r"^services:\n  ponos:$", compose, re.MULTILINE), (
        "the service is the folder's name"
    )
    assert (
        [domain["serviceName"] for domain in template["config"]["domains"]]
        == [meta["id"]]
        == ["ponos"]
    )
    assert template["config"]["domains"][0]["port"] == 8787
    assert (release.BLUEPRINT / meta["logo"]).is_file()
    # An array of `KEY=value` strings: the catalogue's AGENTS.md refuses the table form.
    entries = template["config"]["env"]
    assert isinstance(entries, list), "env is an array of strings, not a table"
    env = dict(entry.split("=", 1) for entry in entries)
    given = set(env)
    read = set(re.findall(r"\$\{(\w+)\}", compose))
    assert given == read, given ^ read
    secrets = {"PONOS_WEB_PASSWORD", "PONOS_WEB_TOKEN"}
    assert all(env[name].startswith("${") for name in secrets), "generated, never written"
    for name in (
        "CLAUDE_CODE_OAUTH_TOKEN",
        "ANTHROPIC_API_KEY",
        "OPENROUTER_API_KEY",
        "GH_TOKEN",
        "PONOS_TELEGRAM_TOKEN",
        "PONOS_SLACK_TOKEN",
    ):
        assert env[name] == "", f"{name} is the user's to give"
    lines = (release.BLUEPRINT / "template.toml").read_text(encoding="utf-8").splitlines()
    for index, line in enumerate(lines):
        if re.match(r'\s*"\w+=', line):
            above = lines[index - 1].strip()
            assert above.startswith("#") or re.match(r'"\w+=', above), (
                f"{line.strip()} has no comment saying what it is"
            )


@case
def the_dokploy_template_deploys_a_console_that_answers_on_its_domain() -> None:
    """The template loaded the way Dokploy loads it: every variable, the port, a compose.

    Every `${NAME}` of the compose is given by template.toml — a missing one is an
    empty variable nobody was asked about. The domain points at the port the console
    listens on, and the healthcheck asks it the one question it answers without a key.
    `docker compose config` says whether the file is one at all, where Docker is.
    """
    import tomllib

    path = release.BLUEPRINT / "docker-compose.yml"
    compose = path.read_text(encoding="utf-8")
    template = tomllib.loads((release.BLUEPRINT / "template.toml").read_text(encoding="utf-8"))
    env = dict(entry.split("=", 1) for entry in template["config"]["env"])
    missing = set(re.findall(r"\$\{(\w+)\}", compose)) - set(env)
    assert not missing, f"the compose reads {sorted(missing)}, which template.toml never gives"
    for value in env.values():
        for name in re.findall(r"\$\{(\w+)(?::\d+)?\}", value):
            assert name in template["variables"] or name in ("domain", "password"), (
                f"{value} names a variable [variables] does not define"
            )

    port = C.Web().port
    assert [domain["port"] for domain in template["config"]["domains"]] == [port]
    assert f'- "{port}"' in compose, "the compose does not expose the console's port"
    assert f"http://127.0.0.1:{port}/healthz" in compose, "the healthcheck asks elsewhere"
    assert re.search(r"^    user: ponos$", compose, re.MULTILINE), "the service would run as root"
    assert re.search(r"^          memory: \d+[gm]$", compose, re.MULTILINE), "no memory ceiling"
    # The four volumes of the image (Dockerfile, README "Docker"), by name.
    volumes = re.findall(r"^      - (ponos-[a-z]+):(\S+)$", compose, re.MULTILINE)
    assert dict(volumes) == {
        "ponos-data": "/data",
        "ponos-workspace": "/workspace",
        "ponos-claude": "/home/ponos/.claude",
        "ponos-gh": "/home/ponos/.config/gh",
    }
    declared = compose.split("\nvolumes:\n", 1)[1]
    assert re.findall(r"^  (ponos-[a-z]+):$", declared, re.MULTILINE) == [v for v, _ in volumes]

    docker = shutil.which("docker")
    if not docker or subprocess.run([docker, "compose", "version"], capture_output=True).returncode:
        return
    # Dokploy's own substitution, with a value in place of each helper.
    given = {
        name: re.sub(r"\$\{[^}]+\}", "ponos.example.com", value) for name, value in env.items()
    }
    checked = subprocess.run(
        [docker, "compose", "-f", str(path), "-p", "ponos", "config", "--format", "json"],
        capture_output=True,
        text=True,
        env={**os.environ, **given},
        cwd=tempfile.mkdtemp(),
    )
    assert checked.returncode == 0, checked.stderr
    service = json.loads(checked.stdout)["services"]["ponos"]
    assert service["image"] == f"ghcr.io/hermez-agency/ponos:{release.read_version()}"
    assert service["environment"]["TZ"] == "UTC"
    assert service["healthcheck"]["test"][-1].endswith("/healthz")


class _Forge:
    """GitHub as `release.gh` sees it: the release, its run, the catalogue and the fork."""

    TEMPLATE = {"docker-compose.yml": "new-compose", "meta.json": "new-meta", "ponos.svg": "logo"}

    def __init__(self, listed: str = "1.0.0", image: str = "success") -> None:
        self.listed, self.image, self.latest = listed, image, "v1.1.0"
        self.shelf = {"docker-compose.yml": "old", "meta.json": "old-meta", "ponos.svg": "logo"}
        self.branches: dict[str, dict[str, str]] = {}
        self.posted: list[tuple[str, dict[str, object]]] = []
        self.down = False

    def __call__(
        self, *arguments: str, stdin: str | None = None
    ) -> subprocess.CompletedProcess[str]:
        def done(value: object) -> subprocess.CompletedProcess[str]:
            return subprocess.CompletedProcess([], 0, json.dumps(value), "")

        if self.down:
            return subprocess.CompletedProcess([], 1, "", "no route to GitHub")
        if arguments[:2] == ("release", "view"):
            return done({"tagName": self.latest})
        if arguments[:2] == ("run", "list"):
            assert arguments[arguments.index("--branch") + 1] == "v1.1.0", arguments
            return done([{"databaseId": 7}])
        if arguments[:2] == ("run", "view"):
            return done(
                {
                    "jobs": [
                        {"name": "release", "conclusion": "success"},
                        {"name": "image", "conclusion": self.image},
                    ]
                }
            )
        assert arguments[0] == "api", arguments
        path = arguments[1]
        if stdin is not None:
            payload = json.loads(stdin)
            self.posted.append((path, payload))
            if path.endswith("/git/blobs"):
                return done({"sha": payload["content"]})
            if path.endswith("/git/refs"):
                self.branches[payload["ref"].removeprefix("refs/heads/")] = dict(self.TEMPLATE)
            return done({"sha": "made"})
        if "/contents/" in path:
            if "/meta.json" in path:
                content = base64.b64encode(json.dumps({"version": self.listed}).encode())
                return done({"content": content.decode()})
            if path.startswith("repos/hermez-agency/ponos/"):
                assert path.endswith("docker/dokploy?ref=v1.1.0"), path
                files = self.TEMPLATE
            elif path.startswith("repos/Dokploy/templates/"):
                files = self.shelf
            else:
                files = self.branches[path.partition("?ref=")[2]]
            return done([{"name": name, "sha": sha} for name, sha in files.items()])
        if path == "repos/Dokploy/templates":
            return done({"default_branch": "canary"})
        if path == "repos/Dokploy/templates/git/ref/heads/canary":
            return done({"object": {"sha": "head"}})
        if path == "repos/Dokploy/templates/git/commits/head":
            return done({"tree": {"sha": "root"}})
        if "/git/blobs/" in path:
            return done({"content": path.rpartition("/")[2], "encoding": "base64"})
        if path.startswith("repos/hermez-agency/templates/git/ref/heads/"):
            if path.rpartition("/")[2] in self.branches:
                return done({"object": {"sha": "made"}})
            return subprocess.CompletedProcess([], 1, "", "gh: Not Found (HTTP 404)")
        raise AssertionError(f"not expected: {path}")


def _released_to(forge: _Forge, *arguments: str) -> tuple[int, str]:
    """`scripts/release.py ARGUMENTS`, with `forge` for GitHub: its status and what it said."""
    saved = release.gh
    said = io.StringIO()
    try:
        release.gh = forge
        with contextlib.redirect_stdout(said), _environment(GITHUB_ACTIONS=None):
            status = release.main(list(arguments))
    finally:
        release.gh = saved
    return status, said.getvalue()


@case
def a_release_leaves_a_branch_on_the_catalogues_fork_and_a_link() -> None:
    """The branch carries the tag's template where the catalogue keeps it; no pull request."""
    forge = _Forge()
    status, said = _released_to(forge, "dokploy", "1.1.0")
    assert status == 0, said
    assert all(path.startswith("repos/hermez-agency/templates/") for path, _ in forge.posted)
    sent = {path.rpartition("/")[2]: payload for path, payload in forge.posted}
    assert sent["trees"]["base_tree"] == "root"
    entries = sent["trees"]["tree"]
    assert isinstance(entries, list)
    # The logo did not change: only what did is written.
    assert {entry["path"]: entry["sha"] for entry in entries} == {
        "blueprints/ponos/docker-compose.yml": "new-compose",
        "blueprints/ponos/meta.json": "new-meta",
    }
    assert sent["commits"]["parents"] == ["head"]
    assert sent["refs"]["ref"] == "refs/heads/update-ponos-template-1.1.0"
    link = _searched(r"https://\S+", said).group(0)
    assert link.startswith(
        "https://github.com/Dokploy/templates/compare/"
        "canary...hermez-agency:templates:update-ponos-template-1.1.0?expand=1&title="
    ), link

    # Run again, it writes nothing and gives the link again.
    forge.posted.clear()
    status, said = _released_to(forge, "dokploy", "1.1.0")
    assert status == 0 and link in said and not forge.posted, said

    # A branch somebody has since changed is not overwritten.
    forge.branches["update-ponos-template-1.1.0"]["meta.json"] = "edited"
    status, said = _released_to(forge, "dokploy", "1.1.0")
    assert status == 1 and "delete it" in said and not forge.posted, said


@case
def a_release_whose_image_failed_prepares_nothing() -> None:
    for conclusion in ("failure", "skipped", "cancelled", ""):
        forge = _Forge(image=conclusion)
        status, said = _released_to(forge, "dokploy", "1.1.0")
        assert status == 1 and "no image" in said, said
        assert not forge.posted and "https://" not in said, said

    workflow = (ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    assert re.search(r"^  catalogue:\n    needs: image$", workflow, re.MULTILINE), (
        "the catalogue's reminder does not wait for the image"
    )


@case
def nothing_is_prepared_that_the_catalogue_has_no_use_for() -> None:
    for listed, expected in (("1.2.0", 1), ("1.1.0", 0)):
        forge = _Forge(listed=listed)
        forge.shelf = dict(forge.TEMPLATE)
        status, said = _released_to(forge, "dokploy", "1.1.0")
        assert status == expected and not forge.posted, said
    status, said = _released_to(_Forge(), "dokploy", "1.1.0-rc.1")
    assert status == 1 and "prerelease" in said, said


@case
def a_catalogue_behind_the_last_release_is_said_and_never_fails() -> None:
    status, said = _released_to(_Forge(listed="0.2.0"), "catalogue")
    assert status == 0, said
    assert "is at 0.2.0, the last release is 1.1.0" in said, said
    assert "release.py dokploy 1.1.0" in said, said

    status, said = _released_to(_Forge(listed="1.1.0"), "catalogue")
    assert status == 0 and "✓" in said, said

    forge = _Forge()
    forge.down = True
    status, said = _released_to(forge, "catalogue")
    assert status == 0 and "could not be compared" in said, said


@case
def a_release_only_ever_moves_forward() -> None:
    assert release.next_version("0.1.0", "patch") == "0.1.1"
    assert release.next_version("0.1.9", "minor") == "0.2.0"
    assert release.next_version("0.9.3", "major") == "1.0.0"
    assert release.next_version("1.2.3", "2.0.0") == "2.0.0"

    for backwards in ("0.1.0", "1.2.2", "1.0.0"):
        try:
            release.next_version("1.2.3", backwards)
        except release.Problem:
            pass
        else:
            raise AssertionError(f"{backwards} after 1.2.3 must be refused")

    # Once, in a repository's life: nothing released yet, so the number the tree
    # already carries is the number to release it under.
    assert release.next_version("0.1.0", "0.1.0", first=True) == "0.1.0"


@case
def a_bump_promotes_the_notes_and_opens_an_empty_unreleased() -> None:
    text = (
        "# Changelog\n\n## [Unreleased]\n\n### Added\n\n- A thing.\n\n"
        "## [0.1.0] - 2026-01-01\n\n### Added\n\n- The first thing.\n"
    )
    moved = release.promote(text, "0.2.0", "2026-08-31")

    names = [name for name, _date, _body in release.sections(moved)]
    assert names == ["Unreleased", "0.2.0", "0.1.0"], names

    assert release.notes_for(moved, "0.2.0") == "### Added\n\n- A thing."
    assert release.notes_for(moved, "0.1.0") == "### Added\n\n- The first thing."
    unreleased = dict((name, body) for name, _date, body in release.sections(moved))
    assert unreleased["Unreleased"].strip() == "", "the next cycle starts empty"


@case
def an_empty_unreleased_is_not_a_release() -> None:
    """A tag with no notes is a tag, and nobody came here for a tag."""
    for refused in (
        "# Changelog\n\n## [Unreleased]\n\n## [0.1.0] - 2026-01-01\n\n- One.\n",
        "# Changelog\n\n## [0.1.0] - 2026-01-01\n\n- One.\n",
    ):
        try:
            release.promote(refused, "0.2.0", "2026-08-31")
        except release.Problem:
            pass
        else:
            raise AssertionError("an empty or missing [Unreleased] must be refused")

    already = "# Changelog\n\n## [Unreleased]\n\n- New.\n\n## [0.2.0] - 2026-01-01\n\n- Old.\n"
    try:
        release.promote(already, "0.2.0", "2026-08-31")
    except release.Problem:
        pass
    else:
        raise AssertionError("a version that already has a section must be refused")


@case
def the_dash_in_a_changelog_heading_is_whichever_one_was_typed() -> None:
    """The file is written by hand, and a hand that writes em dashes writes them here.

    A heading the parser fails to see is a release whose notes silently come out
    empty, which is only noticed once it is published.
    """
    for dash in ("-", "\u2013", "\u2014"):
        text = f"# Changelog\n\n## [0.1.0] {dash} 2026-01-01\n\n- One.\n"
        assert release.notes_for(text, "0.1.0") == "- One.", dash


@case
def a_bare_command_line_presents_the_product_and_its_version(state_home: Path) -> None:
    """`ponos`, typed alone, is somebody's first look at what they installed.

    So it answers the two questions that come with that — what is this, and
    which version am I on — before it lists the verbs. The frame is drawn from
    the uncoloured text, which is what keeps it square once colours are on.
    """
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        assert cli_main([]) == 0
    printed = _plain(buffer.getvalue())

    assert f"Ponos {__version__}" in printed
    assert "Runs your tickets with Claude Code, on its own board." in printed
    for name in subcommands():
        assert f"\n    {name} " in printed or f"\n    {name}  " in printed, (
            f"{name} is a command the welcome screen does not name"
        )

    framed = [line for line in _plain(banner()).splitlines() if line.strip()]
    assert len({len(line) for line in framed}) == 1, "the frame is not square"


@case
def the_exit_codes_are_the_ones_the_guide_tells_a_script(state_home: Path) -> None:
    """`0`, `1`, `2` and `130` are what a healthcheck reads, so the table says them all.

    `0` is a command done, `1` a problem it found, `2` a configuration it could
    not read, `130` a Ctrl-C — each asked of `main` itself, as a script would.
    """
    from ponos import __main__ as cli

    missing = str(Path(tempfile.mkdtemp()) / "config.toml")
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        assert cli_main(["history"]) == 0
        with _environment(PONOS_CONFIG=missing):
            assert cli_main(["config"]) == 1
            assert cli_main(["status"]) == 2
            assert cli_main(["doctor"]) == 2
            try:
                cli_main(["run"])
            except SystemExit as stopped:
                assert stopped.code == 2
            else:
                raise AssertionError("run went ahead with no configuration")

        def interrupted(args: argparse.Namespace) -> int:
            raise KeyboardInterrupt

        history = cli.command_history
        cli.command_history = interrupted
        try:
            assert cli_main(["history"]) == 130
        finally:
            cli.command_history = history

    table = (ROOT / "guide" / "usage.md").read_text(encoding="utf-8").split("### Exit codes")[1]
    for code in ("0", "1", "2", "130"):
        assert f"\n| `{code}` |" in table, f"{code} is not in the table"


@case
def every_option_says_what_it_does() -> None:
    """`--help` is where somebody looks before typing `clean --force`.

    So no option is left as a bare flag: an action added without its `help`
    fails here, in every subcommand, however deep — `-h` aside, which argparse
    explains itself.
    """
    silent = []
    parsers = [("ponos", build_parser())]
    while parsers:
        name, parser = parsers.pop()
        for action in parser._actions:
            if isinstance(action, argparse._HelpAction):
                continue
            if isinstance(action, argparse._SubParsersAction):
                parsers.extend((f"{name} {verb}", sub) for verb, sub in action.choices.items())
            if not action.help:
                silent.append(f"{name} {'/'.join(action.option_strings) or action.dest}")
    assert not silent, f"options without a help: {silent}"


@case
def the_help_presents_the_product() -> None:
    """`ponos --help` is the first thing a stranger types: the positioning of the README."""
    parser = build_parser()
    assert parser.description == "Runs your tickets with Claude Code, on its own board."
    verbs = next(a for a in parser._actions if isinstance(a, argparse._SubParsersAction))
    assert "init" not in {c.dest for c in verbs._choices_actions}


@case
def the_usage_block_names_every_verb_and_option_the_parser_has() -> None:
    """The block of `guide/usage.md` is the one place every command is listed.

    So it is held to the parser both ways: a verb or an option added to the
    command line and not to the block fails, and so does a line of the block
    naming a verb the command line no longer has. An option counts on a line of
    its own verb — `-n` under `history` says nothing about `sync`.
    """
    page = (ROOT / "guide" / "usage.md").read_text(encoding="utf-8")
    block = page.split("## Usage", 1)[1].split("```sh\n", 1)[1].split("```", 1)[0]
    lines = [line.split() for line in block.splitlines() if line.startswith("ponos ")]

    def under(*words: str) -> str:
        return "\n".join(
            " ".join(line) for line in lines if line[1 : 1 + len(words)] == list(words)
        )

    def options(parser: argparse.ArgumentParser) -> list[str]:
        return [
            flag
            for action in parser._actions
            if not isinstance(action, argparse._HelpAction)
            for flag in action.option_strings
        ]

    verbs = next(
        action.choices
        for action in build_parser()._actions
        if isinstance(action, argparse._SubParsersAction)
    )
    assert sorted(verbs) == list(subcommands())
    for verb, parser in verbs.items():
        text = under(verb)
        assert text, f"ponos {verb} is a verb the usage block does not name"
        for flag in options(parser):
            assert re.search(rf"(?<![\w-]){re.escape(flag)}(?![\w-])", text), (
                f"ponos {verb} {flag} is an option the usage block does not name"
            )
        for action in parser._actions:
            if isinstance(action, argparse._SubParsersAction):
                for name, nested in action.choices.items():
                    inner = under(verb, name)
                    assert inner, f"ponos {verb} {name} is missing from the usage block"
                    for flag in options(nested):
                        assert re.search(rf"(?<![\w-]){re.escape(flag)}(?![\w-])", inner), (
                            f"ponos {verb} {name} {flag} is missing from the usage block"
                        )
    for line in lines:
        assert line[1] in verbs, f"the usage block names ponos {line[1]}, which the parser has not"


@case
def the_status_says_the_daily_limit_and_whether_it_is_spent(state_home: Path) -> None:
    """A block of `ponos status` is read from a configuration, without the parser."""
    configuration = _config("[budget]\ndaily_usd = 5\nper_ticket_usd = 2\n")
    configuration.runner.on = False
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        _status_budget(configuration)
    said = _plain(buffer.getvalue())
    assert "0.00 $ spent today, daily limit 5.00 $\n" in said, said
    assert "per-ticket limit 2.00 $" in said, said
    state.spend(5.0, "a")
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        _status_budget(configuration)
    assert "— nothing new is started until midnight" in _plain(buffer.getvalue())


@case
def a_waiting_update_is_said_on_the_welcome_screen(state_home: Path) -> None:
    """The one thing worth adding to a version number: that it is not the newest.

    Read from the stamp a run already wrote — a welcome screen that fetched
    would be a network round trip for every `ponos` typed by mistake.
    """
    update.remember(update.Status(current="a" * 40, latest="b" * 40))
    assert "b" * 8 in _plain(banner())
    buffer = io.StringIO()
    with contextlib.redirect_stdout(buffer):
        welcome(build_parser())
    assert "ponos update" in _plain(buffer.getvalue())


@case
def the_welcome_screen_says_the_cli_stays_in_english(state_home: Path) -> None:
    """`language = "fr"` turns the console and the reports French, not the CLI.

    Said where somebody who set it looks first, rather than leave them asking
    whether the file was read — and said only then: a board in English has
    nothing to be told.
    """
    folder = Path(tempfile.mkdtemp())
    before = os.environ.get("PONOS_CONFIG")
    os.environ["PONOS_CONFIG"] = str(folder / "config.toml")
    try:
        printed = {}
        for spoken in ("fr", "en"):
            (folder / "config.toml").write_text(f'[runner]\nlanguage = "{spoken}"\n')
            buffer = io.StringIO()
            with contextlib.redirect_stdout(buffer):
                welcome(build_parser())
            printed[spoken] = _plain(buffer.getvalue())
    finally:
        shutil.rmtree(folder)
        if before is None:
            os.environ.pop("PONOS_CONFIG", None)
        else:
            os.environ["PONOS_CONFIG"] = before
    assert "The CLI speaks English; the console follows runner.language (fr)." in printed["fr"]
    assert "The CLI speaks English" not in printed["en"]


@case
def the_console_header_and_the_command_line_agree_on_the_version(state_home: Path) -> None:
    """One number, two surfaces: what --version prints is what the browser shows.

    The console reads it bare — an update waiting is a separate field, so the
    header can print a version where a version belongs rather than a sentence.
    It follows the number with the commit it runs, read from git: between two
    releases every commit ran under the same number, and only the commit says
    which code answers.
    """
    if not (ROOT / ".git").exists():
        raise Skip("no .git beside the sources: the commit is the neighbouring case's")
    running = update.running()
    number, _, short = running["version"].partition("+")
    tagged = f"v{__version__}" in _git(ROOT, "tag", "--points-at", "HEAD").split()
    assert number == __version__, running
    assert (not short) if tagged else (len(short) >= 7 and _head(ROOT).startswith(short)), running
    printed = io.StringIO()
    with contextlib.redirect_stdout(printed), contextlib.suppress(SystemExit):
        build_parser().parse_args(["--version"])
    assert printed.getvalue() == f"ponos {running['version']}\n", printed.getvalue()
    assert f"Ponos {running['version']} " in _plain(banner()), "the welcome frame says another"
    assert running["commit"] == _head(ROOT), "the tooltip names another commit"
    assert running["date"] and running["subject"], "the tooltip has nothing to say"
    assert web_overview._update_available() == "", "nothing checked yet is not an update"
    # Compared against what is on disk: the stamp has to be about this checkout.
    update.remember(update.Status(current=_head(ROOT), latest="b" * 40))
    assert web_overview._update_available() == "b" * 8


@case
def a_copy_that_is_not_a_repository_says_its_number_alone() -> None:
    """No `.git` beside the sources — a copy, an image: the number, and no commit."""
    with tempfile.TemporaryDirectory() as scratch:
        copy = Path(scratch) / "app"
        shutil.copytree(ROOT / "src", copy / "src", ignore=shutil.ignore_patterns("__pycache__"))
        said = subprocess.run(
            [
                sys.executable,
                "-c",
                "import json; from ponos import update; print(json.dumps(update.running()))",
            ],
            env={**os.environ, "PYTHONPATH": str(copy / "src")},
            cwd=scratch,
            capture_output=True,
            text=True,
            check=True,
        ).stdout
    assert json.loads(said) == {"version": __version__, "commit": "", "date": "", "subject": ""}, (
        said
    )


def _git(where: Path, *args: str) -> str:
    who = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"]
    return subprocess.run(
        ["git", *who, "-C", str(where), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


@case
def a_checkout_on_its_own_tag_says_its_number_alone() -> None:
    """On `v0.2.0`, `0.2.0` names one commit; one commit past it, the commit is added.

    `update_channel = "main"` runs every commit under the same number: the
    commit is what a bug report needs, and the tag is the one place it is not.
    """
    with tempfile.TemporaryDirectory() as scratch:
        copy = Path(scratch) / "app"
        shutil.copytree(ROOT / "src", copy / "src", ignore=shutil.ignore_patterns("__pycache__"))
        _git(copy, "init", "--quiet")
        _git(copy, "add", ".")
        _git(copy, "commit", "--quiet", "-m", "release")
        _git(copy, "tag", f"v{__version__}")

        def said() -> str:
            return subprocess.run(
                [
                    sys.executable,
                    "-c",
                    "from ponos import update; print(update.running()['version'])",
                ],
                env={**os.environ, "PYTHONPATH": str(copy / "src")},
                cwd=scratch,
                capture_output=True,
                text=True,
                check=True,
            ).stdout.strip()

        assert said() == __version__, said()
        _git(copy, "commit", "--quiet", "--allow-empty", "-m", "past the tag")
        short = _git(copy, "rev-parse", "--short", "HEAD")
        assert said() == f"{__version__}+{short}", (said(), short)


STATIC = ROOT / "src/ponos/web/static"


def _shipped() -> list[Path]:
    """Every file the console hands a browser, as it sits in the package.

    `frontend/` is the source; this is the build, and the build is what is
    committed — the installer is a `git clone` onto a machine that has python3
    and git and no reason to have Node.
    """
    return [STATIC / "index.html", *sorted((STATIC / "assets").glob("*"))]


def _built(extension: str) -> Path:
    """The console's own file of that kind, whatever hash the build gave it."""
    # The hash is eight characters: `console-pane-…` is a chunk of its own, not the bundle.
    found = sorted((STATIC / "assets").glob(f"console-????????.{extension}"))
    assert len(found) == 1, f"one console.{extension} expected, the build left {found}"
    return found[0]


@case
def the_console_ships_its_built_bundle() -> None:
    """A clone of this repository is a console that opens, with nothing built.

    `ponos` installs by cloning and running `python3`. If the bundle
    lived only in `frontend/` and were built on the way in, the install would
    need Node — which is exactly the dependency this tool exists without.
    """
    page = (STATIC / "index.html").read_text(encoding="utf-8")
    bundle, style = _built("js"), _built("css")
    # The names are hashed, so the page is what says which build it is: a file
    # it names that is not in the package is a console that opens blank.
    assert f"/static/assets/{bundle.name}" in page, "the page does not load the bundle"
    assert f"/static/assets/{style.name}" in page, "the page does not load the stylesheet"
    for named in re.findall(r'"/static/(assets/[^"]+)"', page):
        assert (STATIC / named).is_file(), f"the page names a file the build did not write: {named}"
    assert (FRONTEND / "package.json").is_file(), "the source the bundle is built from is gone"
    assert (FRONTEND / "components.json").is_file(), "shadcn/ui is no longer configured"


@case
def the_console_is_downloaded_once_and_compressed() -> None:
    """A second load fetches the page and nothing else; the first, gzipped.

    On 1 October 2026 every load of the console downloaded 1.3 MB again: every
    file was `no-store`, nothing was compressed, and the names were fixed, so
    nothing could have been kept safely either. The names now change with what
    the files hold, so `assets/` is kept for a year and `index.html` — the one
    file that says which names are current — is never kept at all.
    """
    import urllib.request

    from ponos.web import app as web_app

    api = _bare_api(_TalkClient([]))
    console = web_app.Console(("127.0.0.1", 0), api, "tok")
    threading.Thread(target=console.serve_forever, daemon=True).start()
    port = console.server_address[1]

    def get(path: str, **headers: str) -> tuple[Message, bytes]:
        request = urllib.request.Request(
            f"http://127.0.0.1:{port}{path}", headers={"Authorization": "Bearer tok", **headers}
        )
        with urllib.request.urlopen(request, timeout=5) as response:
            return response.headers, response.read()

    bundle = _built("js")
    try:
        headers, _ = get("/")
        assert headers["Cache-Control"] == "no-store", "the page that names the build was kept"
        headers, body = get(f"/static/assets/{bundle.name}", **{"Accept-Encoding": "gzip, br"})
        assert (
            "immutable" in headers["Cache-Control"]
            and "max-age=31536000" in headers["Cache-Control"]
        )
        assert headers["Content-Encoding"] == "gzip" and headers["Vary"] == "Accept-Encoding"
        assert gzip.decompress(body) == bundle.read_bytes(), "gzipped is not the same file"
        assert int(headers["Content-Length"]) == len(body) < bundle.stat().st_size / 2
        headers, body = get(f"/static/assets/{bundle.name}")
        assert headers["Content-Encoding"] is None and body == bundle.read_bytes(), (
            "a client that never asked for gzip got it"
        )
        headers, _ = get(f"/static/assets/{bundle.name}", **{"Accept-Encoding": "gzip;q=0"})
        assert headers["Content-Encoding"] is None, "q=0 means never"
    finally:
        console.shutdown()
        console.server_close()

    # What the first load fetches — the page, the bundle and what it preloads,
    # the stylesheet and the icon — gzipped, under 512 kB. It was 500 kB, then
    # raised nine times, a few dozen bytes each, up to 509 kB: every sentence
    # the console gained went into the one load every page pays for. On 4
    # November 2026 it came down from 508 kB to 455 kB: the settings' words and
    # the first connection's left `french.ts` for dictionaries their pages fetch
    # (`settings-french.ts`, `setup-french.ts`), and a ticket's page, a
    # project's, the ideas, the standing context, the Decide panel and the
    # model's field are fetched once they are drawn. It had grown back to
    # 469.7 kB when react-resource-view 2.0.0 — the first release carrying the
    # fix of the table's sticky actions column — added 21.5 kB to `views`; the
    # ceiling went from 470 kB to 505 kB on that decision, by ticket. The 14 kB
    # between is room for what the console says next — not a figure to raise
    # again: what the board does not draw goes behind a `lazy()`, and what only
    # those pages say goes with them. By 20 November 2026 it was 503.6 kB, when
    # react-resource-view 2.2.0 (its "Shown fields" menu, drawn over the
    # board's List) and react-data-form 0.5.0 added 6.5 kB to `views` and `ui`,
    # by ticket again — the agenda they came with is behind a `lazy()` —, and
    # the ceiling went to 512 kB, the same 1.4 kB of room as before. By
    # 23 November 2026 that room was down to 9 bytes, and the band that says
    # once over the board that no daemon runs (rather than on every ready card)
    # added 0.25 kB — the band itself and its French behind a `lazy()`, only
    # what decides to draw it in the first load —, so the ceiling went to
    # 513 kB, by ticket. The same day the board's cards went to three levels
    # (PON-706): one filled button and the rest behind "…" (`CardGestures`, which
    # the ticket's page now shares for review and done), the priority as a bar
    # on the edge, the cause of a blocked card on its own line, the model and
    # the goal as a tooltip — 0.65 kB once the duplicated gestures were merged,
    # and the ceiling went to 514 kB, by ticket. Then react-data-form 0.6.0,
    # which validates a field while it is typed (the vault's « New entry »),
    # added 0.6 kB to `views` — the vault's own sentences going with its page —,
    # and the ceiling went to 514 kB, by ticket (PON-710). The waiting column
    # (PON-723) — its label and its dot, the two sentences of a waiting card,
    # the write of a ticket's dependencies — added 0.2 kB more once what a
    # waiting card draws went behind a `lazy()`, and the ceiling went to
    # 515 kB, by ticket. Ponos paused as a whole (PON-727) — the pause in the
    # runner's strip, the tab's title and the app's badge, the words of a ready
    # card that waits for the resume, the palette's two commands — added
    # 0.65 kB with its button and its band behind a `lazy()`, and the ceiling
    # went to 516 kB, by ticket. The Machine page (PON-743) — its entry in the
    # menu, and the three calls of its API — added 0.28 kB once its page, noVNC,
    # xterm.js and their French went behind `lazy()`s and its icons were ones the
    # bundle already had, and the ceiling went to 517 kB, by ticket. The journal
    # (PON-718) came with react-resource-view 2.4, which weighs about 3 kB more
    # than the 2.2 the console was on (its palette is off here, the console has
    # its own); the page itself — words, filters, live reading — is behind a
    # `lazy()` and adds the layout's icons and a few lines of French, and the
    # ceiling went to 522 kB, by ticket. The Conversations page's panels
    # (PON-752) came with react-resource-view 2.5.0, whose `tiles` layout is in
    # `views` whether a page uses it or not — 23.5 kB with react-resizable-panels:
    # the package's index imports its `useIsMobile` from the file that holds
    # `ListTiles`, so the lazy layout is in the first load of every application.
    # The page itself is behind a `lazy()`, and adds its declaration and the
    # panels' French; the first load came to 546.6 kB and the ceiling went to
    # 548 kB, by ticket, until the package keeps `tiles` out of its index.
    # The menu that folds into a column of icons under the robot's head
    # (PON-783) came with react-resource-view 2.6.0, whose admin layout now
    # draws that column — a tooltip per entry, groups in a floating menu, the
    # thin scrollbars' classes —: 5.1 kB more in `views`, the frame of every
    # page and so not one a `lazy()` can hold back; the robot's head alone and
    # the CSS add 0.17 kB. The first load came to 553.1 kB and the ceiling went
    # to 554 kB, by ticket. Six suggestions in an empty conversation (PON-786) —
    # their buttons, icons and French, drawn with the welcome and so not behind
    # a `lazy()` — added 0.3 kB, to 553.4 kB, under that ceiling. Brand Assets'
    # admin frame (PON-793) — the menu's active and hovered entries, the top
    # bar and, in dark, the night background and the glass of cards and
    # popovers, rules its registry now writes into `theme.css` — added 0.52 kB
    # of CSS, and react-resource-view 2.7.0 0.04 kB to `views`: the first load
    # came to 554.2 kB and the ceiling went to 555 kB, by ticket. Brand Assets'
    # « Orbite » sky (PON-803) — in dark, four halos the scroll moves in
    # parallax, and a clearer glass — added 0.3 kB of CSS, to 554.5 kB, under
    # that ceiling. A project's active work (PON-799) keeps its band, its head
    # and its marks behind a `lazy()`, but the list's wiring in `tickets.tsx`,
    # the rule that hides the package's head and six sentences of French are
    # drawn with every board: 0.65 kB, to 555.1 kB, and the ceiling went to
    # 556 kB, by ticket. The projects list (PON-800) — its « Sort and filter »
    # panel, the chips of what is applied, the list's first choice and their
    # French, drawn with the Projects page and so not behind a `lazy()` —
    # added 0.85 kB, to 555.95 kB, under that ceiling — a margin the hashes
    # of the chunks' names alone take back: the same sources built again came
    # to 556.01 kB. A project's page on a phone (PON-801) keeps its tabs, its
    # notice of another project and the layout somebody picked behind a
    # `lazy()`; the rules that keep a phone's list to its title and status,
    # the « +N more » of the notice in French and the names the first load now
    # exports to those chunks are 0.07 kB, to 556.09 kB, and the ceiling went
    # to 557 kB, by ticket. What a message of a conversation offers (PON-808)
    # keeps its French in `said-french.ts`, fetched with the conversation; with
    # the hour of each message and a turn's clock (#818) the first load came to
    # 556.97 kB, under that ceiling.
    # For a reader of French, that is with the dictionary the page then asks
    # for: the heavier of the two first loads is the one held to the budget.
    page = (STATIC / "index.html").read_text(encoding="utf-8")
    first = [STATIC / "index.html"] + [
        STATIC / named for named in re.findall(r'"/static/(assets/[^"]+)"', page)
    ]
    french = sorted((STATIC / "assets").glob("french-*.js"))
    assert len(french) == 1, f"one French dictionary expected, the build left {french}"
    assert french[0] not in first, "the French dictionary is fetched by readers of English too"
    weight = sum(len(gzip.compress(path.read_bytes(), compresslevel=9)) for path in first + french)
    assert weight < 557_000, f"the first load in French is {weight // 1000} kB compressed"


@case
def the_console_is_installable_as_an_app() -> None:
    """A manifest, three icons and a worker, served to a browser with no cookie.

    A browser fetches the manifest and the worker for itself, and a manifest
    request leaves without the cookie unless the page says `use-credentials` —
    so these answer to nobody in particular, and what they answer is whole: every
    icon the manifest names is a file of the build, the worker is served from
    `/` so that it may control `/`, and it is never kept, or an installed app
    would stay on the build it was installed with.
    """
    import json
    import urllib.error
    import urllib.request

    from ponos.web import app as web_app

    api = _bare_api(_TalkClient([]))
    console = web_app.Console(("127.0.0.1", 0), api, "tok")
    threading.Thread(target=console.serve_forever, daemon=True).start()
    port = console.server_address[1]

    def get(path: str) -> tuple[Message, bytes]:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=5) as response:
            return response.headers, response.read()

    try:
        headers, body = get("/static/manifest.webmanifest")
        assert headers["Content-Type"].startswith("application/manifest+json")
        manifest = json.loads(body)
        assert manifest["display"] == "standalone" and manifest["start_url"] == "/"
        assert manifest["name"] and manifest["short_name"]
        sizes = {(icon["sizes"], icon["purpose"]) for icon in manifest["icons"]}
        assert {("192x192", "any"), ("512x512", "any"), ("512x512", "maskable")} <= sizes
        for icon in manifest["icons"]:
            headers, data = get(icon["src"])
            assert headers["Content-Type"] == "image/png" and data.startswith(b"\x89PNG")
        headers, body = get("/sw.js")
        assert headers["Content-Type"].startswith("application/javascript") or headers[
            "Content-Type"
        ].startswith("text/javascript")
        assert headers["Cache-Control"] == "no-store", (
            "an installed app would never see a new build"
        )
        assert b"__BUILD__" not in body, "the worker was shipped as a template"
        get("/static/offline.html")
        # And the console itself is still behind its key.
        try:
            get("/api/board")
            raise AssertionError("the board answered without a key")
        except urllib.error.HTTPError as error:
            assert error.code == 401
    finally:
        console.shutdown()
        console.server_close()

    page = (STATIC / "index.html").read_text(encoding="utf-8")
    assert 'rel="manifest"' in page and 'crossorigin="use-credentials"' in page


@case
def the_console_and_the_landing_page_draw_one_robot() -> None:
    """The mascot is one file, and the console bundles it rather than a copy.

    The drawing is `mascot/ponos-robot.js`: the console imports that very
    module through Vite, and takes its favicon from the same directory. The
    landing page loads `docs/mascot/ponos-robot.js` from a <script> tag, the one
    copy, which the site's build writes. Another, or one that differs, would be
    a robot that changes on one page and not on the other.
    """
    mascot = ROOT / "mascot/ponos-robot.js"
    served = ROOT / "docs/mascot/ponos-robot.js"
    assert mascot.is_file(), "the mascot's one source is gone"
    copies = [
        path
        for path in ROOT.rglob("ponos-robot.js")
        if "node_modules" not in path.parts and path not in (mascot, served)
    ]
    assert not copies, f"a copy of the mascot: {copies}"
    assert served.read_bytes() == mascot.read_bytes(), (
        "docs/mascot/ is a copy of mascot/ — run python3 scripts/build_blog.py"
    )
    robot = (FRONTEND / "src/components/console/robot.tsx").read_text(encoding="utf-8")
    assert '"@mascot/ponos-robot.js"' in robot, "the console draws a robot of its own"
    vite = (FRONTEND / "vite.config.ts").read_text(encoding="utf-8")
    assert '"../mascot"' in vite, "@mascot no longer points at the one drawing"
    page = (FRONTEND / "index.html").read_text(encoding="utf-8")
    assert "../mascot/favicon.svg" in page, "the console's favicon is not the mascot's"
    source = mascot.read_text(encoding="utf-8")
    assert "waiting:" in source, "a ticket waiting on a person has no face of its own"
    assert "'still'" in source, "a board of robots cannot hold them still"


@case
def the_icon_is_the_logo_and_the_robot_is_flat() -> None:
    """The logo and the robot are one appliance with an LCD, flat; only the app's icon is in matter.

    The favicon used to be the robot's face, then a white tile with the robot's
    screen in an orange frame, beside a perforated ticket (`docs/icon.svg`),
    then a head with a flame — a dark visor and two eyes that glow, the drawing
    every agent has. Since 18 December 2026 Ponos is a small machine whose
    screen is a liquid crystal display: the logo is drawn in `ponos-logo.js`
    and written out by `scripts/mascot.mjs`, one version for both themes, a
    simpler one at 32 px and under (the favicon), and the Dokploy template's
    icon. The robot is that very appliance on the logo's grid, simple under
    the same 32 px, its faces grids of pixels — and it stays flat: gradients
    and blur belong to `icon()`, the app's icon, and to nothing a page draws.
    """
    mascot = ROOT / "mascot"
    assert (mascot / "ponos-logo.js").is_file(), "the logo has no source of its own"
    assert not (ROOT / "docs/icon.svg").exists(), "the ticket icon is back beside the logo"
    assert not (mascot / "logo-dark.svg").exists(), "the logo is the same on both grounds"
    simple = 'x="14" y="16" width="92" height="64" rx="10"'
    favicon = (mascot / "favicon.svg").read_text(encoding="utf-8")
    assert 'viewBox="0 0 120 120"' in favicon and simple in favicon, (
        "the favicon is not the simple head"
    )
    assert favicon.count("<circle") == 1 and "#BF4A02" not in favicon, (
        "the favicon is more than a shell, a screen and a lamp"
    )
    logo = (mascot / "logo.svg").read_text(encoding="utf-8")
    assert "max-width: 32px" in logo and "#BF4A02" in logo and simple in logo, (
        "the logo does not hold the full appliance and the simple one under 32 px"
    )
    assert "prefers-color-scheme" not in logo, "the logo has a theme of its own again"
    assert "Gradient" not in logo and "filter" not in logo, "the logo is not flat"
    assert (ROOT / "docker/dokploy/ponos.svg").read_text(encoding="utf-8") == logo, (
        "the Dokploy template does not show the logo"
    )
    icon = (mascot / "icon.svg").read_text(encoding="utf-8")
    assert "linearGradient" in icon and 'viewBox="-32 -20 576 576"' in icon, (
        "the app's icon is not the appliance in matter"
    )
    script = (ROOT / "scripts/mascot.mjs").read_text(encoding="utf-8")
    assert "'ponos-logo.js'" in script and "'dokploy', 'ponos.svg'" in script
    assert "appIcon(" in script, "the app icons are not written from icon()"
    source = (mascot / "ponos-robot.js").read_text(encoding="utf-8")
    assert 'viewBox="0 0 120 120"' in source and "120 140" not in source, (
        "the robot is not drawn on the logo's square grid"
    )
    assert 'data-layer="body"' not in source and "limb" not in source, "the robot has a body again"
    head = (mascot / "ponos-logo.js").read_text(encoding="utf-8")
    for shape in (
        'x="4" y="9" width="112" height="107" rx="26"',
        'x="4" y="4" width="112" height="107" rx="26"',
        'x="10.5" y="12.5" width="99" height="75" rx="15.5"',
        'x="13" y="15" width="94" height="70" rx="13"',
        'x="18" y="20" width="84" height="60" rx="8"',
        'x="4" y="4" width="112" height="112" rx="26"',
        simple,
        "'...##.....##...', '...##.....##...', '...##.....##...', '', '.....#...#.....'",
    ):
        assert shape in head and shape in source, f"the robot is not the logo's appliance: {shape}"
    assert "const SMALL = 32;" in source and "export const SMALL = 32;" in head, (
        "the robot and the logo do not turn simple at the same size"
    )
    for gone in (
        "Gradient",
        "feGaussianBlur",
        "flame",
        "--robot-gold",
        "--robot-tunic",
        "--robot-sash",
        "--robot-pink",
        "--robot-glint",
    ):
        assert gone not in source, f"the robot still draws {gone}"


LANDING = ROOT / "docs/index.html"


@case
def docs_holds_the_site_and_nothing_written_for_the_team() -> None:
    """Everything under `docs/` is served by GitHub Pages, at the-ponos.app.

    `docs/CNAME` makes the folder the site's root: a file dropped there is a
    public address the next minute, whether a page links it or not. The
    technical audit of October 2026 sat there, served raw, with its security
    findings and its links to internal tickets. Notes, audits and plans live in
    `notes/`; a new file at the root of the site is added to this list on purpose.
    """
    files = [path.relative_to(ROOT) for path in (ROOT / "docs").rglob("*") if path.is_file()]
    markdown = [str(path) for path in files if path.suffix.lower() == ".md"]
    assert not markdown, f"docs/ is the public site, and these are not pages of it: {markdown}"
    site = {
        ".nojekyll", "404.html", "CNAME", "apple-touch-icon.png", "architecture.png",
        "architecture.webp", "blog", "changelog", "chat", "compare", "console", "de", "docs", "es", "events.js", "favicon.ico", "fr",
        "guides", "help", "index.html", "install", "legal", "llms.txt", "mascot", "media", "nav.css", "nav.js", "newsletter.js", "privacy", "product",
        "pt-br", "robots.txt", "safety", "sitemap.xml", "tokens.css", "use-cases",
    }  # fmt: skip
    unknown = sorted({path.parts[1] for path in files if len(path.parts) > 1} - site)
    assert not unknown, f"docs/ is the public site — is this meant to be served? {unknown}"


@case
def every_page_of_the_site_counts_the_events_its_list_names() -> None:
    """The site's Umami events are listed in `notes/site-events.md`, and kept.

    A page without `events.js` counts its visits and none of its gestures; an
    event sent and not listed is a name nobody reads in Umami; one listed and
    no longer sent is a series that stopped without anyone deciding it.
    """
    pages = [
        *[ROOT / path for path in LANDINGS],
        *sorted((ROOT / "docs").glob("**/blog/**/index.html")),
        *sorted((ROOT / "docs").glob("**/compare/**/index.html")),
        *sorted((ROOT / "docs").glob("**/use-cases/**/index.html")),
        *sorted((ROOT / "docs").glob("**/safety/index.html")),
        *sorted((ROOT / "docs").glob("**/chat/index.html")),
        *sorted((ROOT / "docs").glob("**/help/**/index.html")),
        *sorted((ROOT / "docs").glob("**/product/**/index.html")),
        *sorted((ROOT / "docs").glob("**/guides/**/index.html")),
        *sorted((ROOT / "docs").glob("**/changelog/index.html")),
        *sorted((ROOT / "docs/docs").glob("**/index.html")),
    ]
    for page in pages:
        html = page.read_text(encoding="utf-8")
        assert re.search(r'<script src="(\.\./|/)?events\.js" defer></script>', html), (
            f"{page.relative_to(ROOT)} does not load events.js"
        )
    script = "".join(
        (ROOT / "docs" / name).read_text(encoding="utf-8")
        for name in ("events.js", "newsletter.js")
    )
    sent = set(re.findall(r"\b(?:track|mark)\([^'()]*'([a-z-]+)'", script))
    for page in pages:
        sent |= set(re.findall(r'data-umami-event="([a-z-]+)"', page.read_text(encoding="utf-8")))
    listed = set(
        re.findall(
            r"^\| `([a-z-]+)` \|", (ROOT / "notes/site-events.md").read_text(encoding="utf-8"), re.M
        )
    )
    assert sent == listed, (
        f"sent but not listed: {sorted(sent - listed)}; listed but not sent: {sorted(listed - sent)}"
    )
    assert {"copy-install", "copy-mcp", "film-play", "film-pause", "outbound", "faq-open"} <= sent
    assert {"star", "help-open", "help-gesture", "community", "newsletter-signup"} <= sent


@case
def the_console_and_the_landing_page_share_one_set_of_tokens() -> None:
    """One theme, Brand Assets', and the site has no other.

    The console imports `frontend/src/theme.css`, which Brand Assets' registry
    writes, and `frontend/src/tokens.css`, what Ponos builds from it; the site
    has no build step, so it links `docs/tokens.css`, the two in one file, which
    `npm run build` writes (`publishedTokens` in `vite.config.ts`, less the
    theme's `@import`s of npm packages). A copy that drifts is two identities
    again — and a colour, a face or a shadow of Ponos's own in `tokens.css`, or
    the site's own stylesheet naming a colour, is the same drift, written by hand.
    """
    theme = (FRONTEND / "src/theme.css").read_text(encoding="utf-8")
    source = (FRONTEND / "src/tokens.css").read_text(encoding="utf-8")
    kept = [line for line in theme.split("\n") if not re.match(r'@import "[^.]', line)]
    published = "\n".join(kept).lstrip() + "\n" + source
    copy = (ROOT / "docs/tokens.css").read_text(encoding="utf-8")
    assert copy == published, (
        "docs/tokens.css is stale — run npm run build in frontend/ and commit it"
    )
    assert "hermez.dev/brand-assets/r/hermez.json" in theme, (
        "the theme is not Brand Assets' registry's"
    )
    for name in (
        "--primary",
        "--background",
        "--radius",
        "--success",
        "--typeface-body",
        "--typeface-mono",
        "--typeface-heading",
    ):
        assert f"{name}:" in theme, f"{name} is not among Brand Assets' tokens"
    assert ".dark {" in theme, "the theme has no dark side"
    body = re.sub(r"/\*.*?\*/", "", source, flags=re.S)
    values = re.findall(r"--[\w-]+:\s*([^;]+);", body)
    assert "--series-1" in body, "the chart's series are not among the tokens"
    own = [value for value in values if not value.strip().startswith("var(--")]
    assert not own, f"tokens.css sets values of its own rather than Brand Assets' tokens: {own}"
    index = (FRONTEND / "src/index.css").read_text(encoding="utf-8")
    assert '@import "./theme.css";' in index, "the console no longer reads Brand Assets' theme"
    assert '@import "./tokens.css";' in index, "the console no longer reads the tokens"
    assert "--primary:" not in index, "the console declares a colour outside the tokens"
    vite = (FRONTEND / "vite.config.ts").read_text(encoding="utf-8")
    assert '"../docs/tokens.css"' in vite, "the build no longer publishes the tokens for the site"

    page = LANDING.read_text(encoding="utf-8")
    assert '<link rel="stylesheet" href="tokens.css">' in page, "the site does not load the tokens"
    style = page.split("<style>", 1)[1].split("</style>", 1)[0]
    stray = re.findall(r"#[0-9a-fA-F]{3,8}\b", style)
    assert not stray, f"the site names colours of its own: {stray}"
    for gone in ("Inter", "Instrument Serif", "#3b82f6"):
        # A whole word: `IntersectionObserver` is not the old face.
        assert not re.search(rf"(?<!\w){re.escape(gone)}(?!\w)", page), (
            f"{gone} is the old identity"
        )
    assert "@fontsource-variable/space-grotesk" in page, "the site does not load the headings' face"
    assert "Bricolage" not in page, "Bricolage Grotesque is the old headings' face"
    assert "schibsted" not in page.lower(), "Schibsted Grotesk is the old headings' face"
    for gone in ("DM+Sans", "JetBrains+Mono"):
        assert gone not in page, f"{gone} is the old identity"
    assert "ponos-theme" in page and 'kept !== "light"' in page, (
        "the site has no light and dark, dark by default"
    )
    assert "prefers-color-scheme" not in page, "the site follows the system again"


@case
def the_landing_page_opens_on_ponos_and_tells_the_loop_in_seven_sections() -> None:
    """Seven sections at most, the first one Ponos and the promise.

    Seventeen sections at the same level is a manual, and the manual is the
    README: the site says the promise, the loop, the proof that Ponos builds
    itself, the four kinds of task, the console, the price and the install, and
    links the rest.
    """
    page = LANDING.read_text(encoding="utf-8")
    sections = re.findall(r"<section\b[^>]*>", page)
    assert 0 < len(sections) <= 7, f"{len(sections)} sections — the site is a manual again"
    hero = page.split("<section", 2)[1]
    assert 'id="top"' in hero.split(">", 1)[0], "the page does not open on its hero"
    assert "<ponos-robot" in hero and "Ponos" in hero, "Ponos is not on the first screen"
    assert "Write the ticket." in hero and "It comes back done." in hero, (
        "the promise is not the headline"
    )
    description = _searched(r'<meta name="description" content="([^"]*)"', page).group(1)
    assert description.startswith("Write the ticket. It comes back done."), (
        "the promise left the description"
    )
    assert "It comes back done." in (ROOT / "docs/llms.txt").read_text(encoding="utf-8")


# Every landing page, from `common.HOME_LANGS`: its file, and its address.
LANDINGS = {
    f"docs/{home.folder}index.html": f"https://the-ponos.app/{home.folder}"
    for home in common.HOME_LANGS.values()
}

SEARCHED_PAGES = {
    "docs/index.html": ("en", ("kanban", "on your machine", "open source", "say yes")),
    "docs/fr/index.html": ("fr", ("kanban", "sur ta machine", "open source", "ton oui")),
    "docs/de/index.html": ("de", ("kanban", "auf deinem Rechner", "open source", "dein Ja")),
    "docs/es/index.html": ("es", ("kanban", "en tu máquina", "open source", "tu sí")),
    "docs/pt-br/index.html": ("pt-BR", ("kanban", "na sua máquina", "open source", "seu sim")),
    "docs/blog/index.html": ("en", ("kanban", "on your machine", "open source")),
    "docs/fr/blog/index.html": ("fr", ("kanban", "sur ta machine", "open source")),
}


def _structured_data(page: str) -> dict[str, dict[str, object]]:
    """Each JSON-LD block of a page, by its `@type` — one block that does not parse fails."""
    blocks = re.findall(r'<script type="application/ld\+json">\n(.*?)\n</script>', page, re.S)
    found: dict[str, dict[str, object]] = {}
    for block in blocks:
        data = json.loads(block)
        assert data["@context"] == "https://schema.org", data
        found[data["@type"]] = data
    return found


@case
def the_home_and_the_blog_are_titled_with_the_words_people_search() -> None:
    """« Write the ticket. It comes back done. » is the headline, not what anyone types.

    The audit of 16/12/2026: a search for « Ponos Claude Code » found no page of
    the site, and the name Ponos is worn by other brands. The `<title>`, the
    previews (`og:`, `twitter:`) and `llms.txt` now say Claude Code and the
    category; the description says tickets on a kanban, on your machine, open
    source, and the yes that ships nothing without it — the promise stays the H1
    and opens the description.
    """
    for path, (lang, words) in SEARCHED_PAGES.items():
        page = (ROOT / path).read_text(encoding="utf-8")
        title = html.unescape(_searched(r"<title>(.*?)</title>", page).group(1))
        assert len(title) <= 60 and "Claude Code" in title, f"{path}: {title!r}"
        description = html.unescape(
            _searched(r'<meta name="description" content="([^"]*)"', page).group(1)
        )
        assert 120 <= len(description) <= 160, f"{path}: {len(description)} characters"
        for word in ("Claude Code", *words):
            assert word.lower() in description.lower(), f"{path}: no {word!r} in the description"
        for tag in ('property="og:title"', 'name="twitter:title"'):
            assert (
                html.unescape(_searched(rf'<meta {tag} content="([^"]*)"', page).group(1)) == title
            ), f"{path}: {tag} is not the title"
        for tag in ('property="og:description"', 'name="twitter:description"'):
            assert (
                html.unescape(_searched(rf'<meta {tag} content="([^"]*)"', page).group(1))
                == description
            ), f"{path}: {tag} is not the description"
        assert f'<html lang="{lang}">' in page
    for path in LANDINGS:
        page = (ROOT / path).read_text(encoding="utf-8")
        assert any("Claude Code" in h2 for h2 in re.findall(r"<h2[^>]*>(.*?)</h2>", page, re.S)), (
            f"{path}: no H2 says Claude Code"
        )
    first = (ROOT / "docs/llms.txt").read_text(encoding="utf-8").splitlines()[0]
    assert first.startswith("# Ponos") and "Claude Code" in first, first


@case
def every_page_of_the_site_has_one_h1() -> None:
    for page in sorted((ROOT / "docs").rglob("*.html")):
        count = len(re.findall(r"<h1\b", page.read_text(encoding="utf-8")))
        assert count == 1, f"{page.relative_to(ROOT)}: {count} H1"


@case
def the_home_tells_a_search_engine_who_makes_ponos_and_which_site_it_is() -> None:
    """`SoftwareApplication`, `Organization` (Hermez) and `WebSite`, tied by their `@id`.

    A rich-results reader takes each block on its own: the product names its
    maker and its site by the same `@id` the two other blocks declare, so the
    three read as one graph rather than three strangers.
    """
    for path, url in LANDINGS.items():
        page = (ROOT / path).read_text(encoding="utf-8")
        data = _structured_data(page)
        assert {"SoftwareApplication", "Organization", "WebSite", "FAQPage"} <= set(data), (
            f"{path}: {sorted(data)}"
        )
        organization, site, app = data["Organization"], data["WebSite"], data["SoftwareApplication"]
        assert organization["name"] == "Hermez" and organization["url"] == "https://hermez.dev"
        assert site["name"] == "Ponos" and site["url"] == "https://the-ponos.app/"
        assert site["publisher"] == {"@id": organization["@id"]}
        author = app["author"]
        assert isinstance(author, dict) and author["@id"] == organization["@id"]
        assert app["isPartOf"] == {"@id": site["@id"]} and app["url"] == url
        language = _searched(r'<html lang="([\w-]+)">', page).group(1)
        assert site["inLanguage"] == language
        assert site["description"] == html.unescape(
            _searched(r'<meta name="description" content="([^"]*)"', page).group(1)
        )
    for path in ("docs/blog/index.html", "docs/fr/blog/index.html"):
        data = _structured_data((ROOT / path).read_text(encoding="utf-8"))
        assert {"Blog", "BreadcrumbList"} <= set(data), f"{path}: {sorted(data)}"
        blog = data["Blog"]
        assert (
            "Claude Code" in str(blog["name"])
            and isinstance(blog["publisher"], dict)
            and blog["publisher"]["name"] == "Hermez"
        )


@case
def the_heros_picture_is_the_console_filmed_with_ponos_going_round_under_it() -> None:
    """The console in the hero, Ponos in small under it, the decision drawn apart in the loop.

    A grey card with the robot made the first screen; the console itself only
    came on the second, and on a phone the robot fell below the fold. The hero
    now shows the console filmed, and Ponos under it going round idle, working,
    success from the film's own clock — resting on success without script or
    motion. The loop under it draws its third gesture, yours, apart — the
    console's own two buttons named in it.
    """
    for file in (LANDING, ROOT / "docs/fr/index.html"):
        page = file.read_text(encoding="utf-8")
        hero = page.split('<section class="hero" id="top">', 1)[1].split("</section>", 1)[0]
        assert 'class="flow' not in page, f"{file.name}: the hero's schema is back"
        assert 'class="hero-bot"' not in hero, f"{file.name}: the robot's card is back"
        figure = _searched(r'<figure class="hero-film" id="hero-figure" data-state="(\w+)"', hero)
        assert figure.group(1) == "success", "without script, the hero is not at the result"
        assert '<ponos-robot id="hero-bot" state="success"' in hero
        assert hero.index('id="loop-film"') < hero.index('<ponos-robot id="hero-bot"'), (
            "Ponos is not under the film"
        )
        states = re.findall(r'<li data-for="(\w+)">', hero)
        assert states == ["idle", "working", "success"], f"the hero's round: {states}"
        script = page.split("<script>\n(function", 1)[1]
        assert "['idle', 'working', 'success']" in script, (
            "the robot no longer follows the film's three states"
        )
        loop = page.split('<section id="loop">', 1)[1].split("</section>", 1)[0]
        steps = re.findall(r'<li class="step( key)?">', loop)
        assert len(steps) == 4 and [bool(key) for key in steps] == [False, False, True, False], (
            f"{file.name}: the third gesture, the decision, is not the one drawn apart"
        )
        decision = loop.split('<li class="step key">', 1)[1].split("</li>", 1)[0]
        assert "<em>Validate</em>" in decision and "<em>Run again</em>" in decision, (
            "the decision has lost one of the console's two buttons"
        )
    # The console's own words, so the page does not promise a button that is not there.
    bits = (FRONTEND / "src/components/console/ticket-bits.tsx").read_text(encoding="utf-8")
    assert 't("Validate and publish")' in bits and 't("Run again")' in bits


@case
def the_first_screen_shows_the_console_the_benefit_the_proof_and_the_install() -> None:
    """Title, what it brings, the console, the proof and the install, above the fold.

    The hero said « a harness around Claude Code », its main button only
    scrolled to the loop, and the console came on the second screen. Now: the
    benefit under the title, Claude Code still named; the main button copies
    the install command — on a phone, where nobody installs, it sends the link
    instead; *See it in action* is the second one; the proof in one line under
    them, the same count as the band's, without GitHub's stars; and the
    console, filmed by `scripts/film-console.mjs`, light and dark, in French on
    the French page and in English elsewhere. The page
    paints its poster — the theme's only, from the stylesheet — and fetches the
    film once loaded, started by the script, never by an `autoplay` the
    browser would honour before the page could ask whether motion is welcome.
    """
    for file, prefix, film in (
        (LANDING, "", "en"),
        (ROOT / "docs/fr/index.html", "../", "fr"),
        (ROOT / "docs/de/index.html", "../", "en"),
    ):
        page = file.read_text(encoding="utf-8")
        order = re.findall(r'<section\b[^>]*\bid="([^"]+)"', page)
        assert order[:2] == ["top", "loop"], f"the loop no longer follows the hero: {order}"
        assert "board-demo" not in page and 'id="board"' not in page, "the schematic board is back"
        hero = page.split('<section class="hero" id="top">', 1)[1].split("</section>", 1)[0]
        assert "harness" not in hero and "harnais" not in hero, f"{file.name}: the old tagline"
        assert "<strong>Claude Code</strong>" in hero, f"{file.name}: Claude Code is not named"
        cta = hero.split('<div class="cta">', 1)[1].split("</div>", 1)[0]
        buttons = re.findall(r'<(?:a|button) class="btn ([^"]+)"[^>]*\bid="([\w-]+)"', cta)
        assert buttons[:2] == [
            ("btn-primary btn-lg get", "copy-install"),
            ("btn-primary btn-lg send", "send-link"),
        ], f"{file.name}: the main button is not the install: {buttons}"
        assert re.search(
            r'<a class="btn btn-outline btn-lg" href="#loop" data-umami-event="see-in-action"', cta
        ), f"{file.name}: See it in action is not the second button"
        assert 'href="mailto:?subject=' in cta and "the-ponos.app%2Finstall" in cta
        assert "navigator.share" in page, "a phone does not get the share sheet"
        proof = _searched(r'<p class="proof-line">(.*?)</p>', hero).group(1)
        band = page.split('<section id="handmade"', 1)[1]
        figure = _searched(r'<div class="proof-figure">\s*<b><data value="(\d+)"', band).group(1)
        assert re.search(rf"\b{figure}\b", proof) and "MIT" in proof, f"{file.name}: {proof}"
        assert "star" not in proof.lower() and "étoile" not in proof.lower()
        video = _searched(r"<video\b[^>]*>", hero, re.S).group(0)
        for attribute in ("muted", "loop", "playsinline", 'preload="none"'):
            assert re.search(rf"\s{attribute}(?=[\s>])", video), f"the film is not {attribute}"
        assert "autoplay" not in video, "the film starts before the page can ask about motion"
        assert " poster=" not in video, "the light poster is fetched on a dark page too"
        style = page.split("<style>", 1)[1].split("</style>", 1)[0]
        for theme in ("light", "dark"):
            assert f"url({prefix}media/console-loop-{film}-{theme}-poster.webp)" in style, (
                f"{file.name}: the {theme} poster is not the frame's background"
            )
            for attribute, name in (
                (f"data-{theme}", f"console-loop-{film}-{theme}.mp4"),
                (f"data-poster-{theme}", f"console-loop-{film}-{theme}-poster.webp"),
            ):
                assert f'{attribute}="{prefix}media/{name}"' in video, (
                    f"the {theme} film lacks {attribute}"
                )
                media = ROOT / "docs/media" / name
                assert media.exists(), (
                    f"docs/media/{name} is missing — node scripts/film-console.mjs"
                )
                limit = 2_000_000 if name.endswith(".mp4") else 60_000
                assert media.stat().st_size < limit, (
                    f"docs/media/{name} is too heavy for the first screen"
                )
            cues = [
                float(at)
                for at in _searched(rf'data-cues-{theme}="([^"]+)"', video).group(1).split()
            ]
            assert len(cues) == 3 and cues[0] == 0 and cues == sorted(cues), (
                f"one cue per state, in order: {cues}"
            )
        loop = page.split('<section id="loop">', 1)[1].split("</section>", 1)[0]
        assert len(re.findall(r'<li class="step[ "]', loop)) == 4, "the four gestures are gone"
    script = (ROOT / "scripts/film-console.mjs").read_text(encoding="utf-8")
    assert "film.json" in script, "the film's script no longer writes the cues for the page"
    assert "node scripts/film-console.mjs" in (ROOT / "CONTRIBUTING.md").read_text(
        encoding="utf-8"
    ), "the command that films the console is not documented"


@case
def the_hero_ends_on_what_ponos_works_with_claude_code_alone_required() -> None:
    """Under the first screen, a row of what Ponos works with, each linked.

    The integrations only came at the fifth section. The row names Claude Code
    first, marked required, linked to the install, then the optional ones, each
    linked to its product page (the home no longer explains them); its marks are inline monochrome SVG in
    currentColor — one drawing for light and dark, nothing to fetch — and a
    brand whose mark is in doubt is written as its name only.
    """
    pages = {
        "Claude Code": "#install",
        "GitHub": "product/github/",
        "Telegram": "product/telegram/",
        "Slack": "product/slack/",
        "OpenRouter": "product/openrouter/",
        "Dokploy": "product/dokploy/",
        "Tailscale": "product/tailscale/",
        "Claude · MCP": "product/mcp/",
    }
    for file, required in ((LANDING, "required"), (ROOT / "docs/fr/index.html", "requis")):
        page = file.read_text(encoding="utf-8")
        hero = page.split('<section class="hero" id="top">', 1)[1].split("</section>", 1)[0]
        row = hero.split('<div class="wrap works-with">', 1)[1]
        assert hero.index('id="hero-figure"') < hero.index("works-with"), "the row is not under"
        links = re.findall(r'<a href="([^"]+)"[^>]*>(?:<svg[^>]*>.*?</svg>)?([^<]+)</a>', row)
        assert {name: href for href, name in links} == pages, f"{file.name}: {links}"
        assert [name for _, name in links] == list(pages), f"{file.name}: {links}"
        ids = set(re.findall(r'\bid="([^"]+)"', page))
        for href, name in links:
            if href.startswith("#"):
                assert href[1:] in ids, f"{file.name}: {name} links {href}, which is not there"
            else:
                built = file.parent / href / "index.html"
                assert built.is_file(), f"{file.name}: {name} links {href}, which is not built"
        needed = _searched(r'<li class="needed">(.*?)</li>', row).group(1)
        assert "Claude Code" in needed and f'<span class="badge">{required}</span>' in needed
        assert "<img" not in row, "a mark is fetched rather than drawn"
        for svg in re.findall(r"<svg[^>]*>", row):
            assert 'fill="currentColor"' in svg and 'aria-hidden="true"' in svg, svg


@case
def the_proof_that_ponos_builds_ponos_comes_right_after_the_loop() -> None:
    """Made by Ponos himself, with a number, under the loop rather than after the FAQ.

    The claim at the bottom of the page, in words only, was read by nobody. It
    comes third, the same count in both languages, and says when it was counted:
    a number on a public page is one somebody may check.
    """
    counts = []
    for file in (LANDING, ROOT / "docs/fr/index.html"):
        page = file.read_text(encoding="utf-8")
        order = re.findall(r'<section\b[^>]*\bid="([^"]+)"', page)
        assert order[:3] == ["top", "loop", "handmade"], f"{file.name}: the proof moved: {order}"
        proof = page.split('<section id="handmade"', 1)[1].split("</section>", 1)[0]
        figure = int(
            _searched(r"<div class=\"proof-figure\">\s*<b><data value=\"(\d+)\"", proof).group(1)
        )
        assert re.search(rf"\b{figure}\b", proof.split("</div>", 1)[1]), (
            "the figure is not the one the paragraph says"
        )
        said = re.sub(r"<[^>]+>", "", proof)  # the numbers and the date sit in tags the build fills
        assert re.search(r"(?:Counted on|Compté le) \d{1,2} \w+ 20\d\d", said), (
            f"{file.name}: the count does not say when it was made"
        )
        counts.append(figure)
    assert counts[0] == counts[1], f"the two pages give two counts: {counts}"


@case
def the_landing_page_keeps_one_grid_of_cards_and_one_bold_fragment_a_paragraph() -> None:
    """A rhythm rather than five grids of the same cards one after the other.

    Two grids of cards at most — the rest is a film, a band, a screenshot,
    lists without frames — and one bold fragment per paragraph or card: bold in
    every one of them, nothing stands out.
    """
    for file in (LANDING, ROOT / "docs/fr/index.html"):
        page = file.read_text(encoding="utf-8")
        body = page.split("<main>", 1)[1].split("</main>", 1)[0]
        grids = re.findall(r'class="grid\b', body)
        assert len(grids) <= 2, f"{file.name}: {len(grids)} grids of cards"
        for block in re.findall(r"<(p|article|li)\b[^>]*>(.*?)</\1>", body, re.S):
            if block[0] == "li" and "<li" in block[1]:
                continue
            bold = re.findall(r"<(?:b|strong)>", block[1])
            assert len(bold) <= 1, f"{file.name}: bold {len(bold)} times in {block[1][:80]!r}"


@case
def the_site_serves_the_installer_at_a_short_address() -> None:
    """`curl -LsSf https://the-ponos.app/install | sh`, one line on a phone.

    The raw GitHub address broke over four lines on a phone. GitHub Pages
    redirects nothing, so `docs/install` is a script of three lines that fetches
    the real installer — written once, `install.sh` — and runs it, or nothing
    when the download fails.
    """
    short = (ROOT / "docs/install").read_text(encoding="utf-8")
    assert short.startswith("#!/bin/sh\n") and "set -eu" in short
    assert (
        "installer=$(curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/main/install.sh)"
        in short
    ), "the short address does not fetch the repository's installer"
    assert 'exec sh -c "$installer"' in short
    for file in (LANDING, ROOT / "docs/fr/index.html"):
        page = file.read_text(encoding="utf-8")
        assert "raw.githubusercontent.com" not in page, f"{file.name} still shows the long address"
        assert page.count("<code>curl -LsSf https://the-ponos.app/install | sh</code>") == 1
        assert '<code id="install-cmd">curl -LsSf https://the-ponos.app/install | sh</code>' in page


@case
def the_site_answers_the_icons_a_browser_asks_for_and_a_page_of_its_own_for_a_lost_one() -> None:
    """`/favicon.ico` and `/apple-touch-icon.png` are asked for whatever the page declares.

    A browser, a feed reader or an iPhone saving the page look for them at the
    root without reading a <link> — a 404 there is a blank square on a home
    screen. And an address that does not exist lands on GitHub Pages' own 404
    unless `docs/404.html` is there to say Ponos.
    """
    import struct

    ico = (ROOT / "docs/favicon.ico").read_bytes()
    reserved, kind, count = struct.unpack("<HHH", ico[:6])
    assert (reserved, kind) == (0, 1) and count >= 2, "favicon.ico is not an icon with its sizes"
    sizes = {ico[6 + 16 * n] or 256 for n in range(count)}
    assert {16, 32} <= sizes, f"favicon.ico lacks the tab's sizes: {sizes}"
    touch = (ROOT / "docs/apple-touch-icon.png").read_bytes()
    assert touch.startswith(b"\x89PNG") and struct.unpack(">II", touch[16:24]) == (180, 180)
    page = LANDING.read_text(encoding="utf-8")
    assert 'rel="apple-touch-icon" href="apple-touch-icon.png' in page, (
        "the page does not declare its touch icon"
    )
    lost = (ROOT / "docs/404.html").read_text(encoding="utf-8")
    assert "Ponos" in lost and 'href="/"' in lost, "the 404 does not lead back to the site"
    assert 'href="/mascot/favicon.svg' in lost, (
        "a 404 at any depth loses its icon with a relative path"
    )
    script = (ROOT / "scripts/mascot.mjs").read_text(encoding="utf-8")
    assert "favicon.ico" in script and "apple-touch-icon.png" in script, (
        "the site's icons are not drawn from the mascot"
    )


@case
def the_repository_s_homepage_is_the_site() -> None:
    """The package says where Ponos lives, and the example says whose repositories a session may touch."""
    import tomllib

    package = json.loads((FRONTEND / "package.json").read_text(encoding="utf-8"))
    assert package["homepage"] == "https://the-ponos.app", package["homepage"]
    example = tomllib.loads((ROOT / "config.example.toml").read_text(encoding="utf-8"))
    assert example["permissions"]["allowed"] == list(C.ALLOWED), (
        "config.example.toml says other rules than the code"
    )
    assert example["permissions"]["ask"] == list(C.ASK)


@case
def ponos_is_named_on_the_site_in_the_readme_and_in_the_console() -> None:
    """The robot's name, in both languages, wherever the robot is."""
    assert "Ponos" in LANDING.read_text(encoding="utf-8")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    assert "Write the ticket. It comes back done." in readme.split("---", 1)[0], (
        "the README opens elsewhere"
    )
    assert "## Ponos, the mascot" in (ROOT / "CONTRIBUTING.md").read_text(encoding="utf-8")
    shell = (FRONTEND / "src/components/console/shell.tsx").read_text(encoding="utf-8")
    mark = shell.split("export function Mark()", 1)[1].split("\n}\n", 1)[0]
    assert 'title="Ponos"' in mark and ">Ponos<" in mark, "the console's robot has no name"
    mascot = (ROOT / "mascot/ponos-robot.js").read_text(encoding="utf-8")
    assert "Ponos" in mascot.split("*/", 1)[0], "the component's documentation does not say Ponos"
    assert "customElements.define('ponos-robot'" in mascot, (
        "the tag changed name — pages that embed it would lose their robot"
    )
    assert "<title>Ponos" in (ROOT / "mascot/robot.svg").read_text(encoding="utf-8")


# The documentation: a short README, the guide one page per subject, and what
# is only for working on Ponos itself.
DOCUMENTATION = [
    "README.md",
    "CONTRIBUTING.md",
    "DEPLOY.md",
    *sorted(str(path.relative_to(ROOT)) for path in (ROOT / "guide").glob("*.md")),
]


def _anchors(page: str) -> set[str]:
    """The anchors GitHub gives a page's headings, and the ones it declares.

    GitHub's rule: lowercase, drop what is neither a letter, a digit, a space, a
    hyphen nor an underscore, and turn spaces into hyphens. Headings inside a
    code block are not headings.
    """
    anchors: set[str] = set()
    fenced = False
    for line in (ROOT / page).read_text(encoding="utf-8").splitlines():
        if line.startswith("```"):
            fenced = not fenced
            continue
        if fenced:
            continue
        heading = re.match(r"#{1,6} (.+)", line)
        if heading:
            text = heading.group(1).strip().lower().replace("`", "")
            anchors.add(re.sub(r"[^\w\- ]", "", text).replace(" ", "-"))
        anchors.update(re.findall(r'<a id="([^"]+)"', line))
    return anchors


def _resolves(page: str, anchor: str) -> bool:
    """Whether `page#anchor` lands on a heading — `readme` is GitHub's own, the top."""
    if not (ROOT / page).is_file():
        return False
    return not anchor or anchor == "readme" or anchor in _anchors(page)


@case
def the_site_links_documentation_anchors_that_exist() -> None:
    """A link into the documentation is a promise the documentation keeps.

    The site sends everything it no longer explains to a heading of the guide it
    serves under /docs/ (built from `guide/`), and so do llms.txt, the blog and the
    comparisons (`compare/content/`, whose every row cites the guide as its source) and
    the use cases (`use-cases/content/`, whose guardrails link the guide) and the
    safety page (`safety/content/`, whose every claim links the guide that holds it);
    the Dokploy template still points at the README and the guide on GitHub: a heading
    renamed or moved to another page without its links is a reader landing at
    the top of a very long page — or on GitHub's 404.
    """
    page = LANDING.read_text(encoding="utf-8")
    ids = set(re.findall(r'\bid="([^"]+)"', page))
    for anchor in re.findall(r'href="#([^"]*)"', page):
        assert anchor in ids, f"the site links #{anchor}, which it does not have"
    for target in re.findall(r'href="([^"#:]+)"', page):
        # `?v=` only makes a browser fetch the file again: the file is what has to exist.
        target = target.split("?", 1)[0]
        assert (ROOT / "docs" / target).exists(), (
            f"the site links {target}, which docs/ does not have"
        )
    repository = r"https://github\.com/hermez-agency/ponos(?:/blob/main/([^#\s\")]+))?#([\w-]+)"
    assert re.search(r'href="docs/[\w/-]*#', page), "the site no longer points at the documentation"
    assert not re.findall(
        r"github\.com/hermez-agency/ponos/blob/main/(?:guide/|CONTRIBUTING)", page
    ), "the site sends its reader to GitHub for a page /docs/ serves"
    comparisons = [
        str(path.relative_to(ROOT)) for path in sorted(ROOT.glob("compare/content/*/*.md"))
    ]
    use_cases = [
        str(path.relative_to(ROOT)) for path in sorted(ROOT.glob("use-cases/content/*/*.md"))
    ]
    use_cases += [str(path.relative_to(ROOT)) for path in sorted(ROOT.glob("safety/content/*.md"))]
    for source in ("docs/index.html", "docs/llms.txt", "docker/dokploy/meta.json", *comparisons):
        for target, anchor in re.findall(repository, (ROOT / source).read_text(encoding="utf-8")):
            assert _resolves(target or "README.md", anchor), (
                f"{source} links {target or 'README.md'}#{anchor}, which has no such heading"
            )
    # The guide served by the site, /docs/ (scripts/build_blog.py): the anchor is checked
    # on the page built, which is what the reader lands on.
    articles = [str(path.relative_to(ROOT)) for path in sorted(ROOT.glob("blog/content/*/*.md"))]
    served = r'(?:https://the-ponos\.app/|"/|"(?:\.\./)?)docs/((?:[\w-]+/)?)#([\w-]+)'
    sources = [
        "docs/index.html", "docs/fr/index.html", "docs/llms.txt", *comparisons, *use_cases, *articles,
    ]  # fmt: skip
    for source in sources:
        for target, anchor in re.findall(served, (ROOT / source).read_text(encoding="utf-8")):
            built = ROOT / "docs/docs" / target / "index.html"
            assert built.is_file(), f"{source} links /docs/{target}, which is not built"
            assert f'id="{anchor}"' in built.read_text(encoding="utf-8"), (
                f"{source} links /docs/{target}#{anchor}, which has no such heading"
            )


@case
def every_landing_page_answers_the_four_others() -> None:
    """Five languages, each the same page: one canonical, five `hreflang`, five `og:locale`.

    Each page names the four others, as a search engine wants it (reciprocal
    `hreflang`, `x-default` on the English one), each is in the sitemap with the
    same five, and each menu names them all, in their own language. What exists
    in English only is linked one folder up and says so.
    """
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    english_ids = set(re.findall(r'\bid="([^"]+)"', LANDING.read_text(encoding="utf-8")))
    for code, home in common.HOME_LANGS.items():
        path = f"docs/{home.folder}index.html"
        page = (ROOT / path).read_text(encoding="utf-8")
        url = LANDINGS[path]
        assert f'<html lang="{code}">' in page, path
        assert page.count('<link rel="canonical"') == 1, path
        assert f'<link rel="canonical" href="{url}">' in page, path
        assert f'<meta property="og:locale" content="{common.OG_LOCALES[code]}">' in page, path
        assert page.count('property="og:locale:alternate"') == len(common.HOME_LANGS) - 1
        assert 'hreflang="x-default" href="https://the-ponos.app/"' in page, path
        for other, there in common.HOME_LANGS.items():
            target = f"https://the-ponos.app/{there.folder}"
            assert f'<link rel="alternate" hreflang="{other}" href="{target}">' in page, (
                f"{path} does not name its {other} twin"
            )
            if other != code:
                # The menu, the phone's menu and the footer.
                assert page.count(f'hreflang="{other}" lang="{other}">{there.name}</a>') == 3, (
                    f"{path}: {other} is missing from a language menu"
                )
        assert f"<loc>{url}</loc>" in sitemap
        assert set(re.findall(r'\bid="([^"]+)"', page)) == english_ids, (
            f"{path} no longer shares the English page's anchors"
        )
        assert "{{" not in page and "}}" not in page, f"{path}: a sentence left untranslated"
        if code not in common.LANGS:
            for section in ("docs", "blog", "compare", "safety", "use-cases"):
                for found in re.findall(rf'href="\.\./{section}/[^"]*"([^>]*)>', page):
                    assert 'hreflang="en"' in found, f"{path}: ../{section}/ does not say English"
                assert f'href="{section}/' not in page, f"{path} links a {section} it has not"
    entry = re.search(r"<url>\s*<loc>https://the-ponos.app/de/</loc>(.*?)</url>", sitemap, re.S)
    assert entry, "the German home is not in the sitemap"
    for there in common.HOME_LANGS.values():
        assert f'href="https://the-ponos.app/{there.folder}"/>' in entry.group(1)


@case
def the_french_landing_page_answers_the_english_one() -> None:
    """`/fr/` is the same page in French, and each says so to the other.

    A visitor who writes French finds a page in their language, and a search
    engine is told which is which: reciprocal `hreflang`, a canonical of its own,
    both in the sitemap, and the signature in the footer. What the page links
    must exist from its own folder, one level down.
    """
    english = LANDING.read_text(encoding="utf-8")
    french_file = ROOT / "docs/fr/index.html"
    french = french_file.read_text(encoding="utf-8")
    assert '<html lang="fr">' in french and '<html lang="en">' in english
    assert '<link rel="canonical" href="https://the-ponos.app/fr/">' in french
    for page in (english, french):
        for lang, url in (("en", "https://the-ponos.app/"), ("fr", "https://the-ponos.app/fr/")):
            assert f'<link rel="alternate" hreflang="{lang}" href="{url}">' in page
        assert 'hreflang="x-default" href="https://the-ponos.app/"' in page
    assert 'href="fr/"' in english and 'href="../"' in french, "the language switch is missing"
    assert "Un produit Hermez" in french and "A Hermez product" in english
    assert "Écris le ticket. <span>Il revient fait.</span>" in french
    sitemap = (ROOT / "docs/sitemap.xml").read_text(encoding="utf-8")
    for url in ("https://the-ponos.app/", "https://the-ponos.app/fr/"):
        assert f"<loc>{url}</loc>" in sitemap
    ids = set(re.findall(r'\bid="([^"]+)"', french))
    assert ids == set(re.findall(r'\bid="([^"]+)"', english)), (
        "the two pages no longer share their anchors"
    )
    for anchor in re.findall(r'href="#([^"]*)"', french):
        assert anchor in ids, f"the French page links #{anchor}, which it does not have"
    for target in re.findall(r'(?:href|src|poster)="([^"#:]+)"', french):
        target = target.split("?", 1)[0]
        assert (french_file.parent / target).exists(), f"/fr/ links {target}, which is not there"


@case
def the_documentation_links_pages_and_anchors_that_exist() -> None:
    """Every page of the documentation sends its reader somewhere that is there.

    The README was cut into the guide and CONTRIBUTING.md: a section moved to
    another page keeps its links only if each of them names the page it now
    lives on.
    """
    for page in DOCUMENTATION:
        folder = (ROOT / page).parent
        fenced = False
        for line in (ROOT / page).read_text(encoding="utf-8").splitlines():
            if line.startswith("```"):
                fenced = not fenced
            if fenced:
                continue
            for link in re.findall(r'(?:\]\(|href="|src="|srcset=")([^)"\s]+)', line):
                if re.match(r"(https?:|mailto:)", link):
                    continue
                target, _, anchor = link.partition("#")
                path = (folder / target).resolve() if target else ROOT / page
                assert path.exists(), f"{page} links {link}, which is not in the repository"
                if anchor:
                    assert _resolves(str(path.relative_to(ROOT)), anchor), (
                        f"{page} links {link}, which has no such heading"
                    )


@case
def the_readme_stays_a_welcome_page() -> None:
    """The README says what Ponos is, how to install it, and where the rest is.

    It had grown to 300 KB, two installation chapters and the contributors'
    chapters among the user's: nobody read it again on a change, and it
    contradicted itself. The guide holds the rest, one page per subject.
    """
    readme = ROOT / "README.md"
    assert readme.stat().st_size < 30_000, "the README grew back past 30 KB"
    text = readme.read_text(encoding="utf-8")
    for page in DOCUMENTATION[2:]:
        assert page in text or page.endswith("README.md"), f"the README does not lead to {page}"


def _commands(text: str, html: bool = False) -> list[str]:
    """The `ponos <verb>` a page tells its reader to type.

    Only what is written as code — inline spans and fenced lines, or `<code>`
    and `<pre>` on the site — and only where `ponos` starts the command: in
    `claude mcp add --transport http ponos http://…` it is a name, not the CLI.
    """
    if html:
        snippets = re.findall(r"<(?:code|pre)[^>]*>(.*?)</(?:code|pre)>", text, re.DOTALL)
        snippets = [re.sub(r"<[^>]+>", "", snippet) for snippet in snippets]
    else:
        snippets, fenced = [], False
        for line in text.splitlines():
            if line.startswith("```"):
                fenced = not fenced
            elif fenced:
                snippets.append(line)
            else:
                snippets += re.findall(r"`([^`]+)`", line)
    start = r"(?:^|[;&|$(]\s*|\b[A-Z_]+=\S*\s+)"
    return [
        verb
        for snippet in snippets
        for verb in re.findall(start + r"ponos ([a-z][a-z-]*)", snippet, re.MULTILINE)
    ]


@case
def the_documentation_only_cites_commands_the_cli_has() -> None:
    """A command the documentation names is one `ponos` answers to.

    The guide once said `ponos next`, a verb the parser never had: whoever typed
    it got `invalid choice`. Every verb cited is read against `subcommands()`.
    """
    verbs = set(subcommands())
    found: set[str] = set()
    for page in [*DOCUMENTATION, "docs/llms.txt", "docs/index.html"]:
        cited = _commands((ROOT / page).read_text(encoding="utf-8"), page.endswith(".html"))
        for verb in cited:
            assert verb in verbs, f"{page} cites `ponos {verb}`, which the CLI does not have"
        found.update(cited)
    # The guide's own list of commands: finding none of it is the reading that broke.
    assert {"run", "doctor", "service"} <= found, f"only {sorted(found)} found in the pages"


@case
def the_console_says_the_version_it_is_running_beside_the_stream_s_dot() -> None:
    """The number reaches the page, rather than staying in the payload.

    It used to be a pill in the bar, beside four others — the timer, a run in
    flight, what had been spent — and a row of states you cannot act on, drawn
    over every page, is noise with a border around it. The version, and the day
    a newer one is waiting, are said once, where the stream's own dot is: the
    end of the admin layout's bar, the one place it leaves to the application.

    Read from the React source rather than the bundle: the bundle is minified,
    and asserting on minified identifiers is asserting on the minifier.
    """
    shell = (FRONTEND / "src/components/console/shell.tsx").read_text(encoding="utf-8")
    badge = (FRONTEND / "src/components/console/version-badge.tsx").read_text(encoding="utf-8")
    assert "Pill" not in shell, "the bar carries a row of pills again"
    assert "<VersionBadge" in shell, "the bar lost the version"
    assert "runner.version" in badge, "the console has nowhere to print the version"
    assert "runner.upgrade" in badge, "an update waiting has to be said too"
    assert "api.upgrade()" in badge, "and offered, rather than left to a terminal"


@case
def the_discussion_opens_from_a_bubble_rather_than_from_a_column() -> None:
    """One way in, in the corner every reader already looks in for a chat.

    Half the screen used to be given to a conversation whether or not there was
    one, with an entry in the menu to reach it where there was no room for the
    column and a switch in the bar to fold it away — three things to learn for
    one thing to open. It is a drawer now, over the page rather than beside it,
    and the page keeps its full width until the bubble is pressed.

    Read from the React source rather than from the bundle: the bundle is
    minified, and what is being checked here is a decision, not a symbol.
    """
    drawer = (FRONTEND / "src/components/console/talk-drawer.tsx").read_text(encoding="utf-8")
    # shadcn's own sheet, which is the drawer: nothing here draws a panel of its
    # own, and the one the sidebar already opens on a phone is this one.
    assert "SheetContent" in drawer, "the drawer is hand-rolled again"
    sheet = (FRONTEND / "src/components/ui/sheet.tsx").read_text(encoding="utf-8")
    assert "slide-in-from-right" in sheet, "the drawer no longer comes in from the right"
    assert "ConsolePane" in drawer, "the drawer no longer holds the console"
    # A ticket's discussion is a tab of its page: a bubble that changed role on
    # a ticket said so nowhere, and a question waiting on you sat behind it.
    assert "TicketTalk" not in drawer, "the bubble turns into a ticket's discussion again"
    page = (FRONTEND / "src/components/console/ticket-page.tsx").read_text(encoding="utf-8")
    assert "<TicketTalk " in page, "a ticket's page no longer holds its discussion"
    app = (FRONTEND / "src/App.tsx").read_text(encoding="utf-8")
    assert "TalkDrawer" in app, "nothing opens the discussion"
    assert "ConsolePane" not in app, "the console has a column of its own again"
    assert "asideLabel" not in app, "the bar carries the switch that folds it away again"
    scope = (FRONTEND / "src/resources/scope.tsx").read_text(encoding="utf-8")
    assert "ConsolePane" not in scope, "the menu has an entry for the drawer again"


@case
def the_console_is_drawn_in_react_resource_view_s_admin_layout() -> None:
    """One admin interface, the package's, rather than two kept side by side.

    The console had a frame of its own — a sidebar, a bar, a router over the
    History API — around pages that were already react-resource-view's. The
    frame is the package's now: a scope declares the resources and the menu,
    `createAdminLayout` draws them, and TanStack Router holds the history
    through the adapter the package ships for it. What the console drew by hand
    is gone rather than kept beside it.

    Read from the React source rather than from the bundle: the bundle is
    minified, and what is being checked here is a decision, not a symbol.
    """
    scope = (FRONTEND / "src/resources/scope.tsx").read_text(encoding="utf-8")
    assert "createAdminLayout" in scope, "the console draws its own frame again"
    for resource in ("tickets", "projects", "schedules", "ideas", "sessions", "settings"):
        assert f"entry({resource}.icon" in scope, f"the menu has no entry for {resource}"
    # Configured by the places the layout leaves, not redrawn around it: the
    # pages past the first three are its footer links, which a phone reaches
    # by the More it draws, and the console's own state is its sidebar's foot.
    for option in ("logo:", "topBarEnd:", "sidebarFooter:", "footerMenu:"):
        assert option in scope, f"the layout is no longer given its {option[:-1]}"
    shell = (FRONTEND / "src/components/console/shell.tsx").read_text(encoding="utf-8")
    # The layout decides where a phone starts and does not export its hook: the
    # one question the scope asks is the menu's, which pages the bar keeps, and
    # it asks it at the layout's own breakpoint (`md`, 48rem).
    assert "matchMedia" not in shell, "the console guesses the layout's phone width again"
    assert scope.count("matchMedia") == 1 and 'matchMedia("(width < 48rem)")' in scope, (
        "the scope asks for a phone width other than the layout's"
    )
    app = (FRONTEND / "src/App.tsx").read_text(encoding="utf-8")
    assert "ScopeProvider" in app, "the pages are no longer drawn in the scope's layout"
    assert "RouterProvider" in app, "TanStack Router no longer holds the history"
    views = (FRONTEND / "src/lib/resource-view.ts").read_text(encoding="utf-8")
    assert "tanstackAdapter" in views, "the views reach the router some other way again"
    for gone in ("app-sidebar.tsx", "header.tsx", "resource-pane.tsx"):
        assert not (FRONTEND / "src/components/console" / gone).exists(), (
            f"{gone} is back, beside the layout that replaced it"
        )
    assert not (FRONTEND / "src/components/ui/sidebar.tsx").exists(), "a second sidebar is back"
    # The component that rereads the board on every event sits over every view
    # of the tickets — react-resource-view 1.0 merges a view's `components`
    # into the resource's — and no view takes it away: without it the board
    # stops following the stream.
    tickets = (FRONTEND / "src/resources/tickets.tsx").read_text(encoding="utf-8")
    assert "components: { top: BoardTop }" in tickets, (
        "the board no longer rereads itself when the stream moves it"
    )
    assert "top: null" not in tickets, "a view of the tickets no longer follows the stream"


@case
def a_project_is_a_resource_with_two_layouts_changed_in_its_settings() -> None:
    """Clickable, editable, and drawn two ways — which is what the screen is for.

    Read from the React source rather than from the bundle: the bundle is
    minified, and what is being checked here is a decision, not a symbol. A
    project drawn by hand again — a pane with rows in it — would take the page
    back to a list you can only look at.
    """
    declared = (FRONTEND / "src/resources/projects.tsx").read_text(encoding="utf-8")
    assert "createViewResource" in declared, "the projects are a hand-rolled pane again"
    assert "layout.cards(" in declared, "the card layout is gone"
    assert "layout.table(" in declared, "the second layout is gone"
    permissions = declared.split("permissions:")[1].split("\n")[0]
    assert "update" not in permissions and "readonly" not in permissions, (
        "a project is read-only again"
    )
    assert "api.saveProject" in declared, "nothing writes the project back"
    # One place to change it: its settings, and no form apart.
    assert "editForm" not in declared, "a project has a second place to be edited in"
    settings = (FRONTEND / "src/components/console/project-identity.tsx").read_text(
        encoding="utf-8"
    )
    assert "writeProject(" in settings, "the settings of a project no longer write it"
    assert (
        (FRONTEND / "src/lib/router.tsx")
        .read_text(encoding="utf-8")
        .count("?view=console/projects/list")
    ), "the address the pane had stopped leading to the projects"


@case
def a_schedule_is_a_resource_drawn_in_the_package_s_own_layouts() -> None:
    """The one page whose rows are dates, laid out as dates.

    It was a pane: cards drawn by hand, a form written by hand, and a date
    formatted into "in 6 days" by hand. All three exist in the package the board
    and the projects are already drawn with, so the schedules are a resource
    like them — a table to compare them in and a calendar to read the next
    occurrence off, and no second design language on the one screen that had
    one.

    Read from the React source rather than from the bundle: the bundle is
    minified, and what is being checked here is a decision, not a symbol.
    """
    declared = (FRONTEND / "src/resources/schedules.tsx").read_text(encoding="utf-8")
    assert "createViewResource" in declared, "the schedules are a hand-rolled pane again"
    assert "layout.table(" in declared, "the table layout is gone"
    assert "layout.calendar<" in declared, "the calendar layout is gone"
    assert 'dateField: "when"' in declared, (
        "the calendar no longer lays out the launches by when they land"
    )
    assert "api.saveSchedule" in declared, "nothing writes a schedule back"
    assert "api.createSchedule" in declared, "nothing writes a new schedule"
    # The columns a pass writes back are how the runner knows an occurrence has
    # been taken; a form that offered them would let you make one happen twice,
    # or never. The list shows them; the fields the forms are built from do not.
    fields = declared.split("const fields")[1].split("const createForm")[0]
    for written_back in ("next", "last"):
        assert f"{written_back}: {{" not in fields, (
            f"the form offers `{written_back}`, which a pass writes back"
        )
    for gone in ("schedules-pane.tsx", "schedule-form.tsx"):
        assert not (FRONTEND / "src/components/console" / gone).exists(), (
            f"{gone} is back, beside the resource that replaced it"
        )
    assert "?view=console/schedules/list" in (FRONTEND / "src/lib/router.tsx").read_text(
        encoding="utf-8"
    ), "the address the pane had stopped leading to the schedules"


@case
def a_session_is_followed_on_its_ticket_rather_than_on_a_page_of_sessions() -> None:
    """The live page listed sessions by the id of their log, and nothing more.

    `24f9704c` said nothing of the ticket it was: the session is read where the
    ticket is — a section of its page, a line on its card — and the page is gone.
    Its address still leads somewhere: a link somebody kept lands on the board.
    """
    assert not (FRONTEND / "src/resources/live.tsx").exists(), "the live page is back"
    assert not (FRONTEND / "src/components/console/live-pane.tsx").exists(), "the live pane is back"
    scope = (FRONTEND / "src/resources/scope.tsx").read_text(encoding="utf-8")
    assert "LIVE" not in scope, "the menu has an entry for the live page again"
    router = (FRONTEND / "src/lib/router.tsx").read_text(encoding="utf-8")
    assert 'live: "/?view=console/tickets/list"' in router, (
        "/?page=live no longer reaches the board"
    )
    page = (FRONTEND / "src/components/console/ticket-page.tsx").read_text(encoding="utf-8")
    assert "<TicketLive" in page, "a ticket's page no longer shows its session"
    assert '(running ? "live"' in page, "a running ticket no longer opens on its session"
    tickets = (FRONTEND / "src/resources/tickets.tsx").read_text(encoding="utf-8")
    assert "<CardLive" in tickets, "a running card no longer says what it is doing"
    assert "<RunnerStrip" in tickets, "the runner's figures are nowhere on the board"
    log = (FRONTEND / "src/components/console/session-log.tsx").read_text(encoding="utf-8")
    assert "<details" in log, "a tool call is no longer folded"
    assert "/worktrees/" in log, "the worktree's path is written out in full again"
    assert "outline(steps" in log, "the session is drawn step by step again, not in its broad lines"


@case
def the_console_menu_is_a_name_and_a_count() -> None:
    """Seven entries of two lines each is a page to read, not a menu to use.

    Every entry used to carry a sentence under its name — how many tickets were
    ready, whether the timer was on — which is what the pages themselves say,
    said again in the smaller type. What is worth knowing at a glance is a
    count, and a count fits beside a name — the tickets that wait for somebody
    (blocked, in review), not the finished ones the board piles up.
    """
    shell = (FRONTEND / "src/components/console/shell.tsx").read_text(encoding="utf-8")
    assert 'ticket.column === "blocked"' in shell, "the board's entry no longer counts what waits"
    assert "detail" not in shell, "an entry carries a sentence again"
    scope = (FRONTEND / "src/resources/scope.tsx").read_text(encoding="utf-8")
    assert 'entry(tickets.icon, "Board", boardHref, BoardCount' in scope, (
        "the menu is drawn without its count again"
    )


@case
def a_project_that_cannot_be_read_says_what_the_server_answered() -> None:
    """The one screen where a generic sentence cost an afternoon.

    The page a project opens on was handed `error: true` and nothing else, so
    "This project could not be read." was the whole of what a browser showed
    while the server was answering `no such route: /api/projects/<id>`. What
    the server said belongs on the page — shown, not swallowed and not replaced
    by a blank. react-resource-view 1.0 hands it over as `loadError`.
    """
    declared = (FRONTEND / "src/resources/projects.tsx").read_text(encoding="utf-8")
    getter = declared.split("getItem:")[1].split("\n")[0]
    assert "catch" not in getter, "a failed read is swallowed before the page hears of it"
    page = (FRONTEND / "src/components/console/project-page.tsx").read_text(encoding="utf-8")
    assert "why(context.loadError)" in page, "the page shows the failure without its reason again"
    assert "This project could not be read." in page, "the failure is not said at all"


@case
def no_two_routes_of_the_console_answer_one_path() -> None:
    """A path finds one route of its method, so the order they are filed in decides nothing.

    Each route is given a path its parameters accept — a page ID, a chat
    identifier, a number, a word — and that path must find that route alone.
    """
    from starlette.routing import Route, WebSocketRoute

    from ponos.web import app, routes

    examples = {
        "[0-9a-fA-F-]{32,36}": "3eaf7e7b99c04adeae76ac6ecd52cdd0",
        "[0-9a-fA-F-]{32,36}|[A-Za-z][A-Za-z0-9]*-[0-9]+|[0-9a-fA-F]{8}": "PON-142",
        "[0-9a-f]{12}": "0123456789ab",
        "[0-9]+": "42",
        r"\w+": "icon",
        r"[\w.\-]+": "20260828-112441-3eaf7e7b.jsonl",
        ".*": "assets/index.js",
        "[^/]+": "a-webhook-key",
    }
    filed = [*routes.router.routes, *app.doors.routes]
    table = [route for route in filed if isinstance(route, Route)]
    sockets = [route.path for route in filed if isinstance(route, WebSocketRoute)]
    assert len(table) + len(sockets) == len(filed), "a route that is not a path"
    # The guard lets a WebSocket through by its path alone: the Machine page's two.
    assert sorted(sockets) == sorted(app.MACHINE_SOCKETS), sockets
    assert len({route.name for route in table}) == len(table), "two routes, one name"
    for route in table:
        path = route.path_format
        for name, convertor in route.param_convertors.items():
            path = path.replace(f"{{{name}}}", examples[convertor.regex])
        assert route.path_regex.fullmatch(path), (route.path, path)
        for method in route.methods or ():
            answering = [
                other.name
                for other in table
                if method in (other.methods or ()) and other.path_regex.fullmatch(path)
            ]
            assert answering == [route.name], (method, path, answering)
    assert len(table) > 80, "the routes are filed somewhere else now"


@case
def the_console_route_of_one_project_is_the_one_the_page_asks_for() -> None:
    """The address the browser builds has to be an address the server answers.

    They are written in two languages: the page asks `/api/projects/{project_id}`
    — a path of the schema, which the compiler holds it to — and the server
    matches that route with a pattern of its own, which the schema does not
    carry. A 404 there reads, in the browser, as a project that could not be
    read.
    """
    from starlette.routing import Route

    from ponos.web import routes

    asked = "/api/projects/" + "3eaf7e7b99c04adeae76ac6ecd52cdd0"
    routed = [
        route.name
        for route in routes.router.routes
        if isinstance(route, Route)
        and "GET" in (route.methods or ())
        and route.path_regex.fullmatch(asked)
    ]
    assert routed == ["project"], f"{asked} is not a route this server answers: {routed}"
    assert 'client.GET("/api/projects/{project_id}"' in (FRONTEND / "src/lib/api.ts").read_text(
        encoding="utf-8"
    ), "the console asks for a project somewhere else now"


@case
def a_turn_is_drawn_as_markdown_on_a_shadcn_bubble() -> None:
    """Both sides write markdown, so neither side is shown its source.

    A session answers in headings, lists and fenced code, on a ticket and in
    the workspace's transcript alike; a bubble that printed that as it arrived
    would be asking a reader to parse the asterisks themselves. The surface it
    is said on is shadcn's `Bubble` rather than a `div` this repository styles,
    so the palette stays the components'.
    """
    turn = (FRONTEND / "src/components/console/turn.tsx").read_text(encoding="utf-8")
    assert "<Markdown" in turn, "the transcript shows the markdown instead of drawing it"
    assert "BubbleContent" in turn, "the bubble is hand-rolled again"
    assert (FRONTEND / "src/components/ui/bubble.tsx").is_file(), "shadcn's bubble is gone"


@case
def the_console_scrolls_in_its_own_colours() -> None:
    """The bars the console scrolls on are drawn by the console, not the browser.

    Left alone, a browser paints them for a light page — pale and wide over a
    panel that is neither — and the console scrolls almost everywhere. The
    bars are Brand Assets', on every element (`theme.css`): thin, in the
    colour of a border, over no track. Nothing in the console draws them a
    second time — a `::-webkit-scrollbar` of its own would not even be read,
    Chrome taking the standard properties over the pseudo-elements once they
    are set.

    One class takes the bar away rather than drawing it: `scrollbar-none`, on
    the rows of tabs a phone swipes sideways, where the thin bar slid along
    under the pills like a thing on the page. It hides, and nothing more.
    """
    theme = (FRONTEND / "src/theme.css").read_text(encoding="utf-8")
    assert "scrollbar-width: thin;" in theme, "the bars are the browser's width again"
    assert "scrollbar-color: var(--border) transparent;" in theme, "the bars left the theme"
    own = (FRONTEND / "src/index.css").read_text(encoding="utf-8")
    hidden = re.search(r"@utility scrollbar-none \{\n(.*?)\n\}\n", own, re.S)
    assert hidden, "the rows a phone swipes show their bar again"
    hides = " ".join(hidden[1].split())
    assert hides == "scrollbar-width: none; &::-webkit-scrollbar { display: none; }", (
        "scrollbar-none does more than hide"
    )
    own = own.replace(hidden[0], "")
    assert "scrollbar" not in own, "the console draws Brand Assets' bars a second time"
    built = _built("css").read_text(encoding="utf-8")
    assert "color-scheme" in built, "the browser is left to guess at the page's colours"
    assert "scrollbar-color" in built, "the bundle lost the bars"


@case
def the_console_buttons_show_the_hand() -> None:
    """Whatever can be clicked shows a hand, whatever is disabled says no.

    Tailwind 4's preflight stopped putting `cursor: pointer` on `<button>`, so
    every button without its own class kept the arrow and nothing said it could
    be clicked. The rule lives once, in the base layer, for the source and the
    built bundle both.
    """
    for style in ((FRONTEND / "src/index.css"), _built("css")):
        text = re.sub(r"\s+", "", style.read_text(encoding="utf-8"))
        assert "button:not(:disabled)" in text and "cursor:pointer" in text, (
            "the buttons keep the arrow"
        )
        assert "cursor:not-allowed" in text and "button:disabled" in text, (
            "a disabled button looks as clickable as the others"
        )


@case
def the_console_asks_for_nothing_it_did_not_ship() -> None:
    """Nothing the page loads comes from anywhere but this machine.

    The console is served by `http.server` on loopback, and a page that reached
    for a library on a CDN would be a console that looks broken on a train and
    tells somebody else when you opened it. React and shadcn/ui change nothing
    here: they are compiled into the bundle beside the page, not fetched.
    """
    # An `xmlns` is a name, not an address; what is looked for here is the
    # shapes that actually make the browser open a socket.
    reaches = (
        'src="http',
        "src='http",
        'href="http',
        "href='http",
        "url(http",
        "url('http",
        'url("http',
        "@import",
        "//unpkg",
        "//cdn",
    )
    for path in _shipped():
        text = path.read_text(encoding="utf-8", errors="replace")
        for shape in reaches:
            assert shape not in text, f"{path.name} reaches off the machine: {shape}"


@case
def the_console_says_the_configuration_in_french_too() -> None:
    """Every sentence this module writes about a setting has a French entry.

    The settings page is the one place where what the console shows comes from
    Python: a label, the line of help under it, the section it sits in. They
    reach the browser in the words written here and are looked up in
    `frontend/src/lib/settings-french.ts` (or `french.ts`, for the pages' titles
    and the words the console says elsewhere too) by those very words — so a sentence reworded
    on this side and not on that one would quietly go back to English on a
    console somebody set to French.

    All but one: the head of a sub-type's column in the model table, «
    Feature », is the sub-type's own word, and a sub-type is never translated
    (see `SUBTYPES` in subtypes.py) — so it must have no entry at all.
    """
    # The settings pages fetch theirs (`settings-french.ts`); the pages' titles,
    # which the tabs draw first, and the words said elsewhere too stay in `french.ts`.
    dictionary = "".join(
        (FRONTEND / "src/lib" / name).read_text(encoding="utf-8")
        for name in ("french.ts", "settings-french.ts")
    )
    titles = (FRONTEND / "src/lib/french.ts").read_text(encoding="utf-8")
    for group in web_settings.GROUPS:
        assert f'"{group.title}":' in titles or re.search(
            rf"^\s*{re.escape(group.title)}:", titles, re.MULTILINE
        ), f"the tab “{group.title}” is drawn before settings-french.ts is fetched"
    said = [words for group in web_settings.GROUPS for words in (group.title, group.blurb)]
    said += [words for fold in web_settings.FOLDS.values() for words in fold]
    for section in web_settings.SECTIONS:
        said += [section.title, section.blurb]
        for field in section.fields:
            said += [field.label, field.help, field.after, field.unit, field.placeholder]
            said += [label for _, label in field.options]
            if field.grid == "subtype":
                assert f'"{field.short}":' not in dictionary, f"“{field.short}” is translated"
            else:
                said.append(field.short)
    for sentence in said:
        # As a key, not anywhere in the file: "Check the board every" is
        # in "Check the board every (seconds)", which translates nothing of it.
        keyed = f'"{sentence}":' in dictionary or re.search(
            rf"^\s*{re.escape(sentence)}:", dictionary, re.MULTILINE
        )
        assert not sentence or keyed, (
            f"nothing translates “{sentence}” — add it to settings-french.ts"
        )


@case
def the_first_connection_says_what_the_machine_answers_in_french_too() -> None:
    """The sentences the steps repeat from the server are ones `said.ts` knows.

    `health.py`, `web/setup.py`, `provider.py` and `config.py`
    word them in English for the journal; the assistant translates them on
    arrival (`frontend/src/lib/said.ts`). Each plain one must still be in the
    Python as written, or the page would show the reworded English again, and
    each key it translates to must be in `french.ts`.
    """
    said = (FRONTEND / "src/lib/said.ts").read_text(encoding="utf-8")
    plain = re.search(r"PLAIN: readonly string\[\] = \[(.*?)\]", said, re.DOTALL)
    assert plain
    sentences = re.findall(r'"([^"]+)"', plain.group(1))
    assert "gh is not installed" in sentences
    sources = "".join(
        (ROOT / "src/ponos" / name).read_text(encoding="utf-8")
        for name in ("web/setup.py", "prerequisites.py", "provider.py", "config.py")
    )
    for sentence in sentences:
        assert f'"{sentence}"' in sources or f'"{sentence[0].upper()}{sentence[1:]}"' in sources, (
            f"the Python no longer says “{sentence}” — update said.ts"
        )
    # The steps fetch their own (`setup-french.ts`), with `french.ts` already there.
    dictionary = "".join(
        (FRONTEND / "src/lib" / name).read_text(encoding="utf-8")
        for name in ("french.ts", "setup-french.ts")
    )
    keys = sentences + re.findall(r'key: "([^"]+)"', said)
    for key in keys:
        assert f"{json.dumps(key, ensure_ascii=False)}:" in dictionary, (
            f"nothing translates “{key}” — add it to setup-french.ts"
        )


@case
def the_console_says_what_the_server_refuses_in_french_too() -> None:
    """Every sentence the console's chapters refuse with is one `refusals.ts` knows, in French.

    A refusal reaches the page as the English the Python raised, and `why()`
    recognises it in `frontend/src/lib/refusals.ts` — a template, `{{name}}`
    where an f-string puts a value — before `french.ts` translates it. So
    each `raise` with a sentence in the goals, the schedules, the projects
    and their brief, the tidy, the settings and the conversations must be on that list: one
    reworded here and not there would be shown in English again. Values are
    compared without their names — the Python names them after its variables.
    """

    def place(value: ast.expr) -> str:
        if isinstance(value, ast.Subscript):
            return place(value.value)
        return "{{}}"

    raised: dict[str, str] = {}
    for module in ("goals", "schedules", "projects", "upkeep", "settings", "console", "agui"):
        path = ROOT / "src/ponos/web" / f"{module}.py"
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not (isinstance(node, ast.Raise) and isinstance(node.exc, ast.Call)):
                continue
            said = node.exc.args[0] if node.exc.args else None
            if isinstance(said, ast.Constant) and isinstance(said.value, str):
                sentence = said.value
            elif isinstance(said, ast.JoinedStr):
                sentence = "".join(
                    str(part.value) if isinstance(part, ast.Constant) else place(part.value)
                    for part in said.values
                    if isinstance(part, ast.Constant | ast.FormattedValue)
                )
            else:
                continue  # a sentence of `voice.py`, already in the board's language
            # "{path}: {error}" says nothing of its own: it carries the system's words.
            if re.search(r"[a-z]", sentence.replace("{{}}", "")):
                raised[sentence] = f"{module}.py:{node.lineno}"
    assert "“{{}}” is named twice" in raised and "nothing to change" in raised

    refusals = (FRONTEND / "src/lib/refusals.ts").read_text(encoding="utf-8")
    listed = [
        json.loads(f'"{line}"') for line in re.findall(r'^  "(.*)",$', refusals, re.MULTILINE)
    ]
    listed.append(_searched(r'SILENT = "(.*)"', refusals).group(1))
    known = {re.sub(r"\{\{\w+\}\}", "{{}}", template) for template in listed}
    for sentence, where in raised.items():
        assert sentence in known, f"{where}: refusals.ts does not know “{sentence}”"
    dictionary = (FRONTEND / "src/lib/french.ts").read_text(encoding="utf-8")
    for template in listed:
        assert f"{json.dumps(template, ensure_ascii=False)}:" in dictionary, (
            f"nothing translates “{template}” — add it to french.ts"
        )


@case
def the_console_says_a_ticket_changed_meanwhile_in_its_own_words() -> None:
    """The two refusals to overwrite are sentences `conflicts.ts` recognises.

    The runner's (`reports.py`) and the console's (`web/board.py`) reach the
    page in the English of the sync journal, and the page says them again in
    its language with the two statuses they name. One reworded in Python and
    not there would toast the journal's English again: each is written here
    with its values in, and must be matched by the page's pattern.
    """
    from ponos.web import board

    conflicts = (FRONTEND / "src/lib/conflicts.ts").read_text(encoding="utf-8")
    patterns = {
        name: re.compile(_searched(rf"^const {name} =\s*/(.*)/$", conflicts, re.MULTILINE).group(1))
        for name in ("RUNNER", "CONSOLE")
    }

    tree = ast.parse((ROOT / "src/ponos/reports.py").read_text(encoding="utf-8"))
    written = [
        node
        for node in ast.walk(tree)
        if isinstance(node, ast.JoinedStr)
        and any(
            isinstance(part, ast.Constant) and "the runner would have written" in str(part.value)
            for part in node.values
        )
    ]
    assert len(written) == 1, "reports.py no longer journals the runner's refusal"
    words = iter(("blocked", "cancelled", "progress"))
    sentence = "".join(
        str(part.value) if isinstance(part, ast.Constant) else next(words)
        for part in written[0].values
    )
    found = patterns["RUNNER"].match(sentence)
    assert found and found.groups() == ("blocked", "cancelled"), sentence

    sentence = str(board.Conflict("done"))
    found = patterns["CONSOLE"].match(sentence)
    assert found and found.groups() == ("done",), sentence


@case
def the_console_offers_the_two_languages_it_has() -> None:
    """The settings carry the switch, and the browser is asked before you are.

    It sat at the right edge of the bar, on every page, which is a lot of room
    for a thing somebody changes once. A language is a setting: it is drawn on
    the settings page, in the section that is about this console — even though
    it is the browser's own and never reaches `config.toml`.

    Read from the React source rather than from the bundle: the bundle is
    minified, and what is being checked here is a decision, not a symbol.
    """
    i18n = (FRONTEND / "src/lib/i18n.ts").read_text(encoding="utf-8")
    assert '"en"' in i18n and '"fr"' in i18n, "the console no longer offers both"
    assert "navigator.languages" in i18n, "the browser's own languages are not read"
    assert "resolvedOptions().timeZone" in i18n, "the time zone no longer answers for it"
    settings = (FRONTEND / "src/components/console/settings-page.tsx").read_text(encoding="utf-8")
    assert "LanguagePicker" in settings, "the settings have nowhere to change the language"


@case
def the_version_is_rewritten_where_the_product_reads_it() -> None:
    """`__version__` is what --version and the console header print.

    The rewrite is a regular expression over the real file, so this checks it
    against the real file's shape rather than against a fixture that agrees
    with it by construction.
    """
    with tempfile.TemporaryDirectory() as directory:
        init = Path(directory) / "__init__.py"
        init.write_text(release.INIT.read_text(encoding="utf-8"), encoding="utf-8")
        release.write_version("9.9.9", init)
        assert release.read_version(init) == "9.9.9"
        assert '__version__ = "9.9.9"' in init.read_text(encoding="utf-8")


@case
def the_project_file_says_the_version_the_product_says() -> None:
    """`pyproject.toml` must name a version, and it is a copy of `__version__`.

    `bump` writes both, against the real file's shape — the first `version =`
    of the file, never `requires-python` nor a dependency's — and the tree as
    committed agrees, or `check` would refuse the tag.
    """
    assert release.read_project_version() == release.read_version(), "pyproject.toml lags"
    with tempfile.TemporaryDirectory() as directory:
        pyproject = Path(directory) / "pyproject.toml"
        original = release.PYPROJECT.read_text(encoding="utf-8")
        pyproject.write_text(original, encoding="utf-8")
        release.write_project_version("9.9.9", pyproject)
        assert release.read_project_version(pyproject) == "9.9.9"
        rewritten = pyproject.read_text(encoding="utf-8")
        assert (
            rewritten.replace('version = "9.9.9"', f'version = "{release.read_version()}"', 1)
            == original
        )
