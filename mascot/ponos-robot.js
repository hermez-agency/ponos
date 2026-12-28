/*
 * <ponos-robot> — Ponos, the robot and the product, as a Web Component.
 *
 * Ponos is the Greek god of toil: the robot is the one who does the tedious
 * part of a ticket in your place, and the product carries his name. What
 * machines address keeps the old one — the command, the package and this
 * element's tag are ponos, and the tag stays `ponos-robot` so
 * that no page embedding it breaks.
 *
 * The landing page is one static file with no build step, so the mascot is
 * vanilla JavaScript rather than React: it has to load the way the page does,
 * from a <script> tag. It is also the single source of the drawing — the
 * standalone SVG, the Open Graph image and the sheet of states are all written
 * from this module by `node scripts/mascot.mjs`, never drawn twice. The app's
 * icon is not the robot: it is the logo, `ponos-logo.js` beside this file.
 * Nothing here touches the DOM at import time, so Node can import it.
 *
 * The robot is a small appliance and nothing else — the very one of the logo:
 * an orange shell, a screen set in a dark frame, a lamp. The screen is a
 * liquid crystal display, and that is the point of the drawing: every agent
 * has a black visor with eyes that glow, and an LCD is the opposite — dark
 * pixels on a grey-green ground, the unlit ones still showing through. It is
 * the screen of a pager, a watch, a till: of machines that work while nobody
 * looks at them. On a dark page the screen is backlit instead, the same
 * pixels lit on a night ground, so that it does not shine out of the page.
 *
 * A face is therefore a grid, 15 by 9, and a state a short film of grids
 * played one frame at a time, as a real LCD would — nothing slides, nothing
 * eases. Flat still: two oranges, no gradient, no blur. The details (the
 * shell's edge, the frame's lip, the shadow a pixel casts on the back of the
 * screen, the glare on its glass) are plain shapes.
 *
 * Two tables make the robot, and extending it means adding a row to one of
 * them, never copying the drawing:
 *
 *   PALETTES     the colours, as CSS variables (--robot-body, --robot-pixel…),
 *                for a light and a dark background;
 *   STATES       each reaction: its frames on the screen, its frames on the
 *                simple head, how long a frame holds, and which part gets
 *                which style (the lamp's colour, mostly).
 *
 *   <script src="mascot/ponos-robot.js" type="module"></script>
 *   <ponos-robot state="thinking" theme="dark" size="96"></ponos-robot>
 *
 * Attributes: `state` (a key of STATES, idle by default), `theme` (light,
 * dark, or auto — the default, which follows prefers-color-scheme),
 * `size` (pixels; without it the robot takes the width of its container),
 * `still` (hold the pose, never move nor blink — what a list of a hundred
 * robots asks for, where only the ones that are doing something should look
 * like it), `detail` (the full drawing whatever the size — for a mark, which
 * is the logo and has to look like it even at 28 pixels).
 *
 * The web console bundles this very file rather than a copy of it: a hundred
 * robots on one board is a hundred shadow roots, so they share one stylesheet
 * and clone one parsed drawing instead of each parsing their own.
 *
 * Most of those robots are drawn at 16 to 32 pixels — a card, a toast, the
 * bar. At SMALL pixels wide and under, a pixel of the 15 × 9 grid is less
 * than one of the screen's: the robot is the logo's simple head — the shell,
 * the screen above a chin, the lamp, and a 7 × 4 grid where two eyes still
 * say the state. It is a CSS query, not an
 * attribute, so nobody has to remember to ask for it.
 */

/* The shell is the same orange on both grounds; the screen is what turns. */
const SHELL = {
  '--robot-body': '#E8611A',
  '--robot-body-shade': '#BF4A02',
  '--robot-led': '#FFE1CC',
  '--robot-led-ok': '#4ADE80',
  '--robot-led-bad': '#F0412B',
  '--robot-led-off': '#7A3206',
};

