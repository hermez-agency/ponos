import { spawn } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { text } from "node:stream/consumers"

import { combined, type Guards, guardsTable } from "@ponos/core/agent"
import { expect, onTestFinished, test, vi } from "vitest"

import { entry, journalPath, PREFIX } from "../src/computer.ts"
import { matches } from "../src/globs.ts"
import {
  blocks,
  blocksPath,
  hookCommand,
  isActive,
  type Rules,
  RULES,
  rulesFor,
  writeRules,
} from "../src/guards.ts"
import { decide, rulesFrom, toolCall } from "../src/guards/decision.ts"
import { answer } from "../src/guards/hook.ts"
import { hits } from "../src/guards/pattern.ts"
import { segments, split } from "../src/guards/shell-words.ts"
import { projectFile } from "../src/project-file.ts"
import { commit, folder, machine, repository, sh, write } from "./support.ts"

const projectGuards = (file: string) => guardsTable(projectFile(file))

const CWD = "/work/tree"
const HELD: Rules = {
  ...RULES,
  read_only: ["LICENSE", "**/package.json", "docs/"],
  forbidden: [".env", "secrets/**"],
  commands: [String.raw`terraform\s+destroy`],
  default_branch: "develop",
}
const FREE: Rules = { ...RULES, push_default: false, force_push: false, delete_branch: false }
const UNSAID: Guards = { read_only: [], forbidden: [], commands: [], allow_git: [] }

const call = (tool: string, input: object, cwd = CWD) => ({ tool_name: tool, tool_input: input, cwd })
const judged = (tool: string, input: object, rules = HELD) => decide(toolCall(call(tool, input)), rules)
const bash = (command: string, rules = HELD, cwd = CWD) => decide(toolCall(call("Bash", { command }, cwd)), rules)

// -- paths ---------------------------------------------------------------------

test.each(["Write", "Edit", "MultiEdit"])("%s on a read-only path is refused", (tool) => {
  const paths = ["LICENSE", `${CWD}/LICENSE`, `${CWD}/packages/a/package.json`, "docs/deep/page.md", "src/../LICENSE"]
  for (const path of paths) expect(judged(tool, { file_path: path }), path).toContain("lecture seule")
  expect(judged(tool, { file_path: `${CWD}/src/LICENSE.py` })).toBe("")
})

test("a notebook is a file like another", () => {
  expect(judged("NotebookEdit", { notebook_path: "docs/a.ipynb" })).toContain("lecture seule")
})

test("a read-only path may be read", () => {
  expect(judged("Read", { file_path: `${CWD}/LICENSE` })).toBe("")
  expect(judged("Grep", { pattern: "x", path: "docs" })).toBe("")
})

test("a forbidden path is neither read nor written", () => {
  expect(judged("Read", { file_path: `${CWD}/.env` })).toBe("`.env` est un chemin interdit (garde-fou `forbidden`)")
  expect(judged("Write", { file_path: `${CWD}/secrets/key.pem` })).toContain("interdit")
  expect(judged("Grep", { pattern: "x", path: "secrets/sub" })).toContain("interdit")
  expect(judged("Read", { file_path: `${CWD}/src/main.py` })).toBe("")
  expect(judged("Read", { file_path: "/etc/hosts" }), "outside the tree").toBe("")
})

test("a rule may name a path outside the tree, and a folder without its star", () => {
  const rules = { ...RULES, forbidden: ["/etc/**", "private"] }
  expect(judged("Read", { file_path: "../../etc/shadow" }, rules)).toContain("`/etc/shadow`")
  expect(judged("Read", { file_path: "private/deep/key" }, rules)).toContain("interdit")
  expect(judged("Read", { file_path: "privateer/key" }, rules)).toBe("")
  expect(judged("Read", { file_path: "//etc/shadow" }, rules), "as Python spells it").toBe("")
})

test.each([
  ["**/a.txt", ["a.txt", "x/y/a.txt"], ["xa.txt"]],
  ["*.txt", ["a.txt"], ["x/a.txt", "atxt", "a.txt.bak"]],
  ["a?c", ["abc"], ["a/c", "ac"]],
  ["a/**", ["a/b/c"], ["b/a/c"]],
  ["[x]-(1)+{2}|$^.é", ["[x]-(1)+{2}|$^.é"], ["x-1"]],
])("the glob %s says a path whole, its other signs being themselves", (glob, within, without) => {
  expect(within.filter((name) => !matches(glob, name))).toEqual([])
  expect(without.filter((name) => matches(glob, name))).toEqual([])
})

