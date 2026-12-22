---
name: MCP server
title: The Ponos MCP server — drive your Claude Code tickets from Claude, Claude Code or any MCP client
description: Ponos is an MCP connector: from claude.ai, Claude Desktop or Claude Code, see what is running, create a ticket in the right project, answer a blocked one, and launch what you said yes to.
order: 14
group: connect
card: Drive your tickets from Claude.
logo: modelcontextprotocol
---
Ponos is an [MCP](https://modelcontextprotocol.io) connector, and its address is all there is to it: your console followed by `/mcp`. From a conversation in claude.ai — on the web or the phone —, Claude Desktop or Claude Code, you can ask what is waiting for you, open a task, create one in the right project, or answer the question a blocked ticket asks.

## Connecting a client

1. In claude.ai or Claude Desktop, *Settings → Connectors → Add custom connector*, with `https://<your console>/mcp`.
2. Click **Connect**: a Ponos window opens. Sign in if it asks, then **Allow**. No token to copy.
3. Ask *who am I on Ponos?* — the `whoami` tool answers — then *what is waiting for me?*

In **Claude Code**, on the machine Ponos runs on, one line, then `/mcp` and *Authenticate*:

```sh
claude mcp add --transport http ponos http://127.0.0.1:8787/mcp
```

claude.ai reaches the console from the Internet, so it has to be served over HTTPS: behind Traefik on Dokploy, a reverse proxy, or `ponos tailscale`, which publishes `/mcp` alone through Funnel while the console stays private.

{{shot product/settings-mcp | Settings › MCP in the Ponos console: the MCP server, how to connect a client, and its keys. | *Settings › MCP* gives the command or JSON for each client, and a connection test.}}

That tab explains what an MCP is, gives the command or the JSON block for Claude Code, Claude Desktop or another client with your console's address already in it, and has a *Test the connection* button that says what is wrong when a client could not connect.

## What a client can do

The tools hand back tasks, projects, ideas and amounts — never raw pages. Reading tools list projects, tasks, goals, ideas, schedules, memories and skills, read one task in full (mission, result, last turns of its discussion, pull request, cost), and report the runner's state and spending. Writing tools create and update tasks, projects, goals and schedules, comment, answer a blocked task, apply one of the choices the console offers, and pause or resume Ponos.

{{shot product/new-ticket | The New ticket dialog filled in: "Add a dark mode to the pricing page", its brief, project Acme Website, type, priority, Scheduled for, Plan first, model; Save as draft or Launch the ticket. | `create_task` writes through the same *New ticket*, so the same rules apply — and always as a draft.}}

## What it will not do

A task a client creates is always a **draft**: a ready one runs a session with every right on the machine, and is paid for. `launch_task` works in two calls — a preview with the estimated cost, then `confirm: true` only after your explicit yes — and can be turned off with *The assistant may launch tickets*. A schedule a client writes is born off. No tool runs a command or changes the settings, and no tool deletes a project.

{{shot product/board | The Board page: Ready, In progress and Blocked, cards with Run now and a card in progress, "Ponos is working… Editing src/…". | What a client creates lands on this board, as a draft.}}

## Two scopes, and a record

`read` is every reading tool; `write` adds the others, unticked on the consent page unless you tick it. The console's own token is **not** a key to `/mcp`: a connector is given less. Every write asked for, refused ones included, is recorded with the tool, the time and the client.

{{film terminal-cli | A terminal: ponos status, ponos list, ponos show, ponos schedules, ponos on, and finally ponos mcp list. | `ponos mcp list` closes the reel: the clients and their last writes.}}

`ponos mcp list` shows them, `ponos mcp revoke <client>` takes back all of one client's keys, and `ponos mcp token` draws a token for a client that cannot sign in itself.

Inside the console, you need no connector at all: its own conversations talk to Ponos directly, and show the card of each ticket they create.

{{shot product/conversations | The Conversations page: a new conversation with its suggestions, and one where a dark-mode ticket was asked for and its card created. | Not MCP: the console's own conversation, which creates tickets the same way.}}

Every tool is listed in [What Claude can do with it](https://the-ponos.app/docs/console/#what-claude-can-do-with-it); the console's conversation is on [the Conversations page](/product/conversations/).
