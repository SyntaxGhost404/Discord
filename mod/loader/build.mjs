// Bundle src/entry.js into one Hermes-friendly JS, then compile to plugins.hbc (v98).
//
//   HERMESC=/path/to/hermesc node build.mjs
//
// HERMESC must point at the linux64 hermesc from hermes-compiler@250829098.x
// (the Hermes bytecode v98 line that matches this Discord build's VM).
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";

const HERMESC = process.env.HERMESC;
const OUT_JS = "dist/plugins.bundle.js";
const OUT_HBC = "dist/plugins.hbc";

mkdirSync("dist", { recursive: true });

await build({
  entryPoints: ["src/entry.js"],
  bundle: true,
  format: "iife",
  platform: "neutral",
  target: ["es2015"], // Hermes supports a modern-ish subset; stay conservative
  legalComments: "none",
  outfile: OUT_JS,
});
console.log("bundled ->", OUT_JS);

if (!HERMESC || !existsSync(HERMESC)) {
  console.error(
    "\nhermesc not found. Set HERMESC to the linux64 binary from\n" +
      "hermes-compiler@250829098.x, e.g.\n" +
      "  node_modules/hermes-compiler/hermesc/linux64-bin/hermesc\n"
  );
  process.exit(1);
}

execFileSync(HERMESC, ["-emit-binary", "-O", "-out", OUT_HBC, OUT_JS], {
  stdio: "inherit",
});
console.log("compiled ->", OUT_HBC, "(Hermes bytecode v98)");
