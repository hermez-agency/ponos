/**
 * The GitHub group: whether a pull request can be opened, and on which repository —
 * `health/github.py`. `gh`, the App and a token are three ways in; each is said, and a
 * repository is asked for its rights through the one the runner will use.
 */

import { heldAccounts } from "@ponos/db"

import { ownerOf, referenceParts } from "../git/repository.ts"
import { GitHubTokenError } from "../github/token.ts"
import { run, which } from "../shell.ts"
import { check, type CheckDetails, firstLineOf, type HealthCheck, type HealthDesk, installing, PROBE_TIMEOUT } from "./check.ts"

const WRITING = new Set(["WRITE", "MAINTAIN", "ADMIN"])
const TITLE = "GitHub access"
const GH = "https://cli.github.com"

type Asked = Pick<HealthDesk, "access" | "apps" | "config" | "github">

/**
 * The apps connected from the console, then `gh`, then the accounts `[github]` names. `code`
 * says whether a project of the board has a repository: without one no ticket opens a pull
 * request, and GitHub not connected is only said.
 */
export async function githubAccess({ apps, config, github }: Asked, code = true): Promise<HealthCheck[]> {
  const connected = await apps.describe({ repositories: false })
  const found: HealthCheck[] = []
  for (const { error, install_url: url, installations, slug } of connected) {
    if (error) {
      found.push(
        check("github.access", "error", TITLE, "The GitHub App {{slug}} gets no answer from GitHub.", {
          params: { slug },
          evidence: error,
          cause: "The App was deleted on GitHub, or its key no longer matches.",
          steps: ["Connect the App again from Settings › GitHub."],
        }),
      )
      continue
    }
    if (installations.length === 0) {
      found.push(
        check("github.access", "error", TITLE, "The GitHub App {{slug}} is installed nowhere.", {
          params: { slug },
          cause: "The App exists, but no account or organisation gave it a repository.",
          steps: ["Install the GitHub App on your account, and choose the repositories."],
          url,
        }),
      )
    }
    for (const { account, selection } of installations) {
      const params = { slug, account }
      if (await apps.forOwner(account)) {
        const said =
          selection === "all"
            ? "GitHub App {{slug}} on {{account}}: token obtained, every repository."
            : "GitHub App {{slug}} on {{account}}: token obtained, the repositories chosen."
        found.push(check("github.access", "ok", TITLE, said, { params }))
        continue
      }
      found.push(
        check("github.access", "error", TITLE, "GitHub gives the App {{slug}} no token on {{account}}.", {
          params,
          cause: "The installation was suspended or removed on GitHub.",
          steps: ["Install the GitHub App on this account again."],
          url,
        }),
      )
    }
  }
  return [...found, ...(await ghChecks({ config, github }, { apps: connected.length > 0, code }))]
}

/**
 * `gh`: what opens pull requests without an App, and the fallback beside one. Without an App
 * it is the only way, and missing or signed out is an error once a project has a repository;
 * beside an App, only a repository the App does not reach needs it.
 */
export async function ghChecks(
  { config, github }: Pick<Asked, "config" | "github">,
  { apps, code }: { apps: boolean; code: boolean },
): Promise<HealthCheck[]> {
  if (!which("gh")) {
    if (apps) {
      const said = "`gh` is not installed: a repository the GitHub App does not reach gets no pull request."
      return [check("github.access", "warn", TITLE, said, { url: GH, ...installing("gh") })]
    }
    const connect = installing(
      "gh",
      "Connect a GitHub App from Settings › GitHub, or install `gh` and run `gh auth login`.",
    )
    if (!code) {
      return [
        check("github.access", "info", TITLE, "GitHub is not connected: no pull request can be opened until it is.", {
          cause:
            "No project of the board has a repository: writing, external and publishing tickets do without GitHub.",
          url: GH,
          ...connect,
        }),
      ]
    }
    return [
      check("github.access", "error", TITLE, "No GitHub App is connected and `gh` is not installed.", {
        cause: "Pull requests are opened with a GitHub App or with the `gh` command.",
        url: GH,
        ...connect,
      }),
    ]
  }
  const { err, ok, out } = await run(["gh", "auth", "status"], { timeout: PROBE_TIMEOUT })
  const found = [
    ok
      ? check("github.access", "ok", TITLE, "`gh` is signed in.")
      : check("github.access", apps ? "warn" : code ? "error" : "info", TITLE, "`gh` is not signed in.", {
          cause: "Without a token Ponos can neither push nor open a pull request.",
          steps: ["In a terminal on this machine, run `gh auth login`."],
          evidence: firstLineOf(err || out),
        }),
  ]
  // The one place where a `[github]` line naming an account nobody logged in is worth saying:
  // everywhere else it falls back on the active account, deliberately.
  for (const [owner, account] of Object.entries(config.github).toSorted(([one], [other]) => (one < other ? -1 : 1))) {
    const params = { owner, account }
    const title = "GitHub account for {{owner}}"
    found.push(
      (await github.isSignedIn(account))
        ? check("github.account", "ok", title, "{{owner}}/* is worked as {{account}}.", { params })
        : check(
            "github.account",
            "error",
            title,
            "`gh` is not signed in as {{account}}, the account [github] names for {{owner}}/*.",
            { params, steps: ["In a terminal on this machine, run `gh auth login` as {{account}}."] },
          ),
    )
  }
  return found
}

/**
 * The accounts whose Actions billing refuses their jobs, one warning each. Read off what the
 * runner wrote the first time a merge met it: GitHub is asked nothing, and an account of which
 * no merge waits is not listed — there is nothing for it to stop.
 */
