import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function clean(root) {
  execFileSync(process.execPath, ["tools/run-integration.mjs", "--clean"], {
    env: { ...process.env, E2E_STORAGE_ROOT: root },
    stdio: "pipe",
  });
}

function fixture(root, name, files) {
  const directory = join(root, name);
  mkdirSync(directory);
  for (const [file, value] of Object.entries(files)) {
    writeFileSync(join(directory, file), value);
    utimesSync(join(directory, file), 1, 1);
  }
  utimesSync(directory, 1, 1);
  return directory;
}

test("external cleanup respects launcher locks, report markers, age and saved evidence", (t) => {
  const root = mkdtempSync(join(tmpdir(), "ledger-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const html = { "index.html": "<title>Playwright Test Report</title>" };
  const report = fixture(root, "old-report", html);
  const results = fixture(root, "old-results", {
    ".last-run.json": JSON.stringify({ status: "failed", failedTests: [] }),
  });
  const saved = fixture(root, "saved-report", { ...html, ".keep": "" });
  const other = fixture(root, "other-report", { "index.html": "notes" });
  const recent = fixture(root, "recent-report", html);
  utimesSync(join(recent, "index.html"), new Date(), new Date());
  const lock = join(root, "launcher.lock");
  writeFileSync(lock, "");
  assert.throws(() => clean(root));
  assert.ok(existsSync(report));
  rmSync(lock);
  clean(root);
  for (const path of [lock, report, results]) assert.ok(!existsSync(path));
  for (const path of [saved, other, recent]) assert.ok(existsSync(path));
});