export const PALETTES = {
  light: {
    ...SHELL,
    '--robot-bezel': '#14181F',
    '--robot-screen': '#C8D1B4',
    '--robot-pixel': '#1E281C',
    '--robot-ghost': '.07',
    '--robot-cast': '.16',
    '--robot-glare': '.13',
    '--robot-dim': '.2',
  },
  dark: {
    ...SHELL,
    '--robot-bezel': '#04060B',
    '--robot-screen': '#0B1222',
    '--robot-pixel': '#C8D1B4',
    '--robot-ghost': '.05',
    '--robot-cast': '0',
    '--robot-glare': '.045',
    '--robot-dim': '.5',
  },
};

/* At this width and under, in CSS pixels, the simple head is drawn — the
   logo's threshold, `SMALL` in ponos-logo.js. */
const SMALL = 32;

/* The two grids, in the drawing's units: where the first cell sits, the pitch
   of a cell, and the side of the square lit inside it. */
const FULL = { cols: 15, rows: 9, x: 22.5, y: 25.5, pitch: 5, lit: 4.3 };
const TINY = { cols: 7, rows: 4, x: 21.5, y: 26, pitch: 11, lit: 9.6 };

/* A frame is its rows, top to bottom, `#` for a lit cell; a short or missing
   row is an empty one. One path for the whole frame: a board draws a hundred
   robots, and a rect per pixel would be ten thousand nodes. */
function pixels(frame, grid) {
  const inset = (grid.pitch - grid.lit) / 2;
  const at = (n) => Number(n.toFixed(2));
  let d = '';
  for (let j = 0; j < grid.rows; j += 1) {
    for (let i = 0; i < grid.cols; i += 1) {
      if ((frame[j] || '')[i] !== '#') continue;
      d += `M${at(grid.x + i * grid.pitch + inset)} ${at(grid.y + j * grid.pitch + inset)}h${grid.lit}v${grid.lit}h-${grid.lit}z`;
    }
  }
  return d;
}

const row = (frame, j, cells) => Array.from({ length: FULL.rows }, (_, n) => (n === j ? cells : frame[n] || ''));
const shift = (frame, dx, dy) => Array.from({ length: FULL.rows }, (_, j) => {
  const cells = (frame[j - dy] || '').padEnd(FULL.cols, '.');
  return dx > 0 ? '.'.repeat(dx) + cells.slice(0, FULL.cols - dx) : cells.slice(-dx) + '.'.repeat(-dx);
});

const IDLE = ['', '', '...##.....##...', '...##.....##...', '...##.....##...', '', '.....#...#.....', '......###......', ''];
const WINK = ['', '', '', '', '...##.....##...', '', '.....#...#.....', '......###......', ''];
const AHEAD = ['', '....##.....##..', '....##.....##..', '....##.....##..', '', '', '', '', ''];
const ASIDE = ['', '..##.....##....', '..##.....##....', '..##.....##....', '', '', '', '', ''];
const gaze = (cells) => ['', '', '', cells, cells, '', '', '......###......', ''];
const GLAD = ['', '', '....#.....#....', '...#.#...#.#...', '', '', '....#.....#....', '.....#####.....', ''];
const CROSS = ['', '', '..#.#.....#.#..', '...#.......#...', '..#.#.....#.#..', '', '......###......', '.....#...#.....', ''];
const SHUT = ['', '', '', '', '..###.....###..', '', '', '', ''];
const dots = (cells) => ['', '', '', '', cells, cells, '', '', ''];

/*
 * The reactions. Each is a label, what it means on the board, its `frames`
 * (the film on the screen — the first one is the pose, what stays when
 * prefers-reduced-motion or `still` stops the film), its `tiny` frames (the
 * same on the simple head), `step` (seconds a frame holds), an optional
 * `wink` (the frame the component flashes at random moments, so that a robot
 * at rest does not blink on the beat) and its `tinyWink`, and a map of
 * selector → CSS declarations for what the state changes off the screen.
 * `animation` names keyframes from KEYFRAMES without their prefix.
 */
