import assert from "node:assert/strict";
import { test } from "node:test";
import {
  advanceSharedSchedule,
  scheduleSharedQuote,
} from "../../../../../scripts/domains/transactions/shared/terms/shared-delivery-core.js";
import {
  pendingSharedQuotes,
  sharedReminder,
  sharedNotice,
} from "../../../../../scripts/domains/transactions/shared/split/shared-pending-core.js";
import { access, act, confirmAll, dinner, group, request } from "../shared-fixture.js";

const timer = { preset: "once", due: 200, rule: { kind: "once" }, key: "world" };
const clock = access("GM", { isGM: true, key: "world", now: 100, sourcesAvailable: () => true });

function change(record, type, context = {}, fields) {
  return advanceSharedSchedule(record, request(record, type, fields), { ...clock, ...context });
}

test("schedule once requires a future world time and keeps the group out of Pending", () => {
  for (const invalid of [
    { preset: "weekly" },
    { rule: { kind: "daily" } },
    { due: 100 },
    { key: "other" },
    { due: NaN },
    { second: 300 },
  ]) {
    assert.equal(scheduleSharedQuote(group(), { ...timer, ...invalid }, clock), null);
  }
  assert.equal(scheduleSharedQuote(group(), timer, { ...clock, isGM: false }), null);

  const saved = scheduleSharedQuote(group(), timer, clock);

  assert.equal(change(saved, "issueNow", { isGM: false }), null);
  assert.equal(change(saved, "due"), null);
  assert.deepEqual(pendingSharedQuotes([saved], "Jo"), []);

  const issued = change(saved, "due", { now: 9000 });

  assert.equal(issued.id, saved.id);
  assert.equal(issued.status, "pending");
  assert.equal(issued.shares.length, 5);
  assert.equal(issued.votes.length, 0);
  assert.equal(change(issued, "issueNow"), null);
  assert.equal(change(issued, "due", { now: 9001 }), null);
});

test("early issue, reschedule, cancellation and stale events compete for the same revision", () => {
  const saved = scheduleSharedQuote(group(), timer, clock);
  const later = change(saved, "reschedule", {}, { timer: { ...timer, due: 300 } });

  assert.equal(change(later, "due", { now: 220 }), null);
  assert.equal(change(later, "cancel", {}, { revision: saved.revision }), null);

  const early = change(later, "issueNow");

  assert.equal(early.issuedAt, 100);
  assert.equal(change(early, "cancel"), null);

  const cancelled = change(later, "cancel");

  assert.equal(change(cancelled, "due", { now: 500 }), null);
  assert.equal(change(cancelled, "issueNow"), null);
});

test("ownership loss, missing sources and calendar changes pause the entire group until restored", () => {
  const saved = scheduleSharedQuote(group(), timer, clock);

  for (const problem of [
    { ownsActor: (userId) => userId !== "Jo" },
    { key: "different" },
    { sourcesAvailable: () => false },
  ]) {
    const paused = change(saved, "due", { ...problem, now: 250 });

    assert.equal(paused.status, "paused");
    assert.equal(change(paused, "due", { ...problem, now: 260 }), null);

    const resumed = change(JSON.parse(JSON.stringify(paused)), "due", { now: 270 });

    assert.deepEqual(resumed.shares, saved.shares);
    assert.deepEqual(pendingSharedQuotes([saved, paused, resumed, resumed], "Jo"), [resumed]);
    assert.deepEqual(pendingSharedQuotes([resumed], "Eve"), []);

    const settled = { ...resumed, revision: resumed.revision + 1, status: "settled" };

    assert.deepEqual(pendingSharedQuotes([settled, resumed], "Jo"), []);
  }
});

test("one reminder for Jo's two Actors, no stale send and a separate vote reminder", () => {
  const first = act(dinner(), "Alice", "confirm", { actorId: "Mira" });
  const record = act(first, "Rowan", "confirm", { actorId: "Vera" });
  const reminder = request(record, "remind");
  const targets = sharedReminder(record, reminder, clock).targets;

  assert.deepEqual(targets, [{ recipientId: "Jo", actorIds: ["Aldren", "Elin"] }]);
  assert.equal(sharedReminder(record, reminder, access("Alice")), null);
  assert.equal(sharedReminder(record, reminder, { ...clock, ownsActor: () => false }), null);

  let voting = confirmAll(record);

  assert.equal(sharedReminder(voting, reminder, clock), null);
  for (const voter of ["Alice", "Rowan", "Kai"]) voting = act(voting, voter, "approve");

  const review = sharedReminder(voting, request(voting, "remind"), clock);

  assert.deepEqual(review.targets, [{ recipientId: "Jo", actorIds: [] }]);

  const final = act(voting, "Jo", "approve");

  assert.equal(sharedReminder(final, request(final, "remind"), clock), null);
});
test("shared reminders resolve times at send and retain the addressed audience", () => {
  const record = { ...dinner(), issue: { timestamp: 1000 }, approvedAt: [{ timestamp: 2000 }] };
  const draft = {
    reminderId: "notice",
    locale: "en",
    selections: [],
    description: "{{issueElapsedReal}} and {{latestElapsedReal}}",
  };
  const command = request(record, "remind");
  const send = (options) => sharedNotice(record, command, clock, options, { timestamp: 61000 });
  const notice = send(draft);

  assert.equal(notice.message, "1 minute and 59 seconds");
  assert.deepEqual(notice.targets, sharedReminder(record, command, clock).targets);
  assert.equal(send({ ...draft, description: " " }), null);
  assert.equal(send({ ...draft, description: "{{issueGame}}" }), null);
  assert.equal(send({ ...draft, description: "a".repeat(501) }), null);
  record.revision++;
  assert.equal(send(draft), null);
});
test("checking the restored calendar does not consume an early delivery", () => {
  const record = scheduleSharedQuote(group(), timer, clock);
  const paused = change(record, "due", { key: "elsewhere" });

  assert.equal(paused.status, "paused");
  assert.equal(change(paused, "checkClock", { key: "elsewhere" }), null);
  assert.equal(change(paused, "checkClock", { ownsActor: () => false }), null);

  const restored = change(paused, "checkClock");

  assert.equal(restored.status, "scheduled");
  assert.equal(restored.issuedAt, undefined);
  assert.equal(change(paused, "checkClock", { now: 500 }).status, "pending");
});
