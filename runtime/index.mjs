// @oneilltom/showreel/runtime — the half that lives INSIDE your app.
//
// Import it, register named targets, and shot specs can say
//   {"at": 2, "clickTarget": "node:alpha"}
// instead of hardcoding pixel coordinates. At capture time the CLI asks
// window.__showreel.locate(name) and your locator projects the live scene
// object to screen space — coordinates always match what's actually
// rendered, mid-animation included.
//
// Zero dependencies (no three.js import); negligible cost when no capture
// is running. Safe to ship in production builds.

/**
 * Create (and expose as window.__showreel) the capture contract.
 *
 * api.target(name, locate) — locate returns {x, y} in CSS pixels relative
 * to the viewport, or null/undefined when the target is not currently
 * clickable (off-screen, hidden level, culled).
 */
export function createShowreel() {
  const targets = new Map();
  const handles = new Map();
  const api = {
    target(name, locate) {
      targets.set(name, locate);
      return api;
    },
    /**
     * Register a named function shot specs can invoke:
     *   sr.handle("spin", (v) => spinningStrength.value = v)
     * spec: {"at": 5, "call": "spin", "args": [6]}
     * For app-level state changes that have no DOM/pointer surface.
     */
    handle(name, fn) {
      handles.set(name, fn);
      return api;
    },
    call(name, args = []) {
      const fn = handles.get(name);
      if (!fn) throw new Error(`showreel handle "${name}" not registered`);
      return fn(...args);
    },
    locate(name) {
      const fn = targets.get(name);
      if (!fn) return null;
      const p = fn();
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
      return { x: Math.round(p.x), y: Math.round(p.y) };
    },
    list() {
      return [...targets.keys()].map((name) => {
        const p = api.locate(name);
        return p ? { name, ...p } : { name, offscreen: true };
      });
    },
  };
  if (typeof window !== "undefined") window.__showreel = api;
  return api;
}

/**
 * Project a three.js Object3D's world origin to CSS-pixel screen coords.
 * Pure matrix math on .matrixWorld / camera matrices — no three import, so
 * the runtime stays dependency-free and version-agnostic.
 *
 * Returns null when the object is behind the camera or outside the canvas.
 * Use inside a target locator:
 *   sr.target("node:alpha", () => screenPointOf(alphaMesh, camera, canvas))
 */
export function screenPointOf(object3D, camera, canvas) {
  const m = object3D.matrixWorld.elements;
  const wx = m[12], wy = m[13], wz = m[14];

  // clip = projectionMatrix * matrixWorldInverse * world
  const v = camera.matrixWorldInverse.elements;
  const ex = v[0] * wx + v[4] * wy + v[8] * wz + v[12];
  const ey = v[1] * wx + v[5] * wy + v[9] * wz + v[13];
  const ez = v[2] * wx + v[6] * wy + v[10] * wz + v[14];

  const p = camera.projectionMatrix.elements;
  const cx = p[0] * ex + p[4] * ey + p[8] * ez + p[12];
  const cy = p[1] * ex + p[5] * ey + p[9] * ez + p[13];
  const cw = p[3] * ex + p[7] * ey + p[11] * ez + p[15];
  if (cw <= 0) return null; // behind camera

  const ndcX = cx / cw;
  const ndcY = cy / cw;
  if (ndcX < -1 || ndcX > 1 || ndcY < -1 || ndcY > 1) return null;

  const rect = canvas.getBoundingClientRect();
  return {
    x: rect.left + ((ndcX + 1) / 2) * rect.width,
    y: rect.top + ((1 - ndcY) / 2) * rect.height,
  };
}
