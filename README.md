# showreel

Deterministic headless video capture of Three.js WebGPU apps — installed
**by the app**, Remotion-style, not wrapped around it.

```
pnpm add -D @oneilltom/showreel
npx showreel doctor                    # verify real GPU adapter headlessly
npx showreel capture shots/tour.json   # frames + mp4 + contact sheet
```

Unlike Remotion, nothing is re-authored: showreel captures your **real
running app** — its actual render loop, controls, raycasting, UI — driven
by scripted user input under a virtual clock.

## Who runs where

The package has two halves, and the split is the whole architecture:

### 1. The CLI (Node, outside your app) — `npx showreel …`

Runs in your repo but **outside the browser**. It owns everything your app
should never know about:

- **Chrome launch with the WebGPU flag recipe.** Headless Chrome only
  exposes a real GPU adapter under one verified flag set
  (`--headless=new --enable-unsafe-webgpu --enable-features=Vulkan
  --ignore-gpu-blocklist --enable-gpu`, launched via Playwright with
  `headless: false` — the flag provides headlessness; Playwright's own
  headless mode hides the GPU). Bare `--enable-unsafe-webgpu` silently
  gives you SwiftShader; adding `--use-angle=vulkan` gives no adapter at
  all. `showreel doctor` proves which one you're getting.
- **The virtual clock.** Before any page script runs, `performance.now`,
  `Date.now` and `requestAnimationFrame` are patched. Your animation loop,
  tweens and control damping advance only when the capturer calls
  `__tick(1000/fps)` — once per captured frame. Result: bit-exact frames
  across runs on the same machine (`framesDigest` in the output proves it).
- **Action replay.** The shot spec's actions (clicks, wheel, keys) are
  dispatched as real input events on a schedule measured in shot time.
- **Frames → video.** CDP screenshots per frame, ffmpeg encode, contact
  sheet.

Your app never imports Playwright, never sees a flag, never knows it is
being captured headlessly.

### 2. The runtime (browser, inside your app) — `@oneilltom/showreel/runtime`

A tiny, dependency-free import that gives your scene objects **names**:

```js
import { createShowreel, screenPointOf } from "@oneilltom/showreel/runtime";

const sr = createShowreel();
sr.target("node:beta", () => screenPointOf(betaMesh, camera, renderer.domElement));
```

That's the entire app-side contract: name → live screen point (or null
when off-screen). Shot specs then reference names instead of pixels:

```json
{ "at": 2.0, "clickTarget": "node:beta" },
{ "at": 6.0, "clickTarget": "node:delta" }
```

`clickTarget` resolves at fire time by asking the running app, so the
click at 6.0s lands correctly even though the camera has been orbiting and
zooming since 0s. Coordinates come from the app's own projection of its
live scene — no pixel probing, no stale coordinates.

Besides targets, the runtime takes **handles** — named functions for state
changes that have no pointer surface (uniforms, mode switches):

```js
sr.handle("spinningStrength", (v) => (spinningStrength.value = v));
```
```json
{ "at": 5.5, "call": "spinningStrength", "args": [6] }
```

The runtime is safe to ship in production builds: it registers a few
closures on `window.__showreel` and does nothing else.

## Shot specs

A spec lives in **your repo** (e.g. `shots/tour.json`), versioned with the
app it films:

```json
{
  "serve": { "dir": "..", "port": 5178 },
  "url": "/",
  "readyWhen": "body[data-ready='1']",
  "settle": 1.5,
  "duration": 8,
  "fps": 30,
  "width": 1280,
  "height": 720,
  "ui": "page",
  "actions": [
    { "at": 1.0, "moveToTarget": "node:beta" },
    { "at": 2.0, "clickTarget": "node:beta" },
    { "at": 3.4, "wheelPerFrame": -35, "until": 5.2 }
  ]
}
```

