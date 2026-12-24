import { spawn } from "node:child_process"
import { existsSync, mkdirSync } from "node:fs"
import { dirname, join } from "node:path"

import { expect, onTestFinished, test } from "vitest"

import {
  composeEnvironment,
  composeProjects,
  dockerReclaimable,
  dropTmp,
  end,
  makeTmp,
  pinned,
  processes,
  pruneDocker,
  stopProcesses,
  sweep,
  tmpRoot,
  worktreeOf,
  worktrees,
} from "../src/leftovers.ts"
import { fake, machine, write } from "./support.ts"

/** A process of the test's own, in that folder; its end is awaited by the test. */
function started(cwd: string, command = "sleep", ...args: string[]) {
  mkdirSync(cwd, { recursive: true })
  const child = spawn(command, args.length > 0 ? args : ["300"], { cwd, stdio: ["ignore", "pipe", "ignore"] })
  onTestFinished(() => void child.kill("SIGKILL"))
  const gone = new Promise((ended) => child.once("exit", (_, signal) => ended(signal)))
  return { pid: child.pid ?? 0, gone, child }
}

test("only what is under worktrees/ is a ticket's", () => {
  const { state } = machine()
  const root = worktrees()
  expect(root).toBe(join(state, "worktrees"))
  expect(worktreeOf(join(root, "app-1a2b3c4d", "frontend"))).toBe(join(root, "app-1a2b3c4d"))
  for (const path of [root, state, `${root}-other/app`, join(root, "app") + "/../../scratch/x"]) {
    expect(worktreeOf(path), path).toBe("")
  }
})

test("a session in a worktree gets its own compose project", () => {
  machine()
  const worktree = join(worktrees(), "Opoil_724CD12D")
  expect(composeEnvironment(join(worktree, "src"))).toEqual({ COMPOSE_PROJECT_NAME: "opoil_724cd12d" })
  expect(composeEnvironment("/tmp")).toEqual({})
})

test("containers started from a worktree are brought down, and volumes only when they are its own", async () => {
  const on = machine()
  const [worktree, shared] = [join(worktrees(), "java-mcv-ab39bb37"), join(worktrees(), "opoil-724cd12d")]
  const labelled = [
    `java-mcv-ab39bb37\t${worktree}`,
    `opoil\t${join(shared, "docker")}`,
    `opoil\t${shared}`,
    "opoil-local\t/srv/dev/opoil",
  ].join("\n")
  const docker = fake(on, "docker", [{ when: "ps -a", out: labelled }, { when: "compose" }])
  const downs = () => docker.calls().map((call) => call.args.join(" ")).filter((args) => args.startsWith("compose"))
  expect(await sweep("/srv/dev/opoil"), "not a worktree: never touched").toEqual([])
  expect(docker.calls()).toEqual([])
  await sweep(worktree)
  await sweep(shared)
  expect(downs()).toEqual([
    "compose -p java-mcv-ab39bb37 down --remove-orphans -v",
    "compose -p opoil down --remove-orphans",
  ])
  docker.answer([{ when: "ps -a", out: labelled }, { when: "compose", code: 1 }])
  expect(await sweep(worktree), "one that would not go is not said to be gone").toEqual([])
})

test("without docker nothing is found, pruned or claimed", async () => {
  machine()
  expect(await composeProjects(worktrees())).toEqual([])
  expect(await pruneDocker()).toBe(false)
  expect(await dockerReclaimable()).toBe("")
})

test("what docker could give back is what is not nothing", async () => {
  const on = machine()
  fake(on, "docker", [{ when: "system df", out: "Images\t23GB (80%)\nContainers\t0B (0%)\nBuild Cache\t15GB\n" }])
  expect(await dockerReclaimable()).toBe("Images 23GB, Build Cache 15GB")
})

test("a compose file that pins container names is reported", () => {
  machine()
  const worktree = join(worktrees(), "opoil-724cd12d")
  write(worktree, {
    "docker-compose.yml": "services:\n  api:\n    container_name: opoil-php-api-${APP_ENV}\n",
    "compose.override.yml": "services:\n  api:\n    image: x\n",
    "other.yml": "container_name: x\n",
  })
  expect(pinned(worktree)).toEqual(["docker-compose.yml"])
})

test("processes are found by their working directory, and those of a spared worktree are not", async () => {
  machine()
  const [mine, other] = [join(worktrees(), "demo-0a1b2c3d"), join(worktrees(), "demo-1a1b2c3d")]
  const [one, two] = [started(join(mine, "frontend")), started(other)]
  const found = processes(worktrees())
  expect(found.map(({ pid }) => pid).toSorted()).toEqual([one.pid, two.pid].toSorted())
  expect(found[0]?.command).toBe("sleep 300")
  expect(processes(worktrees(), new Set([mine])).map(({ pid }) => pid)).toEqual([two.pid])
})

test("a finished session's worktree is emptied of its processes, and nobody else's", async () => {
  const { state } = machine()
  const mine = join(worktrees(), "demo-0a1b2c3d")
  const others = [started(join(worktrees(), "demo-0a1b2c3d-2")), started(state)]
  const left = started(join(mine, "frontend"))
  expect(await stopProcesses(state), "not a worktree").toEqual([])
  expect(await stopProcesses(worktrees()), "nor all of them").toEqual([])
  expect(await stopProcesses(mine)).toEqual([left.pid])
  expect(await left.gone).toBe("SIGTERM")
  for (const { child } of others) expect(child.exitCode ?? child.signalCode).toBeNull()
})

test("a process deaf to being asked is made to", async () => {
  machine()
  const loop = "trap '' TERM; echo ready; while :; do sleep 0.05; done"
  const deaf = started(join(worktrees(), "demo-0a1b2c3d"), "sh", "-c", loop)
  await new Promise((ready) => deaf.child.stdout.once("data", ready))
  await end([deaf.pid])
  expect(await deaf.gone).toBe("SIGKILL")
})

test("a session works in a TMPDIR of its own, and only one of those is ever removed", async () => {
  const { state } = machine()
  const made = makeTmp("abc/../def")
  expect(dirname(made)).toBe(tmpRoot())
  write(made, { "deep/x": "x" })
  await dropTmp(made)
  expect(existsSync(made)).toBe(false)
  write(tmpRoot(), { "kept/x": "x" })
  for (const outside of ["", state, tmpRoot(), join(tmpRoot(), "kept") + "/../..", join(tmpRoot(), "kept", "x")]) {
    await dropTmp(outside)
  }
  expect(existsSync(state) && existsSync(join(tmpRoot(), "kept", "x"))).toBe(true)
})
