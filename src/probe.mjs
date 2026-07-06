// Authoring probe: boot the app, replay the spec's actions to a shot time
// (identical frame stepping to capture, minus the screenshots), then ask the
// app's showreel runtime for every registered target and where it is on
// screen right now. Output = a click-map you author the next action from.
//
// This replaces pixel grid-sweeping: the app declares its targets via
// @oneilltom/showreel/runtime, so the probe just reads them back.
import fs from "node:fs";
import path from "node:path";
import { launchGpuBrowser } from "./browser.mjs";
import { installVirtualClock } from "./clock.mjs";
import { createActionRunner } from "./actions.mjs";
import { startServer } from "./serve.mjs";

export async function probe(specPath, { at = 0, outRoot = "out" } = {}) {
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const specDir = path.dirname(path.resolve(specPath));
  const name = path.basename(specPath, ".json");
  const WIDTH = spec.width ?? 1280;
  const HEIGHT = spec.height ?? 720;
  const OUT = path.resolve(outRoot);
  fs.mkdirSync(OUT, { recursive: true });

  const server = startServer(spec, specDir);
  let browser;
  try {
    await server.waitReady();

    browser = await launchGpuBrowser();
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await installVirtualClock(page);

    await page.goto(server.baseUrl + (spec.url ?? "/"), { waitUntil: "domcontentloaded" });
    if (spec.readyWhen) await page.waitForSelector(spec.readyWhen, { timeout: 60000 });
    await page.waitForTimeout((spec.settle ?? 1.5) * 1000);
    for (let i = 0; i < 5; i++) await page.evaluate(() => window.__tick(0));

    if (at > 0) {
      const FPS = spec.fps ?? 30;
      const STEP_MS = 1000 / FPS;
      const runActions = createActionRunner(page, spec.actions);
      const frames = Math.round(at * FPS);
      for (let f = 0; f < frames; f++) {
        await runActions(f / FPS);
        await page.evaluate((ms) => window.__tick(ms), STEP_MS);
      }
    }

    const targets = await page.evaluate(() => {
      if (!window.__showreel) return null;
      return window.__showreel.list();
    });

    const mapPath = path.join(OUT, `${name}-at${at}-targets.json`);
    fs.writeFileSync(mapPath, JSON.stringify(targets, null, 2));
    const statePath = path.join(OUT, `${name}-at${at}-state.png`);
    await page.screenshot({ path: statePath });

    return {
      spec: specPath,
      at,
      runtimeDetected: targets !== null,
      targets: targets ?? "app does not import @oneilltom/showreel/runtime",
      targetMap: mapPath,
      stateScreenshot: statePath,
      pageErrors: errors,
    };
  } finally {
    await browser?.close();
    server.stop();
  }
}
