// Deterministic capture: boot the app under a virtual clock, replay the
// spec's actions, advance exactly 1/fps per frame, screenshot each frame,
// encode. Frames are bit-exact across runs on the same machine.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { launchGpuBrowser } from "./browser.mjs";
import { installVirtualClock } from "./clock.mjs";
import { createActionRunner } from "./actions.mjs";
import { startServer } from "./serve.mjs";

export async function capture(specPath, { tag = "a", outRoot = "out" } = {}) {
  const spec = JSON.parse(fs.readFileSync(specPath, "utf8"));
  const specDir = path.dirname(path.resolve(specPath));
  const name = path.basename(specPath, ".json");
  const FPS = spec.fps ?? 30;
  const FRAMES = Math.round((spec.duration ?? 5) * FPS);
  const STEP_MS = 1000 / FPS;
  const WIDTH = spec.width ?? 1280;
  const HEIGHT = spec.height ?? 720;
  const OUT = path.resolve(outRoot, `${name}-${tag}`);
  const FRAMES_DIR = path.join(OUT, "frames");
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });

  const server = startServer(spec, specDir);
  let browser;
  try {
    await server.waitReady();
    const url = server.baseUrl + (spec.url ?? "/");

    browser = await launchGpuBrowser();
    const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await installVirtualClock(page);

    await page.goto(url, { waitUntil: "domcontentloaded" });
    if (spec.readyWhen) await page.waitForSelector(spec.readyWhen, { timeout: 60000 });
    await page.waitForTimeout((spec.settle ?? 1.5) * 1000);

    // warm pipelines: a few zero-dt animation flushes
    for (let i = 0; i < 5; i++) await page.evaluate(() => window.__tick(0));

    const uiMode = spec.ui ?? "page";
    const format = spec.capture?.format === "png" ? "png" : "jpeg";
    const quality = spec.capture?.quality ?? 0.92;
    const ext = format === "jpeg" ? "jpg" : "png";
    const cdp = uiMode === "page" ? await page.context().newCDPSession(page) : null;

    const runActions = createActionRunner(page, spec.actions);

    const t0 = Date.now();
    const hashes = [];
    for (let f = 0; f < FRAMES; f++) {
      await runActions(f / FPS);

      let buf;
      if (uiMode === "page") {
        await page.evaluate((ms) => window.__tick(ms), STEP_MS);
        const shot = await cdp.send("Page.captureScreenshot", {
          format,
          ...(format === "jpeg" ? { quality: Math.round(quality * 100) } : {}),
          optimizeForSpeed: true,
        });
        buf = Buffer.from(shot.data, "base64");
      } else {
        const dataUrl = await page.evaluate(
          async ({ ms, fmt, q }) => {
            window.__tick(ms);
            return await window.__cap(fmt, q);
          },
          { ms: STEP_MS, fmt: `image/${format}`, q: quality }
        );
        buf = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
      }
      hashes.push(createHash("sha256").update(buf).digest("hex").slice(0, 12));
      fs.writeFileSync(path.join(FRAMES_DIR, `f${String(f).padStart(5, "0")}.${ext}`), buf);
    }
    const wall = (Date.now() - t0) / 1000;

    execFileSync(
      "ffmpeg",
      ["-y", "-framerate", String(FPS), "-i", path.join(FRAMES_DIR, `f%05d.${ext}`),
       "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", path.join(OUT, "out.mp4")],
      { stdio: "pipe" }
    );
    const every = Math.max(1, Math.floor(FRAMES / 12));
    execFileSync(
      "ffmpeg",
      ["-y", "-i", path.join(FRAMES_DIR, `f%05d.${ext}`),
       "-vf", `select='not(mod(n\\,${every}))',scale=320:-1,tile=4x3`,
       "-frames:v", "1", path.join(OUT, "contact.png")],
      { stdio: "pipe" }
    );

    return {
      spec: specPath,
      frames: FRAMES,
      wallSeconds: +wall.toFixed(1),
      fpsEffective: +(FRAMES / wall).toFixed(1),
      distinctFrames: new Set(hashes).size,
      framesDigest: createHash("sha256").update(hashes.join(",")).digest("hex").slice(0, 16),
      pageErrors: errors,
      video: path.join(OUT, "out.mp4"),
      contactSheet: path.join(OUT, "contact.png"),
      framesDir: FRAMES_DIR,
    };
  } finally {
    await browser?.close();
    server.stop();
  }
}
