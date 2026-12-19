---
name: Without GitHub
title: Does Ponos work without GitHub?
description: Yes: GitHub is only needed for pull requests. Writing, external actions, publications and diagnostics run without it; code tickets need it to open their pull requests.
order: 6
---
Yes: GitHub is only what code tickets need to open their pull requests, and it is optional.

Without it — no GitHub App connected, no `gh` signed in — Ponos runs everything that changes no repository: *Writing* tickets (a text written into the ticket), *External action* tickets, *Publication* tickets and *Diagnostic* tickets. A project with no repository is document work, and needs nothing from GitHub at all. As long as no project of the board has a repository, `ponos doctor` only says, as information, that no pull request can open until GitHub is connected.

For code tickets, connect it once, whichever suits you:

- **the GitHub App**, created from the console in one click — *Settings › GitHub › Connect GitHub*, or the first connection's GitHub step;
- **a fine-grained access token**, with Contents and Pull requests on read and write;
- **`gh`**, already signed in on the machine.

Then a code ticket comes back as a pull request on its own branch, merged when you validate it.

{{shot product/settings-github | Settings, GitHub: Connect GitHub, which creates a GitHub App in one click, or a fine-grained token instead. | *Settings › GitHub*: an App in one click, or a token.}}

The details: [Connect GitHub in one click](https://the-ponos.app/docs/configuration/#connect-github-in-one-click).
