import assert from "node:assert/strict";
import test from "node:test";
import { createPlayerResponseService } from "../../../../scripts/domains/transactions/invoices/player-response-service.js";

const invoice = { id: "bill", status: "pending" };
const choice = { decision: "accept", comment: "Deposit", amounts: [2], tender: { only: ["gp"] } };

test("two openings record one view and a failed private receipt can be retried", async () => {
  const errors = [];
  const calls = [];
  const service = createPlayerResponseService({
    send: (id, message) => {
      calls.push([id, message.decision]);
      if (calls.length === 1) throw Error("offline");

      return true;
    },
    reportError: (error) => errors.push(error.message),
  });

  await service.recordView(invoice);
  await Promise.all([service.recordView(invoice), service.recordView(invoice)]);
  await service.recordView({ id: "other", history: { version: 1, events: [{ type: "viewed" }] } });
  assert.deepEqual(errors, ["offline"]);
  assert.deepEqual(calls, [
    ["bill", "view"],
    ["bill", "view"],
  ]);
});

test("recheck eligibility, pane lifetime and current payment attempt after the invoice read", async () => {
  for (const reason of ["closed", "ownership", "new attempt"]) {
    const read = Promise.withResolvers();
    let active = true;
    let owner = true;
    const service = createPlayerResponseService({
      read: () => read.promise,
      eligible: () => owner,
      send: assert.fail,
    });
    const sent = service.submit(invoice, choice, () => active);

    active = reason !== "closed";
    owner = reason !== "ownership";
    read.resolve(
      reason === "new attempt" ? { ...invoice, status: "partial", retryKey: "later" } : invoice,
    );
    assert.equal(await sent, false);
  }
});

test("submission preserves the comment, amount, tender and legacy retry key without settling", async () => {
  const current = { ...invoice, status: "partial", responseId: "prior" };
  const sent = [];
  const service = createPlayerResponseService({
    read: () => current,
    eligible: () => true,
    send: (id, message) => sent.push([id, message]),
  });

  assert.equal(await service.submit(current, choice, () => true), true);
  assert.deepEqual(sent, [["bill", { ...choice, retryKey: "legacy:prior" }]]);
  assert.equal(current.status, "partial");
});
