import assert from "node:assert/strict";
import test from "node:test";
import { decodeNative, encodeNative } from "../../scripts/journals/native-core.js";
import { journalFolderRole } from "../../scripts/journals/journal-records-core.js";
import { planMigration } from "../../scripts/journals/migration.js";

const snapshot = {
  version: 8,
  actorId: "aaaaaaaaaaaaaaaa",
  recipientId: "bbbbbbbbbbbbbbbb",
  title: "Guild dues",
  description: "First week",
  lines: [{ kind: "actor", label: "Gold", path: "system.currency.gp", amount: 5 }],
  rewards: [{ kind: "actor", label: "Silver", path: "system.currency.sp", amount: 1 }],
  series: { id: "cccccccccccccccc", occurrence: "week:1" },
};
const record = {
  snapshot,
  status: "partial",
  contributions: [{ amounts: [2] }],
  history: { version: 1, events: [{ timestamp: 123, type: "partiallyFulfilled" }] },
};

test("a native receipt is an independent snapshot without browser keys or document IDs", () => {
  const stored = encodeNative("invoice", { ...record, id: "ignored", keyIds: ["old"] });
  const first = decodeNative("invoice", stored);
  assert.deepEqual(first, record);
  first.snapshot.title = "Edited";
  assert.deepEqual(decodeNative("invoice", stored), record);
  assert.equal(journalFolderRole({ invoice: stored }), "history");
});

test("incompatible documents and malformed terms never become payable", () => {
  const stored = encodeNative("invoice", record);
  assert.equal(decodeNative("invoiceBatch", stored), null);
  for (const raw of ["{", null, JSON.stringify({ ...JSON.parse(stored), version: 2 })]) {
    assert.equal(decodeNative("invoice", raw), null);
  }
  for (const changes of [
    { version: 99 },
    { recipientId: null },
    { actorId: "" },
    { lines: [{ amount: -1 }] },
    { rewards: [null] },
  ]) {
    assert.throws(() =>
      encodeNative("invoice", { ...record, snapshot: { ...snapshot, ...changes } }),
    );
  }
  for (const changes of [
    { status: "lost" },
    { history: { version: 2 } },
    { contributions: [{ amounts: [-1] }] },
    { payment: { steps: [], confirmed: 1 } },
  ]) {
    assert.throws(() => encodeNative("invoice", { ...record, ...changes }));
  }
});

test("native schedules, batches, and held rolls retain their versioned content", () => {
  const group = {
    version: 2,
    name: "Group",
    quote: snapshot,
    recipients: [{ actorId: snapshot.actorId, recipientId: snapshot.recipientId }],
  };
  for (const [type, body, folder] of [
    ["invoiceSeries", group, "series"],
    ["invoiceBatch", group, "batches"],
    ["pendingRoll", { snapshot, rolls: { price: 0 } }, "history"],
  ]) {
    const stored = encodeNative(type, body);
    assert.deepEqual(decodeNative(type, stored), body);
    assert.equal(journalFolderRole({ [type]: stored }), folder);
  }
});

test("preflight refuses an unreadable record and rejects an inactive GM without writing", async (t) => {
  const prior = globalThis.game;
  t.after(() => {
    globalThis.game = prior;
  });
  const gm = { id: "gm", isGM: true };
  globalThis.game = { user: gm, users: { activeGM: gm } };
  const doc = {
    id: "unreadable",
    getFlag: (_module, flag) => (flag === "invoice" ? { wrapped: [] } : null),
  };
  const vault = { readGM: async () => null };
  await assert.rejects(planMigration(vault, [doc]), /Unreadable/);
  globalThis.game.users.activeGM = null;
  await assert.rejects(planMigration(vault, [doc]), /active GM/);
});
