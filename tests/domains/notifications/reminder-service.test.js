import { createReminderRecorder } from "../../../scripts/domains/transactions/invoices/record-reminder-service.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { reminderSender } from "../../../scripts/domains/notifications/reminder-service.js";
import { elapsedGameSeconds } from "../../../scripts/domains/notifications/reminder-core.js";
import {
  appendStatusEvent,
  statusEvents,
} from "../../../scripts/domains/transactions/invoices/status-history-core.js";

function sender(repository) {
  const record = createReminderRecorder(repository, (task) => task());

  return reminderSender(record, {
    now: Date.now,
    captureGameTime: () => repository.captureGameTime?.(),
  });
}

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
  const sendLegacy = sender(legacy.repository);

  assert.deepEqual(await sendLegacy(original.id, options), { error: "InvalidReminder" });
  assert.equal(legacy.current(), original);

  const issued = appendStatusEvent(original, "created", { timestamp: 1, userId: "gm" });
  const { repository, current } = records(issued);
  const send = sender(repository);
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

test("reminders freeze elapsed game time and omit incompatible or missing clocks", async () => {
  const clock = { version: 1, providerId: "world", calendarId: "local", worldSeconds: 30 };
  const invoice = { id: "id", status: "pending", snapshot: { actorId: "actor" } };
  const { repository, current } = records(
    appendStatusEvent(invoice, "created", { timestamp: 1, gameTime: clock }),
  );

  repository.captureGameTime = () => ({ ...clock, worldSeconds: 86430 });
  await sender(repository)("id", { basis: "issue", reminderId: "r" });

  const event = statusEvents(current()).at(-1);

  assert.equal(elapsedGameSeconds(event), 86400);
  for (const gameTime of [
    null,
    clock,
    { ...clock, worldSeconds: 1 },
    { ...clock, calendarId: "other" },
  ]) {
    assert.equal(elapsedGameSeconds({ ...event, gameTime }), gameTime === clock ? 0 : undefined);
  }
  assert.equal(elapsedGameSeconds({ ...event, reference: {} }), undefined);
});

function viewedRecords() {
  const gameTime = {
    version: 1,
    providerId: "world",
    calendarId: "local",
    worldSeconds: 10,
    display: "Day 1",
  };
  const invoice = { id: "id", status: "pending", snapshot: { actorId: "actor" } };
  const issued = appendStatusEvent(invoice, "created", { timestamp: 1, gameTime });
  const viewed = appendStatusEvent(issued, "viewed", {
    timestamp: 2,
    gameTime: { ...gameTime, worldSeconds: 20 },
  });

  return { ...records(viewed), gameTime };
}

test("selected dates and durations are captured independently on send", async () => {
  const { repository, current, gameTime } = viewedRecords();

  repository.captureGameTime = () => ({ ...gameTime, worldSeconds: 45 });

  const send = sender(repository);

  await send("id", {
    reminderId: "r",
    selections: ["issueGame", "latestElapsedGame", "latestReal"],
  });

  const event = statusEvents(current()).at(-1);

  assert.deepEqual(event.times, { issueGame: "Day 1", latestElapsedGame: 25000, latestReal: 2 });
  assert.equal(event.reference, undefined);
  repository.captureGameTime = () => null;
  for (const key of ["issueElapsedGame", "unknown", "__proto__"]) {
    assert.deepEqual(await send("id", { reminderId: "r2", selections: [key] }), {
      error: "InvalidReminder",
    });
  }
  await send("id", { reminderId: "r2", selections: ["issueGame"] });
  assert.deepEqual(statusEvents(current()).at(-1).times, { issueGame: "Day 1" });
  await send("id", { reminderId: "r3", selections: [] });
  assert.deepEqual(statusEvents(current()).at(-1).times, {});
});

test("inline values freeze on delivery without opting into table rows", async () => {
  const { repository, current, gameTime } = viewedRecords();

  repository.captureGameTime = () => ({ ...gameTime, worldSeconds: 7220 });

  const send = sender(repository);
  const options = {
    reminderId: "inline",
    locale: "en",
    selections: [],
    descriptionFormat: "html",
    description: "<p>Sent <strong>{{issueGame}}</strong>, viewed {{latestElapsedGame}} ago.</p>",
  };

  await send("id", options);
  repository.captureGameTime = () => null;
  await send("id", options);

  const event = statusEvents(current()).at(-1);

  assert.deepEqual(event.times, {});
  assert.equal(event.description, "<p>Sent <strong>Day 1</strong>, viewed 2 hours ago.</p>");
  assert.deepEqual(await send("id", { ...options, reminderId: "missing" }), {
    error: "InvalidReminder",
  });
});
