# Moving from Python to Node

[The guide](README.md) · [Ponos](../README.md)

Ponos was written in Python up to its last `v1` release, and in TypeScript, on Node, since
2.0.0. It is the same product: the same board, the same `config.toml`, the same vault, the same
`ponos` commands and the same addresses in the console. This page moves an installation from one
to the other, and back.

**Nothing moves by itself.** The Python version says once that a version on Node is out, and
goes on working. You choose the moment.

| Your installation | Move | Go back |
| --- | --- | --- |
| made by `install.sh`: Linux, a Mac, WSL | `ponos update --node` | `ponos update --back` |
| Docker or Dokploy | `1.1.0`, then `2.0.0`: two redeploys | `1.1.0`, then a redeploy |

A new installation has nothing to do here: [the install line](../README.md#install-it) installs
the version on Node.

## Before

- **Go through 1.1.0, the last Python version.** It is the one that knows the way, and that brings
  the board up to date: the version on Node refuses a board that 1.0.1 or an earlier version left.
  `ponos update` takes it — `ponos update --help` then lists `--node`. Just after an installation,
  an update may answer « Another git process seems to be running »: try again a minute later.
- **Let the tickets in progress finish**, or save them with `ponos pause --now`: the move refuses
  to start while one is running. If you paused, type `ponos resume` once it is done.
- **Open a terminal on the machine itself.** The console's own terminal and command bar stop with
  the console, and the command refuses to run there.
- **About 500 MB free**, `curl`, and on Linux nothing else: the version brings its own Node, and
  the machine needs neither Node nor npm.

## With install.sh

```sh
ponos update          # the last Python version; it says that Ponos on Node is out
ponos update --node   # the move, a minute or two
ponos doctor          # everything in place?
```

What `--node` does, in this order:

1. It downloads the version, checks its SHA-256, and puts it beside the one in use.
2. **It tries it on a copy** of your board, your vault and your configuration: the board is read,
   the vault opened, the console served and asked for a page, the tickets counted. No ticket is
   started. A version that fails there is deleted, and nothing has changed.
3. It stops the console and the daemon, and copies the databases and the configuration into
   `~/.local/state/ponos/backups/before-node-<date>/`.
4. It puts the version in use, writes the launcher and the services again, and starts them.
5. It checks that the daemon stays up and that the console answers. **If not, it undoes
   everything** and starts the Python version again.

The Python version stays on the disk, and no update deletes it.

`ponos update --node <archive>` takes an archive you downloaded yourself,
`ponos-<version>.tar.gz` from the [releases](https://github.com/hermez-agency/ponos/releases);
keep its `.sha256` beside it and the sum is checked too. An installation that follows `main`
(`runner.update_channel = "main"`) builds the newest commit instead, which takes a few minutes.

## With Docker or Dokploy

The volumes, the variables and the port stay the same. Only the number of the image changes, twice:
**first `1.1.0`**, the last Python image, started once and seen to work, **then `2.0.0`**. An image
on Node given the volumes of 1.0.1 or earlier stops at its trial, with the volumes as they were.
A compose file that follows `latest` has had 1.1.0 once it has been pulled since its release:
check with `docker compose exec ponos ponos --version`.

- **Docker**: in `compose.yaml`, `image: ghcr.io/hermez-agency/ponos:<version>`, then
  `docker compose pull && docker compose up -d`.
- **Dokploy**: in the service's *General* tab, the same number in the compose file, then
  **Deploy**.

The first start tries the image on a copy of the board, and `docker compose logs ponos` (Dokploy's
*Logs*) says so. If the trial fails, the container stops there: the volumes are as they were, and
the log tells you to put the old number back. If it succeeds, a copy of what Python left is kept in
`/data/state/ponos/backups/before-node/`.

The image no longer has `pip` nor Python 3.13. A project whose tests need them installs them
itself, in its [worktree setup](configuration.md#configuration) or its own Docker stack.

## What changes

- **No Python on the machine.** Ponos no longer uses `python3`, `uv` or a `.venv`. Your projects
  may still need them: nothing is uninstalled.
- **Release numbers lose their `v`**: `2.0.0`, not `v2.0.0`. `TR_REF=2.0.0` pins that one.
- **An update is an archive**, checked, then tried on a copy of your board before it is used.
- **The console asks the daemon** for what takes a session, git or a GitHub account: a message in a
  conversation, « Run now », finding ideas, the health checks. With the daemon stopped, the pages
  still open and those requests say that it is missing. `ponos service on` starts both.
- **Ideas on a schedule are found by the daemon**, not by the console: their cost counts in the
  day's spending, and one due while Ponos is paused is skipped.
- **`ponos extras` only handles the browser's Chromium.** Playwright comes with Ponos. If you had
  declared the `browser` extra, the move downloads its Chromium; otherwise `ponos extras add
  browser` does.
- **`ponos doctor` looks further into each project**: its folder, its remote, its branch and your
  rights on GitHub. A line that was not there before is not a new fault.

Scripts that call `ponos` keep working: the options and the exit codes are the same.

## Going back

```sh
ponos update --back
```

It stops the version on Node, puts the last Python version back in use and starts it, under the
same conditions as the move. **What you did since is kept**: tickets, comments, settings and vault
entries, since both versions read the same files. The copy of `before-node-<date>/` is only used if
the Python version can no longer read the board; the command says what it puts back, and sets the
newer file aside in that same folder without deleting it.

With Docker or Dokploy, put `1.1.0` and redeploy. Not an earlier number: 1.0.1 does not read a board
that 1.1.0 or a version on Node has been through. It starts, then refuses every request, and leaves
the board as it is — put `1.1.0` and it works again.

You can cross again later with `ponos update --node`.

## If it refuses

| What it says | What to do |
| --- | --- |
| `no version of Ponos on Node is released yet` | wait for the release, or give an archive |
| `… ticket(s) in progress` | let them finish, or `ponos pause --now`, then try again |
| `this stops the console and the daemon, and this command would go with them` | type it in a terminal of the machine, not in the console nor in a session |
| `a daemon started by hand still runs` | stop that `ponos daemon`, then try again; the same for a console |
| `the SHA-256 is not the one published with it` | the download is damaged: try again |
| `Ponos … does not work here: …` | the trial failed and nothing changed. Open an [issue](https://github.com/hermez-agency/ponos/issues) with that line |
| `… is not an installation`, `… was not installed by install.sh` | run the installer of the Python version again, then the move: `curl -LsSf https://raw.githubusercontent.com/hermez-agency/ponos/v1.1.0/install.sh \| sh` |
| `update failed: …`, on an installation that follows `main` and is older than 1.1.0 | `main` holds no Python any more. Set `runner.update_channel = "release"`, type `ponos update` for 1.1.0, then the move |
| `there is no Python version to go back to on this machine` | this installation was made on Node from the start: there is nothing to go back to |
| the new `install.sh`: `the Ponos installed here runs on Python` | use `ponos update --node`, which keeps the way back |
| `… is at schema version …: open it once with the last Python version of Ponos` | the board is older than the last Python version: `ponos update` there first, then the move |
