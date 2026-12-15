import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statfsSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { parseEnv } from "node:util";

const workspace = resolve(import.meta.dirname, "../..");
const runMarker = "invoices-run.json";
const maxAge = 24 * 60 * 60 * 1000;

function configuredRoot() {
  const file = join(workspace, ".env.local");
  const local = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  const path = process.env.E2E_STORAGE_ROOT ?? local.E2E_STORAGE_ROOT;
  if (!path) return join(realpathSync(workspace), ".e2e");
  if (!isAbsolute(path) || dirname(resolve(path)) === resolve(path)) {
    throw Error("Set E2E_STORAGE_ROOT to an absolute, dedicated test directory.");
  }
  return resolve(path);
}

export function storageRoot() {
  const root = configuredRoot();
  mkdirSync(root, { recursive: true });
  if (realpathSync(root) !== root || lstatSync(root).isSymbolicLink()) {
    throw Error("Integration storage must be a real directory without links.");
  }
  return root;
}

export function treeBytes(path) {
  const entry = lstatSync(path);
  if (entry.isSymbolicLink()) throw Error(`Integration storage refuses links: ${path}`);
  if (entry.isFile()) return Math.ceil(entry.size / 4096) * 4096;
  if (!entry.isDirectory()) throw Error(`Expected an ordinary file or directory: ${path}`);
  return readdirSync(path).reduce((total, name) => total + treeBytes(join(path, name)), 4096);
}

export function ensureSpace(root, sources) {
  const required = sources.reduce((total, path) => total + treeBytes(path), 512 * 1024 ** 2);
  const disk = statfsSync(root);
  if (disk.bavail * disk.bsize < required) {
    throw Error(`Integration staging needs ${Math.ceil(required / 1024 ** 2)} MiB free.`);
  }
}

export function writeJson(path, value) {
  writeFileSync(path, JSON.stringify(value, null, 2));
}

export function markRun(directory, state, serverPid = null) {
  writeJson(join(directory, runMarker), {
    kind: "invoices-disposable-v1",
    directory,
    ownerPid: process.pid,
    serverPid,
    state,
  });
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid < 1) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
}

function readRun(directory) {
  if (dirname(directory) !== storageRoot() || !/^run-[\w-]+$/.test(basename(directory))) return;
  if (lstatSync(directory).isSymbolicLink() || realpathSync(directory) !== directory) return;
  try {
    const marker = join(directory, runMarker);
    if (!lstatSync(marker).isFile()) return;
    const run = JSON.parse(readFileSync(marker, "utf8"));
    if (run.kind === "invoices-disposable-v1" && run.directory === directory) return run;
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
  }
}

function removeTree(path) {
  try {
    treeBytes(path);
    rmSync(path, { recursive: true });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

export function cleanRun(directory) {
  const run = readRun(directory);
  if (!run) return false;
  if (run.state === "cleaned") return true;
  const stopped = run.state === "stopped";
  if (!(stopped && run.ownerPid === process.pid) && isAlive(run.ownerPid)) return false;
  if (!["stopped", "running", "provisioning"].includes(run.state)) return false;
  if (run.serverPid === null ? run.state === "running" : isAlive(run.serverPid)) return false;
  for (const name of ["Data", "Config"]) removeTree(join(directory, name));
  markRun(directory, "cleaned");
  return true;
}

function prune(paths) {
  const entries = paths.map((path) => ({ path, time: statSync(path).mtimeMs }));
  entries.sort((first, second) => second.time - first.time);
  for (const [index, entry] of entries.entries()) {
    if (index >= 10 || Date.now() - entry.time >= maxAge) removeTree(entry.path);
  }
}

function isReport(path) {
  const html = path.endsWith("-report");
  const marker = join(path, html ? "index.html" : ".last-run.json");
  if (!existsSync(marker) || !lstatSync(marker).isFile()) return false;
  const content = readFileSync(marker, "utf8");
  if (html) return content.includes("<title>Playwright Test Report</title>");
  try {
    const result = JSON.parse(content);
    return typeof result?.status === "string" && Array.isArray(result.failedTests);
  } catch {
    return false;
  }
}

function expired(path, cutoff) {
  const entry = lstatSync(path);
  if (entry.isSymbolicLink() || entry.mtimeMs >= cutoff) return false;
  if (entry.isFile()) return ![".keep", "README.md"].includes(basename(path));
  return (
    entry.isDirectory() && readdirSync(path).every((name) => expired(join(path, name), cutoff))
  );
}

export function pruneReports() {
  const root = storageRoot();
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^[\w.-]+-(report|results)$/.test(entry.name)) continue;
    const path = join(root, entry.name);
    if (expired(path, Date.now() - 7 * maxAge) && isReport(path)) removeTree(path);
  }
}

export function pruneRuns() {
  const root = storageRoot();
  const entries = readdirSync(root, { withFileTypes: true });
  const completed = entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith("run-"))
    .map((entry) => join(root, entry.name))
    .filter(cleanRun);
  prune(completed);
}
