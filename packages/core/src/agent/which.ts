import { accessSync, constants, statSync } from "node:fs"
import { delimiter, join } from "node:path"

/** Where the command is in the `PATH`, or "". */
export function which(command: string, path = process.env["PATH"] ?? ""): string {
  const places = command.includes("/") ? [command] : path.split(delimiter).map((folder) => join(folder || ".", command))
  return places.find(isExecutable) ?? ""
}

function isExecutable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}