- `serve` — optional; spawns your own vite (`dir` relative to the spec) on
  `port` and waits for it. Omit it and set a full `url` to capture an
  already-running server.
  - `serve.command` — override the spawned command with an arbitrary one, so
    projects that need `vite --mode examples` (or a non-vite dev server) can
    still use `serve`. Give it as an argv array (robust) or a
    whitespace-split string (no quoted args). The command owns all its flags:
    it **must** bind to `serve.port` — and, for vite, include `--strictPort`
    so a port clash fails loudly instead of drifting to another port.
    Readiness is still waited on `http://localhost:<port>/`. `serve.dir` sets
    the working directory. Example:
    `{ "serve": { "dir": "..", "port": 5178, "command": ["vite","--mode","examples","--port","5178","--strictPort"] } }`.
- `readyWhen` — CSS selector marking the app as loaded. Set it from plain
  code after your first render, **not** inside rAF (under the virtual
  clock, rAF fires only on ticks, which start after readiness).
- `ui` — `"page"` (full page incl. DOM panels) or `"canvas"` (canvas only).
- Actions: one-shot `click` (selector) / `clickTarget` / `moveToTarget` /
  `clickAt` / `dblclickAt` / `moveTo` / `wheel` / `press` / `eval`;
  sustained `wheelPerFrame` + `until` for smooth zooms (discrete wheel
  events jank — controls apply the dolly instantly).
- `eval` is **fire-and-forget**: the expression runs for its side effect and
  its completion value is discarded. This is deliberate — under the virtual
  clock the render loop is frozen between frames, so an awaited promise that
  only resolves via animation (e.g. a param-ramp like
  `rack.set('/x', 1, 400)`) would never settle and hang the capture. Return
  values, promise or not, are ignored; you do not need to prefix with
  `void`.

## Authoring loop

```
npx showreel probe shots/tour.json 3.5
```

replays the spec deterministically to t=3.5s, then reports every
registered target and where it is on screen *in that state*, plus a
screenshot. Author the next action against those names, re-probe, repeat.

## Commands

| command | does |
|---|---|
| `showreel doctor` | adapter matrix under 3 flag sets — run first on any new machine |
| `showreel probe <spec> [at] [--out <dir>]` | replay to `at`, dump registered targets + state screenshot |
| `showreel capture <spec> [tag] [--out <dir>]` | frames, `out.mp4`, `contact.png`, determinism digest |

Output lands in `./out/` by default (gitignore it). Pass `--out <dir>` to
write elsewhere — useful when specs live in a subdir but outputs should land
at the repo root, so runs don't scatter `out/` folders wherever the CLI was
invoked. Requires Chrome/Chromium (`CHROME_PATH` to override discovery) and
`ffmpeg` on PATH.

**Serialize captures per machine.** Run one capture (or probe) at a time on a
given GPU. Concurrent captures sharing a single GPU intermittently get Chrome
`SIGKILL`ed — the runs just die (digests are never corrupted, so a completed
run is still bit-exact), but a parallel `capture-a & capture-b` will flake.
Queue them.

## Example

`example/` is a complete consumer project importing `@oneilltom/showreel`
as a dependency, with two pages:

- **`/` (constellation)** — the didactic one: orbit controls, hover
  highlight, click-to-select. `shots/tour.json` hovers a node, opens its
  panel, dollies in, and clicks a second node mid-flight by name.
- **`/attractors.html` (compute attractors)** — the reason this tool
  exists: 262,144 particles whose physics run in WebGPU compute shaders
  (TSL), adapted from the three.js `webgpu_tsl_compute_attractors_particles`
  example. It cannot run without a real WebGPU adapter — precisely the
  thing no other capture tool (Remotion included) provides headlessly.
  `shots/attractors.json` dollies into an attractor, boosts the swirl via
  a handle call, swaps the palette, and pulls back — bit-exact across
  runs, GPU compute physics included (the adaptation replaces the vendor
  example's `Math.random()` seeds with fixed ones; determinism needs a
  reproducible particle init).

```
cd example && pnpm install
pnpm doctor && pnpm capture && pnpm capture:attractors
```
