import test from "node:test";
import assert from "node:assert/strict";
import { createReminderController } from "../../scripts/controllers/reminder-controller.js";

function dialog() {
  const calls = [];
  let open = true;
  const view = {
    active: () => open,
    open: () => open,
    busy: (flag) => calls.push(flag),
    feedback: (key, error) => calls.push([key, error]),
    leaveReview: () => calls.push("back"),
    close: (summary) => calls.push(["close", summary]),
    retry: (summary) => calls.push(["retry", summary]),
    refresh: () => calls.push("refresh"),
  };

  return { view, calls, cancel: () => (open = false) };
}

test("one dialog ignores double submission while another may finish independently", async () => {
  const wait = Promise.withResolvers();
  const first = dialog();
  const second = dialog();
  const submit = createReminderController(
    () => true,
    () => wait.promise,
  );
  const queued = submit({}, first.view);

  await submit({}, first.view);
  await createReminderController(
    () => true,
    async () => ({ invoice: "two" }),
  )({}, second.view);
  assert.deepEqual(second.calls, [true, "back", ["close", { invoice: "two" }], "refresh", false]);
  assert.deepEqual(first.calls, [true]);
  first.cancel();
  wait.resolve({ invoice: "one" });
  await queued;
  assert.deepEqual(first.calls, [true, false]);
});

test("expired authority suppresses late replies, exceptions and subsequent sends", async () => {
  for (const failure of [false, true]) {
    let current = true;
    const { view, calls } = dialog();
    const send = async () => {
      current = false;
      if (failure) throw Error("GM changed");

      return { invoice: "one" };
    };
    const submit = createReminderController(() => current, send);

    await submit({}, view);
    await submit({}, view);
    assert.deepEqual(calls, [true, false]);
  }
});

test("review remains open on stale shared recipients and supports retry after failure", async () => {
  const { view, calls } = dialog();
  const error = Error("Lost connection");
  const outcomes = [{ error: "Shared.Stale" }, error, { invoice: "saved" }];
  const submit = createReminderController(
    () => true,
    async () => {
      const next = outcomes.shift();

      if (next === error) throw error;

      return next;
    },
  );

  for (let i = 0; i < 3; i++) await submit({}, view);
  assert.deepEqual(calls, [
    true,
    ["Shared.Stale", undefined],
    false,
    true,
    ["ReminderRetry", error],
    false,
    true,
    "back",
    ["close", { invoice: "saved" }],
    "refresh",
    false,
  ]);
});

test("mass retry keeps the original draft and accumulates counts only for this dialog", async () => {
  const { view, calls } = dialog();
  const draft = { reminderId: "draft" };
  const failed = [{ invoice: "c", error: "ReminderRetry" }];
  const sent = [];
  const submit = createReminderController(
    () => true,
    async (options, targets) => {
      assert.equal(options, draft);
      sent.push(targets);

      return targets.length === 1
        ? { sent: targets, failed: [], skipped: 0 }
        : { sent: ["a"], failed, skipped: 1 };
    },
    ["a", "b", "c"],
  );

  await submit(draft, view);
  await submit(draft, view);
  assert.deepEqual(sent, [["a", "b", "c"], ["c"]]);
  assert.deepEqual(calls[2], ["retry", { sent: 1, skipped: 1, failed }]);
  assert.deepEqual(calls[7], ["close", { sent: 2, skipped: 1, failed: [] }]);
});
