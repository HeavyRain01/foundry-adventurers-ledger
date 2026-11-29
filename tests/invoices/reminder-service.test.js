import assert from "node:assert/strict";
import { test } from "node:test";
import { reminderSender } from "../../scripts/invoices/reminder-service.js";
import { appendStatusEvent, statusEvents } from "../../scripts/invoices/status-history-core.js";

function records(original) {
  let saved = original;
  const repository = {
    isAuthority: () => true,
    read: () => saved,
    document: () => saved,
    freshDocument: () => saved,
    currentUserId: () => "gm",
    withActorLock: (actorId, task) => task(),
    outcome: (document, next) => (saved = next),
  };
  return { repository, current: () => saved };
}

test("a reminder retry preserves the original send and the transaction's progress", async () => {
  const original = {
    id: "invoice",
    snapshot: { actorId: "actor" },
    status: "partial",
    contributions: [{ amounts: [2] }],
  };
  const options = { reminderId: "operation", description: "  Guild dues  ", basis: "issue" };
  const legacy = records(original);
  const sendLegacy = reminderSender(legacy.repository, (task) => task());
  assert.deepEqual(await sendLegacy(original.id, options), { error: "InvalidReminder" });
  assert.equal(legacy.current(), original);
  const issued = appendStatusEvent(original, "created", { timestamp: 1, userId: "gm" });
  const { repository, current } = records(issued);
  const send = reminderSender(repository, (task) => task());
  const first = await send(original.id, options);
  assert.deepEqual(await send(original.id, options), first);
  assert.equal(current().status, original.status);
  assert.deepEqual(current().contributions, original.contributions);
  assert.equal(statusEvents(issued).length, 1);
  const { description, reference } = statusEvents(current())[1];
  assert.equal(description, "Guild dues");
  assert.equal(reference.timestamp, 1);
  assert.equal(statusEvents(current()).length, 2);
});
