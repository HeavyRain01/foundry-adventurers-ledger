import assert from "node:assert/strict";
import test from "node:test";
import { createInvoiceResponseController } from "../../scripts/controllers/invoice-response-controller.js";

function pane(service, id = "first") {
  const events = [];
  const controller = createInvoiceResponseController({ id }, service, {
    sent: () => events.push("sent"),
    refused: () => events.push("refused"),
    close: () => events.push("close"),
  });

  controller.opened();

  return { ...controller, events };
}

test("the private view receipt precedes one response and never blocks another invoice", async () => {
  const receipt = Promise.withResolvers();
  const calls = [];
  const service = {
    recordView: ({ id }) => (id === "first" ? receipt.promise : Promise.resolve()),
    submit: ({ id }, choice) => calls.push({ id, choice }),
  };
  const first = pane(service);
  const second = pane(service, "second");
  const pending = first.respond("accept", [2], "Deposit", { only: ["gp"] });

  assert.equal(await first.respond("deny"), false);
  await second.respond("deny", undefined, "Wrong price");
  assert.deepEqual(
    calls.map(({ id }) => id),
    ["second"],
  );
  receipt.resolve();
  await pending;
  assert.deepEqual(calls[1], {
    id: "first",
    choice: { decision: "accept", amounts: [2], comment: "Deposit", tender: { only: ["gp"] } },
  });
  assert.deepEqual(first.events, ["sent"]);
  assert.deepEqual(second.events, ["sent"]);
});

test("closing while waiting for a receipt cancels a queued response", async () => {
  const receipt = Promise.withResolvers();
  const controller = pane({ recordView: () => receipt.promise, submit: assert.fail });
  const pending = controller.respond("accept");

  controller.close();
  receipt.resolve();
  assert.equal(await pending, false);
  assert.deepEqual(controller.events, ["close"]);
});

test("closing during submission ignores a late acknowledgement or refusal", async () => {
  for (const result of [false, true]) {
    const pending = Promise.withResolvers();
    const started = Promise.withResolvers();
    const controller = pane({
      recordView: () => {},
      submit: (invoice, choice, current) => {
        started.resolve(current);

        return pending.promise;
      },
    });
    const sent = controller.respond("accept");
    const current = await started.promise;

    controller.close();
    assert.equal(current(), false);
    pending.resolve(result);
    assert.equal(await sent, false);
    assert.deepEqual(controller.events, ["close"]);
  }
});

test("an error or refusal leaves the pane ready to try again", async () => {
  let attempts = 0;
  const controller = pane({
    recordView: () => {},
    submit: () => {
      if (++attempts === 1) throw Error("offline");

      return attempts === 3;
    },
  });

  await assert.rejects(controller.respond("accept"), /offline/);
  assert.equal(await controller.respond("accept"), false);
  assert.equal(await controller.respond("accept"), true);
  assert.deepEqual(controller.events, ["refused", "sent"]);
});