export const STATES = {
  idle: {
    label: 'Idle',
    means: 'waiting for a ticket',
    step: 0.42,
    frames: [IDLE],
    wink: WINK,
    tiny: [['', '.##.##.', '.##.##.', '']],
    tinyWink: ['', '', '.##.##.', ''],
    layers: {},
  },
  thinking: {
    label: 'Thinking',
    means: 'a ticket is in progress',
    step: 0.42,
    frames: [
      row(AHEAD, 7, '......###......'), row(ASIDE, 7, '.......#.......'), row(ASIDE, 7, '......##.......'),
      row(ASIDE, 7, '......###......'), row(AHEAD, 7, '.......#.......'), row(AHEAD, 7, '......##.......'),
    ],
    tiny: [['..##.##', '..##.##', '', ''], ['..##.##', '..##.##', '', ''], ['##.##..', '##.##..', '', ''], ['##.##..', '##.##..', '', '']],
    layers: {},
  },
  working: {
    label: 'Working',
    means: 'Claude Code is at it',
    step: 0.42,
    frames: [
      gaze('..###.....###..'), gaze('.###.....###...'), gaze('..###.....###..'), gaze('...###.....###.'),
      gaze('..###.....###..'), row(gaze('..###.....###..'), 7, '.....#####.....'),
    ],
    tiny: [['', '###.###', '', '...#...'], ['', '###.###', '', '']],
    layers: { '.led': { animation: 'pulse 1.26s steps(1) infinite' } },
  },
  success: {
    label: 'Success',
    means: 'the pull request is open',
    step: 0.42,
    frames: [GLAD, shift(GLAD, 0, -1), GLAD, shift(GLAD, 0, -1), GLAD, GLAD, GLAD, GLAD],
    tiny: [['', '.#...#.', '#.#.#.#', ''], ['.#...#.', '#.#.#.#', '', ''], ['', '.#...#.', '#.#.#.#', ''], ['', '.#...#.', '#.#.#.#', '']],
    layers: { '.led': { fill: 'var(--robot-led-ok)' } },
  },
  error: {
    label: 'Error',
    means: 'the ticket is blocked',
    step: 0.42,
    frames: [CROSS, shift(CROSS, 1, 0), shift(CROSS, -1, 0), CROSS, CROSS, CROSS, CROSS, CROSS],
    // Two crosses do not fit seven cells: narrowed eyes and a pout do.
    tiny: [['##...##', '', '..###..', '.#...#.']],
    layers: { '.led': { fill: 'var(--robot-led-bad)' } },
  },
  sleep: {
    label: 'Sleep',
    means: 'the queue is empty',
    step: 0.84,
    frames: [
      row(row(row(SHUT, 0, '...........###.'), 1, '............#..'), 2, '...........###.'),
      row(row(row(SHUT, 0, '.............#.'), 1, '............###'), 7, '.......#.......'),
      row(SHUT, 7, '.......#.......'),
      row(SHUT, 3, '..........#....'),
    ],
    tiny: [['......#', '', '###.###', ''], ['', '', '###.###', '']],
    // The lamp is out: nothing is running, and nothing is wrong.
    layers: { '.led': { fill: 'var(--robot-led-off)' }, '.glint': { opacity: '.25' } },
  },
  waiting: {
    label: 'Waiting',
    means: 'waiting on a person',
    step: 0.42,
    frames: [dots('...##..##..##..'), dots('...##..##..##..'), dots(''), dots('...##..........'), dots('...##..##......')],
    tiny: [['', '', '#..#..#', ''], ['', '', '#..#..#', ''], ['', '', '', ''], ['', '', '#......', ''], ['', '', '#..#...', '']],
    layers: {},
  },
};

/*
 * A film: every frame is a group, hidden but the first, and each is shown in
 * its turn by one keyframe rule per length of film (`show-<n>`), delayed by
 * its place — `f<k>`, a class rather than a style attribute, which a page whose
 * policy allows no inline style would refuse. A pixel on the light screen casts
 * a shadow on the back of it — the frame drawn again, a little lower — which the
 * dark palette switches off.
 */
