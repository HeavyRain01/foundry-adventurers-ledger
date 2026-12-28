import assert from "node:assert/strict";
import test from "node:test";
import { access, act, group, request } from "../shared-fixture.js";
import {
  createSharedQuote,
  sharedProgress,
} from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { advanceSharedQuote } from "../../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";
import { fundPrices } from "../../../../../scripts/domains/transactions/shared/split/party-funding-core.js";
import { reminderTargets } from "../../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import { rememberBalance } from "../../../../../scripts/domains/transactions/shared/split/party-reset-core.js";

function exchange() {
  const draft = group({ split: true });

  draft.recipients.length = 3;

  const price = { ...draft.quote.lines[0], precision: 2, amount: 10 };

  draft.quote.lines = [price];
  draft.quote.rewards = [{ ...price, amount: 50 }];

  return createSharedQuote(draft);
}

const amounts = (record) => record.shares.map((row) => row.amounts);
const funds = (cash) => (actorId) => ({
  actorSource: { system: { crowns: cash[actorId] } },
  inventory: [],
});
const gm = { isGM: true };
const adjust = (record, index, amount) =>
  act(record, "Alice", "adjust", { actorId: "Mira", changes: [{ index, amount }] });

const managed = (record) => act(record, "GM", "setAutoBalance", { enabled: true }, gm);
const changeAsGM = (record, index, amount) =>
  act(
    record,
    "GM",
    "adjust",
    { actingFor: "Alice", actorId: "Mira", changes: [{ index, amount }] },
    gm,
  );

test("issuance prefers whole coins and only GM-managed edits redistribute the remainder", () => {
  const start = exchange();

  assert.deepEqual(amounts(start), [
    [4, 17],
    [3, 17],
    [3, 16],
  ]);
  fundPrices(start, funds({ Mira: 0, Aldren: 4.33, Vera: 8 }));
  assert.deepEqual(amounts(start), [
    [0, 17],
    [4, 17],
    [6, 16],
  ]);

  const edited = adjust(start, 1, 13);

  assert.deepEqual(amounts(edited), [
    [0, 13],
    [4, 17],
    [6, 16],
  ]);
  assert.equal(sharedProgress(edited)[1].remaining, 4);
  checkManagedAmounts(edited);
});

test("the GM switch preserves votes, rejects concurrent edits and restores manual control", () => {
  const start = act(exchange(), "Jo", "approve");
  const toggle = request(start, "setAutoBalance", { enabled: true });

  assert.equal(advanceSharedQuote(start, toggle, access("Alice")), null);
  assert.equal(
    advanceSharedQuote(start, { ...toggle, actingFor: "Alice" }, access("GM", gm)),
    null,
  );

  const locked = managed(start);

  assert.deepEqual(locked.votes, ["Jo"]);
  assert.equal(reminderTargets(locked).length, 2);
  assert.deepEqual(reminderTargets(managed(adjust(start, 0, 0))), []);

  const fields = { actorId: "Mira", changes: [{ index: 0, amount: 5 }] };

  for (const record of [start, locked]) {
    assert.equal(
      advanceSharedQuote(locked, request(record, "adjust", fields), access("Alice")),
      null,
    );
  }
  checkReopenedSplit(locked);
});

test("fractional capacity covers the last coin exactly or exposes a real shortfall", () => {
  const start = exchange();

  fundPrices(start, funds({ Mira: 0.5, Aldren: 4.33, Vera: 5.25 }));
  assert.deepEqual(
    amounts(start).map((row) => row[0]),
    [0.5, 4.33, 5.17],
  );
  fundPrices(start, funds({ Mira: 0.25, Aldren: 4.33, Vera: 5.25 }));
  assert.equal(sharedProgress(start)[0].remaining, 0.17);
});

test("only the GM on the current pending revision restores the issued amounts and pins", () => {
  const start = rememberBalance(changeAsGM(managed(exchange()), 1, 12));
  const edited = act(
    changeAsGM(changeAsGM(start, 0, 6), 1, 15),
    "GM",
    "approveFor",
    { recipientId: "Jo" },
    gm,
  );
  const intent = request(edited, "resetBalance");
  const manager = access("GM", gm);

  assert.equal(advanceSharedQuote(edited, intent, access("Alice")), null);
  assert.equal(advanceSharedQuote(edited, { ...intent, actingFor: "Jo" }, manager), null);
  assert.equal(advanceSharedQuote({ ...edited, status: "paid" }, intent, manager), null);

  const restored = act(JSON.parse(JSON.stringify(edited)), "GM", "resetBalance", {}, gm);

  assert.deepEqual(amounts(restored), amounts(start));
  assert.deepEqual(restored.shares[0].fixed, [1]);
  assert.deepEqual(restored.votes, []);
  assert.deepEqual(restored.proxies, []);
  assert.equal(advanceSharedQuote(restored, intent, manager), null);
  assert.deepEqual(edited.votes, ["Jo"]);
});

test("a legacy split without a starting balance can be rebuilt with current caps", () => {
  const edited = adjust(exchange(), 0, 6);
  const restored = act(
    edited,
    "GM",
    "resetBalance",
    {},
    {
      ...gm,
      paymentState: funds({ Mira: 0, Aldren: 8, Vera: 9 }),
    },
  );

  assert.deepEqual(amounts(restored), [
    [0, 17],
    [5, 17],
    [5, 16],
  ]);
  assert.deepEqual(restored.shares[0].fixed, []);
  assert.ok(restored.initialBalance);
});

function checkManagedAmounts(edited) {
  const locked = managed(edited);

  assert.deepEqual(amounts(locked), amounts(edited));

  const balanced = changeAsGM(locked, 1, 12);

  assert.deepEqual(amounts(balanced), [
    [0, 12],
    [4, 19],
    [6, 19],
  ]);
  assert.deepEqual(balanced.shares[0].fixed, [1]);
  assert.ok(sharedProgress(balanced).every((line) => !line.remaining && !line.excess));
}

function checkReopenedSplit(locked) {
  const updated = changeAsGM(locked, 0, 5);

  assert.deepEqual(updated.votes, []);
  assert.deepEqual(amounts(updated), [
    [5, 17],
    [3, 17],
    [2, 16],
  ]);

  const open = act(updated, "GM", "setAutoBalance", { enabled: false }, gm);

  assert.deepEqual(amounts(adjust(open, 0, 1)), [
    [1, 17],
    [3, 17],
    [2, 16],
  ]);
}