// -- the shell -----------------------------------------------------------------

test.each([
  "echo x > LICENSE",
  "echo x >> LICENSE",
  "echo x >LICENSE",
  "sed -i s/a/b/ packages/a/package.json",
  "sed --in-place s/a/b/ LICENSE",
  "perl -pi -e s/a/b/ LICENSE",
  "rm docs/page.md",
  "cd x && mv LICENSE old",
  "cp /tmp/x LICENSE",
  "echo x | tee LICENSE",
  "touch 'LICENSE'",
  "truncate -s 0 LICENSE",
  "chmod +x LICENSE",
  "git checkout HEAD~1 -- LICENSE",
  "git restore LICENSE",
])("a command that writes to a read-only path is refused: %s", (command) => {
  expect(bash(command)).toContain("lecture seule")
})

test.each(["cat LICENSE", "grep MIT LICENSE | head", "ls -la && git status", "rm build/out.js", "git diff docs/"])(
  "a command that reads, or writes elsewhere, may run: %s",
  (command) => {
    expect(bash(command)).toBe("")
  },
)

test("a command that names a forbidden path is refused, even to read it", () => {
  for (const command of ["cat .env", "cat ./.env", 'cat "secrets/a b"', "cp x secrets/y"]) {
    expect(bash(command), command).toContain("interdit")
  }
})

test("a command that matches a pattern is refused", () => {
  const reason = "la commande correspond au motif interdit `terraform\\s+destroy`"
  expect(bash("cd infra && terraform   destroy -auto-approve")).toBe(reason)
  expect(bash("terraform plan")).toBe("")
})

test.each([
  ["(?i)DROP table", "psql -c 'drop TABLE x'", "drop index"],
  ["destroy$", "terraform destroy\n", "destroy -help"],
  [String.raw`\Arm`, "rm x", "ls; rm x"],
  [String.raw`destroy\Z`, "destroy", "destroy x"],
  [String.raw`(?P<x>a+) (?P=x)\b`, "aa aa", "aa b"],
  [String.raw`\bdéployé\b`, "bash déployé now", "bash redéployé"],
  [String.raw`rm\s+-rf\s+/`, "sudo rm -rf /", "rm -rf ."],
  [String.raw`\-\-no\-verify`, "git commit --no-verify", "git commit"],
  ["x{,2}y{1,}+z", "xxyyz", "xx"],
  ["(?m)^curl .*[^]]$", "ls\ncurl x\nls", "ls\necho curl x"],
  [String.raw`[\w-]+@prod`, "ssh été-1@prod", "ssh prod"],
  ["(?x) rm \\s+ x # the folder\n $", "rm  x", "rm  xy"],
  // No pattern: its own words.
  ["a[", "echo a[1]", "echo a"],
  [String.raw`\yes`, String.raw`echo \yes`, "echo yes"],
])("the pattern %s is read as Python reads it", (pattern, refused, allowed) => {
  expect([hits(pattern, refused), hits(pattern, allowed)]).toEqual([true, false])
})

test("the words of a command are a shell's", () => {
  const line = String.raw`a 'b c' "d \"e\" \n" f\ g ''  h"i"j`
  expect(split(line)).toEqual(["a", "b c", String.raw`d "e" \n`, "f g", "", "hij"])
  expect(["it's", 'a "b', "a \\"].map(split)).toEqual([null, null, null])
  expect(segments("a 'b | it && c d||e;f\ng;;")).toEqual([["a", "'b"], ["it"], ["c", "d"], ["e"], ["f"], ["g"]])
})

test("a quote left open hides nothing", () => {
  expect(bash("echo it's; git push origin main")).toContain("branche par défaut")
  expect(bash("git push origin main # it's")).toContain("branche par défaut")
})

// -- git -----------------------------------------------------------------------

test.each([
  "git push origin main",
  "git push origin HEAD:main",
  "git push origin HEAD:refs/heads/main",
  "git push -u origin master",
  "git push origin develop",
  "git push origin 'main'",
  "git push origin ticket/a main",
  "git push origin main 2>&1 | tail",
  "git -C sub push origin main",
  "git -c a.b=c --git-dir x --no-pager push origin main",
  "GIT_SSH_COMMAND=ssh git push origin refs/heads/main",
  "env A=1 B=2 git push origin main",
  "sudo git push origin main",
  "/usr/bin/git push origin main",
  "ls && git push origin main",
  "false || git push origin main; ls",
])("a push to the default branch is refused: %s", (command) => {
  expect(bash(command)).toBe("un push sur la branche par défaut est interdit (garde-fou `push_default`)")
})

