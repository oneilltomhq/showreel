// Optional dev-server management for specs with a `serve` block.
// Spawns the consumer app's own vite on the spec's port; only ever kills the
// PID it spawned.
import { spawn } from "node:child_process";
import path from "node:path";

export function startServer(spec, specDir) {
  if (!spec.serve) return { baseUrl: "", stop() {}, async waitReady() {} };

  const dir = path.resolve(specDir, spec.serve.dir);
  const bin = path.join(dir, "node_modules/.bin/vite");
  let log = "";
  const child = spawn(bin, ["--port", String(spec.serve.port), "--strictPort"], {
    cwd: dir,
    stdio: "pipe",
  });
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));

  const baseUrl = `http://localhost:${spec.serve.port}`;
  return {
    baseUrl,
    stop() {
      child.kill();
    },
    async waitReady(timeoutMs = 20000) {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        try {
          if ((await fetch(baseUrl + "/")).ok) return;
        } catch {}
        if (Date.now() > deadline)
          throw new Error(`app server did not come up\n${log}`);
        await new Promise((r) => setTimeout(r, 250));
      }
    },
  };
}
