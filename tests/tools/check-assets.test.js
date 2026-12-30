import assert from "node:assert/strict";
import test from "node:test";
import { checkRegistry, checkStyles } from "../../tools/check-assets.mjs";

const files = ["a/item.hbs", "b/item.hbs"];
const prefix = "templates/";
const paths = files.map((name) => prefix + name);

test("template paths distinguish identical basenames", () => {
  checkRegistry(files, paths, prefix);
  assert.throws(() => checkRegistry(files, paths.slice(1), prefix), /Unregistered/);
  for (const path of [
    paths[0],
    "templates/../item.hbs",
    "templates/B/item.hbs",
    "templates/missing.hbs",
  ]) {
    assert.throws(() => checkRegistry(files, [paths[0], path], prefix), /Invalid/);
  }
});

const entries = ["styles/main.css"];
const assets = new Set(["assets/icon.svg"]);

function styles(child) {
  return new Map([
    [entries[0], '@import url("./nested/child.css");'],
    ["styles/nested/child.css", child],
  ]);
}

test("nested CSS resolves assets and imports with exact casing", () => {
  checkStyles(entries, styles("a { background: url(../../assets/icon.svg) }"), assets);
  assert.throws(
    () => checkStyles(entries, styles("url(../../assets/Icon.svg)"), assets),
    /Missing CSS asset/,
  );
  assert.throws(() => checkStyles(entries, styles('@import "../Main.css";')), /Missing stylesheet/);
});

test("CSS rejects cycles, unreachable sheets and oversized imports", () => {
  assert.throws(() => checkStyles(entries, styles('@import "../main.css";')), /Circular/);
  assert.throws(() => checkStyles([], styles("")), /Unreachable/);
  assert.throws(() => checkStyles(entries, styles("a {}\n".repeat(201))), /200/);
});
