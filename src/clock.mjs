// Virtual clock installed before any page script runs.
//
// performance.now / Date.now / rAF are patched so the app's animation loop,
// tweens, control damping — anything time-based — advances exactly when
// __tick(ms) says so. One __tick per captured frame = deterministic frames.
export function installVirtualClock(page) {
  return page.addInitScript(() => {
    let now = 0;
    const EPOCH = 1700000000000;
    const realNow = performance.now.bind(performance);
    let rafQueue = [];
    let nextRafId = 1;

    performance.now = () => now;
    Date.now = () => EPOCH + now;
    window.requestAnimationFrame = (cb) => {
      const id = nextRafId++;
      rafQueue.push({ id, cb });
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      rafQueue = rafQueue.filter((e) => e.id !== id);
    };
    window.__tick = (stepMs) => {
      now += stepMs;
      const q = rafQueue;
      rafQueue = [];
      for (const { cb } of q) cb(now);
    };
    window.__realNow = realNow;
    window.__cap = (format, quality) =>
      new Promise((resolve) => {
        document.querySelector("canvas").toBlob(
          (blob) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result);
            fr.readAsDataURL(blob);
          },
          format,
          quality
        );
      });
  });
}
