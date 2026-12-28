/**
 * What this computer gives a session: tools, disk, memory, load, the daemon that holds the
 * places and the priority sessions run at — `health/machine.py`. What Ponos's own
 * installation says is `installation.ts`.
 */

import { statSync } from "node:fs"
import { connect } from "node:net"
import { availableParallelism, loadavg } from "node:os"
import { extname, join, relative } from "node:path"

import { type Config, desktopAddress, type Docker, docker, noDaemon, serviceCheck, systemd } from "@ponos/core/agent"
import { openToOthers, scheduler } from "@ponos/db"

import { whyNoChromium } from "../browser/check.ts"
import { installCommand, missingChromium } from "../browser/chromium.ts"
import { placeSizes, tidiedAt, tmpSize } from "../cleanup.ts"
import { computerState } from "../computer-service.ts"
import { commandWords } from "../desktop.ts"
import { namesIn } from "../files.ts"
import { human } from "../folders.ts"
import { isOrphan, LEFTOVERS, residues } from "../git/leavings.ts"
import { split } from "../guards/shell-words.ts"
import { dockerReclaimable } from "../leftovers.ts"
import { isDesktopLeased, orcaState } from "../orca.ts"
import { availableMb, freeDiskMb, share } from "../resources.ts"
import { lastRotation, logsSize, type Rotation } from "../rotation.ts"
import { quoted, run, which } from "../shell.ts"
import { check, fix, type HealthCheck, type HealthDesk, installing, minuteOf } from "./check.ts"

type Asked = Pick<HealthDesk, "config" | "container" | "holds" | "machine" | "state">
type Runner = Config["runner"]

export async function machineChecks(desk: Asked): Promise<HealthCheck[]> {
  const { config, container, state } = desk
  const found = await Promise.all([
    toolChecks(state),
    docker({ fresh: true }).then((said) => dockerCheck(said, config.runner.local_ci)),
    browserChecks(config, container),
    profileChecks(desk),
    computerChecks(config),
    orcaChecks(),
    desktopChecks(config),
    diskChecks(config.runner, state),
    privateChecks(state),
    memoryCheck(config.runner, availableMb()),
    loadCheck(config.runner, { load: loadavg()[0] ?? 0, cores: availableParallelism() }),
    runnerChecks(desk),
  ])
  return found.flat()
}

/** git, without which nothing runs, and ffmpeg, without which a video is not looked at. */
export async function toolChecks(state: string): Promise<HealthCheck[]> {
  const git = which("git")
    ? check("machine.git", "ok", "git", "{{version}}.", { params: { version: (await run(["git", "--version"])).out } })
    : check("machine.git", "error", "git", "git is not installed.", {
        cause: "Every ticket works in a git worktree.",
        ...installing("git"),
      })
  if (which("ffmpeg")) {
    return [git, check("machine.ffmpeg", "ok", "ffmpeg", "A video sent to the workspace is looked at through its frames.")]
  }
  if (wasVideoSent(state)) {
    const said = "ffmpeg is missing: a video sent to the workspace cannot be looked at."
    return [git, check("machine.ffmpeg", "warn", "ffmpeg", said, installing("ffmpeg"))]
  }
  const optional =
    "Optional: with ffmpeg, a video sent to the workspace can be looked at through its frames."
  return [git, check("machine.ffmpeg", "info", "ffmpeg", optional)]
}

/** Whether a video was ever dropped in the workspace: only then is a missing ffmpeg a loss. */
function wasVideoSent(state: string): boolean {
  const root = join(state, "web", "attachments")
  const sent = namesIn(root).flatMap((chat) => namesIn(join(root, chat)))
  return sent.some((name) => [".mp4", ".webm", ".mov"].includes(extname(name).toLowerCase()))
}

/**
 * Whether Docker answers, which the local CI before a pull request needs. A warning only when
 * `runner.local_ci` asks for it: a runner that never turned it on has lost nothing.
 */
