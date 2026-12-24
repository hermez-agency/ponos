"""`profiles.py`: the browser profiles, one user at a time each."""

from __future__ import annotations

import json
from pathlib import Path

from support import _config, _environment, case

from ponos import config as C
from ponos import db, leftovers, profiles, project_settings, prompt

PROFILES = """
[browsers.cardona]
folder = "/data/profiles/cardona"
identity = "Salvador — the projects, the Hermez LinkedIn page, X"

[browsers.Hermez]
identity = "Rémy Martinez on LinkedIn"
"""


@case
def the_profiles_are_read_from_the_file_with_a_folder_each(state_home: Path) -> None:
    config = _config(PROFILES)
    assert list(config.browsers.profiles) == ["cardona", "hermez"], "a name is lowercased"
    cardona, hermez = config.browsers.profiles.values()
    assert cardona.folder == Path("/data/profiles/cardona")
    assert hermez.folder == C.profiles_root() / "hermez", "no folder: the default one"
    assert hermez.identity == "Rémy Martinez on LinkedIn"
    assert _config("").browsers.profiles == {}, "none declared: the feature is off"
    try:
        _config('[browsers."../etc"]\nfolder = "/tmp"\n')
    except C.ConfigError as error:
        assert "no profile name" in str(error), error
    else:
        raise AssertionError("a name that is a path is refused")


@case
def a_ticket_names_its_profiles_in_a_line_of_its_body(state_home: Path) -> None:
    config = _config(PROFILES)
    assert profiles.named(config, "Publie le post.\n\nNavigateur : hermez\n") == ("hermez",)
    assert profiles.named(config, "- **Browsers:** Hermez, cardona") == ("cardona", "hermez")
    assert profiles.named(config, "Navigateur : chrome") == (), "browser.py's word, not a profile"
    assert profiles.named(config, "Le navigateur hermez, sans ligne à lui") == ()
    assert profiles.named(_config(""), "Navigateur : hermez") == (), "none declared"


@case
def a_profile_is_held_by_one_ticket_at_a_time_and_given_back(state_home: Path) -> None:
    try:
        assert profiles.take(("cardona",), "t1") == []
        assert profiles.take(("cardona",), "t1") == [], "its own still"
        assert profiles.take(("cardona", "hermez"), "t2") == ["cardona"]
        assert "hermez" not in profiles.holds(), "all or none: half of what it needs is not kept"
        assert profiles.held_by("t1") == ("cardona",)

        assert profiles.release("t1") == ["cardona"]
        assert profiles.take(("cardona", "hermez"), "t2") == []
        assert profiles.held_by("t2") == ("cardona", "hermez")

        assert profiles.take(("hermez",), who="salva") == ["hermez"], "a person waits too"
        profiles.release("t2")
        assert profiles.take(("hermez",), who="salva") == []
        hold = profiles.holds()["hermez"]
        assert hold.holder == profiles.PERSON and hold.who == "salva"
        assert profiles.take(("hermez",), "t3") == ["hermez"], "and is waited for"
        assert profiles.release(profile="hermez") == ["hermez"]
    finally:
        db.close()


@case
def the_holds_no_session_is_on_any_more_are_swept(state_home: Path) -> None:
    try:
        profiles.take(("cardona",), "dead")
        profiles.take(("hermez",), "alive")
        profiles.take(("other",), who="salva")
        assert profiles.sweep({"alive"}) == ["cardona"]
        assert sorted(profiles.holds()) == ["hermez", "other"], "a person's hold is not swept"
    finally:
        db.close()


@case
def each_profile_is_its_own_server_on_its_own_folder(state_home: Path) -> None:
    with _environment(
        PONOS_PLAYWRIGHT_MCP="playwright-mcp --config /app/docker/playwright-mcp.json"
    ):
        config = _config(PROFILES)
    target = profiles.mcp_config(state_home / "run.mcp.json", config, ("hermez", "nobody"))
    servers = json.loads(target.read_text())["mcpServers"]
    assert list(servers) == ["browser-hermez"], "an undeclared name is no server"
    server = servers["browser-hermez"]
    assert server["command"] == "playwright-mcp"
    assert server["args"][:2] == ["--config", "/app/docker/playwright-mcp.json"]
    folder = server["args"][server["args"].index("--user-data-dir") + 1]
    assert folder == str(C.profiles_root() / "hermez")
    output = server["args"][server["args"].index("--output-dir") + 1]
    assert output == str(profiles.output_dir("hermez"))
    profiles.short_tmp("hermez").rmdir()  # held by nobody here: given back by nobody


@case
def a_session_is_told_who_each_of_its_profiles_is_and_how_to_stop_on_a_page(
    state_home: Path,
) -> None:
    config = _config(PROFILES)
    given = profiles.described(config, ("hermez",))
    others = profiles.described(config, ("cardona",))
    told = prompt.held_profiles(given, others)
    assert "`browser-hermez` — the `hermez` profile: Rémy Martinez on LinkedIn" in told
    assert "browser-cardona" not in told and "(`cardona`) are not given" in told
    assert "deviceId" not in told and "CATEGORY: browser" in told
    assert "PROFILE: <" in told and "URL: <" in told


