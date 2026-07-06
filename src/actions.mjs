// Shared action runner: capture and probe both execute shots with it, so
// probed state always matches the shot. Never fork this logic.
//
// One-shot actions (fire when shot time reaches `at`):
//   click (CSS selector) | clickTarget (runtime target name) |
//   moveToTarget (runtime target name) | call (runtime handle name, + args) |
//   clickAt [x,y] | dblclickAt [x,y] | moveTo [x,y] | wheel dy | press key |
//   eval js
// Sustained actions (fire every frame from `at` until `until`):
//   wheelPerFrame dy — smooth dolly; put a moveTo/moveToTarget before it so
//   the wheel lands on the canvas
//
// clickTarget/moveToTarget resolve NAMES to coordinates at fire time by
// asking the app's showreel runtime (window.__showreel.locate) — the app
// projects its own scene objects to screen space. This is the inversion:
// coordinates come from the app, not from probing pixels.
export function createActionRunner(page, actions = []) {
  const sorted = [...actions].sort((a, b) => a.at - b.at);
  let next = 0;
  const sustained = [];

  async function locate(name) {
    const pt = await page.evaluate(
      (n) => window.__showreel?.locate(n) ?? null,
      name
    );
    if (!pt) {
      throw new Error(
        `target "${name}" not resolvable — is it registered with @oneilltom/showreel/runtime and on screen?`
      );
    }
    return pt;
  }

  return async function runFrame(shotTime) {
    while (next < sorted.length && sorted[next].at <= shotTime) {
      const a = sorted[next++];
      if (a.wheelPerFrame !== undefined) sustained.push(a);
      else if (a.click) await page.click(a.click);
      else if (a.clickTarget) {
        const { x, y } = await locate(a.clickTarget);
        await page.mouse.move(x, y);
        await page.mouse.click(x, y);
      } else if (a.moveToTarget) {
        const { x, y } = await locate(a.moveToTarget);
        await page.mouse.move(x, y);
      } else if (a.clickAt) {
        await page.mouse.move(a.clickAt[0], a.clickAt[1]);
        await page.mouse.click(a.clickAt[0], a.clickAt[1]);
      } else if (a.dblclickAt) {
        await page.mouse.move(a.dblclickAt[0], a.dblclickAt[1]);
        await page.mouse.dblclick(a.dblclickAt[0], a.dblclickAt[1]);
      } else if (a.call) {
        await page.evaluate(
          ({ name, args }) => window.__showreel.call(name, args),
          { name: a.call, args: a.args ?? [] }
        );
      } else if (a.moveTo) await page.mouse.move(a.moveTo[0], a.moveTo[1]);
      else if (a.wheel) await page.mouse.wheel(0, a.wheel);
      else if (a.press) await page.keyboard.press(a.press);
      else if (a.eval) {
        // Eval actions are fire-and-forget side effects; the completion
        // value is unused. Do NOT let page.evaluate await it: under the
        // virtual clock the page's render loop is frozen between frames, so
        // any promise the expression resolves via animation (e.g. a
        // param-ramp API like rack.set(path, value, ms)) never settles and
        // capture hangs forever with no error. `void (...)` discards the
        // value so evaluate returns immediately.
        await page.evaluate(`void (${a.eval})`);
      }
    }
    for (let i = sustained.length - 1; i >= 0; i--) {
      const a = sustained[i];
      if (shotTime >= (a.until ?? a.at)) sustained.splice(i, 1);
      else await page.mouse.wheel(0, a.wheelPerFrame);
    }
  };
}
