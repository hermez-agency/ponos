/**
 * The dunes behind the pages before the door: three crests drawn in cells of five pixels and
 * eight colours, mixed by an 8×8 Bayer matrix as the robot's own screen would. Ponos stands on
 * the middle one.
 *
 * On the processor rather than in WebGL: every term of the picture is a part of the column times
 * a part of the row, so a cell costs a few multiplications, a 1920×1080 window about two
 * milliseconds, and there is no shader to compile before the first paint nor a software GPU to
 * fear. Without script, the gradient of the page stays what is seen.
 *
 * The colours are the page's, `--dunes` in its style, from the top of the sky to the hottest sand.
 */

/** First in the body, so that the shadow under Ponos falls on it. It scrolls with the page, hence with him. */
export const DUNES = `<canvas id="dunes" aria-hidden="true"></canvas>\n`

/** Lets no browser that knows it paint before the dunes are ready: the gradient would flash. */
export const DUNES_FIRST = `<link rel="expect" href="#dunes-drawn" blocking="render">\n`

/** Last in the body: where Ponos stands depends on the card beside or under him. */
export const DUNES_SCRIPT = `<script id="dunes-drawn">
{
  const canvas = document.getElementById('dunes');
  const context = canvas.getContext('2d');
  const stand = document.querySelector('.ponos');
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  // As the canvas keeps them: red in the lowest byte.
  const colours = getComputedStyle(document.documentElement).getPropertyValue('--dunes').match(/[0-9a-f]{6}/gi)
    .map((hex) => parseInt('ff' + hex.slice(4) + hex.slice(2, 4) + hex.slice(0, 2), 16));
  const bayer = Array.from({length: 64}, (_, at) => {
    const x = at & 7, y = at >> 3;
    let rank = 0;
    for (let bit = 0; bit < 3; bit++) rank |= ((x ^ y) >> bit & 1) << 5 - 2 * bit | (y >> bit & 1) << 4 - 2 * bit;
    return 1 - (rank + .5) / 64;
  });
  // Height, swell, frequency, phase, light. The middle one has the height of Ponos's feet.
  const crests = [[.585, .075, 2.3, .4, .42], [0, .06, 3.1, 2.1, .66], [.89, .05, 2.6, 4.2, .95]];
  const swell = ([, high, often, phase], u, t) =>
    high * Math.sin(u * often + phase + t * .12) + high * .45 * Math.sin(u * often * 2.3 - phase + t * .08);
  let w = 0, h = 0, image, cells, feet, columns, time = 0, last = 0, slow = 0;

  const measure = () => {
    const page = document.body.getBoundingClientRect(), box = stand.getBoundingClientRect();
    // A whole number of the screen's own pixels, or a zoomed page would show cells of two sizes.
    const cell = Math.max(1, Math.round(5 * devicePixelRatio)) / devicePixelRatio;
    const wide = Math.max(1, Math.ceil(page.width / cell)), tall = Math.max(1, Math.ceil(page.height / cell));
    if (wide !== w || tall !== h) {
      canvas.width = w = wide;
      canvas.height = h = tall;
      image = context.createImageData(w, h);
      cells = new Uint32Array(image.data.buffer);
      columns = crests.map(() => [new Float64Array(w), new Float64Array(w), new Float64Array(w)]);
    }
    feet = {
      u: (box.left + box.width / 2 - page.left) / page.width,
      y: (box.bottom - box.height * .035 - page.top) / page.height,
      half: box.width / 2 / page.width,
    };
  };

  const draw = () => {
    crests.forEach((crest, at) => {
      const [tops, lit, glow] = columns[at];
      const base = at === 1 ? feet.y - swell(crest, feet.u, 0) : crest[0];
      for (let i = 0; i < w; i++) {
        const u = i / w;
        let top = base + swell(crest, u, time);
        if (at === 1) {
          // The sand under Ponos does not move: it wakes up from his sides outwards.
          const away = Math.min(1, Math.max(0, Math.abs(u - feet.u) / feet.half - 1) / 2);
          const rest = base + swell(crest, u, 0);
          top = rest + (top - rest) * away * away * (3 - 2 * away);
        }
        tops[i] = top;
        lit[i] = crest[4] * (.45 + .55 * Math.exp(-((u - .3) ** 2) / .16)) * Math.exp(top * 7.5);
        glow[i] = .1 * crest[4] * Math.exp(-top * 16);
      }
    });
    const [[top0, lit0, glow0], [top1, lit1, glow1], [top2, lit2, glow2]] = columns;
    const sines = Float64Array.from(top0, (_, i) => .05 * Math.sin(i / w * 3 + time * .2));
    const cosines = Float64Array.from(top0, (_, i) => .05 * Math.cos(i / w * 3 + time * .2));
    const steps = colours.length - 1;
    for (let j = 0, at = 0; j < h; j++) {
      const y = j / h, sky = .05 + .26 * y, cos = Math.cos(y * 4), sin = Math.sin(y * 4);
      const down = Math.exp(-y * 7.5), up = Math.exp(y * 16), row = (j & 7) * 8;
      for (let i = 0; i < w; i++, at++) {
        let v = sky + sines[i] * cos + cosines[i] * sin;
        if (y >= top0[i]) v = .1 + lit0[i] * down; else v += glow0[i] * up;
        if (y >= top1[i]) v = .1 + lit1[i] * down; else v += glow1[i] * up;
        if (y >= top2[i]) v = .1 + lit2[i] * down; else v += glow2[i] * up;
        v = v < 0 ? 0 : v > .9999 ? .9999 : v;
        cells[at] = colours[v * steps + bayer[row + (i & 7)] | 0];
      }
    }
    context.putImageData(image, 0, 0);
  };

  // Twelve pictures a second. A hidden tab is given no animation frame: it stops there by itself.
  // So does a machine that spends more than 4 ms on each: it keeps the picture it has.
  const next = () => {
    if (feet && !still.matches && slow < 12) setTimeout(() => requestAnimationFrame(move), 83);
  };
  const move = (now) => {
    if (still.matches) return;
    time += Math.min(now - last, 100) / 1000;
    last = now;
    const from = performance.now();
    draw();
    slow = performance.now() - from > 4 ? slow + 1 : 0;
    next();
  };

  if (context) {
    // Told before the paint, the first time as when a keyboard or a message moves Ponos.
    // The first time starts the animation too: a tab opened behind another is given its frames,
    // once shown, before its sizes.
    const sizes = new ResizeObserver(() => {
      const first = !feet;
      measure();
      draw();
      if (first) next();
    });
    for (const element of [document.body, stand, document.querySelector('form')]) sizes.observe(element);
    still.addEventListener('change', next);
  }
}
</script>
`