ONE = "[browsers.cardona]\n"


@case
def a_container_declares_the_profiles_its_image_made_and_leaves_the_files_alone(
    state_home: Path,
) -> None:
    with _environment(
        PONOS_CONTAINER="1",
        PONOS_BROWSER_PROFILES="default Hermez cardona ../etc",
        PONOS_PROFILES="/data/profiles",
    ):
        declared = _config(PROFILES.replace("/data/profiles/cardona", "/elsewhere")).browsers
        fresh = _config("").browsers.profiles
    assert list(declared.profiles) == ["cardona", "hermez", "default"], "the file's come first"
    assert declared.profiles["cardona"].folder == Path("/elsewhere"), "the file's is untouched"
    assert declared.profiles["hermez"].identity == "Rémy Martinez on LinkedIn"
    assert declared.profiles["default"].folder == Path("/data/profiles/default")
    assert list(fresh) == ["default", "hermez", "cardona"], "a name that is a path is skipped"
    assert fresh["hermez"].folder == Path("/data/profiles/Hermez"), "the folder the image made"

    with _environment(PONOS_CONTAINER="1", PONOS_BROWSER_PROFILES=""):
        assert _config("").browsers.profiles == {}
    with _environment(PONOS_CONTAINER="", PONOS_BROWSER_PROFILES="default"):
        assert _config("").browsers.profiles == {}, "a machine declares its own"


@case
def the_only_profile_goes_to_a_ticket_that_acts_and_names_none(state_home: Path) -> None:
    none, one, two = _config(""), _config(ONE), _config(PROFILES)
    try:
        assert profiles.needed(none, "Va sur le site.", acting=True) == ()
        assert profiles.needed(one, "Va sur le site.", acting=True) == ("cardona",)
        assert profiles.needed(two, "Va sur le site.", acting=True) == (), "two: never guessed"
        assert profiles.needed(two, "Navigateur : hermez", acting=True) == ("hermez",)

        assert profiles.needed(one, "Va sur le site.", acting=False) == (), "a text, some code"
        assert profiles.needed(one, "Navigateur : cardona", acting=False) == ("cardona",)
        assert profiles.needed(one, "Navigateur : hermez", acting=True) == (), (
            "another one was asked for: nobody else acts in its place"
        )

        # On a machine, the browser somebody chose is kept; a container has no other.
        project_settings.set_browser("p1", "Brevo", "chrome")
        for body, project in (("Navigateur : chrome", ""), ("Va sur le site.", "p1")):
            assert profiles.needed(one, body, acting=True, project=project) == ()
            with _environment(PONOS_CONTAINER="1"):
                given = profiles.needed(one, body, acting=True, project=project)
            assert given == ("cardona",), body
    finally:
        db.close()


@case
def a_profiles_server_has_a_short_private_temporary_folder_until_it_is_given_back(
    state_home: Path,
) -> None:
    long = "a" * 80
    config = _config(f"{PROFILES}\n[browsers.{long}]\n")
    servers = profiles.servers(config, ("cardona", "hermez", long))
    folders = {name: Path(server["env"]["TMPDIR"]) for name, server in servers.items()}
    assert len(set(folders.values())) == 3, "one each"
    for name, server in servers.items():
        assert server["env"]["PWTEST_SOCKETS_DIR"] == server["env"]["TMPDIR"]
        # Chromium's socket, the longest: 107 characters at most.
        socket = folders[name] / "org.chromium.Chromium.XXXXXX" / "SingletonSocket"
        assert len(str(socket)) <= 107, socket
    session = leftovers.tmp_root() / "e367a923-3d0b-40fe-83ed-5429d4b6f53d"
    assert not any(folder.is_relative_to(session.parent) for folder in folders.values())

    folder = folders["browser-hermez"]
    try:
        assert profiles.take(("hermez",), "t1") == []
        profiles.mcp_config(state_home / "run.mcp.json", config, ("hermez",))
        assert folder.stat().st_mode & 0o777 == 0o700
        (folder / "browser").mkdir()
        assert profiles.release("t1") == ["hermez"]
        assert not folder.exists(), "gone with the profile"
    finally:
        db.close()


@case
def a_temporary_folder_that_is_not_ours_is_refused(state_home: Path) -> None:
    folder = profiles.short_tmp("hermez")
    elsewhere = state_home / "elsewhere"
    elsewhere.mkdir(parents=True)
    try:
        folder.symlink_to(elsewhere)
        try:
            profiles.make_short_tmp("hermez")
        except OSError as error:
            assert str(folder) in str(error)
        else:
            raise AssertionError("a link somebody left there is not followed")
    finally:
        folder.unlink()


@case
def a_ticket_left_without_a_profile_says_which_exist_and_the_line_to_write(
    state_home: Path,
) -> None:
    listed = list(_config(PROFILES).browsers.profiles.values())
    told = prompt.unheld_profiles(listed, container=True)
    assert "`cardona`" in told and "`hermez`: Rémy Martinez on LinkedIn" in told
    assert "`Navigateur : <profile>`" in told and "RESULT: blocked" in told
    assert "Claude in Chrome does not exist here" in told
    assert "does not exist here" not in prompt.unheld_profiles(listed, container=False)
