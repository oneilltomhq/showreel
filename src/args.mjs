// Minimal CLI argument parsing shared by the showreel commands.
//
// Pulls a `--out <dir>` flag (also `--out=<dir>`) out of the argument list
// and returns the remaining positional arguments in order. Anything else is
// left positional, so `capture <spec> [tag]` and `probe <spec> [at]` keep
// working exactly as before when no flags are given.
export function parseCliArgs(argv) {
  const positionals = [];
  let out;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") {
      out = argv[++i];
      if (out === undefined) throw new Error("--out requires a directory argument");
    } else if (a.startsWith("--out=")) {
      out = a.slice("--out=".length);
    } else {
      positionals.push(a);
    }
  }
  return { positionals, out };
}
