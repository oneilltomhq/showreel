// Probe which WebGPU adapter headless Chrome exposes under different flag
// sets. Run this first on a new machine: only the "vulkan-plain" set (the
// one capture uses) should report a real adapter; "bare" typically reports
// SwiftShader and "vulkan-angle" no adapter at all.
import { chromium } from "playwright-core";
import http from "node:http";
import { findChrome } from "./browser.mjs";

const FLAG_SETS = {
  "vulkan-plain (what capture uses)": [
    "--headless=new",
    "--enable-unsafe-webgpu",
    "--enable-features=Vulkan",
    "--ignore-gpu-blocklist",
    "--enable-gpu",
  ],
  "vulkan-angle": [
    "--headless=new",
    "--enable-unsafe-webgpu",
    "--enable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE",
    "--use-angle=vulkan",
    "--ignore-gpu-blocklist",
    "--enable-gpu",
  ],
  "bare": ["--headless=new", "--enable-unsafe-webgpu"],
};

export async function doctor() {
  // WebGPU needs a secure context — a throwaway localhost server, never about:blank
  const server = http.createServer((req, res) => {
    res.setHeader("content-type", "text/html");
    res.end("<!doctype html><title>probe</title>ok");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const executablePath = findChrome();

  const results = {};
  for (const [name, args] of Object.entries(FLAG_SETS)) {
    let browser;
    try {
      browser = await chromium.launch({ executablePath, args, headless: false });
      const page = await browser.newPage();
      await page.goto(url);
      results[name] = await page.evaluate(async () => {
        if (!navigator.gpu) return { error: "navigator.gpu undefined" };
        const adapter = await navigator.gpu.requestAdapter();
        if (!adapter) return { error: "no adapter" };
        const i = adapter.info || {};
        return {
          vendor: i.vendor,
          architecture: i.architecture,
          device: i.device,
          description: i.description,
          isFallback: adapter.isFallbackAdapter ?? null,
        };
      });
    } catch (e) {
      results[name] = { error: e.message.split("\n")[0] };
    } finally {
      await browser?.close();
    }
  }
  server.close();
  return { chrome: executablePath, results };
}