export function dockerCheck({ error, installed, running, version }: Docker, wanted: boolean): HealthCheck {
  if (running) {
    const said = wanted
      ? "Docker {{version}} answers: the local CI runs before every pull request."
      : "Docker {{version}} answers: the local CI before pull requests can be turned on."
    return check("machine.docker", "ok", "Docker", said, { params: { version } })
  }
  const said = installed ? "Docker is installed, but its daemon does not answer." : "Docker is not installed."
  return check("machine.docker", wanted ? "warn" : "info", "Docker", said, {
    cause: wanted
      ? "runner.local_ci is on: tickets go on without their local CI until Docker answers."
      : "The local CI before pull requests needs it, and stays off until it answers.",
    evidence: error,
    url: "https://docs.docker.com/engine/install/",
    steps: [
      installed
        ? "Start its daemon (`sudo systemctl start docker`), and let this account use it (the `docker` group)."
        : "Install Docker Engine, then check again.",
    ],
  })
}

/**
 * Ponos's browser, and the command that installs its Chromium. A warning when `[browser]
 * default` sends external tickets to it, a note otherwise; nothing in a container, whose
 * browsers are the profiles.
 */
export function browserChecks({ browser }: Pick<Config, "browser">, container: boolean): HealthCheck[] {
  if (container) return []
  const title = "Ponos's browser"
  const wanted = browser.default === "ponos"
  const missing = missingChromium()
  if (!missing) {
    const said = wanted
      ? "Playwright and its Chromium are installed: external tickets can sign in with the vault."
      : "Playwright and its Chromium are installed; browser.default sends external tickets to Claude in Chrome."
    return [check("machine.browser", "ok", title, said)]
  }
  const absent = missing.includes("cannot be loaded")
  const said = absent
    ? "Playwright is not installed: external tickets use Claude in Chrome."
    : "Playwright is installed, but not its Chromium: external tickets use Claude in Chrome."
  // Playwright comes with Ponos here: only its Chromium is somebody's to download.
  const how = absent
    ? {}
    : { steps: ["Install it: `{{command}}`."], params: { command: installCommand().map(quoted).join(" ") } }
  return [
    check("machine.browser", wanted ? "warn" : "info", title, said, {
      cause: wanted ? "browser.default is ponos: every external ticket falls back on Claude in Chrome." : "",
      ...how,
    }),
  ]
}

const isFolder = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() === true

/**
 * The browser profiles of `[browsers]`: Playwright MCP to drive them, a folder each. Nothing
 * when none is declared, except in a container, which has no other browser. A folder not there
 * yet is a warning: Chromium makes it, signed in nowhere. In a container Chromium is started
 * for good as well: it is the image's, and nobody else would try it first.
 */
export async function profileChecks({ config, container, holds }: Omit<Asked, "machine" | "state">): Promise<HealthCheck[]> {
  const profiles = Object.values(config.browsers.profiles)
  const title = "Browser profiles"
  const warn = (said: string, details: Parameters<typeof check>[4]) => [check("machine.profiles", "warn", title, said, details)]
  if (profiles.length === 0) {
    if (!container) return []
    return warn("No browser profile: external tickets have no browser.", {
      cause: "A container has no other browser: neither Claude in Chrome nor Playwright's.",
      steps: ["Name one in PONOS_BROWSER_PROFILES (`default`), then start it again."],
    })
  }
  const command = split(config.browsers.command)?.[0] ?? "playwright-mcp"
  if (!which(command)) {
    return warn("Playwright MCP is not found: `{{command}}`.", {
      cause: "A ticket that names a profile starts without its browser.",
      steps: ["Install it (`npm install -g @playwright/mcp`), or set PONOS_PLAYWRIGHT_MCP."],
      params: { command },
    })
  }
  const missing = profiles.filter(({ folder }) => !isFolder(folder))
  if (missing.length > 0) {
    return warn("No folder yet for {{names}}: its browser opens signed in nowhere.", {
      cause: "Open it once from the machine and sign in, then check again.",
      params: { names: missing.map(({ name }) => name).join(", ") },
    })
  }
  const params = { names: Object.keys(config.browsers.profiles).join(", ") }
  if (!container) {
    return [check("machine.profiles", "ok", title, "{{names}}: one session at a time each, as `browser-<name>`.", { params })]
  }
  const why = await whyNoChromium(config.browsers, holds)
  if (why) {
    return warn("Chromium does not start for {{names}}: external tickets have no browser.", {
      cause: "It was started as a session starts it, on an empty profile.",
      evidence: why.slice(0, 600),
      params,
    })
  }
  const said = "{{names}}: one session at a time each, as `browser-<name>`. Chromium starts."
  return [check("machine.profiles", "ok", title, said, { params })]
}

