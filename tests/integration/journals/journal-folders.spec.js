import { expect, test } from "../helpers/world.js";

async function seedOldFolders() {
  const { Folder, JournalEntry } = foundry.documents;
  const root = "advLedgrJournal0";
  const legacy = (suffix, role) => ({
    _id: "advLedgrJournal" + suffix,
    name: role,
    folder: root,
    type: "JournalEntry",
    flags: { "adventurers-ledger": { journalFolder: role } },
  });
  await Folder.createDocuments([legacy(4, "variants"), legacy(5, "attachments")], { keepId: true });
  await Folder.updateDocuments(
    [1, 2, 3].map((suffix) => ({ _id: "advLedgrJournal" + suffix, color: "#447ba7" })),
  );
  const entries = ["variant", "attachment", "placeVariant"].map((kind) => ({
    name: kind,
    folder: kind === "attachment" ? "advLedgrJournal5" : "advLedgrJournal4",
    flags: { "adventurers-ledger": { catalogEntry: { version: 2, kind } } },
  }));
  const created = await JournalEntry.createDocuments(entries);
  return created.map((entry) => entry.id);
}

test("GM startup retires obsolete folders while keeping standalone catalog records", async ({
  world: { gm },
}) => {
  await gm.waitForFunction(() => game.folders.has("advLedgrJournalA"));
  const ids = await gm.evaluate(seedOldFolders);
  await gm.reload();
  await gm.waitForFunction(() => game.ready && !game.folders.has("advLedgrJournal5"));
  const result = await gm.evaluate((ids) => {
    const folders = game.folders.filter((folder) =>
      folder.getFlag("adventurers-ledger", "journalFolder"),
    );
    return {
      count: folders.length,
      colors: new Set(folders.map((folder) => folder.color.toString())).size,
      parents: ids.map((id) => game.journal.get(id).folder.name),
    };
  }, ids);
  expect(result).toEqual({ count: 9, colors: 9, parents: ["Services", "Places", "Places"] });
});

test("retired folders containing campaign notes or subfolders survive cleanup", async ({
  world: { gm },
}) => {
  await gm.waitForFunction(() => game.folders.has("advLedgrJournalA"));
  const ids = await gm.evaluate(seedOldFolders);
  const [note, child] = await gm.evaluate(async () => {
    const { Folder, JournalEntry } = foundry.documents;
    const note = await JournalEntry.create({ name: "Notes", folder: "advLedgrJournal4" });
    const child = await Folder.create({
      name: "Other",
      type: "JournalEntry",
      folder: "advLedgrJournal5",
    });
    return [note.id, child.id];
  });
  await gm.reload();
  await gm.waitForFunction(
    (id) => game.ready && game.journal.get(id).folder.name === "Places",
    ids[1],
  );
  expect(await gm.evaluate((id) => game.journal.get(id).folder.id, note)).toBe("advLedgrJournal4");
  expect(await gm.evaluate((id) => game.folders.get(id).folder.id, child)).toBe("advLedgrJournal5");
});