test.each(["git push --all", "git push --mirror", "git push --mirror origin"])(
  "a push of everything is refused: %s",
  (command) => {
    expect(bash(command)).toContain("toutes les branches")
  },
)

test.each([
  "git push --force origin ticket/a",
  "git push -f origin ticket/a",
  "git push origin ticket/a -f",
  "git push -uf origin ticket/a",
  "git push --force-with-lease origin ticket/a",
  "git push --force-with-lease=ticket/a:abc origin ticket/a",
  "git push --force-if-includes origin ticket/a",
  "git push origin +ticket/a",
  "git push origin +HEAD:ticket/a",
  "git push -f",
  "git -C dir push --force",
])("a forced push is refused: %s", (command) => {
  expect(bash(command)).toBe("un push forcé est interdit (garde-fou `force_push`)")
})

test.each(["git push origin --delete ticket/a", "git push -d origin ticket/a", "git push origin :ticket/a"])(
  "deleting a branch of the remote is refused: %s",
  (command) => {
    expect(bash(command)).toContain("supprimer une branche distante")
  },
)

test.each([
  "git branch -D old",
  "git branch -d old",
  "git branch --delete old",
  "git branch -fD old",
  "git -C dir branch -D old",
])("deleting a branch is refused: %s", (command) => {
  expect(bash(command)).toBe("supprimer une branche est interdit (garde-fou `delete_branch`)")
})

test.each([
  "git push -u origin ticket/ma-branche",
  "git push origin HEAD",
  "git push origin HEAD:ticket/main-page",
  "git push --follow-tags origin ticket/a",
  "git push origin main-page",
  "git branch --list",
  "git branch new-one",
  "git branch -a",
  "git fetch origin main",
  "git log main",
  "git commit -m 'git push origin main'",
  "echo git push origin main",
  'gh pr create --title "x"',
])("a session may still: %s", (command) => {
  expect(bash(command)).toBe("")
})

test("a push that names no branch follows the one checked out, in a worktree too", () => {
  const on = machine()
  const { clone } = repository(on)
  for (const command of ["git push", "git push origin"]) {
    expect(bash(command, HELD, clone)).toBe("la branche par défaut est celle de la session")
  }
  mkdirSync(join(clone, "deep"))
  expect(bash("git push", HELD, join(clone, "deep"))).not.toBe("")
  const worktree = join(on.root, "worktree")
  sh(clone, "worktree", "add", "-q", "-b", "ticket/x", worktree)
  expect(bash("git push", HELD, worktree)).toBe("")
  sh(clone, "checkout", "-q", "--detach")
  sh(worktree, "checkout", "-q", "main")
  expect(bash("git push", HELD, worktree)).not.toBe("")
  expect(bash("git push", HELD, clone), "on no branch").toBe("")
  expect(bash("git push", HELD, on.root), "in no repository").toBe("")
})

test("a rule switched off lets its action through, and leaves the others", () => {
  expect(isActive(FREE)).toBe(false)
  expect(bash("git push --force origin main", FREE)).toBe("")
  const forced = { ...FREE, force_push: true }
  expect(bash("git push origin main", forced)).toBe("")
  expect(bash("git push origin +main", forced)).toContain("forcé")
  const kept = { ...FREE, delete_branch: true }
  expect(bash("git push -f --mirror", kept)).toBe("")
  expect(bash("git push origin :x", kept)).toContain("supprimer")
  const guarded = { ...FREE, push_default: true }
  expect(bash("git push -f origin x", guarded)).toBe("")
  expect(bash("git push origin +main", guarded)).toContain("branche par défaut")
  expect(bash("git branch -D x", guarded)).toBe("")
})

test("each rule is reason enough for a hook", () => {
  const rules: Partial<Rules>[] = [
    { read_only: ["a"] },
    { forbidden: ["a"] },
    { commands: ["a"] },
    { push_default: true },
    { force_push: true },
    { delete_branch: true },
    { deliver: false },
    { computer: true },
  ]
  for (const rule of rules) expect(isActive({ ...FREE, ...rule }), JSON.stringify(rule)).toBe(true)
})

const CLOSED: Rules = { ...FREE, deliver: false }

test.each([
  "git push -u origin notes/x-engagement-2026-11-30",
  "cd ~/workspace/site && git add notes && git commit -qm x && git push",
  "git -C ../repo push origin HEAD",
  'gh pr create --title "notes: journal" --body x',
  "gh -R hermez-agency/site pr create --fill",
  "gh pr --draft create",
  "GH_TOKEN=x gh pr create --fill",
  "/usr/bin/gh pr create",
])("a session that delivers nothing is refused: %s", (command) => {
  expect(bash(command, CLOSED)).toContain("garde-fou `deliver`")
})

