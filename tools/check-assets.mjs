import { fileURLToPath } from "node:url";
import { readdir } from "node:fs/promises";
import { join, posix, relative } from "node:path";

export async function assetPaths(directory, extension) {
  const root = fileURLToPath(directory);
  const files = await readdir(root, { recursive: true, withFileTypes: true });

  return files
    .filter((entry) => entry.isFile() && entry.name.endsWith(extension))
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .map((name) => name.replaceAll("\\", "/"))
    .sort();
}

export function checkRegistry(files, paths, prefix) {
  const remaining = new Set(files);

  for (const path of paths) {
    if (!path.startsWith(prefix) || !remaining.delete(path.slice(prefix.length))) {
      throw Error(`Invalid or duplicate template path: ${path}`);
    }
  }
  if (remaining.size) throw Error(`Unregistered templates: ${[...remaining]}`);
}

function resolveStyle(path, reference) {
  if (/[:\\?#%]|^\//.test(reference)) throw Error(`Invalid CSS reference: ${reference}`);

  return posix.join(posix.dirname(path), reference);
}

export function checkStyles(entries, sources, assets = new Set()) {
  const visited = new Set();
  const active = new Set();

  function visit(path) {
    if (active.has(path)) throw Error(`Circular CSS import: ${path}`);
    if (visited.has(path)) return;
    if (!sources.has(path)) throw Error(`Missing stylesheet: ${path}`);

    const css = sources.get(path).replace(/\/\*[\s\S]*?\*\//g, "");

    if (css.split("\n").filter((line) => line.trim()).length > 200) {
      throw Error(`Stylesheet exceeds 200 code lines: ${path}`);
    }
    active.add(path);
    checkReferences(css, path, visit, assets);
    active.delete(path);
    visited.add(path);
  }

  for (const path of entries) visit(path);
  for (const path of sources.keys()) {
    if (!visited.has(path)) throw Error(`Unreachable stylesheet: ${path}`);
  }
}

function checkReferences(css, path, visit, assets) {
  const references = /(@import\s+)(?:url\(\s*)?["']?([^"'\s);]+)|url\(\s*["']?([^"'\s)]+)/gi;

  for (const [, statement, imported, url] of css.matchAll(references)) {
    if (statement) visit(resolveStyle(path, imported));
    else if (!assets.has(resolveStyle(path, url)))
      throw Error(`Missing CSS asset: ${path} → ${url}`);
  }
}
