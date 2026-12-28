import test from "node:test";
import assert from "node:assert/strict";
import { dinner } from "../../transactions/shared/shared-fixture.js";
import { createHistoryService } from "../../../../scripts/domains/reporting/history/history-service.js";
import { sharedHistoryResult } from "../../../../scripts/domains/reporting/history/shared-history-core.js";
import { sharedHistory } from "../../../../scripts/domains/reporting/shared-reports-core.js";
import { confirmedPayments } from "../../../../scripts/domains/reporting/statistics/statistics-core.js";

const player = { id: "Jo", isGM: false };
const gm = { id: "Owner", isGM: true };
const selection = { clock: "real", order: "newest", unit: "none" };

function invoice(actorId, recipientId, status = "pending") {
  return {
    id: actorId,
    snapshot: { actorId, recipientId, lines: [{ amount: 5 }] },
    status,
    history: { version: 1, events: [{ type: "created", timestamp: 100 }] },
  };
}

function service(viewer, rows, overrides) {
  return createHistoryService(
    {
      viewer: () => viewer,
      list: () => rows,
      roster: () => assert.fail("unauthorized roster read"),
      ...overrides,
    },
    () => null,
  );
}

test("trusted viewer replaces a shared row's supplied subject before options, counts and details", async () => {
  const record = { ...dinner(), status: "paid", issue: { timestamp: 200 } };
  const rows = [
    ...sharedHistory([record], "Alice"),
    invoice("own", "Jo"),
    invoice("other", "Alice"),
  ];
  const before = structuredClone(rows);
  const history = service(player, rows);
  const query = await history.load();
  const page = query.page({ ...selection, isGM: true, viewer: "Alice" });

  assert.deepEqual(query.header.types, ["regular", "recurring", "shared"]);
  assert.deepEqual(
    query.header.subjects.map((row) => row.actorId),
    ["Aldren", "Elin", "own"],
  );
  assert.deepEqual(
    page.shown.map(({ entry }) => entry.id),
    ["dinner", "own"],
  );
  assert.equal(query.invoice("other"), undefined);
  assert.equal(await history.canOpen("other"), null);
  assert.equal(await history.canOpen("other", true), null);
  assert.equal(query.page({ ...selection, fields: { actorId: "Mira" } }).shown.length, 0);
  assert.equal(sharedHistoryResult(query.invoice("dinner")).rows[0].amount, 30n);
  assert.deepEqual(rows, before);

  const outsider = await service({ id: "unrelated", isGM: false }, rows).load();

  assert.equal(outsider.header.count, 0);
  assert.deepEqual(outsider.header.subjects, []);
});

test("History and Statistics share confirmed writes but only Statistics requires dated movements", async () => {
  const record = { ...dinner(), status: "review", issue: { timestamp: 200 } };

  record.movements = ["Aldren", "Mira", "Unknown"].map((actorId) => ({
    actorId,
    gameTime: { worldSeconds: 100 },
    allocations: [{ index: 0, amount: 4 }],
  }));

  const history = service(player, sharedHistory([record]));
  const query = await history.load();
  const row = query.invoice("dinner");

  assert.equal(sharedHistoryResult(row).rows[0].amount, 4n);
  assert.deepEqual(
    confirmedPayments([row]).map((movement) => movement.quantity),
    [4n],
  );

  const legacy = { ...record, status: "paid", movements: [] };
  const [paid] = sharedHistory([legacy], "Jo");

  assert.equal(sharedHistoryResult(paid).rows[0].amount, 30n);
  assert.deepEqual(confirmedPayments([paid]), []);
});

test("only GM History reads the roster and retains full entries for filtered actions", async () => {
  const rows = [invoice("one", "Jo"), invoice("two", "Alice")];
  const pairs = rows.map((row) => ({ ...row.snapshot }));

  pairs.push({ actorId: "missing", recipientId: "Alice" });
  for (const row of rows) row.snapshot.batch = { id: "batch1" };

  const roster = () => [{ id: "batch1", kind: "batch", pairs }];
  const query = await service(gm, rows, { roster }).load();
  const entryId = '["batch","batch1",null]';
  const page = query.page({ ...selection, fields: { actorId: "one" }, entryId });

  assert.deepEqual(query.header.types, ["regular", "mass", "recurring", "shared"]);
  assert.deepEqual(page.entry.invoices, [rows[0]]);
  assert.deepEqual(page.complete.invoices, rows);
  assert.deepEqual(query.entry(entryId).unsent, [pairs[2]]);

  const pending = await service(gm, [...rows, rows[0], invoice("closed", "Alice", "paid")]).load(
    true,
  );

  assert.equal(pending.header.count, 2);
  assert.ok(pending.page(selection).shown.every(({ entry }) => entry.individual));
  assert.equal(pending.header.gameDates, false);
});

test("a role change at either repository read invalidates the load and all previous queries", async () => {
  for (const step of ["list", "roster"]) {
    let viewer = gm;
    const rows = [invoice("one", "Jo")];
    const access = { viewer: () => viewer, roster: () => [] };
    const history = service(gm, rows, access);
    const previous = await history.load();
    const current = await history.canOpen("one");
    const interrupted = service(gm, rows, {
      viewer: access.viewer,
      [step]: () => {
        viewer = { ...gm, isGM: false };

        return [];
      },
    });

    await assert.rejects(interrupted.load(), /viewer changed/);
    assert.equal(previous.current(), false);
    assert.equal(current(), false);
    assert.throws(() => previous.page(selection), /viewer changed/);
    assert.throws(() => previous.entry("one"), /viewer changed/);
    assert.throws(() => previous.invoice("one"), /viewer changed/);
  }
});

test("missing and malformed viewers never read records and a failed lookup can be retried", async () => {
  for (const viewer of [null, {}, { ...player, id: "" }, { ...player, isGM: "false" }]) {
    const history = service(viewer, [], { list: () => assert.fail("should not read") });

    await assert.rejects(history.load(), /viewer unavailable/);
  }

  let first = true;
  const history = service(gm, [], {
    roster: () => {
      if (first) {
        first = false;
        throw Error("roster unavailable");
      }

      return [];
    },
  });

  await assert.rejects(history.load(), /roster unavailable/);
  assert.equal((await history.load()).header.count, 0);
});
