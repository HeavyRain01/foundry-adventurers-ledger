import assert from "node:assert/strict";
import { test } from "node:test";
import { writeCatalogRecord } from "../../../../scripts/infrastructure/persistence/catalog/foundry-catalog-records.js";
import { journalPlacement } from "../../../../scripts/infrastructure/persistence/journals/journal-placement-core.js";

const root = { id: "places", type: "JournalEntry" };
const country = { id: "country", type: "JournalEntry", folder: root };
const region = { id: "region", type: "JournalEntry", folder: country };

test("reconciliation keeps native catalog descendants but repairs misplaced records", () => {
  for (const folder of [root, country, region])
    assert.deepEqual(journalPlacement(folder, "places", root.id), {});
  for (const role of ["services", "history", "categories"])
    assert.deepEqual(journalPlacement(region, role, role), { folder: role });
  assert.deepEqual(journalPlacement(country, "history", root.id), { folder: root.id });

  const loop = { ...country };

  loop.folder = loop;
  for (const folder of [null, loop, { ...country, type: "Actor" }, { ...country, folder: region }])
    assert.deepEqual(journalPlacement(folder, "places", root.id), { folder: root.id });
});

test("catalog edits and restores only write flags for correctly filed entries", async (context) => {
  globalThis.game = { user: { id: "gm" } };
  globalThis.foundry = { data: { operators: { ForcedReplacement: { create: (data) => data } } } };
  context.after(() => {
    delete globalThis.game;
    delete globalThis.foundry;
  });

  const updates = [];
  const document = {
    folder: region,
    getFlag: () => undefined,
    update: (data) => updates.push(data),
  };

  for (const kind of ["service", "place"]) {
    for (const restored of [undefined, { key: "record", number: 1 }]) {
      const result = await writeCatalogRecord(
        document,
        { kind },
        null,
        null,
        root.id,
        null,
        restored,
      );

      assert.equal(result, null);
      assert.ok(Object.keys(updates.at(-1)).every((key) => key.startsWith("flags.")));
    }
  }
  assert.equal(updates.length, 4);
});
