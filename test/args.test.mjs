// BUG 2 regression: `--out <dir>` is parsed out of the CLI args, leaving the
// positional spec/tag (or spec/at) intact so default behavior is unchanged.
import test from "node:test";
import assert from "node:assert/strict";
import { parseCliArgs } from "../src/args.mjs";

test("no flags: positionals pass through unchanged, out undefined", () => {
  const { positionals, out } = parseCliArgs(["shots/tour.json", "b"]);
  assert.deepEqual(positionals, ["shots/tour.json", "b"]);
  assert.equal(out, undefined);
});

test("--out <dir> is extracted, positionals preserved in order", () => {
  const { positionals, out } = parseCliArgs(["shots/tour.json", "b", "--out", "/tmp/reel"]);
  assert.deepEqual(positionals, ["shots/tour.json", "b"]);
  assert.equal(out, "/tmp/reel");
});

test("--out before positionals still works", () => {
  const { positionals, out } = parseCliArgs(["--out", "dist/reel", "shots/tour.json"]);
  assert.deepEqual(positionals, ["shots/tour.json"]);
  assert.equal(out, "dist/reel");
});

test("--out=<dir> form", () => {
  const { positionals, out } = parseCliArgs(["shots/tour.json", "--out=./frames"]);
  assert.deepEqual(positionals, ["shots/tour.json"]);
  assert.equal(out, "./frames");
});

test("--out with no argument throws", () => {
  assert.throws(() => parseCliArgs(["shots/tour.json", "--out"]), /--out requires/);
});
