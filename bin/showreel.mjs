#!/usr/bin/env node
// showreel CLI — runs in the CONSUMER project (installed as a devDependency).
//
//   showreel capture <spec.json> [tag] [--out <dir>]   deterministic frames + mp4 + contact sheet
//   showreel probe <spec.json> [atSeconds] [--out <dir>] replay to T, list the app's registered targets
//   showreel doctor                                     verify headless Chrome exposes a real WebGPU adapter
//
// Output goes to <dir>/ (default ./out/, relative to the current working
// directory). Pass --out to write somewhere else, e.g. when specs live in a
// subdir but outputs should land at the repo root.
import { capture } from "../src/capture.mjs";
import { probe } from "../src/probe.mjs";
import { doctor } from "../src/doctor.mjs";
import { parseCliArgs } from "../src/args.mjs";

const [cmd, ...rest] = process.argv.slice(2);

function usage() {
  console.error(
    "usage:\n  showreel capture <spec.json> [tag] [--out <dir>]\n  showreel probe <spec.json> [atSeconds] [--out <dir>]\n  showreel doctor"
  );
  process.exit(1);
}

try {
  if (cmd === "capture") {
    const { positionals, out } = parseCliArgs(rest);
    const [specPath, tag] = positionals;
    if (!specPath) usage();
    const opts = { tag: tag ?? "a" };
    if (out !== undefined) opts.outRoot = out;
    console.log(JSON.stringify(await capture(specPath, opts), null, 2));
  } else if (cmd === "probe") {
    const { positionals, out } = parseCliArgs(rest);
    const [specPath, atArg] = positionals;
    if (!specPath) usage();
    const opts = { at: Number(atArg ?? 0) };
    if (out !== undefined) opts.outRoot = out;
    console.log(JSON.stringify(await probe(specPath, opts), null, 2));
  } else if (cmd === "doctor") {
    console.log(JSON.stringify(await doctor(), null, 2));
  } else {
    usage();
  }
} catch (e) {
  console.error(`showreel ${cmd} failed: ${e.message}`);
  process.exit(1);
}
