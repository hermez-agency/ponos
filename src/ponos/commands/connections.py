"""What the machine is connected to: extras, links, MCP, vault, Tailscale and the rest."""

from __future__ import annotations

import argparse
import getpass
import shutil
import sqlite3
import subprocess
import sys

from .. import config as config_module
from .. import db, environment, guards, session, vault, vault_store
from .. import update as update_module
from .terminal import DIM, GREEN, RED, RESET, YELLOW, bad, load_config, ok, title, warn


def command_extras(args: argparse.Namespace) -> int:
    """`ponos extras list|add|remove`: the optional extras of the environment in use.

    Declared in `[install] extras`, so that the next update builds its environment
    with them: installed by hand, they would be gone with the version.
    """
    if config_module.in_container():
        bad(update_module.CONTAINER)
        return 1
    version = update_module.installed_version()
    if version is None:
        bad(f"{update_module.app_dir()} was not installed by install.sh: it has no environment")
        return 1
    offered = environment.available(version)
    declared = environment.declared() or []
    if args.action == "list":
        lost = environment.failures(version)
        there = set(environment.present(version, [version]))
        for extra in offered:
            line = f"{extra}: {'installed' if extra in there else 'not installed'}"
            line += ", declared" if extra in declared else ", not declared"
            (bad if extra in lost else ok)(f"{line}{' — ' + lost[extra] if extra in lost else ''}")
        return 0
    if not args.extra:
        bad(f"which extra? ({', '.join(offered)})")
        return 1
    if args.action == "add":
        problem = environment.add(version, args.extra)
        if problem:
            bad(problem)
            return 1
        ok(f"the `{args.extra}` extra is installed, and every update will keep it")
        return 0
    problem = environment.remove(version, args.extra)
    if problem:
        bad(problem)
        return 1
    ok(f"the `{args.extra}` extra is removed")
    return 0


def command_open(args: argparse.Namespace) -> int:
    """Handle a ponos:// link. The desktop calls this on a click."""
    try:
        return session.open_link(args.uri)
    except (ValueError, FileNotFoundError) as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        return 1


def command_mcp(args: argparse.Namespace) -> int:
    """The MCP server's keys: draw one for Claude Code, list them, take one back.

    Here and not in the console: a key is a way in, and the command bar of the
    console is a way in already — drawing a second from it would be a door
    opening another.
    """
    from ..web import mcp, oauth

    # The address to paste, on this machine: the console's port, wherever it was moved.
    try:
        web_settings = config_module.load().web
        port, public = web_settings.port, web_settings.url
    except config_module.ConfigError:
        port, public = 8787, ""
    address = f"http://127.0.0.1:{port}/mcp"
    try:
        if args.action == "token":
            identifier, token = oauth.local(args.name or "Claude Code", write=not args.read_only)
            scope = oauth.READ if args.read_only else f"{oauth.READ} {oauth.WRITE}"
            ok(f"token for {args.name or 'Claude Code'} ({scope}) — client {identifier}")
            print(f"\n  {token}\n")
            print(
                "Shown once, and kept only as a digest — for a client that cannot sign in itself:"
            )
            print(
                f'  claude mcp add --transport http ponos {address} --header "Authorization: Bearer {token}"'
            )
            print(
                f"{DIM}Claude Code needs none: claude mcp add --transport http ponos {address}{RESET}"
            )
            print(f"{DIM}Take it back with: ponos mcp revoke {identifier}{RESET}")
            return 0
        if args.action == "revoke":
            taken = oauth.revoke(args.client)
            ok(f"{args.client}: {taken} key(s) taken back")
            return 0
        clients = oauth.clients()
        title("Connect")
        if public:
            print(
                f"  {public}/mcp  {DIM}— claude.ai, Claude Desktop: paste it as a custom connector{RESET}"
            )
        print(f"  {address}")
        print(
            f"  {DIM}claude mcp add --transport http ponos {address}  — then /mcp, Authenticate{RESET}"
        )
        title("Clients")
        if not clients:
            print("  none yet — connect claude.ai, or: ponos mcp token")
        for client in clients:
            scope = client["scope"] or f"{DIM}no live key{RESET}"
            print(
                f"  {client['id']:<26} {client['name']:<24} {scope}  {DIM}{client['created_at']}{RESET}"
            )
        title("Last writes")
        calls = mcp.calls(args.number)
        if not calls:
            print("  none yet")
        for call in calls:
            colour = GREEN if call["outcome"] == "ok" else YELLOW
            print(
                f"  {call['at']}  {call['tool']:<16} {colour}{call['outcome']}{RESET}  {DIM}{call['name']} ({call['client']}){RESET}"
            )
            print(f"      {DIM}{call['arguments']}{RESET}")
    except LookupError as error:
        bad(str(error))
        return 1
    except db.ERRORS as error:
        bad(f"the local database: {error}")
        return 1
    return 0


