// Chrome launch for headless WebGPU with a real GPU adapter.
//
// The flag set is load-bearing and verified (see `showreel doctor`):
//   - Playwright must launch with headless: false; headless comes from
//     --headless=new. Playwright's own headless mode hides the GPU.
//   - Bare --enable-unsafe-webgpu silently falls back to SwiftShader.
//   - Adding --use-angle=vulkan yields NO adapter at all.
//   - WebGPU needs a secure context: always load via http://localhost,
//     never about:blank or data: URLs.
import { chromium } from "playwright-core";
import fs from "node:fs";

export const WEBGPU_FLAGS = [
  "--headless=new",
  "--enable-unsafe-webgpu",
  "--enable-features=Vulkan",
  "--ignore-gpu-blocklist",
  "--enable-gpu",
  "--force-device-scale-factor=1",
  "--hide-scrollbars",
];

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

export function findChrome() {
  const found = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error(
      `no Chrome binary found (tried ${CHROME_CANDIDATES.join(", ")}); set CHROME_PATH`
    );
  }
  return found;
}

export async function launchGpuBrowser(extraArgs = []) {
  return chromium.launch({
    executablePath: findChrome(),
    headless: false, // headless via --headless=new above, NOT playwright's mode
    args: [...WEBGPU_FLAGS, ...extraArgs],
  });
}
