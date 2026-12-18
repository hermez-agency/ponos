/*
 * The logo — Ponos, the appliance, and nothing else.
 *
 * It used to be a robot's head with a flame on it: a dark visor, two eyes
 * that glow, the drawing every agent has. The logo is now a small machine
 * with a liquid crystal display — an orange shell, a screen in its dark
 * frame, a lamp, and a face in pixels, dark on a grey-green ground. One
 * version and no theme: the shell is the same orange on a light page and a
 * dark one, and the screen stays the clear one, which is what makes the mark.
 * (The robot, on a dark page, lights its screen from behind instead —
 * `ponos-robot.js`; a logo is an object, and an object does not change.)
 *
 * Three drawings, all written out by `node scripts/mascot.mjs`:
 *
 *   HEAD        the logo: flat, a few plain details — the shell's edge, the
 *               frame's lip, the shadow of the pixels, the glare on the glass;
 *   SMALL_HEAD  at SMALL pixels and under (a tab's favicon), where a pixel of
 *               the 15 × 9 grid is less than one of the screen's: the shell,
 *               the screen, the lamp, and two eyes on a 7 × 4 grid — the robot's own
 *               SMALL rule. `small: 'auto'` holds both and lets a media query
 *               pick, so an <img> of `logo.svg` is right at any size;
 *   icon()      the app's icon, the one a dock, a launcher and a home screen
 *               show: the same appliance in matter — a moulded shell, a
 *               screen set in, a glass over it, a lamp that glows. An icon is
 *               an object among others' objects, and there the flat one
 *               looks unfinished. Only there: everything a page draws is flat.
 */

/* At this width and under, in CSS pixels, the simple head is drawn. */
export const SMALL = 32;

const IDLE = ['', '', '...##.....##...', '...##.....##...', '...##.....##...', '', '.....#...#.....', '......###......', ''];
const TINY = ['', '.##.##.', '.##.##.', ''];

/* A grid as one path: `lit` picks the cells of `rows` that are on, or every
   cell of the grid without it (the unlit crystals, which still show). */
function cells(rows, cols, count, x, y, pitch, side, lit = true) {
  const inset = (pitch - side) / 2;
  const at = (n) => Number(n.toFixed(2));
  let d = '';
  for (let j = 0; j < count; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      if (lit && !'#1'.includes((rows[j] || '')[i] || '.')) continue;
      d += `M${at(x + i * pitch + inset)} ${at(y + j * pitch + inset)}h${side}v${side}h-${side}z`;
    }
  }
  return d;
}

const FACE = cells(IDLE, 15, 9, 22.5, 25.5, 5, 4.3);
const GRILLE = [0, 1, 2, 3, 4].map((i) => [0, 1].map((j) =>
  `<circle cx="${Number((21 + i * 5.2).toFixed(1))}" cy="${Number((97.4 + j * 5.2).toFixed(1))}" r="1.35" fill="#BF4A02"/>`).join('')).join('\n');

export const HEAD = `<rect x="4" y="9" width="112" height="107" rx="26" fill="#BF4A02"/>
<rect x="4" y="4" width="112" height="107" rx="26" fill="#E8611A"/>
<path d="M30 8.5H74" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".38"/>
<rect x="10.5" y="12.5" width="99" height="75" rx="15.5" fill="#BF4A02"/>
<rect x="13" y="15" width="94" height="70" rx="13" fill="#14181F"/>
<rect x="18" y="20" width="84" height="60" rx="8" fill="#C8D1B4"/>
<path d="${cells([], 15, 9, 22.5, 25.5, 5, 4.3, false)}" fill="#1E281C" opacity=".07"/>
<path transform="translate(1.3 1.6)" d="${FACE}" fill="#1E281C" opacity=".16"/>
<path d="${FACE}" fill="#1E281C"/>
<path d="M18 28a8 8 0 0 1 8-8h68a8 8 0 0 1 8 8c0-2.800-3.600-4.200-8-4.200H26c-4.400 0-8 1.400-8 4.200z" fill="#000" opacity=".2"/>
<path d="M18 28a8 8 0 0 1 8-8h32L36 80H26a8 8 0 0 1-8-8zM62 20h9L49 80h-9z" fill="#fff" opacity=".13"/>
${GRILLE}
<circle cx="98" cy="100" r="5.600" fill="#BF4A02"/>
<circle cx="98" cy="100" r="3.600" fill="#FFE1CC"/>
<circle cx="96.800" cy="98.800" r="1.100" fill="#fff"/>`;

export const SMALL_HEAD = `<rect x="4" y="4" width="112" height="112" rx="26" fill="#E8611A"/>
<rect x="14" y="16" width="92" height="64" rx="10" fill="#C8D1B4"/>
<path d="${cells(TINY, 7, 4, 21.5, 26, 11, 9.6)}" fill="#1E281C"/>
<circle cx="95" cy="98" r="7" fill="#FFE1CC"/>`;

