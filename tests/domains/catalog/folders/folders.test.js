import { folderGroups } from "../../../../scripts/domains/catalog/folders/folders-core.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  folderIndex,
  folderLevel,
  moveError,
  folderSnapshot,
  applyFolderChange,
} from "../../../../scripts/domains/catalog/folders/folders-core.js";

const folders = [
  { id: "city", name: "Tretogor", parent: "country" },
  { id: "city2", name: "Oxenfurt", parent: "country" },
  { id: "country", name: "Redania", parent: "services" },
  { id: "empty", name: "Seasonal", parent: "services" },
  { id: "market", name: "Market", parent: "city" },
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
  assert.equal(index.tree.has("market"), true);
});
test("moves enforce catalog boundaries, cycles, deep subtrees and stale parents", () => {
  const folder = (key) => ({ ...index.tree.get(key), folder: true });

  assert.equal(moveError(index, folder("country"), "city"), "Folders.Cycle");
  assert.equal(moveError(index, folder("country"), "empty"), null);
  assert.equal(moveError(index, folder("empty"), "city"), null);
  assert.equal(moveError(index, folder("empty"), "country"), null);
  assert.equal(moveError(index, index.items.get("0"), "services"), null);
  assert.equal(moveError(index, index.items.get("0"), "country"), null);
  assert.equal(moveError(index, index.items.get("0"), "city"), "Folders.Same");
  assert.equal(moveError(index, index.items.get("0"), "foreign"), "Folders.Stale");
  assert.equal(moveError(index, { id: "0", parent: "city2" }, "country"), "Folders.Stale");
});

test("deep virtual folders survive storage, promoting only immediate contents on deletion", () => {
  const root = { id: "services" };
  const chain = Array.from({ length: 500 }, (_, i) => ({
    id: "f" + i,
    parent: i ? "f" + (i - 1) : root.id,
    name: "level " + i,
    color: "#abc123",
  }));
  const entries = [
    { id: "service", parent: "f499" },
    { id: "second", parent: "f498" },
  ];
  const tree = folderIndex(root, chain.reverse(), entries);
  const source = { ...tree.tree.get("f498"), folder: true };

  assert.equal(applyFolderChange(tree, source, "move", "f499"), "Folders.Cycle");
  assert.equal(applyFolderChange(tree, source, "delete"), null);

  const layout = JSON.parse(JSON.stringify(folderSnapshot(tree)));
  const restored = folderIndex(
    root,
    layout.folders,
    entries.map((item) => ({ ...item, parent: layout.placements[item.id] })),
  );

  assert.equal(restored.tree.has("f498"), false);
  assert.equal(restored.items.get("second").parent, "f497");
  assert.equal(restored.tree.get("f499").parent, "f497");
  assert.equal(restored.tree.get("f497").count, 2);
  assert.equal(folderLevel(restored, "f499").trail.length, 500);
});
test("virtual folder creation validates its parent, name and color", () => {
  const tree = folderIndex({ id: "services" }, [], []);
  const source = { id: "new", folder: true, parent: "services" };
  const change = { name: " Market ", color: "#112233" };

  for (const invalid of [{ name: " " }, { color: "invalid" }])
    assert.equal(
      applyFolderChange(tree, source, "create", { ...change, ...invalid }),
      "Folders.Stale",
    );
  assert.equal(applyFolderChange(tree, source, "create", change), null);
  assert.equal(folderSnapshot(tree).folders[0].name, "Market");
  assert.equal(applyFolderChange(tree, source, "create", change), "Folders.Stale");
});

test("search groups direct matches before deeper locations and excludes sibling branches", () => {
  const catalog = folderIndex({ id: "services" }, folders, [
    { id: "root", parent: "services" },
    { id: "local", parent: "country" },
    { id: "deep", parent: "market" },
    { id: "other", parent: "empty" },
    { id: "more", parent: "market" },
  ]);
  const rows = ["more", "local", "other", "deep", "root"].map((recordId) => ({ recordId }));
  const groups = folderGroups(catalog, "country", rows);

  assert.deepEqual(
    groups.map((group) => [group.id, group.depth, group.entries.length]),
    [
      ["country", 0, 1],
      ["market", 2, 2],
    ],
  );
  assert.deepEqual(
    groups[1].entries.map((row) => row.recordId),
    ["more", "deep"],
  );
  assert.equal(folderGroups(catalog, "services", rows)[0].id, "services");
});