/** Computer use: Cua Driver found, its service running, what the lists allow; nothing while it is off. */
export async function computerChecks({ computer }: Pick<Config, "computer">): Promise<HealthCheck[]> {
  const { background, enabled, foreground } = computer
  if (!enabled) return []
  const title = "Computer use"
  const [command] = commandWords(computer)
  if (!which(command)) {
    return [
      check("machine.computer", "warn", title, "Cua Driver is not found: `{{command}}`.", {
        cause: "Computer use is on, and no session is given the desktop until it is installed.",
        steps: ["Install Cua Driver (trycua/cua), or set `[computer] command`."],
        params: { command },
      }),
    ]
  }
  if (background.length + foreground.length === 0) {
    return [
      check("machine.computer", "warn", title, "Computer use is on, and no application is allowed.", {
        cause: "Both lists of `[computer]` are empty: every action is refused.",
        steps: ["Name an application in `background` or `foreground`."],
      }),
    ]
  }
  const state = await computerState()
  if (state !== "active") {
    return [
      check("machine.computer", "warn", title, "The `cua-driver` service is {{state}}.", {
        cause: "`cua-driver serve` is what holds the desktop between two sessions.",
        steps: ["Run `ponos computer install`, which writes its user unit and starts it."],
        params: { state },
      }),
    ]
  }
  const said = "Cua Driver answers: {{background}} in the background, {{foreground}} in the foreground."
  const params = { background: String(background.length), foreground: String(foreground.length) }
  return [check("machine.computer", "ok", title, said, { params })]
}

/**
 * The GNOME screen reader left on while no session drives the desktop, whether or not computer
 * use is on: a first test of Cua Driver left it on for good, and what it does — speaks,
 * follows the focus — is easily taken for a bug. Never switched off from here.
 */
export async function orcaChecks(): Promise<HealthCheck[]> {
  if ((await orcaState()) !== "on" || isDesktopLeased()) return []
  return [
    check("machine.orca", "warn", "Screen reader (Orca)", "Orca is on, and no session is driving the desktop.", {
      cause: "It reads aloud and follows the focus; something may have turned it on and left it.",
      steps: ["If you do not use it, run `ponos computer orca off`."],
    }),
  ]
}

function answersAt(address: { host: string; port: number }): Promise<boolean> {
  return new Promise((said) => {
    const socket = connect(address)
    const end = (open: boolean) => {
      socket.destroy()
      said(open)
    }
    socket.setTimeout(1000, () => end(false))
    socket.once("connect", () => end(true))
    socket.once("error", () => end(false))
  })
}

/**
 * The desktop the Machine page relays, and nothing where there is none. The second factor is
 * said either way: a console reached from the tailnet with none opens the machine to whoever
 * holds a signed-in browser there.
 */
export async function desktopChecks({ machine }: Pick<Config, "machine">): Promise<HealthCheck[]> {
  const found = desktopAddress(machine.desktop)
  if (!found) return []
  const title = "Machine desktop"
  const params = { address: `${found.host}:${found.port}` }
  if (!(await answersAt(found))) {
    const said = "The desktop at {{address}} does not answer: the Machine page cannot show it."
    return [
      check("machine.desktop", "warn", title, said, {
        cause: "The container's screen (Xvnc) is not running, or `[machine] desktop` names another address.",
        steps: ["`supervisorctl status screen` in the container, or correct `[machine] desktop`."],
        params,
      }),
    ]
  }
  if (machine.second_factor) {
    const said = "The desktop at {{address}} answers; the Machine page asks a TOTP code before it opens."
    return [check("machine.desktop", "ok", title, said, { params })]
  }
  const said = "The desktop at {{address}} answers; the Machine page opens without a second factor."
  const steps = ["Draw one with `ponos machine totp`, and keep it in the vault as PONOS_MACHINE_TOTP."]
  return [check("machine.desktop", "ok", title, said, { params, steps })]
}