/** The logo as an SVG file, on its 120 × 120 grid, on a transparent ground. */
export function logo({ small = 'auto', title = 'Ponos' } = {}) {
  const head = small === 'auto'
    ? `<style>.small { display: none; } @media (max-width: ${SMALL}px) { .small { display: inline; } .head { display: none; } }</style>
<g class="head">
${HEAD}
</g>
<g class="small">
${SMALL_HEAD}
</g>`
    : (small ? SMALL_HEAD : HEAD);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" role="img">
<title>${title}</title>
${head}
</svg>
`;
}

/* The name, in the heavy pixel face, moulded into the chin of the icon. */
const BOLD = {
  P: ['111110', '110011', '110011', '111110', '110000', '110000', '110000'],
  O: ['011110', '110011', '110011', '110011', '110011', '110011', '011110'],
  N: ['110011', '111011', '111011', '110111', '110111', '110011', '110011'],
  S: ['011111', '110000', '110000', '011110', '000011', '000011', '111110'],
};
const NAME = Array.from({ length: 7 }, (_, j) => 'PONOS'.split('').map((letter) => BOLD[letter][j]).join('0'));

/**
 * The app's icon, on a 512 grid: the appliance in matter. `small` is for 64
 * pixels and under — the 7 × 4 face, a bigger lamp, no name; `shadow` leaves
 * room under it for the shadow it casts (a launcher draws the icon on its own
 * ground), and without it the shell fills the square to its edges, for the
 * platforms that cut or frame an icon themselves.
 */
export function icon({ small = false, shadow = true, title = 'Ponos' } = {}) {
  const face = small
    ? [cells(TINY, 7, 4, 109, 124, 42, 36.5), cells([], 7, 4, 109, 124, 42, 36.5, false)]
    : [cells(IDLE, 15, 9, 106, 118, 20, 17.2), cells([], 15, 9, 106, 118, 20, 17.2, false)];
  const name = small ? '' : `<path transform="translate(0 1.6)" d="${cells(NAME, 34, 7, 70, 408, 5.4, 4.7)}" fill="#FFC49A" opacity=".55"/>
  <path d="${cells(NAME, 34, 7, 70, 408, 5.4, 4.7)}" fill="#8A3303" opacity=".8"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${shadow ? '-32 -20 576 576' : '0 0 512 512'}" role="img">
<title>${title}</title>
<defs>
  <linearGradient id="shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF9A52"/><stop offset=".38" stop-color="#E8611A"/><stop offset="1" stop-color="#AE4008"/></linearGradient>
  <radialGradient id="light" cx="28%" cy="6%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <linearGradient id="rim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".25" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient>
  <linearGradient id="lip" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7A2C00"/><stop offset="1" stop-color="#FFB583"/></linearGradient>
  <linearGradient id="frame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#08090d"/><stop offset="1" stop-color="#262b36"/></linearGradient>
  <linearGradient id="lcd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#CBD4B6"/><stop offset="1" stop-color="#B7C2A0"/></linearGradient>
  <linearGradient id="sunk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c2416" stop-opacity=".5"/><stop offset=".16" stop-color="#1c2416" stop-opacity="0"/></linearGradient>
  <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".5" stop-color="#fff" stop-opacity=".05"/></linearGradient>
  <radialGradient id="lamp" cx="38%" cy="32%" r="70%"><stop offset="0" stop-color="#FFE7B0"/><stop offset="1" stop-color="#FFB02E"/></radialGradient>
  <clipPath id="in-shell"><rect width="512" height="512" rx="116"/></clipPath>
  <clipPath id="in-lcd"><rect x="88" y="90" width="336" height="236" rx="20"/></clipPath>
  <clipPath id="in-frame"><rect x="66" y="68" width="380" height="280" rx="46"/></clipPath>
  <filter id="cast" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="16" stdDeviation="8" flood-color="#0b1020" flood-opacity=".4"/></filter>
  <filter id="soft"><feGaussianBlur stdDeviation="2.2"/></filter>
  <filter id="glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="11"/></filter>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .55 -.18"/></filter>
</defs>
<g${shadow ? ' filter="url(#cast)"' : ''}><rect width="512" height="512" rx="116" fill="url(#shell)"/></g>
<g clip-path="url(#in-shell)">
  <rect width="512" height="512" fill="url(#light)"/>
  ${small ? '' : '<rect width="512" height="512" filter="url(#grain)" opacity=".5"/>'}
  <rect x="3" y="3" width="506" height="506" rx="113" fill="none" stroke="url(#rim)" stroke-width="6"/>
</g>
<rect x="54" y="56" width="404" height="304" rx="58" fill="url(#lip)"/>
<rect x="62" y="64" width="388" height="288" rx="50" fill="url(#frame)"/>
<rect x="88" y="90" width="336" height="236" rx="20" fill="url(#lcd)"/>
<g clip-path="url(#in-lcd)">
  <path d="${face[1]}" fill="#1E281C" opacity=".055"/>
  <path transform="translate(4 5)" d="${face[0]}" fill="#1E281C" opacity=".22" filter="url(#soft)"/>
  <path d="${face[0]}" fill="#1B2419" opacity=".93"/>
  <rect x="88" y="90" width="336" height="236" fill="url(#sunk)"/>
</g>
<rect x="88" y="90" width="336" height="236" rx="20" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="2"/>
<g clip-path="url(#in-frame)">
  <path d="M66 68H330L150 348H66Z" fill="url(#glass)"/>
  <path d="M350 68H392L212 348H170Z" fill="#fff" opacity=".045"/>
</g>
<rect x="63" y="65" width="386" height="286" rx="49" fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="2"/>
${name}
<circle cx="420" cy="428" r="${small ? 30 : 22}" fill="url(#lip)"/>
<circle cx="420" cy="428" r="${small ? 24 : 17}" fill="#0c0d10"/>
<circle cx="420" cy="428" r="24" fill="#FFB02E" opacity=".7" filter="url(#glow)"/>
<circle cx="420" cy="428" r="${small ? 20 : 14}" fill="url(#lamp)"/>
<ellipse cx="415" cy="422" rx="${small ? 8 : 5.5}" ry="${small ? 5 : 3.5}" fill="#fff" opacity=".8"/>
</svg>
`;
}
