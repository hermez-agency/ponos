/** The Python this rewrite is held to, asked the same thing — `python_side.py`. */

import { execFileSync } from "node:child_process"
import { existsSync } from "node:fs"
import { delimiter, join, resolve } from "node:path"

const VENV = resolve(import.meta.dirname, "../../../.venv/bin/python")
const NAMED = process.env["PONOS_PYTHON"] ?? (existsSync(VENV) ? VENV : "python3")
// Found before a case gives itself a `PATH` of its own.
export const PYTHON = NAMED.includes("/")
  ? NAMED
  : (process.env["PATH"] ?? "")
      .split(delimiter)
      .map((folder) => join(folder, NAMED))
      .find((path) => existsSync(path)) ?? NAMED

export function python(command: string, asked: unknown): unknown {
  const said = execFileSync(PYTHON, [join(import.meta.dirname, "python_side.py"), command], {
    input: JSON.stringify(asked),
    encoding: "utf8",
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
  })
  return JSON.parse(said)
}