def _vault_value(kind: str) -> dict[str, str]:
    """What an entry is written with, read from stdin or asked without echo — never an argument.

    An argument is in `ps` for every user of the machine, and in the shell's
    history after. On stdin: the value; for a login, its user on the first
    line and its password on the second.
    """
    if not sys.stdin.isatty():
        given = sys.stdin.read()
        if kind == vault_store.LOGIN:
            user, _, password = given.partition("\n")
            return {"user": user.strip(), "password": password.strip()}
        return {"value": given}
    if kind == vault_store.LOGIN:
        return {"user": input("user: ").strip(), "password": getpass.getpass("password: ")}
    if kind == vault_store.NOTE:
        print("the note, then Ctrl-D:", file=sys.stderr)
        return {"value": sys.stdin.read()}
    return {"value": getpass.getpass("value (not shown): ")}


def command_hook(args: argparse.Namespace) -> int:
    """The hook Claude Code runs before each tool — see guards.py."""
    return guards.main(["--rules", args.rules])


def _vault_projects(projects: list[str]) -> str:
    """The projects an entry is granted to, as `ponos vault` says them."""
    return "every project" if vault_store.EVERY in projects else ", ".join(projects)


def command_computer(args: argparse.Namespace) -> int:
    """Computer use: write the user unit of `cua-driver serve`, and start it — see computer.py."""
    from .. import computer

    if args.action == "orca":
        return _command_orca(args.setting)
    config = load_config()
    if args.action == "status":
        print(f"cua-driver: {computer.active()}")
        return 0
    failed = computer.install(config)
    if failed:
        bad(failed)
        return 1
    ok(f"{computer.SERVICE} enabled and started")
    return 0


def _command_orca(setting: str) -> int:
    """`ponos computer orca on|off|status`: the screen reader, as it really is — see orca.py."""
    from .. import orca

    if setting in ("on", "off"):
        if failed := orca.choose(setting == "on"):
            bad(failed)
            return 1
    found = orca.details()
    if found["state"] == orca.UNAVAILABLE:
        print("orca: unavailable (needs GNOME, gsettings and orca)")
        return 0 if setting == "status" else 1
    print(
        f"orca: {found['state']} (service {found['service']}, start-up {found['startup']})"
        + (" — a session is driving the desktop" if orca.leased() else "")
    )
    return 0


def command_machine(args: argparse.Namespace) -> int:
    """The Machine page's second factor: a TOTP secret drawn, kept in the vault, shown once.

    Kept as PONOS_MACHINE_TOTP, one of Ponos's own secrets, which the console
    reads again as soon as the vault changes. Shown once, here, for an
    authenticator app: the page never shows it, and `--off` is how a lost
    phone is undone.
    """
    from .. import machine

    name = config_module.SECRETS[("machine", "second_factor")]
    try:
        if getattr(args, "off", False):
            config_module.keep_secrets({name: None})
            print("  the Machine page opens without a second factor now")
            return 0
        secret = machine.new_secret()
        config_module.keep_secrets({name: secret})
    except (vault.VaultError, sqlite3.Error, OSError) as error:
        print(f"{RED}the vault cannot be written: {error}{RESET}", file=sys.stderr)
        return 1
    title("Second factor of the Machine page")
    print(f"  secret: {secret}")
    print(f"  {machine.uri(secret, args.label or getpass.getuser())}")
    print(
        f"  {DIM}add it to an authenticator app (the secret, or a QR code of the line above);"
        f" kept in the vault as {name}, it is shown only now{RESET}"
    )
    return 0


