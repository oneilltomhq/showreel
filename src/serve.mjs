// Optional dev-server management for specs with a `serve` block.
// Spawns the consumer app's own server on the spec's port; only ever kills
// the PID it spawned.
import { spawn } from "node:child_process";
import path from "node:path";

// Resolve what to spawn for a spec's `serve` block.
//
// Default (no `serve.command`): the app's own vite on the spec's port,
// strict — unchanged from before.
//
// `serve.command` overrides with an arbitrary command so projects that need
// `vite --mode examples` (or a non-vite server) can still use `serve`. The
// author owns every flag, including binding to `serve.port` and — for vite —
// `--strictPort` so a port clash fails loudly instead of drifting to another
// port. Give it as an argv array (robust) or a whitespace-split string
// (convenient; no quoted args). `serve.dir` still sets the working directory.
export function resolveServeCommand(serve, specDir) {
  const dir = path.resolve(specDir, serve.dir ?? ".");
  if (serve.command !== undefined) {
    const argv = Array.isArray(serve.command)
      ? serve.command
      : String(serve.command).trim().split(/\s+/);
    if (argv.length === 0 || !argv[0]) throw new Error("serve.command is empty");
    return { cmd: argv[0], args: argv.slice(1), cwd: dir };
  }
  return {
    cmd: path.join(dir, "node_modules/.bin/vite"),
    args: ["--port", String(serve.port), "--strictPort"],
    cwd: dir,
  };
}

export function startServer(spec, specDir) {
  if (!spec.serve) return { baseUrl: "", stop() {}, async waitReady() {} };

  const { cmd, args, cwd } = resolveServeCommand(spec.serve, specDir);
  let log = "";
  const child = spawn(cmd, args, { cwd, stdio: "pipe" });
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
