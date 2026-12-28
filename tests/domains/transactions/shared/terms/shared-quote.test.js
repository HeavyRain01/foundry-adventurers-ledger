import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createSharedQuote,
  sharedProgress,
  suggestedAmount,
} from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { advanceSharedQuote } from "../../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";
import { sharedStage } from "../../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import { planSharedSettlement } from "../../../../../scripts/domains/transactions/shared/shared-settlement-core.js";
import {
  access,
  act,
  approveAll,
  confirmAll,
  dinner,
  group,
  offer,
  request,
} from "../shared-fixture.js";

const representatives = { approval: "representatives", representatives: ["Jo", "Rowan", "Jo"] };

function rejected(record, userId, type, fields, overrides) {
  const prior = structuredClone(record);
  const next = advanceSharedQuote(record, request(record, type, fields), access(userId, overrides));

  assert.equal(next, null);
  assert.deepEqual(record, prior);
}

test("one frozen party total, distinct Actors and explicit eligible approvers", () => {
  const draft = group(representatives);
  const record = createSharedQuote(draft);

  draft.quote.lines[0].amount = 999;
  draft.recipients[0].actorName = "Changed";
  assert.equal(record.snapshot.lines[0].amount, 100);
  assert.equal(record.snapshot.actorId, undefined);
  assert.equal(record.shares[0].actorName, "Mira");
  assert.deepEqual(record.snapshot.approvers, ["Jo", "Rowan"]);
  assert.equal(createSharedQuote({ ...draft, representatives: [] }), null);
  assert.equal(createSharedQuote({ ...draft, representatives: ["Unknown"] }), null);
  draft.recipients[1].actorId = "Mira";
  assert.equal(createSharedQuote(draft), null);
  assert.equal(createSharedQuote(group({ weights: [1, 2] })), null);
  assert.equal(createSharedQuote(group({ weights: [0, 0, 0, 0, 0] })), null);
});

test("offer hints keep fixed percentages, excess and whole-unit remainders visible", () => {
  const original = offer(dinner(), "Elin", [10]);

  assert.equal(suggestedAmount(original, "Elin", 0, "remainder"), 20);
  assert.equal(suggestedAmount(original, "Elin", 0, "equal"), 20);
  assert.equal(suggestedAmount(original, "Elin", 0, "percentage", "30"), 30);

  const excess = offer(original, "Elin", [30]);

  assert.equal(sharedStage(excess), "excess");
  assert.deepEqual(sharedProgress(excess), [{ remaining: 0, excess: 10 }]);
  rejected(excess, "Jo", "confirm", { actorId: "Elin" });
  assert.equal(sharedProgress(original)[0].remaining, 10);

  const draft = group({ weights: [1, 1, 1, 0, 0] });

  Object.assign(draft.quote.lines[0], { amount: 10.01, precision: 2 });

  const decimal = createSharedQuote(draft);

  assert.deepEqual(
    decimal.shares.map((share) => share.amounts[0]),
    [3.33, 3.33, 3.33, 0, 0],
  );
  assert.equal(sharedProgress(decimal)[0].remaining, 0.02);
  assert.equal(suggestedAmount(decimal, "Mira", 0, "remainder"), 3.35);
});

test("silence is not a pass and an Actor's wallet stays independent", () => {
  let record = offer(dinner(), "Elin", [30]);

  record = offer(record, "Aldren", [0]);
  record = confirmAll(record);
  assert.equal(record.shares[1].state, "unanswered");
  rejected(record, "Jo", "approve");

  const passed = act(record, "Jo", "pass", { actorId: "Aldren" });

  assert.equal(sharedStage(passed), "approval");
  assert.equal(passed.shares[4].state, "confirmed");

  const short = offer(passed, "Aldren", [20]);
  const edited = offer(short, "Elin", [10]);

  rejected(edited, "Jo", "confirm", { actorId: "Aldren" }, { canConfirm: () => false });
  for (const amounts of [[-1], [1.5], [101], [NaN], ["10"], [], [10, 10], null]) {
    rejected(passed, "Jo", "offer", { actorId: "Aldren", amounts });
  }
});

