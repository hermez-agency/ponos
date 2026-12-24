/**
 * What the daemon says of itself. One door, for `ponos.log` and its masking to be put
 * behind it (PON-877); until then, the standard error the journal keeps.
 */

export const log = {
  info: (message: string): void => console.error(message),
  warning: (message: string): void => console.error(`warning: ${message}`),
  error: (message: string): void => console.error(`error: ${message}`),
}
