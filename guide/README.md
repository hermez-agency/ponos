# The Ponos guide

[Ponos](../README.md) · [Contributing](../CONTRIBUTING.md)

How to install Ponos, configure it and use it, one page per subject. Working on Ponos itself
— the architecture, the console's code, the tests, the mascot, releases — is in
[CONTRIBUTING.md](../CONTRIBUTING.md).

## [Installing Ponos](installation.md)

- [Installation](installation.md#installation)
- [Uninstall](installation.md#uninstall)
- [Export and import](installation.md#export-and-import)

## [Configuring Ponos](configuration.md)

- [Configuration](configuration.md#configuration)
  - [Checking it: `ponos doctor`](configuration.md#checking-it-ponos-doctor)
  - [The rest of the file](configuration.md#the-rest-of-the-file)
  - [Who answers the sessions](configuration.md#who-answers-the-sessions)
  - [Every other model](configuration.md#every-other-model)
  - [Connect GitHub in one click](configuration.md#connect-github-in-one-click)
  - [Or an access token](configuration.md#or-an-access-token)
  - [Several GitHub accounts](configuration.md#several-github-accounts)
  - [Keys a ticket may use: the vault](configuration.md#keys-a-ticket-may-use-the-vault)
  - [Ponos's own vault: Context → Vault](configuration.md#ponoss-own-vault-context--vault)

## [The board](board.md)

- [Where the tickets live](board.md#where-the-tickets-live)
- [Coming from Notion](board.md#coming-from-notion)
- [What a ticket carries](board.md#what-a-ticket-carries)
  - [The tickets database](board.md#the-tickets-database)
  - [The type of a ticket](board.md#the-type-of-a-ticket)
  - [The sub-type of a code ticket](board.md#the-sub-type-of-a-code-ticket)
  - [The model of a ticket](board.md#the-model-of-a-ticket)
  - [Following the work](board.md#following-the-work)
  - [The projects database](board.md#the-projects-database)
  - [The context page — who the work is for](board.md#the-context-page--who-the-work-is-for)
  - [The agents database — who handles the ticket](board.md#the-agents-database--who-handles-the-ticket)
  - [The goals database — what the ticket is for](board.md#the-goals-database--what-the-ticket-is-for)

## [A ticket's life](tickets.md)

- [A ticket's page: the mission, the result, and the journal](tickets.md#a-tickets-page-the-mission-the-result-and-the-journal)
- [The discussion on a ticket](tickets.md#the-discussion-on-a-ticket)
- [Talking to it in the comments](tickets.md#talking-to-it-in-the-comments)
- [Looking again at what is blocked](tickets.md#looking-again-at-what-is-blocked)
- [A prompt on every change of status](tickets.md#a-prompt-on-every-change-of-status)
- [The statuses](tickets.md#the-statuses)
- [Merging is the only gesture](tickets.md#merging-is-the-only-gesture)
- [Ten tickets on one repository](tickets.md#ten-tickets-on-one-repository)
- [Validated, and what it sets off](tickets.md#validated-and-what-it-sets-off)
- [Review: validated without waiting for you](tickets.md#review-validated-without-waiting-for-you)
- [Workflows: prompts chained into tickets](tickets.md#workflows-prompts-chained-into-tickets)
- [What comes back on its own](tickets.md#what-comes-back-on-its-own)

## [Telegram and Slack](channels.md)

- [Being told, and answering with one word](channels.md#being-told-and-answering-with-one-word)
  - [Telegram — the two-minute channel](channels.md#telegram--the-two-minute-channel)
  - [Slack — where the team already is](channels.md#slack--where-the-team-already-is)
  - [Telegram or Slack](channels.md#telegram-or-slack)
  - [What gets sent, and what does not](channels.md#what-gets-sent-and-what-does-not)

## [The console](console.md)

- [The web console](console.md#the-web-console)
  - [Goals](console.md#goals)
  - [Ideas](console.md#ideas)
  - [Pausing Ponos](console.md#pausing-ponos)
  - [Keeping it running](console.md#keeping-it-running)
  - [The desktop app: a window, and an icon by the clock](console.md#the-desktop-app-a-window-and-an-icon-by-the-clock)
  - [What is behind that port](console.md#what-is-behind-that-port)
  - [The first connection](console.md#the-first-connection)
  - [Signing in instead of pasting a token](console.md#signing-in-instead-of-pasting-a-token)
  - [The Machine page: the desktop and a terminal](console.md#the-machine-page-the-desktop-and-a-terminal)
- [Connect Ponos to Claude](console.md#connect-ponos-to-claude)
  - [What Claude can do with it](console.md#what-claude-can-do-with-it)
  - [How the connection works](console.md#how-the-connection-works)

## [Every command](usage.md)

- [Usage](usage.md#usage)
  - [Exit codes](usage.md#exit-codes)
  - [What `clean` removes, and what it refuses to](usage.md#what-clean-removes-and-what-it-refuses-to)

## [Safety](safety.md)

- [What protects your code](safety.md#what-protects-your-code)

## [Credits and limits](credits.md)

- [When the credits run out](credits.md#when-the-credits-run-out)
  - [What a session may do alone](credits.md#what-a-session-may-do-alone)
  - [Stopping before the wall](credits.md#stopping-before-the-wall)
  - [Spending limits](credits.md#spending-limits)

## [Servers and containers](server.md)

- [On a server](server.md#on-a-server)
  - [Who can write a ticket can run commands on that machine](server.md#who-can-write-a-ticket-can-run-commands-on-that-machine)
- [Docker](server.md#docker)
- [Install with Dokploy](server.md#install-with-dokploy)
  - [From this repository instead](server.md#from-this-repository-instead)

## [Moving from Python to Node](python-to-node.md)

- [Before](python-to-node.md#before)
- [With install.sh](python-to-node.md#with-installsh)
- [With Docker or Dokploy](python-to-node.md#with-docker-or-dokploy)
- [What changes](python-to-node.md#what-changes)
- [Going back](python-to-node.md#going-back)
- [If it refuses](python-to-node.md#if-it-refuses)

## [Troubleshooting](troubleshooting.md)

- [While installing](troubleshooting.md#while-installing)
- [When it does not work](troubleshooting.md#when-it-does-not-work)
