// BUG 1 regression: an `eval` action whose expression evaluates to a promise
// must NOT hang the capture. Under the virtual clock the page's render loop
// is frozen between frames, so a promise that resolves via animation never
// settles. `new Promise(()=>{})` is the worst case — it never resolves at
// all. Before the fix, capture awaited it and hung forever; after the fix
// the value is discarded and capture completes with a valid framesDigest.
//
// This is a full end-to-end capture (real Chrome + ffmpeg), so it skips
// gracefully when either is unavailable.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { capture } from "../src/capture.mjs";
import { findChrome } from "../src/browser.mjs";

function toolingMissing() {
  try {
    findChrome();
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return null;
  } catch (e) {
    return e.message;
  }
}

const PAGE = `<!doctype html><html><body>
<canvas id="c" width="128" height="128"></canvas>
<script>
  const ctx = document.getElementById('c').getContext('2d');
  ctx.fillStyle = '#123456'; ctx.fillRect(0, 0, 128, 128);
  document.body.setAttribute('data-ready', '1');
</script>
</body></html>`;

test("eval action resolving to a never-settling promise still completes", async (t) => {
  const missing = toolingMissing();
  if (missing) return t.skip(`tooling unavailable: ${missing}`);

  const server = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(PAGE);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "showreel-test-"));
  const outRoot = path.join(tmp, "out");
  const specPath = path.join(tmp, "eval-promise.json");
  fs.writeFileSync(
    specPath,
    JSON.stringify({
      url: `http://localhost:${port}/`,
      readyWhen: "body[data-ready='1']",
      settle: 0.1,
      duration: 0.6,
      fps: 5,
      width: 128,
      height: 128,
      ui: "page",
      actions: [{ at: 0, eval: "new Promise(()=>{})" }],
    })
  );

  try {
    const result = await capture(specPath, { tag: "test", outRoot });
    assert.equal(result.frames, 3, "captured all frames");
    assert.match(result.framesDigest, /^[0-9a-f]{16}$/, "valid framesDigest");
    assert.deepEqual(result.pageErrors, [], "no page errors");
    assert.ok(fs.existsSync(result.video), "wrote video");
  } finally {
    server.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