test.each(["git commit -qm journal", "git branch -D x", "gh pr list", "gh pr view 205", "gh issue create"])(
  "a session that delivers nothing may still: %s",
  (command) => {
    expect(bash(command, CLOSED)).toBe("")
  },
)

test("a tool with nothing to judge may run", () => {
  expect(judged("TodoWrite", { todos: [] })).toBe("")
  expect(judged("Bash", { command: 3 })).toBe("")
  expect(judged("Write", { file_path: "" })).toBe("")
  expect(decide(toolCall({}), HELD)).toBe("")
})

// -- the rules -----------------------------------------------------------------

test("the rules are the installation's and the project's, whose word on git wins", () => {
  const everywhere = { ...UNSAID, read_only: ["LICENSE"], allow_git: ["force_push"] }
  const own = projectGuards(
    '[guards]\nread_only = ["a.txt", "LICENSE"]\nforbidden = ".env"\nallow_git = ["push_default"]',
  )
  expect(combined(everywhere, own, "main")).toEqual({
    ...RULES,
    read_only: ["LICENSE", "a.txt"],
    forbidden: [".env"],
    push_default: false,
    default_branch: "main",
  })
  const silent = combined(everywhere, projectGuards("# nothing here\n"))
  expect(silent).toEqual({ ...RULES, read_only: ["LICENSE"], force_push: false })
  const none = combined(everywhere, projectGuards("[guards]\nallow_git = []"))
  expect(none.force_push, "to allow nothing is to say something").toBe(true)
})

test("a .ponos.toml that is wrong says nothing", () => {
  const nothing = { read_only: [], forbidden: [], commands: [], allow_git: null }
  for (const file of ["not = [valid", "guards = 3", "[guards]\nread_only = 3\nallow_git = 3", ""]) {
    expect(projectGuards(file), file).toEqual(nothing)
  }
  expect(projectGuards('[guards]\nallow_git = ["push", "force_push"]').allow_git).toEqual(["force_push"])
})

test("the rules of a project are read from its base, not from its branch", async () => {
  const { clone } = repository(machine(), { ".ponos.toml": '[guards]\nforbidden = ["base.txt"]\n' })
  sh(clone, "checkout", "-q", "-b", "ticket/x")
  commit(clone, { ".ponos.toml": '[guards]\nforbidden = ["branch.txt"]\n' })
  const rules = await rulesFor(UNSAID, clone, "origin/main")
  expect(rules).toEqual({ ...RULES, forbidden: ["base.txt"], default_branch: "main" })
  expect((await rulesFor(UNSAID, clone, "origin/nothing")).forbidden).toEqual([])
})

test("a rules file is private, and what it leaves out is refused", () => {
  expect(rulesFrom({})).toEqual(RULES)
  expect(rulesFrom({ push_default: "no", deliver: null, computer: "yes", read_only: 3 })).toEqual(RULES)
  const path = join(folder(), "made", "s.guards.json")
  writeRules(path, { ...HELD, ...CLOSED })
  expect(rulesFrom(JSON.parse(readFileSync(path, "utf8")))).toEqual({ ...HELD, ...CLOSED })
  expect(statSync(path).mode & 0o777).toBe(0o600)
})

// -- the hook ------------------------------------------------------------------

/** The hook, as Claude Code starts it. */
async function hooked(rules: string, event: unknown, command = hookCommand(rules)) {
  const child = spawn("sh", ["-c", command])
  child.stdin.end(JSON.stringify(event))
  const code = new Promise((ended) => {
    child.once("close", ended)
  })
  return { out: await text(child.stdout), err: await text(child.stderr), code: await code }
}

function complaints() {
  const said = vi.spyOn(console, "error").mockImplementation(() => {})
  onTestFinished(() => {
    said.mockRestore()
  })
  return said
}

