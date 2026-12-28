import assert from "node:assert/strict";
import test from "node:test";
import { group, act, access, request } from "../shared-fixture.js";
import { createSharedQuote } from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";
import { initialOffers } from "../../../../../scripts/domains/transactions/shared/terms/party-start-core.js";
import { advanceSharedQuote } from "../../../../../scripts/domains/transactions/shared/shared-negotiation-core.js";

const gm = { isGM: true };
const make = () => createSharedQuote(group({ split: true }));
const edit = { actingFor: "Jo", actorId: "Aldren", changes: [{ index: 0, amount: 8 }] };
const change = (record, player, fields, options) =>
  advanceSharedQuote(record, request(record, "adjust", fields), access(player, options));

test("an acting GM can reopen an approved share but cannot misaddress it or bypass ownership", () => {
  const record = act(act(make(), "Jo", "approve"), "Alice", "approve");

  assert.equal(change(record, "Alice", edit), null);
  assert.equal(change(record, "Jo", edit), null);
  assert.equal(change(record, "GM", { ...edit, actingFor: "Alice" }, gm), null);
  assert.equal(change(record, "GM", edit, { ...gm, ownsActor: () => false }), null);

  const updated = act(record, "GM", "adjust", edit, {
    ...gm,
    ownsActor: (player, actor) => player === "Jo" && actor === "Aldren",
  });

  assert.deepEqual(updated.votes, []);
  assert.equal(updated.shares[1].amounts[0], 8);
  assert.equal(updated.shares[4].amounts[0], 20);
  assert.equal(updated.adjustedBy, "GM");
  assert.equal(record.shares[1].amounts[0], 20);
});

test("preview offers bind to an Actor and owner, without transferring votes or awards", () => {
  const record = make();
  const draft = act(record, "GM", "adjust", edit, gm);

  draft.shares.reverse();
  draft.shares[0].secret = "discard";
  assert.ok(initialOffers(record, draft.shares));
  assert.equal(record.shares[1].amounts[0], 8);
  assert.equal(record.shares[4].secret, undefined);
  assert.deepEqual(record.awards, []);
  assert.deepEqual(record.votes, []);
  assert.deepEqual(record.rolls, []);
  assert.equal(initialOffers(make(), draft.shares.slice(1)), false);
  for (const replacement of [
    { actorId: "x" },
    { recipientId: "x" },
    { amounts: [-1] },
    { fixed: [4] },
  ]) {
    const offers = structuredClone(draft.shares);

    Object.assign(offers[0], replacement);
    assert.equal(initialOffers(make(), offers), false);
  }
});

test("editing a reward can succeed while the Actor is short of a separate payment", () => {
  const party = group({ split: true });

  party.quote.rewards = [{ ...party.quote.lines[0], amount: 10 }];

  const record = createSharedQuote(party);
  const limited = { canConfirm: (share) => share.amounts[0] <= 1 };
  const next = act(
    record,
    "Jo",
    "adjust",
    { actorId: "Elin", changes: [{ index: 1, amount: 4 }] },
    limited,
  );

  assert.deepEqual(next.shares[4].amounts, [20, 4]);
  assert.equal(advanceSharedQuote(next, request(next, "approve"), access("Jo", limited)), null);
});