/** How much `logs/` holds against its ceiling. */
export function logsCheck({ log_max_mb }: Pick<Runner, "log_max_mb">, held: number, last: Rotation | null): HealthCheck {
  const cap = log_max_mb * 1024 * 1024
  const params = { size: human(held), cap: human(cap), key: "runner.log_max_mb" }
  if (held <= cap) {
    return check("machine.logs", "ok", "Logs", "logs/ holds {{size}}, under its {{cap}} ceiling ({{key}}).", { params })
  }
  const said = last?.blocked
    ? "logs/ holds {{size}}, over its {{cap}} ceiling ({{key}}), and what is left belongs to tickets in use: nothing more is removed."
    : "logs/ holds {{size}}, over its {{cap}} ceiling ({{key}}): the oldest session logs go at the next rotation."
  return check("machine.logs", "warn", "Logs", said, { params })
}

export async function diskChecks(runner: Runner, state: string): Promise<HealthCheck[]> {
  const disk = "Disk space"
  const [logs, tmp, reclaimable] = await Promise.all([
    logsSize(),
    tmpSize(),
    runner.docker_prune ? dockerReclaimable() : "",
  ])
  const held = { ...(await placeSizes({ logs })), tmp }
  const sizes = Object.entries(held)
    .map(([place, size]) => `${place} ${human(size)}`)
    .join(", ")
  const found = [
    check("machine.disk", "info", disk, "{{state}} holds {{sizes}}.", { params: { state, sizes } }),
    logsCheck(runner, logs, lastRotation()),
  ]
  if (reclaimable) {
    const said = "Docker could give back {{reclaimable}}; the daily tidy prunes it."
    found.push(check("machine.disk", "info", disk, said, { params: { reclaimable } }))
  }
  found.push(...tidyChecks(runner), freeCheck(runner, freeDiskMb(state)), residueCheck(join(state, "worktrees")))
  const last = tidiedAt()
  if (last) found.push(check("machine.tidy", "info", "Tidying", "Last tidied {{at}}.", { params: { at: minuteOf(new Date(last)) } }))
  return found
}

function tidyChecks({ clean_done_worktrees, log_retention_days }: Runner): HealthCheck[] {
  const tidy = (state: HealthCheck["state"], said: string) =>
    check("machine.tidy", state, "Tidying", said, { params: { days: String(log_retention_days) } })
  if (log_retention_days <= 0) return [tidy("warn", "runner.log_retention_days = 0: nothing is ever tidied on its own.")]
  if (clean_done_worktrees) {
    const said = "Tidied once a day: logs, and the worktrees of tickets done, older than {{days}} days."
    return [tidy("ok", said)]
  }
  return [
    tidy("ok", "Logs older than {{days}} days are dropped once a day."),
    tidy("info", "runner.clean_done_worktrees = false: worktrees stay until `ponos clean --force`."),
  ]
}

export function freeCheck({ min_free_disk_mb: minimum }: Pick<Runner, "min_free_disk_mb">, free: number | null): HealthCheck {
  const title = "Disk space"
  if (free === null) {
    const said = "The free disk space cannot be read here: the disk guard cannot tell."
    return check("machine.disk", "warn", title, said)
  }
  const params = { free: String(free), minimum: String(minimum) }
  if (minimum <= 0) {
    const said = "runner.min_free_disk_mb = 0: no disk guard; {{free}} MB free."
    return check("machine.disk", "info", title, said, { params })
  }
  if (free >= minimum) {
    return check("machine.disk", "ok", title, "{{free}} MB free (a ticket starts above {{minimum}} MB).", { params })
  }
  return check("machine.disk", "error", title, "{{free}} MB free, under the {{minimum}} MB a ticket needs to start.", {
    params,
    cause: "Worktrees and logs of past tickets fill the disk; no ticket is started until it has room.",
    steps: ["Free some room: Settings › Disk tidies the logs and the finished worktrees."],
  })
}