function film(frames, grid, extra = '') {
  return frames.map((frame, k) => {
    const d = pixels(frame, grid);
    const cast = grid === FULL ? `<path class="cast" transform="translate(1.3 1.6)" d="${d}"/>` : '';
    return `<g class="f f${k}">${cast}<path class="ink" d="${d}"/></g>`;
  }).join('') + extra;
}

const wink = (frame, grid) => (frame ? `<g class="wink"><path class="ink" d="${pixels(frame, grid)}"/></g>` : '');

const faces = (kind) => Object.entries(STATES).map(([name, state]) => (kind === 'face'
  ? `<g class="face" data-face="${name}">${film(state.frames, FULL, wink(state.wink, FULL))}</g>`
  : `<g class="tiny" data-face="${name}">${film(state.tiny, TINY, wink(state.tinyWink, TINY))}</g>`)).join('');

const grille = [0, 1, 2, 3, 4].map((i) => [0, 1].map((j) =>
  `<circle class="edge" cx="${Number((21 + i * 5.2).toFixed(1))}" cy="${Number((97.4 + j * 5.2).toFixed(1))}" r="1.35"/>`).join('')).join('');

/*
 * The drawing, on the logo's 120 × 120 grid: the appliance of `ponos-logo.js`.
 * It is drawn twice: `.full`, and `.simple`, the logo's simple head with a
 * 7 × 4 face per state — one of the two is shown, by SMALL. Every state's
 * face is in it, and only the one of the state is shown.
 */
const DRAWING = `
  <g class="full">
    <rect class="edge" x="4" y="9" width="112" height="107" rx="26"/>
    <rect class="shell" x="4" y="4" width="112" height="107" rx="26"/>
    <path class="shine" d="M30 8.5H74"/>
    <rect class="edge" x="10.5" y="12.5" width="99" height="75" rx="15.5"/>
    <rect class="bezel" x="13" y="15" width="94" height="70" rx="13"/>
    <rect class="screen" x="18" y="20" width="84" height="60" rx="8"/>
    <path class="ghost" d="${pixels(Array(FULL.rows).fill('#'.repeat(FULL.cols)), FULL)}"/>
    ${faces('face')}
    <path class="dim" d="M18 28a8 8 0 0 1 8-8h68a8 8 0 0 1 8 8c0-2.800-3.600-4.200-8-4.200H26c-4.400 0-8 1.400-8 4.200z"/>
    <path class="glare" d="M18 28a8 8 0 0 1 8-8h32L36 80H26a8 8 0 0 1-8-8zM62 20h9L49 80h-9z"/>
    ${grille}
    <circle class="edge" cx="98" cy="100" r="5.600"/>
    <circle class="led" cx="98" cy="100" r="3.600"/>
    <circle class="glint" cx="96.800" cy="98.800" r="1.100"/>
  </g>
  <g class="simple">
    <rect class="shell" x="4" y="4" width="112" height="112" rx="26"/>
    <rect class="screen" x="14" y="16" width="92" height="64" rx="10"/>
    ${faces('tiny')}
    <circle class="led" cx="95" cy="98" r="7"/>
  </g>`;

const BASE_STYLE = `
  svg { display: block; width: 100%; height: auto; overflow: visible; }
  .shell { fill: var(--robot-body); }
  .edge { fill: var(--robot-body-shade); }
  .bezel { fill: var(--robot-bezel); }
  .screen { fill: var(--robot-screen); }
  .ink, .ghost, .cast { fill: var(--robot-pixel); }
  .ghost { opacity: var(--robot-ghost); }
  .cast { opacity: var(--robot-cast); }
  .dim { fill: #000; opacity: var(--robot-dim); }
  .glare { fill: #fff; opacity: var(--robot-glare); }
  .shine { fill: none; stroke: #fff; stroke-width: 2.2; stroke-linecap: round; opacity: .38; }
  .led { fill: var(--robot-led); }
  .glint { fill: #fff; }
  .face, .tiny, .simple { display: none; }
  .f, .wink { visibility: hidden; }
  .f0 { visibility: visible; }
  svg.blinking .f { visibility: hidden !important; }
  svg.blinking .wink { visibility: visible; }
`;

