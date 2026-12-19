---
name: Where your data is
title: Where are my Ponos data kept?
description: On your machine: the tickets and the board in ponos.db, the settings in config.toml, the keys encrypted in vault.db. No Ponos account, no Ponos server.
order: 10
---
On your machine. There is no Ponos account and no Ponos server: the board is a SQLite file, `ponos.db`.

- **The tickets and the board** — projects, recurrences, context, memories, history — in `~/.local/state/ponos/ponos.db`;
- **the settings** in `~/.config/ponos/config.toml`;
- **the keys** the sessions are given in Ponos's vault, `vault.db`, encrypted entry by entry under a key kept apart from the data — never in `config.toml`;
- **the work** of each ticket in a disposable `git worktree` under that same state directory — never in your own working copy.

What leaves the machine is what a session needs: the conversation with the provider that answers it (Claude, or OpenRouter if you chose it), the branches and pull requests pushed to GitHub, and the messages sent to Telegram or Slack if you connected them.

In a container, the same files live on the `ponos-data` volume. To take everything elsewhere, `ponos export` writes an archive without any secret, and `ponos migrate` moves the whole installation, vault included. `TR_PURGE=1` at uninstall removes the history.

More in [Where the tickets live](https://the-ponos.app/docs/board/#where-the-tickets-live) and [Export and import](https://the-ponos.app/docs/installation/#export-and-import).
