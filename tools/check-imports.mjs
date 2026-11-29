import { readdirSync, readFileSync } from "node:fs";
import { inspectImports } from "./lint/import-graph.mjs";

const scriptsRoot = new URL("../scripts/", import.meta.url);
const filenames = readdirSync(scriptsRoot, { recursive: true })
  .map((filename) => filename.replaceAll("\\", "/"))
  .filter((filename) => /\.(?:js|mjs)$/.test(filename))
  .sort();
const sources = new Map(
  filenames.map((filename) => [filename, readFileSync(new URL(filename, scriptsRoot), "utf8")]),
);
const diagnostics = inspectImports(sources);
for (const diagnostic of diagnostics) console.error(diagnostic);
console.log(
  `Checked imports in ${sources.size} runtime modules; ${diagnostics.length} violations.`,
);
if (diagnostics.length) process.exitCode = 1;