test("Jo votes once after both Actor confirmations, editing clears all votes and only one consent", () => {
  for (const order of [
    ["Elin", "Aldren"],
    ["Aldren", "Elin"],
  ]) {
    let record = dinner();

    for (const actorId of order) record = act(record, "Jo", "confirm", { actorId });

    const ready = confirmAll(record);
    const voted = act(ready, "Jo", "approve");

    rejected(voted, "Jo", "approve");
    rejected(voted, "Jo", "finalize");

    const withdrawn = act(voted, "Jo", "withdrawVote");

    assert.deepEqual(withdrawn.votes, []);

    const approved = approveAll(withdrawn);

    assert.deepEqual(approved.votes, ["Alice", "Jo", "Rowan", "Kai"]);

    const revised = offer(approved, "Elin", [10]);

    assert.deepEqual(revised.votes, []);
    assert.deepEqual(
      revised.shares.map((share) => share.state),
      ["confirmed", "confirmed", "confirmed", "passed", "offered"],
    );
    rejected(revised, "Jo", "finalize", { revision: approved.revision });
  }
});

test("recheck recipients, ownership and revision separately from fields supplied by players", () => {
  const record = dinner();

  rejected(record, "Eve", "confirm", { actorId: "Elin", userId: "Jo" });
  rejected(record, "Alice", "pass", { actorId: "Elin" });
  rejected(record, "Jo", "pass", { actorId: "Elin" }, { ownsActor: () => false });
  rejected(record, "Jo", "pass", { actorId: "Elin", quoteId: "other" });
  rejected(record, "Jo", "confirm", { actorId: "Elin", revision: 1 });
  rejected({ ...record, version: 99 }, "Jo", "confirm", { actorId: "Elin" });
});

test("representatives need consent for changed amounts and every appointed vote", () => {
  const original = confirmAll(dinner(representatives));
  const allocations = original.shares.map(({ actorId }, index) => ({
    actorId,
    amounts: [[60, 10, 20, 0, 10][index]],
  }));

  rejected(original, "Alice", "propose", { allocations });

  const proposed = act(original, "Jo", "propose", { allocations });

  assert.deepEqual(proposed.proposal.required, ["Mira", "Elin"]);
  rejected(proposed, "Jo", "acceptProposal", { actorId: "Mira" });

  const first = act(proposed, "Jo", "acceptProposal", { actorId: "Elin" });
  const withdrawn = act(first, "Jo", "withdrawProposal");

  assert.deepEqual(withdrawn.shares, original.shares);

  const accepted = act(first, "Alice", "acceptProposal", { actorId: "Mira" });

  assert.equal(accepted.shares[0].amounts[0], 60);
  rejected(accepted, "Alice", "approve");

  const vote = act(accepted, "Jo", "approve");

  rejected(vote, "Jo", "finalize");
  assert.equal(sharedStage(act(vote, "Rowan", "approve")), "finalize");
});

test("explicit finalization preflights every payer without pooling or writing balances", () => {
  const record = approveAll(confirmAll(dinner()));
  const finalize = request(record, "finalize");
  const state = { actorSource: { system: { crowns: 50 } } };
  const failed = planSharedSettlement(
    record,
    finalize,
    access("Jo", {
      paymentState: (actorId) =>
        actorId === "Elin" ? { actorSource: { system: { crowns: 19 } } } : state,
    }),
  );

  assert.deepEqual(failed, { status: "insufficient", actorId: "Elin" });
  assert.equal(state.actorSource.system.crowns, 50);
  rejected(record, "Jo", "finalize", {}, { ownsActor: (userId) => userId !== "Alice" });

  const planned = planSharedSettlement(record, finalize, access("Jo"));

  assert.deepEqual(
    planned.plans.map(({ actorId, steps }) => [actorId, steps[0].after]),
    [
      ["Mira", 50],
      ["Aldren", 90],
      ["Vera", 80],
      ["Elin", 80],
    ],
  );
  assert.equal(planned.record.status, "settling");
  assert.equal(record.status, "pending");
  rejected(planned.record, "Jo", "finalize");
});

test("item-backed currencies split like money while ordinary items remain unassigned", () => {
  const draft = group({ weights: [1, 1, 1, 1, 1] });
  const coin = { kind: "item", amount: 13, match: { type: "pf2eCoin", value: "gp" } };
  const token = { kind: "item", amount: 25, match: { type: "source", value: "Item.token" } };

  draft.quote.lines = [coin, { ...token, unit: "currency" }, token];

  const record = createSharedQuote(draft);

  for (const share of record.shares) assert.deepEqual(share.amounts, [2, 5, 0]);
  assert.deepEqual(
    sharedProgress(record).map((line) => line.remaining),
    [3, 0, 25],
  );
});
