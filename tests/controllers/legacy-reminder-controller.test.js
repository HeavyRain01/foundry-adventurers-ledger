import assert from "node:assert/strict";
import test from "node:test";
import { legacyReminderController } from "../../scripts/controllers/legacy-reminder-controller.js";

function invoice(...ids) {
  const events = ids.map((reminderId) => ({ type: "reminder", reminderId }));

  return {
    id: "one",
    status: "denied",
    snapshot: { recipientId: "player" },
    history: { version: 1, events },
  };
}

function presenter(open) {
  const saved = [];
  const current = (recipient) => recipient === "player" && active;
  let active = true;
  const checkpoint = () => ({ read: () => saved.at(-1), save: (reminder) => saved.push(reminder) });

  return {
    saved,
    show: legacyReminderController({ current, checkpoint }, open),
    expire: () => (active = false),
  };
}

test("legacy presentation serializes a later reminder and ignores older or repeated updates", async () => {
  const pending = Promise.withResolvers();
  const shown = [];
  const { saved, show } = presenter((id, events) => {
    shown.push(events.map((row) => row.reminderId));

    return pending.promise;
  });
  const opening = show(invoice("first"));

  await show(invoice("first", "second"));
  await show(invoice("first"));
  assert.deepEqual(saved, []);
  pending.resolve(true);
  await opening;
  await show(invoice("first", "second"));
  assert.deepEqual(shown, [["first"], ["second"]]);
  assert.deepEqual(saved, ["first", "second"]);
});

test("legacy checkpoints ignore a different recipient, delivery tokens and expired sessions", async () => {
  const { expire, show, saved } = presenter(() => {
    expire();

    return true;
  });
  const token = invoice("prior", "new");

  token.history.events.at(-1).alertToken = "current";
  await show({ ...invoice("other"), snapshot: { recipientId: "someone" } });
  await show(token);
  await show(invoice("prior", "denied"));
  assert.deepEqual(saved, []);
});

test("a failed presentation retains the prior checkpoint for retry", async () => {
  let attempt = 0;
  const { saved, show } = presenter(async () => {
    if (!attempt++) throw Error("reopen failed");

    return attempt > 2;
  });

  await assert.rejects(show(invoice("one")), /reopen failed/);
  await show(invoice("one"));
  assert.deepEqual(saved, []);
  await show(invoice("one"));
  assert.deepEqual(saved, ["one"]);
});
