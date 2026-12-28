/**
 * Ponos on the pages before the door: `mascot/ponos-robot.js` itself, the module the console
 * bundles too, written whole into each of them.
 *
 * Inline rather than an address: the consent page is also reached from the public Internet,
 * where Funnel hands over the MCP's paths and nothing else, and a file of its own would be one
 * more thing served to anybody. The page's policy allows it by its hash, as any script there.
 *
 * The build puts the module here (`robotModule` in `vite.config.ts`). The half of this server
 * that `ponos` runs without a page (`tsconfig.alone.json`) has none, and draws nothing.
 */

declare global {
  var PONOS_ROBOT: string | undefined
}

/** What the robot can be told here, of the states of `STATES`. */
export type Reaction = "idle" | "error"

const MODULE = globalThis.PONOS_ROBOT ?? ""

/** The robot, and `react(state)` for the page's own script. It is decoration: what it means is written beside it. */
export function robot(state: Reaction): string {
  return `<div class="ponos" aria-hidden="true"><ponos-robot state="${state}" detail aria-hidden="true"></ponos-robot></div>
<script>
const ponos = document.querySelector('ponos-robot');
const react = (state) => ponos.setAttribute('state', state);
ponos.setAttribute('theme', document.documentElement.classList.contains('dark') ? 'dark' : 'light');
document.addEventListener('input', () => { if (ponos.getAttribute('state') === 'error') react('idle'); });
// A phone's keyboard covers the page without resizing it: only the visual viewport says so.
const seen = window.visualViewport;
const fit = () => document.documentElement.classList.toggle('short', seen.height < 560);
if (seen) { seen.addEventListener('resize', fit); fit(); }
</script>
<script type="module">${MODULE}</script>
`
}
