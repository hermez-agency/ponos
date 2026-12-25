/** What a page is asked, as the page runs it: text, since no type of ours holds in there. */

/** What a page says of its sign-in form; the fields it found are marked `data-ponos-login`. */
export interface Form {
  password: boolean
  user: boolean
  otp: boolean
  captcha: boolean
  errors: string
}

export const FORM = `(() => {
  const visible = (e) => {
    const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
      && !e.disabled && !e.readOnly;
  };
  document.querySelectorAll('[data-ponos-login]').forEach((e) => e.removeAttribute('data-ponos-login'));
  const inputs = [...document.querySelectorAll('input')].filter(visible);
  const pass = inputs.find((e) => e.type === 'password');
  const texty = (e) => ['text', 'email', 'tel', ''].includes((e.getAttribute('type') || '').toLowerCase());
  let candidates = inputs.filter((e) => texty(e) && (!pass || !pass.form || e.form === pass.form));
  if (pass) candidates = candidates.filter((e) => e.compareDocumentPosition(pass) & Node.DOCUMENT_POSITION_FOLLOWING);
  const words = (e) => [e.autocomplete, e.name, e.id, e.type, e.placeholder, e.getAttribute('aria-label')].join(' ').toLowerCase();
  const otp = (e) => e.autocomplete === 'one-time-code' || /otp|totp|2fa|mfa|one.?time|verif|passcode/.test(words(e));
  const score = (e) => (/user|mail|login|identifiant|account|compte/.test(words(e)) ? 2 : 0);
  candidates = candidates.filter((e) => !otp(e));
  const user = candidates.map((e, i) => [score(e), i, e]).sort((a, b) => b[0] - a[0] || b[1] - a[1]).map((x) => x[2])[0];
  if (pass) pass.setAttribute('data-ponos-login', 'password');
  if (user) user.setAttribute('data-ponos-login', 'user');
  const captcha = !!document.querySelector(
    'iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="turnstile"], iframe[src*="captcha"], '
    + '.g-recaptcha, .h-captcha, .cf-turnstile, [data-sitekey]');
  const errors = [...document.querySelectorAll('[role=alert], .error, .alert, .flash, [aria-live=assertive]')]
    .filter(visible).map((e) => e.innerText.trim()).filter(Boolean).join(' ').slice(0, 300);
  return {password: !!pass, user: !!user, otp: inputs.some(otp), captcha, errors};
})()`

/** What the password fields hold, to be masked in all that is read of the page. */
export const PASSWORDS = `[...document.querySelectorAll('input[type=password]')]
  .map((e) => e.value).filter((v) => v && v.length >= 4)`