/*
 * The logo's simple head — a shell, a screen, a lamp, a 7 × 4 face. `at` is where it
 * applies: a class, a container query, a media query — the rules are the same.
 */
const SMALL_RULES = `
  .full { display: none; }
  .simple { display: inline; }
`;

function smallStyle(at) {
  const scoped = (prefix) => SMALL_RULES.replace(/([^{}]+)\{/g, (_, selectors) =>
    `${selectors.split(',').map((s) => `${prefix} ${s.trim()}`).join(', ')} {`);
  return at.map(([wrap, prefix]) => (wrap ? `${wrap} { ${scoped(prefix)} }` : scoped(prefix))).join('\n');
}

/*
 * The keyframes a state may name. They are prefixed `robot-` when written out,
 * so two robots on the same page — or the page itself — never collide. The
 * films' own (`show-<n>`, one per length) are written beside them.
 */
export const KEYFRAMES = {
  pulse: '0%, 100% { opacity: 1 } 66% { opacity: .35 }',
};

const DEFAULT_STATE = 'idle';

function declarations(styles, animate) {
  return Object.entries(styles)
    .filter(([prop]) => animate || prop !== 'animation')
    .map(([prop, value]) => `${prop}: ${prop === 'animation' ? value.replace(/^(\S+)/, 'robot-$1') : value};`)
    .join(' ');
}

function stateStyle(animate) {
  const rules = [];
  const lengths = new Set();
  for (const [name, state] of Object.entries(STATES)) {
    const face = `svg[data-state="${name}"] [data-face="${name}"]`;
    rules.push(`${face} { display: inline; }`);
    for (const [kind, frames] of [['face', state.frames], ['tiny', state.tiny]]) {
      if (!animate || frames.length < 2) continue;
      lengths.add(frames.length);
      rules.push(`${face}.${kind} .f { animation: robot-show-${frames.length} ${Number((frames.length * state.step).toFixed(2))}s steps(1) infinite; animation-delay: calc(var(--k) * ${state.step}s); }`);
    }
    for (const [target, styles] of Object.entries(state.layers)) {
      const body = declarations(styles, animate);
      if (body) rules.push(`svg[data-state="${name}"] ${target} { ${body} }`);
    }
  }
  if (animate) {
    for (let k = 0; k < Math.max(...lengths); k += 1) rules.push(`.f${k} { --k: ${k}; }`);
    for (const n of lengths) rules.push(`@keyframes robot-show-${n} { 0% { visibility: visible } ${Number((100 / n).toFixed(3))}%, 100% { visibility: hidden } }`);
    for (const [name, frames] of Object.entries(KEYFRAMES)) rules.push(`@keyframes robot-${name} { ${frames} }`);
    rules.push('@media (prefers-reduced-motion: reduce) { svg, svg * { animation: none !important; transition: none !important; } }');
  }
  return rules.join('\n');
}

function vars(palette) {
  return Object.entries(PALETTES[palette]).map(([k, v]) => `${k}: ${v};`).join(' ');
}

/*
 * The palette sits on the outermost element — :host for the component, the
 * <svg> for a standalone file — so a page can still set --robot-body on the
 * element itself and win.
 */
function paletteStyle(root, themed) {
  return `
  ${root} { ${vars('light')} }
  ${themed('dark')} { ${vars('dark')} }
  @media (prefers-color-scheme: dark) { ${themed('auto')} { ${vars('dark')} } }`;
}

/**
 * A self-contained SVG file: the same drawing and the same variables, with a
 * pose instead of a film. `viewBox` crops it; `theme` pins a palette, or
 * leaves `auto` to follow the colour scheme; `small` draws the simple head
 * whatever the size. Without it, the simple head is still what an <img> of
 * SMALL pixels and under shows, or an SVG inline in a container that narrow.
 */
export function standalone({ state = DEFAULT_STATE, theme = 'auto', viewBox = '0 0 120 120', title = 'Ponos', small = false } = {}) {
  const themed = (t) => (t === 'auto' ? 'svg:not([data-theme="light"])' : `svg[data-theme="${t}"]`);
  const style = paletteStyle('svg', themed) + BASE_STYLE + stateStyle(false)
    + smallStyle([[null, 'svg.small'], [`@media (max-width: ${SMALL}px)`, 'svg'], [`@container (max-width: ${SMALL}px)`, 'svg']]);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" data-state="${state}" data-theme="${theme}"${small ? ' class="small"' : ''} role="img">
<title>${title}</title>
<style>${style.replace(/\n\s*/g, '\n')}</style>${DRAWING}
</svg>
`;
}

/* The element is a square, like the drawing: the pages that embed it size it
   by its width, and the appliance fills it. */
const SHADOW_STYLE = `
  :host { display: inline-block; width: 100%; aspect-ratio: 1; vertical-align: middle; container-type: inline-size; }
  :host([hidden]) { display: none; }
  :host([still]) svg, :host([still]) svg * { animation: none !important; transition: none !important; }
  ${paletteStyle(':host', (t) => (t === 'auto' ? ':host(:not([theme="light"]))' : `:host([theme="${t}"])`))}
  ${BASE_STYLE}
  svg { height: 100%; }
  ${stateStyle(true)}
  ${smallStyle([[`@container (max-width: ${SMALL}px)`, 'svg']])}
  :host([detail]) svg .full { display: inline; }
  :host([detail]) svg .simple { display: none; }
`;

if (typeof customElements !== 'undefined' && !customElements.get('ponos-robot')) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Parsed once for every robot on the page: the stylesheet adopted where the
     browser can share one, and the drawing cloned rather than parsed again. */
  let shared = null;
  if ('adoptedStyleSheets' in Document.prototype) {
    shared = new CSSStyleSheet();
    shared.replaceSync(SHADOW_STYLE);
  }
  const template = document.createElement('template');
  template.innerHTML = `${shared ? '' : `<style>${SHADOW_STYLE}</style>`}<svg viewBox="0 0 120 120" role="img" aria-hidden="true">${DRAWING}</svg>`;

  class PonosRobot extends HTMLElement {
    static observedAttributes = ['state', 'size', 'still'];

    labelled = false;

    constructor() {
      super();
      const root = this.attachShadow({ mode: 'open' });
      if (shared) root.adoptedStyleSheets = [shared];
      root.appendChild(template.content.cloneNode(true));
      this.svg = root.querySelector('svg');
      this.blinkTimer = 0;
    }

    get state() { return this.svg.dataset.state; }
    set state(value) { this.setAttribute('state', value); }

    connectedCallback() {
      this.render();
      this.scheduleBlink();
    }

    disconnectedCallback() {
      clearTimeout(this.blinkTimer);
    }

    attributeChangedCallback(name) {
      this.render();
      if (name === 'still' && this.isConnected) this.scheduleBlink();
    }

    render() {
      const asked = this.getAttribute('state');
      this.svg.dataset.state = asked in STATES ? asked : DEFAULT_STATE;
      const size = parseFloat(this.getAttribute('size'));
      this.style.width = size > 0 ? `${size}px` : '';
      if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
      if (!this.hasAttribute('aria-label') || this.labelled) {
        this.labelled = true;
        this.setAttribute('aria-label', `Ponos — ${STATES[this.state].label.toLowerCase()}`);
      }
    }

    /* A blink every few seconds, never on the beat: a fixed rhythm reads as a machine.
       A robot holding still has no timer at all — a board of them would be a
       hundred timers for eyes nobody sees move. */
    scheduleBlink() {
      clearTimeout(this.blinkTimer);
      if (this.hasAttribute('still')) return;
      this.blinkTimer = setTimeout(() => {
        if (this.isConnected && !reduced.matches && STATES[this.state].wink) {
          this.svg.classList.add('blinking');
          setTimeout(() => this.svg.classList.remove('blinking'), 160);
        }
        if (this.isConnected) this.scheduleBlink();
      }, 1800 + Math.random() * 4200);
    }
  }

  customElements.define('ponos-robot', PonosRobot);
}
