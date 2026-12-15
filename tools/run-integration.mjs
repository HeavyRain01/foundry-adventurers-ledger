import { spawn } from "node:child_process";
import { once } from "node:events";
import { openSync, closeSync, unlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { pruneReports, pruneRuns, storageRoot } from "./integration/storage.mjs";

const root = resolve(import.meta.dirname, "..");

async function run() {
  const lock = join(storageRoot(), "launcher.lock");
  const handle = openSync(lock, "wx");
  try {
    pruneRuns();
    if (process.argv[2] === "--clean") return pruneReports();
    process.exitCode = await playwright(process.argv.slice(2));
  } finally {
    try {
      pruneRuns();
    } finally {
      closeSync(handle);
      unlinkSync(lock);
    }
  }
}

async function playwright(args) {
  const cli = join(root, "node_modules/@playwright/test/cli.js");
  const child = spawn(process.execPath, [cli, "test", ...args], {
    cwd: root,
    stdio: "inherit",
    env: {
      ...process.env,
      PLAYWRIGHT_BROWSERS_PATH:
        process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(root, "node_modules/.cache/ms-playwright"),
    },
  });
  const [status] = await once(child, "exit");
  return status ?? 1;
}

await run();
