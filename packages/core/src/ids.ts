/**
 * One spelling of a page identifier, whoever wrote it — `ids.py`.
 *
 * The board hands the same page back dashed in one answer and bare in the next,
 * a URL ends with it, a person pastes either. Every comparison, key and file
 * name is made on the bare form — thirty-two hexadecimal characters, no dashes —
 * so that one page is never two.
 */

/** A page identifier without its dashes, nor the spaces around it. */
export function bare(identifier: string | null | undefined): string {
  return (identifier ?? "").replaceAll("-", "").trim()
}
