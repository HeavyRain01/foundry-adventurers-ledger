import assert from "node:assert/strict";
import { test } from "node:test";
import { folderIndex, folderLevel, moveError } from "../../scripts/catalog/folders-core.js";

const folders = [
  { id: "city", name: "Tretogor", parent: "country" },
  { id: "city2", name: "Oxenfurt", parent: "country" },
  { id: "country", name: "Redania", parent: "services" },
  { id: "empty", name: "Seasonal", parent: "services" },
  { id: "invalid", name: "Unknown", parent: "city" },
  { id: "foreign", name: "Other", parent: "places" },
];
const index = folderIndex(
  { id: "services" },
  folders,
  Array.from({ length: 10 }, (_, i) => ({ id: String(i), parent: i < 3 ? "city" : "city2" })),
);

test("folders show only direct children and count all eligible descendants", () => {
  const root = folderLevel(index, "missing");
  assert.deepEqual(
    root.folders.map((node) => [node.id, node.subfolders, node.count]),
    [
      ["country", 2, 10],
      ["empty", 0, 0],
    ],
  );
  assert.deepEqual(
    folderLevel(index, "services", true).folders.map((node) => node.id),
    ["country"],
  );
  assert.deepEqual(
    folderLevel(index, "country").folders.map((node) => node.count),
    [7, 3],
  );
  assert.deepEqual(
    folderLevel(index, "city").trail.map((node) => node.id),
    ["services", "country", "city"],
  );
  assert.equal(index.tree.has("foreign"), false);
  assert.equal(index.tree.has("invalid"), false);
});
test("moves enforce catalog boundaries, cycles, subtree depth and stale parents", () => {
  const folder = (key) => ({ ...index.tree.get(key), folder: true });
  assert.equal(moveError(index, folder("country"), "city"), "Folders.Cycle");
  assert.equal(moveError(index, folder("country"), "empty"), "Folders.Depth");
  assert.equal(moveError(index, folder("empty"), "city"), "Folders.Depth");
  assert.equal(moveError(index, folder("empty"), "country"), null);
  assert.equal(moveError(index, index.items.get("0"), "services"), null);
  assert.equal(moveError(index, index.items.get("0"), "country"), null);
  assert.equal(moveError(index, index.items.get("0"), "city"), "Folders.Same");
  assert.equal(moveError(index, index.items.get("0"), "foreign"), "Folders.Stale");
  assert.equal(moveError(index, { id: "0", parent: "city2" }, "country"), "Folders.Stale");
});