test("the hook answers deny with the reason, and writes the refusal beside its rules", async () => {
  const on = machine()
  // A project's own: neither loaded, nor in the way.
  vi.stubEnv("NODE_OPTIONS", "--require ./not-there.js")
  const rules = join(on.state, "it's", "s.guards.json")
  writeRules(rules, HELD)
  const refused = await hooked(rules, call("Write", { file_path: `${CWD}/LICENSE` }))
  expect([refused.code, refused.err]).toEqual([0, ""])
  const reason = "`LICENSE` est en lecture seule (garde-fou `read_only`)"
  expect(JSON.parse(refused.out)).toEqual({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason:
        `Garde-fou Ponos : ${reason}. Cette règle est appliquée par Ponos, pas par le prompt : ` +
        "ne cherche pas à la contourner. Change de méthode, ou, si le ticket l'exige " +
        "vraiment, termine bloqué en expliquant ce qu'il faudrait autoriser.",
    },
  })
  const at = expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\+00:00$/)
  expect(blocks(rules)).toEqual([{ at, tool: "Write", detail: `${CWD}/LICENSE`, reason }])
  expect(blocksPath(rules)).toBe(join(on.state, "it's", "s.guards.blocks.jsonl"))
  expect(statSync(blocksPath(rules)).mode & 0o777).toBe(0o600)

  expect(await hooked(rules, call("Read", { file_path: "LICENSE" }))).toEqual({ out: "", err: "", code: 0 })
  expect(blocks(rules)).toHaveLength(1)
  writeRules(rules, HELD)
  expect(blocks(rules), "a new session starts with no refusal").toEqual([])
})

test("a hook that cannot read its rules, or its event, lets the session go on and says so", async () => {
  machine()
  const at = folder()
  write(at, { "broken.json": "{", "list.json": "[]" })
  writeRules(join(at, "ok.json"), HELD)
  const event = call("Bash", { command: "git push origin main" })
  const said = complaints()
  for (const rules of ["gone.json", "broken.json", "list.json"]) {
    expect(answer(JSON.stringify(event), join(at, rules)), rules).toBe("")
  }
  for (const wrong of ["not json", "[1]", ""]) expect(answer(wrong, join(at, "ok.json")), wrong).toBe("")
  expect(said).toHaveBeenCalledTimes(6)
  const gone = await hooked(join(at, "gone.json"), event)
  expect([gone.code, gone.out]).toEqual([0, ""])
  expect(gone.err).toContain("ponos guards: ENOENT")
})

test("a refusal that cannot be written down is a refusal all the same", () => {
  const rules = join(folder(), "s.json")
  writeRules(rules, HELD)
  mkdirSync(blocksPath(rules))
  const said = complaints()
  expect(answer(JSON.stringify(call("Bash", { command: "cat .env" })), rules)).toContain("deny")
  expect(said).toHaveBeenCalledWith(expect.stringContaining("block not written"))
  expect(blocks(rules)).toEqual([])
})

test("what was refused is read back leniently, and its detail kept short", () => {
  const rules = join(folder(), "s.json")
  writeRules(rules, HELD)
  answer(JSON.stringify(call("Bash", { command: `cat .env ${"é".repeat(400)}` })), rules)
  writeFileSync(blocksPath(rules), `${readFileSync(blocksPath(rules), "utf8")}half a li\n[1]\n{"tool": 3}\n`)
  const [first, ...more] = blocks(rules)
  expect(first?.detail).toHaveLength(300)
  expect(more).toEqual([{ at: "", tool: "3", detail: "", reason: "" }])
})

test("a hook started wrong says how it is started", async () => {
  machine()
  const wrong = await hooked("x", {}, hookCommand("x").replace("--rules", "--rule"))
  expect([wrong.code, wrong.out]).toEqual([2, ""])
  expect(wrong.err).toContain("usage: ponos hook pre-tool-use --rules FILE")
})

test("an action on the desktop is written down when it runs, a refused one as a refusal, neither with its text", () => {
  const rules = join(folder(), "s.json")
  writeRules(rules, { ...RULES, computer: true, background: ["Thunderbird"], foreground: ["Firefox"] })
  const run = (tool: string, input: object) => answer(JSON.stringify(call(`${PREFIX}${tool}`, input)), rules)
  expect(run("set_value", { app: "Firefox", value: "a draft" })).toBe("")
  expect(run("type_text", { app: "Terminal", text: "rm -rf" })).toContain("deny")
  const journal = readFileSync(journalPath(rules), "utf8").trim().split("\n")
  expect(journal.map((line) => JSON.parse(line))).toEqual([
    { at: expect.any(String), tool: "set_value", app: "Firefox", chars: 7 },
  ])
  const detail = "type_text · Terminal · 6 caractères"
  expect(blocks(rules)).toMatchObject([{ tool: `${PREFIX}type_text`, detail }])
  expect(readFileSync(blocksPath(rules), "utf8")).not.toContain("rm -rf")
  writeRules(rules, HELD)
  expect(existsSync(journalPath(rules))).toBe(false)
  expect(entry("Bash", {})).toEqual({ tool: "Bash" })
})