export function billingChecks({ board }: Pick<HealthDesk, "board">): HealthCheck[] {
  return heldAccounts(board).map(({ name, reason }) =>
    check(
      "github.billing",
      "warn",
      "GitHub Actions billing",
      "GitHub Actions is blocked by the billing of {{account}}: no job of its repositories starts, and their merges wait.",
      {
        params: { account: name },
        evidence: reason,
        cause: "A recent payment of the account failed, or its Actions spending limit is reached.",
        steps: [
          "Settle the payment or raise the spending limit in the billing settings of the account on GitHub (an organisation's are in its own settings).",
          "Ponos asks GitHub to run the refused jobs again every hour, and merges what waited once they pass.",
        ],
        url: "https://github.com/settings/billing",
      },
    ),
  )
}

/** The personal access token, if one is given: who it is, and what it lacks. */
export async function tokenChecks({ access }: Pick<Asked, "access">): Promise<HealthCheck[]> {
  const title = "GitHub token"
  const unavailable = access.unavailable()
  if (unavailable) {
    const said = "The token [github_access] token_item names cannot be read."
    return [check("github.token", "error", title, said, { evidence: unavailable })]
  }
  const token = access.token()
  if (!token) {
    return [check("github.token", "info", title, "No personal token (Settings › GitHub, or PONOS_GITHUB_TOKEN).")]
  }
  const source = access.source()
  let checked: Awaited<ReturnType<typeof access.check>>
  try {
    checked = await access.check(token)
  } catch (error) {
    if (!(error instanceof GitHubTokenError)) throw error
    const refused = { params: { source }, evidence: error.message }
    return [check("github.token", "error", title, "The token from {{source}} is refused.", refused)]
  }
  const { kind, login, missing, repositories, warnings, writable } = checked
  const params = { source, login }
  const needs = missing.map(({ level, permission }) => `${permission} (${level})`).join(", ")
  const counts = { kind, count: String(repositories.length), writable: String(writable.length) }
  return [
    needs
      ? check("github.token", "error", title, "The token of {{login}} from {{source}} lacks {{needs}}.", {
          params: { ...params, needs },
          steps: ["Give the token these permissions on GitHub, or make a new one."],
        })
      : check(
          "github.token",
          "ok",
          title,
          "The token of {{login}} from {{source}}: {{kind}}, {{count}} repositories, {{writable}} writable.",
          { params: { ...params, ...counts } },
        ),
    ...warnings.map((evidence) =>
      check("github.token", "warn", title, "The token of {{login}} lacks what some tickets need.", { params, evidence }),
    ),
  ]
}

/** `owner/name` of a remote and its owner, or empty when it is not one of GitHub's. */
export function repositoryOf(remote: string): { repository: string; owner: string } {
  const parts = referenceParts(remote)
  if (parts.length < 3 || !remote.includes("github.com")) return { repository: "", owner: "" }
  return { repository: parts.slice(1, 3).join("/"), owner: ownerOf(remote) }
}

/** May the runner read, push and open a pull request on that repository? */
export async function rightsOn(desk: Pick<Asked, "apps" | "github">, repository: string, owner: string): Promise<HealthCheck> {
  const said: Said = (state, sentence, rest) =>
    check("github.repository", state, "GitHub rights on {{repository}}", sentence, { params: { repository }, ...rest })
  return (await appRights(desk, { repository, owner }, said)) ?? accountRights(desk, repository, said)
}

type Said = (state: HealthCheck["state"], sentence: string, rest?: CheckDetails) => HealthCheck

/** What the App has there; null when there is none, or it cannot say. */
async function appRights(
  { apps }: Pick<Asked, "apps">,
  { owner, repository }: { repository: string; owner: string },
  said: Said,
): Promise<HealthCheck | null> {
  const [app] = apps.apps()
  if (!app) return null
  const reached = await apps.covers(repository, owner)
  if (reached === null) return null
  const url = apps.installUrl(app)
  if (!reached) {
    return said("error", "The GitHub App does not reach {{repository}}.", {
      cause: "The App is installed without this repository, or on another account.",
      steps: ["Install the GitHub App on this repository: choose it in the installation's list."],
      url,
    })
  }
  const permissions = (await apps.installationFor(owner))?.installation.permissions ?? {}
  const granted = Object.keys(permissions).length > 0
  const weak = ["contents", "pull_requests"].filter((name) => granted && permissions[name] !== "write")
  if (weak.length === 0) return said("ok", "The GitHub App reaches {{repository}}.")
  return said("error", "The GitHub App cannot write {{rights}} on {{repository}}.", {
    params: { repository, rights: weak.join(" or ") },
    cause: "The App was created with read-only permissions, or the installation was not accepted again.",
    steps: ["Open the App's installation on GitHub and accept its new permissions."],
    url,
  })
}

async function accountRights({ github }: Pick<Asked, "github">, repository: string, said: Said): Promise<HealthCheck> {
  if (!github.usable) return said("warn", "{{repository}} cannot be checked without `gh`.")
  const asked = ["repo", "view", "--json", "viewerPermission", "--jq", ".viewerPermission", "--", repository]
  const { err, ok, out } = await github.gh(repository, asked, { timeout: PROBE_TIMEOUT })
  if (!ok) {
    return said("error", "{{repository}} cannot be reached with this GitHub account.", {
      evidence: firstLineOf(err || out),
      cause: "The repository does not exist, or the account has no access to it.",
      steps: ["Check the Repository property of the project, and that the account can open it on GitHub."],
    })
  }
  if (WRITING.has(out)) return said("ok", "Push and pull requests allowed on {{repository}}.")
  return said("error", "The account can only {{permission}} {{repository}}.", {
    params: { repository, permission: out.toLowerCase() },
    cause: "Pushing a branch and opening a pull request need write access.",
    steps: ["Ask for write access on this repository, or connect an account that has it."],
    url: `https://github.com/${repository}`,
  })
}
