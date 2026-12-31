import assert from "node:assert/strict";
import test from "node:test";
import { access, act, approveAll, group, request } from "../shared-fixture.js";
import { advanceSharedQuote } from "../../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";
import {
  createSharedQuote,
  sharedProgress,
} from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { previewSplit } from "../../../../../scripts/domains/transactions/shared/split/party-split-core.js";
import { sharedStage } from "../../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import { planSharedSettlement } from "../../../../../scripts/domains/transactions/shared/shared-settlement-core.js";
import { sharedMovements } from "../../../../../scripts/domains/reporting/shared-reports-core.js";

function draft() {
  const input = group({ split: true });

  input.quote.rewards = [{ ...input.quote.lines[0], amount: 20 }];

  return input;
}

const adjust = (actorId, amount, index = 0) => ({ actorId, changes: [{ index, amount }] });
const reject = (record, userId, type, fields, options) =>
  assert.equal(
    advanceSharedQuote(record, request(record, type, fields), access(userId, options)),
    null,
  );
const gm = { isGM: true };

test("auto balancing limits fractional amounts and preserves exact manual input", () => {
  const input = draft();

  input.quote.lines[0].precision = 2;
  input.quote.lines[0].amount = 1.03;

  const record = createSharedQuote(input);

  assert.deepEqual(
    record.shares.map((row) => row.amounts[0]),
    [1, 0.03, 0, 0, 0],
  );

  const fields = adjust("Aldren", 0.52);
  const preview = previewSplit(record, fields.actorId, fields.changes);
  const edited = act(record, "Jo", "adjust", fields);

  assert.deepEqual(edited.shares, preview.shares);
  assert.deepEqual(edited.shares[4].amounts, [0, 4]);
  assert.equal(sharedStage(edited), "approval");
  assert.equal(sharedProgress(edited)[0].excess, 0.49);
  for (const amount of [-1, 0.123, 2, "1", Number.NaN, Infinity])
    reject(edited, "Jo", "adjust", adjust("Aldren", amount));
  reject(edited, "Jo", "adjust", adjust("Aldren", 1, 5));
  reject(edited, "Jo", "adjust", adjust("Aldren", 1), {
    canConfirm: (row) => row.actorId !== "Aldren",
  });
  reject(edited, "Alice", "adjust", adjust("Aldren", 1));
  reject(edited, "Jo", "adjust", adjust("Aldren", 1), { ownsActor: () => false });
});

test("manual edits leave other shares untouched, including zero, and only shortages block approval for currency", () => {
  const input = draft();

  input.recipients = input.recipients.slice(0, 2);

  let record = createSharedQuote(input);

  record = act(record, "Alice", "adjust", adjust("Mira", 0));
  assert.deepEqual(
    record.shares.map((row) => row.amounts),
    [
      [0, 10],
      [50, 10],
    ],
  );
  record = act(record, "Jo", "adjust", adjust("Aldren", 75));
  assert.equal(sharedStage(record), "contributions");
  assert.equal(sharedProgress(record)[0].remaining, 25);
  reject(record, "Alice", "approve");
  reject(record, "GM", "approveFor", { recipientId: "Jo" }, gm);
  record = act(record, "Alice", "adjust", adjust("Mira", 30));
  assert.equal(sharedStage(record), "approval");
  reject(record, "Alice", "approveFor", { recipientId: "Jo" });
  record = act(record, "GM", "approveFor", { recipientId: "Alice" }, gm);
  assert.deepEqual(record.votes, ["Alice"]);
  record = act(record, "Jo", "adjust", adjust("Aldren", 70));
  assert.deepEqual(record.votes, []);
  assert.deepEqual(record.proxies, []);
  assert.equal(sharedStage(approveAll(record)), "finalize");
});

test("GM proxy votes are explicit, scoped, revocable and cleared on new allocations", () => {
  const initial = createSharedQuote(draft());
  const fields = { recipientId: "Jo" };

  reject(initial, "Alice", "approveFor", fields);
  reject(initial, "GM", "approveFor", { recipientId: "missing" }, gm);
  reject(initial, "GM", "approveFor", fields, {
    ...gm,
    canConfirm: (row) => row.actorId !== "Elin",
  });

  const proxy = act(initial, "GM", "approveFor", fields, gm);

  assert.deepEqual(proxy.proxies, [{ recipientId: "Jo", gmId: "GM" }]);
  reject(proxy, "Jo", "approve");
  reject(proxy, "Jo", "adjust", adjust("Elin", 5));
  reject(proxy, "Alice", "approve", { revision: 0 });
  assert.deepEqual(act(proxy, "GM", "withdrawFor", fields, gm).votes, []);

  const changed = act(proxy, "Alice", "adjust", adjust("Mira", 40));

  assert.deepEqual(changed.votes, []);
  assert.deepEqual(changed.proxies, []);

  const ready = approveAll(act(changed, "Alice", "adjust", adjust("Mira", 20)));

  reject(ready, "GM", "withdrawFor", fields, gm);
  reject(ready, "GM", "finalize", {}, { ...gm, canConfirm: (row) => row.actorId !== "Elin" });
  assert.equal(act(ready, "GM", "finalize", {}, gm).status, "settling");
});

test("same currency debits precede grants and are reported separately", () => {
  const ready = approveAll(createSharedQuote(draft()));
  const { plans } = planSharedSettlement(ready, request(ready, "finalize"), access("Alice"));
  const { actorId, steps } = plans[0];

  assert.deepEqual(
    steps.map((step) => [step.before, step.after]),
    [
      [100, 80],
      [80, 84],
    ],
  );

  const movements = steps.map(({ allocations }) => ({ actorId, allocations }));
  const reports = sharedMovements({ shared: { ...ready, movements } });

  assert.deepEqual(
    reports.map(({ snapshot }) => [snapshot.lines[0]?.amount, snapshot.rewards[0]?.amount]),
    [
      [20, undefined],
      [undefined, 4],
    ],
  );
});
