import assert from "node:assert/strict";
import test from "node:test";
import { createResponseHandler } from "../../../scripts/runtime/invoices/invoice-responses.js";
import { acceptance, paymentFixture } from "../../domains/transactions/invoices/payment-fixture.js";

test("live delivery and replay of the same authenticated acceptance debit once", async () => {
  const { service, state } = paymentFixture();
  const handler = createResponseHandler(service, {
    isAuthority: () => true,
    loadResponses: () => [acceptance],
    readResponse: (message) => message,
    reportError: assert.fail,
  });

  await handler.receive(acceptance, "bystander");
  assert.equal(state().deductions, 0);
  await Promise.all([handler.receive(acceptance, "payer"), handler.catchUp()]);
  assert.deepEqual(state(), { status: "paid", balance: 5, deductions: 1 });
});

test("GM handover during a private read leaves the message for the new active GM", async () => {
  let active = true;
  const handler = createResponseHandler(
    { enqueue: assert.fail },
    {
      isAuthority: () => active,
      loadResponses: assert.fail,
      readResponse: () => {
        active = false;

        return acceptance;
      },
    },
  );

  await handler.receive(acceptance, "payer");
  await handler.catchUp();
});

test("a failed read reports the original error and replay continues in timestamp order", async () => {
  const seen = [];
  const error = Error("unavailable");
  const handler = createResponseHandler(
    { enqueue: (response) => seen.push(response.timestamp) },
    {
      isAuthority: () => true,
      loadResponses: () => [3, 1, 2].map((timestamp) => ({ timestamp })),
      readResponse: (message) => {
        if (message.timestamp === 2) throw error;

        return { ...acceptance, ...message };
      },
      reportError: (reason) => seen.push(reason),
    },
  );

  await handler.catchUp();
  assert.deepEqual(seen, [1, error, 3]);
});
