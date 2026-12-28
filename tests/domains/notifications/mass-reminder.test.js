import { createReminderRecorder } from "../../../scripts/domains/transactions/invoices/record-reminder-service.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  commonTimes,
  massRecipients,
} from "../../../scripts/domains/notifications/mass-reminder-core.js";
import {
  reminderSender,
  sendMassReminders,
} from "../../../scripts/domains/notifications/reminder-service.js";
import {
  appendStatusEvent,
  statusEvents,
} from "../../../scripts/domains/transactions/invoices/status-history-core.js";

function issued(id, status, timestamp) {
  return appendStatusEvent({ id, status, snapshot: { actorId: id } }, "created", { timestamp });
}

const options = {
  reminderId: "dispatch",
  selections: [],
  description: "Issued {{issueReal}}",
  locale: "en",
};

test("mass reminders require multiple outstanding invoices in the same group", () => {
  const invoices = ["pending", "partial", "denied", "paid", "processing"].map((status, index) =>
    issued(String(index), status, index),
  );

  for (const type of ["mass", "combined"]) {
    assert.deepEqual(massRecipients({ type, invoices }), invoices.slice(0, 2));
    assert.deepEqual(massRecipients({ type, invoices: invoices.slice(1) }), []);
  }
  assert.deepEqual(massRecipients({ type: "regular", invoices }), []);

  const latest = appendStatusEvent(invoices[0], "viewed", { timestamp: 200 });

  assert.deepEqual(Object.keys(commonTimes([latest, invoices[1]], { timestamp: 500 })), [
    "issueReal",
    "issueElapsedReal",
  ]);
});

function sender(records) {
  const repository = {
    isAuthority: () => true,
    document: (id) => id,
    freshDocument: (id) => id,
    read: (id) => records.get(id),
    withActorLock: (id, task) => task(),
    currentUserId: () => "gm",
    outcome: (id, next) => records.set(id, next),
  };

  return reminderSender(
    createReminderRecorder(repository, (task) => task()),
    { now: Date.now },
  );
}

function assertRecords(records) {
  assert.deepEqual(
    [...records.values()].map((row) => statusEvents(row).length),
    [1, 1, 2, 2],
  );
  assert.notEqual(
    statusEvents(records.get("c")).at(-1).description,
    statusEvents(records.get("d")).at(-1).description,
  );
}

test("a stale mass draft skips paid and declined invoices and retries uncertain sends once", async () => {
  const invoices = ["a", "b", "c", "d"].map((id, index) => issued(id, "pending", index * 86400000));
  const records = new Map(invoices.map((row) => [row.id, { ...row }]));

  records.get("a").status = "paid";
  records.get("b").status = "denied";

  const send = sender(records);
  const first = await sendMassReminders(invoices, options, async (id, draft) => {
    const result = await send(id, draft);

    if (id === "c") throw new Error("Missing acknowledgement");

    return result;
  });

  assert.equal(first.skipped, 2);
  assert.deepEqual(
    first.sent.map((row) => row.id),
    ["d"],
  );

  const retry = await sendMassReminders(
    first.failed.map((row) => row.invoice),
    options,
    send,
  );

  assert.deepEqual(
    retry.sent.map((row) => row.id),
    ["c"],
  );
  assertRecords(records);
});

test("a batch never continues sending as a different GM", async () => {
  const requested = [];
  const send = async (invoiceId) => {
    requested.push(invoiceId);

    return { invoice: { id: invoiceId } };
  };
  const outcome = await sendMassReminders(
    [{ id: "a" }, { id: "b" }],
    options,
    send,
    () => !requested.length,
  );

  assert.deepEqual(requested, ["a"]);
  assert.deepEqual(outcome, { error: "ReminderRequiresActiveGM" });
});
