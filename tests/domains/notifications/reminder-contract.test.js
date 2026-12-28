import test from "node:test";
import assert from "node:assert/strict";
import { reminderDetails } from "../../../scripts/domains/notifications/reminder-core.js";
import { PLAYER_ALERT } from "../../../scripts/domains/notifications/notification-options-core.js";
import {
  reminderSender,
  sendSharedReminder,
} from "../../../scripts/domains/notifications/reminder-service.js";

test("stored alert modes keep the order and values used by the Compose radios", () => {
  assert.deepEqual(Object.values(PLAYER_ALERT), ["notify", "open"]);
});

test("plain and rich reminders keep their limits after interpolation", () => {
  for (const [descriptionFormat, limit] of [
    [undefined, 500],
    ["html", 8000],
  ]) {
    const options = { description: "x".repeat(limit), descriptionFormat, reminderId: "draft" };

    assert.equal(reminderDetails({}, options, {}).description.length, limit);
    assert.equal(
      reminderDetails({}, { ...options, description: options.description + "!" }, {}),
      null,
    );
  }
});

test("only pending and partial reminders receive alert tokens, with timestamps in event order", async () => {
  for (const status of ["pending", "partial", "denied", "paid"]) {
    const invoice = { status, history: { version: 1, events: [{ timestamp: 90 }] } };
    const record = (id, reminderId, resolve) => resolve(invoice);
    const send = reminderSender(record, { now: () => 30, reminderToken: () => "opaque" });
    const fields = await send("invoice", { reminderId: "draft" });

    if (status === "paid") assert.deepEqual(fields, { error: "ReminderUnavailable" });
    else {
      assert.equal(fields.alertToken, status === "denied" ? undefined : "opaque");
      assert.equal(fields.timestamp, 90);
    }
  }
});

test("shared sends retain the quote revision and return stale without mutating the draft", async () => {
  const quote = Object.freeze({ id: "one", revision: 5 });
  const draft = Object.freeze({ description: "Please approve" });
  const calls = [];
  const submit = (...args) => {
    calls.push(args);

    return false;
  };

  assert.deepEqual(await sendSharedReminder(quote, { description: "  " }, submit), {
    error: "InvalidReminder",
  });
  assert.deepEqual(await sendSharedReminder(quote, draft, submit), { error: "Shared.Stale" });
  assert.deepEqual(calls, [[quote, "remind", draft]]);
});
