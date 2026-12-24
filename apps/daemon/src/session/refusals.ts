/**
 * The ends of a session that say nothing of its ticket: the quota spent, the sign-in gone,
 * the API away — what `credits.py` and `resources.py` read of what the CLI said, which is the
 * only place it is ever said.
 */

/** In seconds. Waking up too early costs one session that dies at once; too late, an idle board. */
const BLIND_WAIT = 15 * 60
/**
 * A window lasts hours, not days: a moment further off is a clock that disagrees or a message
 * whose format changed, and neither may put a runner to sleep for good.
 */
export const LONGEST_WAIT = 6 * 3600

const SPENT = /usage limit reached|credit balance is too low/i
/** No clock ends this one: somebody has to run `claude login`. */
const SIGNED_OUT = /failed to authenticate|oauth session expired|oauth token has expired/i
/** `Claude AI usage limit reached|1758031200`: not before that moment. */
const UNTIL = /limit reached\s*\|\s*(\d{9,})/
/** In seconds it is the year 5138, in milliseconds March 1973: no reset is either. */
const MILLISECONDS = 1e11

const API_CUT = new RegExp(
  [
    "EAI_AGAIN|ECONNRESET|ENOTFOUND|ETIMEDOUT|ECONNABORTED|EHOSTUNREACH|ENETUNREACH",
    String.raw`can'?t reach the API server|unable to connect to api|connection error`,
    String.raw`overloaded_error|\boverloaded\b|API Error:?\s*\(?5\d\d`,
    String.raw`(?:status|error|code)\W{0,3}5(?:0[0234]|29)\b|socket hang up`,
  ].join("|"),
  "i",
)

const now = (): number => Date.now() / 1000

/** When the credits come back, in seconds since the epoch; 0 for any other way to end. */
export function quotaReturns(text: string): number {
  if (!SPENT.test(text)) return 0
  const said = UNTIL.exec(text)?.[1]
  if (!said) return now() + BLIND_WAIT
  const until = Number(said) > MILLISECONDS ? Number(said) / 1000 : Number(said)
  return Math.min(until, now() + LONGEST_WAIT)
}

export function isSignedOut(text: string): boolean {
  return SIGNED_OUT.test(text)
}

/** The network or the API being away: a later try may well work, unlike a refusal or a question. */
export function isApiCut(text: string): boolean {
  return API_CUT.test(text)
}