def command_vault(args: argparse.Namespace) -> int:
    """Ponos's own vault, from a terminal: list, set, remove, rotate — see vault_store.py.

    Never a value on the command line, and never one printed: `list` says what
    the page says, a name, its projects and the end of the value at most.
    """
    action = getattr(args, "action", None) or "list"
    who = f"cli:{getpass.getuser()}"
    try:
        if action == "list":
            entries = vault_store.listing()
            where = vault_store.whereabouts()
            title("Vault")
            print(f"  key: {where['where'] or 'none yet — drawn with the first entry'}")
            if not entries:
                print("  no entry yet — ponos vault set NAME --project PROJECT")
            for entry in entries:
                projects = _vault_projects(entry["projects"]) or f"{YELLOW}no project{RESET}"
                printed = f" {DIM}{entry['print']}{RESET}" if entry["print"] else ""
                used = entry["last_used"] or "never"
                print(
                    f"  {entry['name']:<24} {entry['kind']:<6} {projects}{printed}"
                    f"  {DIM}used: {used}{RESET}"
                )
                if entry["url"]:
                    print(f"  {'':<24} {DIM}{entry['url_variable']}: {entry['url']}{RESET}")
            return 0
        if action == "set":
            known = {entry["name"]: entry for entry in vault_store.listing()}
            # `umami login` is UMAMI_LOGIN, as the entry is written.
            args.name = vault_store.normalized(args.name) or args.name
            # `--all-projects` is `*`, as the vault keeps it: see vault_store.EVERY.
            if getattr(args, "all_projects", False):
                args.project = [vault_store.EVERY]
            if args.name in known:
                values = _vault_value(known[args.name]["kind"])
                vault_store.change(
                    args.name,
                    values=values,
                    projects=args.project or None,
                    description=args.description,
                    expires=args.expires,
                    by=who,
                    url=args.url,
                )
                ok(f"{args.name}: value replaced")
                return 0
            values = _vault_value(args.kind)
            made = vault_store.create(
                args.name,
                args.kind,
                values,
                args.project or [],
                description=args.description or "",
                expires=args.expires or "",
                by=who,
                url=args.url or "",
            )
            ok(f"{made['name']}: kept, for {_vault_projects(made['projects']) or 'no project yet'}")
            print(f"{DIM}  a session sees {', '.join(made['variables'])}{RESET}")
            return 0
        if action == "rm":
            if not args.yes:
                if not sys.stdin.isatty():
                    bad("removing an entry is for good: --yes to say so without a terminal")
                    return 1
                if input(f"remove {args.name} for good? [y/N] ").strip().lower() not in (
                    "y",
                    "yes",
                ):
                    return 1
            vault_store.revoke(args.name, by=who)
            ok(f"{args.name}: removed")
            return 0
        count, key = vault_store.rotate()
        ok(
            f"{count} entr{'y' if count == 1 else 'ies'} sealed again under a new key — the old one opens nothing"
        )
        if key.source == "env":
            warn(
                f"{vault_store.VAULT_KEY_ENV} gave the old key: set it to this one before Ponos starts again"
            )
            print(f"\n  {vault_store.encoded(key)}\n")
        else:
            print(f"{DIM}  kept in {key.where}{RESET}")
        return 0
    except vault_store.Refused as error:
        bad(f"{error.field}: {error}")
        return 1
    except LookupError as error:
        bad(str(error))
        return 1
    except (vault.VaultError, sqlite3.Error, OSError) as error:
        bad(f"the vault: {error}")
        return 1


def command_tailscale(args: argparse.Namespace) -> int:
    """The console inside the tailnet, the MCP endpoint through Funnel — see `tailscale.py`.

    `enable` is the decision to publish `/mcp`, which is why nothing else turns
    it on: not the installer, not an update, not `ponos service on`.
    """
    from .. import tailscale

    try:
        port = config_module.load().web.port
    except config_module.ConfigError as error:
        print(f"{RED}error:{RESET} {error}", file=sys.stderr)
        return 2
    try:
        if args.action == "watch":
            tailscale.watch(port, args.interval)
            return 0
        if args.action == "enable":
            if not shutil.which("systemctl"):
                print(
                    "systemd not available — `ponos tailscale watch` does the same in the foreground",
                    file=sys.stderr,
                )
                return 1
            if not update_module.write_units(config_module.load().runner.interval_seconds):
                for line in update_module.left_alone():
                    bad(line)
                return 1
            subprocess.call(["systemctl", "--user", "daemon-reload"])
            code = subprocess.call(
                ["systemctl", "--user", "enable", "--now", "ponos-tailscale.service"]
            )
            if code == 0:
                ok("ponos-tailscale.service enabled — it waits for the tailnet, then publishes")
                print(f"{DIM}  journalctl --user -u ponos-tailscale -f{RESET}")
            return code
        if args.action == "disable":
            if shutil.which("systemctl"):
                subprocess.call(
                    ["systemctl", "--user", "disable", "--now", "ponos-tailscale.service"]
                )
            tailscale.withdraw()
            ok("both doors taken down")
            return 0
        if args.action == "apply":
            tailscale.apply(port)
        current = tailscale.node()
        title("Tailnet")
        if not current.connected:
            warn(f"tailscale is {current.state} — `tailscale up`, then again")
            return 1
        up = tailscale.in_place(port, current.name)
        (ok if up else warn)(
            f"{current.name}: "
            + ("both doors are up" if up else "not published — `ponos tailscale apply`")
        )
        print(
            f"  console   https://{current.name}:{tailscale.PRIVATE_PORT}  {DIM}— tailnet only{RESET}"
        )
        print(
            f'  connector https://{current.name}/mcp  {DIM}— public, behind the keys; set web.url = "https://{current.name}"{RESET}'
        )
    except tailscale.TailscaleError as error:
        bad(str(error))
        return 1
    return 0
