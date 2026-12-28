import assert from "node:assert/strict";
import { test } from "node:test";
import { advanceSharedQuote } from "../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";
import {
  createSharedQuote,
  sharedProgress,
} from "../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import {
  reminderTargets,
  sharedStage,
} from "../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import { planSharedSettlement } from "../../../../scripts/domains/transactions/shared/shared-settlement-core.js";
import {
  access,
  act,
  approveAll,
  confirmAll,
  group,
  offer,
  request,
  treasure,
} from "./shared-fixture.js";

const mira = { actorId: "Mira", index: 2 };
const vera = { actorId: "Vera", index: 2 };

test("Item-backed currency follows weights while ordinary Items remain unclaimed", () => {
  const draft = group({ weights: [4, 3, 2, 1, 0] });
  const potion = treasure().snapshot.rewards[1];
  const coin = { ...potion, kind: "currency", sourceId: "Item.coin", label: "Gold", amount: 100 };

  draft.quote.rewards = [coin, potion];
  assert.equal(createSharedQuote(draft), null);
  draft.quote.lines = [];

  const quote = createSharedQuote(draft);

  assert.deepEqual(
    quote.shares.map((share) => share.amounts),
    [
      [40, 0],
      [30, 0],
      [20, 0],
      [10, 0],
      [0, 0],
    ],
  );
  potion.secret = true;
  assert.equal(createSharedQuote(draft), null);
});

test("voluntarily releasing an award keeps the roll history and permits a fresh discussion", () => {
  const consent = act(contested(), "Alice", "proposeRoll", mira);
  const won = act(consent, "Rowan", "agreeRoll", vera, { dice: [91, 48] });
  const released = offer(won, "Mira", [200, 2, 0]);

  assert.deepEqual(released.awards, []);
  assert.equal(released.rolls[0].winner, "Mira");

  const claimed = offer(released, "Vera", [100, 3, 1]);

  assert.equal(sharedStage(claimed), "contributions");
});

function contested() {
  let record = offer(treasure(), "Mira", [200, 2, 1]);

  record = offer(record, "Aldren", [150, 2, 0]);
  record = offer(record, "Vera", [100, 3, 1]);

  return offer(record, "Tomas", [50, 1, 0]);
}

test("4:3:2:1 assigns crowns only, and contested Items can be conceded", () => {
  const record = treasure();

  assert.deepEqual(
    record.shares.map((share) => share.amounts),
    [
      [200, 0, 0],
      [150, 0, 0],
      [100, 0, 0],
      [50, 0, 0],
    ],
  );
  assert.deepEqual(
    sharedProgress(record).map((line) => line.remaining),
    [0, 8, 1],
  );

  const conflict = contested();

  assert.equal(sharedStage(conflict), "excess");
  assert.deepEqual(
    reminderTargets(conflict).map((target) => target.recipientId),
    ["Alice", "Rowan"],
  );

  const proposed = act(conflict, "Rowan", "proposeRoll", vera);

  assert.deepEqual(reminderTargets(proposed), [{ recipientId: "Alice", actorIds: ["Mira"] }]);
  assert.equal(act(proposed, "Alice", "discuss", mira).contest, undefined);

  const conceded = offer(proposed, "Mira", [200, 2, 0]);

  assert.equal(conceded.contest, undefined);
  assert.deepEqual(conceded.rolls, []);
  assert.equal(sharedStage(confirmAll(conceded)), "approval");
});

test("d100 rolls require consent, valid authority results and the exact outstanding revision", () => {
  const record = act(contested(), "Rowan", "proposeRoll", vera);
  const action = request(record, "agreeRoll", { ...mira, dice: [100, 1] });

  for (const dice of [undefined, [0, 1], [1, 101], [1.5, 2], [1], [2, 3, 4]]) {
    assert.equal(advanceSharedQuote(record, action, access("Alice", { dice })), null);
  }
  assert.equal(advanceSharedQuote(record, action, access("Sam", { dice: [2, 1] })), null);

  const tied = act(record, "Alice", "agreeRoll", mira, { dice: [72, 72] });

  assert.equal(advanceSharedQuote(tied, action, access("Alice", { dice: [100, 2] })), null);
  assert.equal(sharedStage(tied), "reroll");

  const restored = JSON.parse(JSON.stringify(tied));
  const winner = act(restored, "Alice", "reroll", mira, { dice: [91, 48] });

  assert.deepEqual(
    winner.rolls.map((roll) => roll.winner),
    [null, "Mira"],
  );
  assert.deepEqual(
    winner.shares.map((share) => share.amounts[2]),
    [1, 0, 0, 0],
  );
  assert.equal(sharedStage(winner), "contributions");

  const reclaim = request(winner, "offer", { actorId: "Vera", amounts: [100, 3, 1] });

  assert.equal(advanceSharedQuote(winner, reclaim, access("Rowan")), null);
});

test("only tied leaders reroll, then approved shares produce grants for the winning Actor", () => {
  const three = offer(contested(), "Tomas", [50, 1, 1]);
  const proposed = act(three, "Rowan", "proposeRoll", vera);
  const next = act(proposed, "Kai", "agreeRoll", { index: 2, actorId: "Tomas" });

  assert.deepEqual(next.rolls, []);

  const tied = act(next, "Alice", "agreeRoll", mira, { dice: [72, 72, 36] });

  assert.deepEqual(tied.contest.contenders, ["Mira", "Vera"]);

  const excluded = request(tied, "reroll", { actorId: "Tomas", index: 2 });

  assert.equal(advanceSharedQuote(tied, excluded, access("Kai", { dice: [3, 4] })), null);

  const won = act(tied, "Rowan", "reroll", vera, { dice: [91, 48] });
  const approved = approveAll(confirmAll(won));
  let serial = 0;
  const outcome = planSharedSettlement(
    approved,
    request(approved, "finalize"),
    access("Alice", { makeId: () => String(++serial) }),
  );

  assert.deepEqual(
    outcome.plans.map((plan) => plan.rewards.map((line) => line.amount)),
    [
      [200, 2, 1],
      [150, 2],
      [100, 3],
      [50, 1],
    ],
  );
  assert.equal(outcome.plans[0].steps[0].after, 300);
  assert.equal(outcome.plans[0].steps[2].rewardIndex, 2);
  assert.equal(serial, 5);
});