/** An orphan is as stuck as residue: no git command works in it, and the ticket cannot use its path. */
function residueCheck(root: string): HealthCheck {
  const count = residues(root).length + namesIn(root).filter((name) => isOrphan(join(root, name))).length
  if (count === 0) return check("machine.residue", "ok", "Worktrees", "No residue in the worktrees directory.")
  const said =
    "{{count}} worktree directories are only residue or orphaned worktrees (no .git, or one pointing at nothing)."
  return check("machine.residue", "warn", "Worktrees", said, {
    params: { count: String(count) },
    steps: ["Run `ponos clean --force` to empty them."],
  })
}

/**
 * Clones of somebody's repository, not what Ponos keeps: their files are the project's, with
 * the modes git gave them. Closed by the folder that holds them, the one looked at.
 */
export const LIVE_CHECKOUTS = ["worktrees", "scratch"]
const CHECKOUTS = [...LIVE_CHECKOUTS, "orphans", LEFTOVERS]

/**
 * What under the state directory another account could read. The directory is closed at each
 * launch, which protects the rest; what was written inside with the umask is said here.
 */
export function privateChecks(state: string): HealthCheck[] {
  const title = "State directory"
  const loose = openToOthers(state, CHECKOUTS)
  if (loose.length === 0) {
    const said = "Nothing in {{state}} can be read by other accounts."
    return [check("machine.private", "ok", title, said, { params: { state } })]
  }
  const first = loose.slice(0, 3).map((path) => relative(state, path) || ".")
  const shown = `${first.join(", ")}${loose.length > 3 ? "…" : ""}`
  const said = "{{count}} entries in {{state}} can be read by other accounts ({{shown}})."
  return [
    check("machine.private", loose.includes(state) ? "error" : "warn", title, said, {
      params: { count: String(loose.length), state, shown },
      cause: "Written with the umask: chat attachments, screenshots, transcripts.",
      steps: ["Run `ponos doctor --tighten`."],
      fix: fix("state_private", "Tighten", "Make what is in {{state}} readable by this account only?"),
    }),
  ]
}

export function memoryCheck({ min_free_memory_mb: minimum }: Pick<Runner, "min_free_memory_mb">, free: number | null): HealthCheck {
  if (free === null) {
    const said = "/proc/meminfo is unreadable here: the memory guard cannot tell."
    return check("machine.memory", "info", "Memory", said)
  }
  const params = { free: String(free), minimum: String(minimum) }
  if (minimum <= 0) {
    const said = "runner.min_free_memory_mb = 0: no memory guard; {{free}} MB available."
    return check("machine.memory", "info", "Memory", said, { params })
  }
  if (free < minimum) {
    const said =
      "{{free}} MB available, under runner.min_free_memory_mb ({{minimum}} MB): no session is started until it is back."
    return check("machine.memory", "warn", "Memory", said, { params })
  }
  return check("machine.memory", "ok", "Memory", "{{free}} MB available (a session starts above {{minimum}} MB).", { params })
}

export function loadCheck(
  { max_load_per_core: perCore }: Pick<Runner, "max_load_per_core">,
  { cores, load }: { load: number; cores: number },
): HealthCheck {
  const ceiling = perCore * cores
  const params = { load: load.toFixed(1), cores: String(cores), per_core: String(perCore), ceiling: String(ceiling) }
  if (perCore <= 0) {
    const said = "runner.max_load_per_core = 0: no load guard; load {{load}} on {{cores}} cores."
    return check("machine.load", "info", "Load", said, { params })
  }
  if (load > ceiling) {
    const said =
      "Load {{load}} on {{cores}} cores, above runner.max_load_per_core ({{per_core}}, so {{ceiling}}): no session is started until it comes down."
    return check("machine.load", "warn", "Load", said, { params })
  }
  const said = "Load {{load}} on {{cores}} cores (a session starts at {{ceiling}} or below)."
  return check("machine.load", "ok", "Load", said, { params })
}

