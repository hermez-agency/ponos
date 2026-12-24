/* An image, a file or a PDF a page carried when it was imported, as its line
 * names it: « [image attached to the ticket: capture.png (… block <id>)] ».
 *
 * The line carries no address but the block holding the file, which
 * `/api/files/<block>` serves from the files kept beside `ponos.db`. The word
 * before « block » names where the page came from, and is not read.
 *
 * Imports nothing, so that `node --test` reads it as it stands. */
const ATTACHED =
  /^\[(image|file|pdf) attached to the ticket(?:: (.*))? \((?:\S+ )?block ([0-9a-f]{32})\)\]$/

export interface AttachedLine {
  file: "image" | "file" | "pdf"
  label: string
  block: string
}

/** What a line of a ticket's page names, or null when it is a line like any other. */
export function attachedLine(line: string): AttachedLine | null {
  const read = ATTACHED.exec(line)
  return read ? { file: read[1] as AttachedLine["file"], label: read[2] ?? "", block: read[3] } : null
}
