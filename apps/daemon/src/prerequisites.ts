/**
 * What a machine needs before a ticket can run on it, and how to get each — `prerequisites.py`.
 *
 * A missing tool is never just *missing*: somebody discovering Ponos does not know that `git`
 * comes from their package manager and Claude Code from a script of its own. So each need
 * carries the one command that installs it on this machine, from the package manager this
 * machine has. `install.sh` keeps its own copy of these commands, being a shell script.
 */

import { platform } from "node:os"

import { checkLogin, LOGIN } from "./provider.ts"
import { freeDiskMb } from "./resources.ts"
import { which } from "./shell.ts"

/** Claude Code's own installer: no Node, no npm, and it keeps itself up to date. */
export const CLAUDE_INSTALL = "curl -fsSL https://claude.ai/install.sh | bash"

/** In the order they are looked for, with the package a tool comes in. */
const MANAGERS: Readonly<Record<string, { install: string; packages: Readonly<Record<string, string>> }>> = {
  "apt-get": { install: "sudo apt-get install -y", packages: { python3: "python3 python3-venv", git: "git", gh: "gh" } },
  dnf: { install: "sudo dnf install -y", packages: { python3: "python3", git: "git", gh: "gh" } },
  pacman: { install: "sudo pacman -S --noconfirm", packages: { python3: "python", git: "git", gh: "github-cli" } },
  brew: { install: "brew install", packages: { python3: "python@3.12", git: "git", gh: "gh" } },
}

/** The command that installs that tool here, "" when no manager can be named. */
export function toolInstall(tool: string): string {
  if (tool === "claude") return CLAUDE_INSTALL
  for (const [manager, { install, packages }] of Object.entries(MANAGERS)) {
    if (platform() === "darwin" && manager !== "brew") continue
    const named = packages[tool]
    if (named && which(manager)) return `${install} ${named}`
  }
  return ""
}

/** One thing the machine has, or has not, and what to type when it has not. */
export interface Need {
  name: string
  ok: boolean
  required: boolean
  said: string
  fix: string
}

const tool = (name: string, required: boolean): Need => {
  const found = which(name)
  return { name, ok: found !== "", required, said: found || "not installed", fix: found ? "" : toolInstall(name) }
}

/** git, Claude Code installed and signed in, room on the disk — and gh, optional. */
export async function prerequisites(state: string, minimum: number): Promise<Need[]> {
  const needs = [tool("git", true), tool("gh", false)]
  if (which("claude")) {
    const { ok, said } = await checkLogin()
    needs.push({ name: "claude", ok: true, required: true, said: "installed", fix: "" })
    needs.push({ name: "claude login", ok, required: false, said, fix: ok ? "" : LOGIN })
  } else {
    needs.push({ name: "claude", ok: false, required: true, said: "Claude Code is not installed", fix: CLAUDE_INSTALL })
  }
  const free = freeDiskMb(state)
  if (free === null) return needs
  const enough = minimum <= 0 || free >= minimum
  const fix = `free ${minimum - free} MB — a ticket starts above ${minimum} MB (runner.min_free_disk_mb)`
  return [...needs, { name: "disk", ok: enough, required: true, said: `${free} MB free`, fix: enough ? "" : fix }]
}
