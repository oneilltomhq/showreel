// LIMITATION 3 regression: `serve.command` lets a spec run an arbitrary dev
// server (e.g. `vite --mode examples`, or a non-vite server) while keeping
// the port/strictPort responsibility with the author and the readiness wait
// on serve.port. The default (no command) path is unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { resolveServeCommand } from "../src/serve.mjs";

const SPEC_DIR = "/repo/shots";

test("default: app's own vite with --port/--strictPort (unchanged)", () => {
  const r = resolveServeCommand({ dir: "..", port: 5178 }, SPEC_DIR);
  assert.equal(r.cmd, path.resolve(SPEC_DIR, "..", "node_modules/.bin/vite"));
  assert.deepEqual(r.args, ["--port", "5178", "--strictPort"]);
  assert.equal(r.cwd, path.resolve(SPEC_DIR, ".."));
});

test("command as array: used verbatim, cwd from serve.dir", () => {
  const r = resolveServeCommand(
    { dir: "..", port: 5178, command: ["vite", "--mode", "examples", "--port", "5178", "--strictPort"] },
    SPEC_DIR
  );
  assert.equal(r.cmd, "vite");
  assert.deepEqual(r.args, ["--mode", "examples", "--port", "5178", "--strictPort"]);
  assert.equal(r.cwd, path.resolve(SPEC_DIR, ".."));
});

test("command as string: whitespace-split", () => {
  const r = resolveServeCommand({ port: 8000, command: "python3 -m http.server 8000" }, SPEC_DIR);
  assert.equal(r.cmd, "python3");
  assert.deepEqual(r.args, ["-m", "http.server", "8000"]);
  assert.equal(r.cwd, path.resolve(SPEC_DIR, "."));
});

test("empty command throws", () => {
  assert.throws(() => resolveServeCommand({ port: 1, command: "   " }, SPEC_DIR), /empty/);
});
