import assert from "node:assert/strict";
import test from "node:test";
import {
  historyDocument,
  tenderDocument,
} from "../../../scripts/infrastructure/foundry/history-documents.js";
import { watchHistoryRecords } from "../../../scripts/infrastructure/foundry/history-hooks.js";
import { historyRepository } from "../../../scripts/infrastructure/foundry/foundry-history-roster.js";

function viewer(t) {
  const user = { id: "reader", isGM: false };

  globalThis.game = { user };
  t.after(() => {
    delete globalThis.game;
    delete globalThis.foundry;
  });

  return user;
}

test("History record listeners ignore unrelated flags and unsubscribe by their own handle", (t) => {
  const listeners = new Map();
  const events = ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"];
  let updates = 0;

  globalThis.Hooks = {
    on: (name, callback) => listeners.set(name, callback).size,
    off: (name, handle) => {
      assert.equal(handle, events.indexOf(name) + 1);
      listeners.delete(name);
    },
  };
  t.after(() => delete globalThis.Hooks);

  const stop = watchHistoryRecords(() => updates++);

  assert.equal(listeners.size, 3);
  for (const listener of listeners.values()) {
    for (const flag of ["invoice", "invoiceBatch", "invoiceSeries", "sharedQuote"]) {
      listener({ getFlag: (scope, key) => scope === "adventurers-ledger" && key === flag });
    }
    listener({ getFlag: (_, key) => key === "catalogEntry" });
  }
  assert.equal(updates, 12);
  stop();
  assert.equal(listeners.size, 0);
});

test("only a current GM can load the occurrence roster and its missing recipients", async (t) => {
  const user = viewer(t);
  const pair = { actorId: "A", actorName: "Rin", recipientId: "P", recipientName: "Lee" };
  const group = { quote: { title: "Lodging" }, recipients: [pair] };
  const reads = [];
  const repository = historyRepository(() => [], {
    historySeries: () => {
      reads.push("series");

      return [{ ...group, timer: { due: 0 }, id: "first" }];
    },
    listBatches: () => {
      reads.push("batch");

      return [{ ...group, id: "second" }];
    },
  });

  assert.deepEqual(await repository.roster(), []);
  user.isGM = true;

  const records = await repository.roster();

  assert.deepEqual(reads, ["series", "batch"]);
  assert.deepEqual(
    records.map((row) => row.kind),
    ["series", "batch"],
  );
  assert.deepEqual(
    records.map((row) => row.pairs),
    [[pair], [pair]],
  );
  assert.equal(records[0].dueSeconds, 0);
  assert.equal(records[0].completed, false);
});

test("History checks document visibility and ownership after the UUID lookup", async (t) => {
  const user = viewer(t);
  const lookup = Promise.withResolvers();
  const actor = { documentName: "Actor", sheet: {}, isOwner: false };

  user.isGM = true;
  globalThis.foundry = { utils: { fromUuid: () => lookup.promise } };

  const pending = historyDocument("Actor.A");

  user.isGM = false;
  lookup.resolve(actor);
  assert.equal(await pending, null);
  actor.isOwner = true;
  assert.equal(await historyDocument("Actor.A"), actor);
  actor.visible = false;
  assert.equal(await historyDocument("Actor.A"), null);
});

test("tender links require readable Items or effects and tolerate missing sources", async (t) => {
  const user = viewer(t);
  const item = { documentName: "Item", sheet: {} };

  globalThis.foundry = { utils: { fromUuid: async () => item } };
  item.testUserPermission = () => false;
  assert.equal(await tenderDocument("Item.A"), null);
  item.testUserPermission = (caller, level) => caller === user && level === "OBSERVER";
  assert.equal(await tenderDocument("Item.A"), item);
  item.documentName = "ActiveEffect";
  assert.equal(await tenderDocument("ActiveEffect.A"), item);
  item.documentName = "JournalEntry";
  assert.equal(await tenderDocument("JournalEntry.A"), null);
  globalThis.foundry.utils.fromUuid = async () => {
    throw Error("missing");
  };
  assert.equal(await tenderDocument("Item.A"), null);
  assert.equal(await historyDocument("Actor.A"), null);
});
