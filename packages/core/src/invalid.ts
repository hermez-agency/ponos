/**
 * A value somebody gave, refused in words they can act on — what the Python's `ValueError`
 * is to its console. `field` names the field of the form it is about, when it is one's.
 */
export class Invalid extends Error {
  readonly field: string

  constructor(message: string, field = "") {
    super(message)
    this.field = field
  }
}
