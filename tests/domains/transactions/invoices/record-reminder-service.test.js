import test from "node:test";
import assert from "node:assert/strict";
import { createReminderRecorder } from "../../../../scripts/domains/transactions/invoices/record-reminder-service.js";

const current = {
  id: "invoice",
  status: "partial",
  snapshot: { actorId: "actor", recipientId: "player" },
  contributions: [{ amounts: [2] }],
};
const event = { reminderId: "draft", timestamp: 10, alertToken: "opaque", description: "Dues" };

function fixture() {
  const calls = [];
  const repository = {
    isAuthority: () => true,
    currentUserId: () => "gm",
    document: (id) => id,
    read: (source) => (source === "invoice" ? current : source),
    freshDocument: () => {
      calls.push("fresh");

      return current;
    },
    withActorLock: (id, run) => {
      calls.push(id);

      return run();
    },
    outcome: (document, next, options) => {
      calls.push({ document, next, options });

      return true;
    },
  };
  const record = createReminderRecorder(repository, (task) => {
    calls.push("queue");

    return task();
  });

  return { calls, repository, record };
}

test("transaction appends only the event to the locked invoice and preserves the journal option", async () => {
  const { calls, record } = fixture();
  const { invoice } = await record("invoice", "draft", (row) => {
    assert.equal(row, current);

    return event;
  });

  assert.deepEqual(invoice, {
    ...current,
    history: {
      version: 1,
      events: [{ ...event, type: "reminder", userId: "gm", actorId: "actor" }],
    },
  });
  assert.deepEqual(calls, [
    "queue",
    "actor",
    "fresh",
    { document: current, next: invoice, options: { ledgerReminder: true } },
  ]);
});

test("losing the active GM or switching identity during the locked read prevents writes", async () => {
  for (const change of [{ isAuthority: () => false }, { currentUserId: () => "other" }]) {
    const { repository, record, calls } = fixture();

    repository.freshDocument = () => {
      Object.assign(repository, change);

      return current;
    };

    const outcome = await record("invoice", "draft", () => assert.fail("draft resolved too late"));

    assert.deepEqual(outcome, { error: "ReminderRequiresActiveGM" });
    assert.deepEqual(calls, ["queue", "actor"]);
  }
});

test("a missing or retargeted invoice cannot be updated under the previous Actor lock", async () => {
  for (const snapshot of [
    null,
    { actorId: "other", recipientId: "player" },
    { actorId: "actor", recipientId: "other" },
  ]) {
    const { repository, record, calls } = fixture();

    repository.freshDocument = () => snapshot && { ...current, snapshot };
    assert.deepEqual(await record("invoice", "draft", () => event), {
      error: "ReminderUnavailable",
    });
    assert.deepEqual(calls, ["queue", "actor"]);
  }
});

test("a cancelled update is retryable and an already delivered draft never writes twice", async () => {
  const { repository, record } = fixture();
  let latest;

  repository.outcome = (document, next, options) => {
    latest = next;
    assert.deepEqual(options, { ledgerReminder: false });

    return false;
  };

  const send = () => record("invoice", "draft", () => ({ ...event, alertToken: undefined }));

  assert.deepEqual(await send(), { error: "ReminderRetry" });
  repository.freshDocument = () => latest;
  repository.outcome = () => assert.fail("duplicate write");
  assert.deepEqual(await send(), { invoice: latest });
});