/** What holds the places, how many there are, and how a session is let loose. */
export async function runnerChecks({ config, container, state }: Asked): Promise<HealthCheck[]> {
  const { runner } = config
  const params = {
    interval: String(runner.interval_seconds),
    places: String(runner.max_concurrent),
    per_project: String(runner.max_concurrent_per_project),
  }
  const progress = runner.progress
    ? check("settings.progress", "info", "Sessions", "Live steps are written into the ticket every {{every}}s.", {
        params: { every: String(runner.progress_interval_seconds) },
      })
    : check("settings.progress", "info", "Sessions", "runner.progress = false: the ticket says nothing until the end.")
  const mode = { params: { mode: runner.permission_mode } }
  return [
    ...(await holderChecks({ container, state }, params)),
    check("settings.permissions", "info", "Sessions", "permission_mode = {{mode}}.", mode),
    workersCheck(runner),
    progress,
  ]
}

async function holderChecks(
  { container, state }: Pick<Asked, "container" | "state">,
  params: Record<string, string>,
): Promise<HealthCheck[]> {
  if (container) {
    const said =
      "The daemon starts with the container (`ponos daemon`): {{places}} place(s), the board looked at again every {{interval}}s at the latest."
    return [check("machine.runner", "ok", "Runner", said, { params })]
  }
  // The command alone says nothing: WSL, a container or an SSH session often have it
  // and no user session behind it, and `install.sh` then runs the daemon in the background.
  if (!which("systemctl") || !(await run(["systemctl", "--user", "show-environment"], { timeout: 5 })).ok) {
    if (scheduler(state)) {
      const said = "No systemd here: `ponos daemon` runs in the background, {{places}} place(s)."
      return [check("machine.runner", "ok", "Runner", said, { params })]
    }
    return [noDaemon()]
  }
  const said =
    "{{places}} place(s), {{per_project}} per project; the board is looked at again every {{interval}}s at the latest."
  const priority = priorityCheck(await systemd.priority(true))
  return [
    check("machine.places", "info", "Runner", said, { params }),
    serviceCheck(await systemd.read(true)),
    ...(priority ? [priority] : []),
  ]
}

/** How many test workers a session alone is given: the most the check can promise. */
export function workersCheck(
  runner: Pick<Runner, "session_workers" | "max_concurrent">,
  machine = { cores: availableParallelism(), free: availableMb() },
): HealthCheck {
  const count = share(runner.session_workers, 1, runner.max_concurrent, machine)
  const params = { workers: String(count), cores: String(machine.cores) }
  const said =
    runner.session_workers > 0
      ? "runner.session_workers = {{workers}}: each session's tests take {{workers}} workers at most."
      : "Each session's tests take {{workers}} workers at most, fewer beside others: {{cores}} cores shared by the sessions running."
  return check("settings.workers", "info", "Sessions", said, { params })
}

/** `IOSchedulingClass` as `show` writes it: the kernel's number for the class. */
const IO_CLASSES: Readonly<Record<string, string>> = { 0: "none", 1: "realtime", 2: "best-effort", 3: "idle" }

/**
 * The rank the sessions run at, and a warning while it is the desktop's: five sessions at nice
 * 0 shared the machine with the browser they drive, as equals, until the desktop stopped
 * answering. A unit written before they were lowered keeps them there until `ponos service on`.
 */
export function priorityCheck(shown: Readonly<Record<string, string>>): HealthCheck | null {
  const { CPUWeight = "", IOSchedulingClass = "", MemoryHigh = "", Nice: nice } = shown
  if (!nice) return null
  const memory = /^\d+$/.test(MemoryHigh) ? `${(Number(MemoryHigh) / 2 ** 30).toFixed(1)} GB` : MemoryHigh || "infinity"
  const params = { nice, weight: CPUWeight || "[not set]", io: IO_CLASSES[IOSchedulingClass] ?? "best-effort", memory }
  if (nice === "0" && params.io !== "idle") {
    const said =
      "The sessions run at the desktop's priority: nice {{nice}}, CPUWeight {{weight}}, I/O {{io}}, MemoryHigh {{memory}}."
    return check("machine.priority", "warn", "Priority", said, {
      params,
      cause: "The runner's unit was written before it ran its sessions in the background.",
      steps: ["In a terminal on this machine, run `ponos service on` to rewrite it."],
    })
  }
  const said =
    "Sessions in the background: nice {{nice}}, CPUWeight {{weight}}, I/O {{io}}, MemoryHigh {{memory}}."
  return check("machine.priority", "ok", "Priority", said, { params })
}
