"""`profiles.py`: the browser profiles, one user at a time each."""

from __future__ import annotations

import json
from pathlib import Path

from support import _config, _environment, case

from ponos import config as C
from ponos import db, profiles, prompt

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
