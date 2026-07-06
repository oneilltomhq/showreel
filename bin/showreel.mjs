#!/usr/bin/env node
// showreel CLI — runs in the CONSUMER project (installed as a devDependency).
//
//   showreel capture <spec.json> [tag]     deterministic frames + mp4 + contact sheet
//   showreel probe <spec.json> [atSeconds] replay to T, list the app's registered targets
//   showreel doctor                        verify headless Chrome exposes a real WebGPU adapter
//
// Output goes to ./out/ relative to the current working directory.
import { capture } from "../src/capture.mjs";
import { probe } from "../src/probe.mjs";
import { doctor } from "../src/doctor.mjs";

const [cmd, ...rest] = process.argv.slice(2);

function usage() {
  console.error(
    "usage:\n  showreel capture <spec.json> [tag]\n  showreel probe <spec.json> [atSeconds]\n  showreel doctor"
  );
  process.exit(1);
}

try {
  if (cmd === "capture") {
    const [specPath, tag] = rest;
    if (!specPath) usage();
    console.log(JSON.stringify(await capture(specPath, { tag: tag ?? "a" }), null, 2));
  } else if (cmd === "probe") {
    const [specPath, atArg] = rest;
    if (!specPath) usage();
    console.log(JSON.stringify(await probe(specPath, { at: Number(atArg ?? 0) }), null, 2));
  } else if (cmd === "doctor") {
    console.log(JSON.stringify(await doctor(), null, 2));
  } else {
    usage();
  }
} catch (e) {
  console.error(`showreel ${cmd} failed: ${e.message}`);
  process.exit(1);
}
