import assert from "node:assert/strict";
import test from "node:test";
import { editCalendarRange } from "../../scripts/controllers/calendar-controller.js";

function editor() {
  const calls = [];
  const view = {
    begin: () => true,
    prepare: async () => {},
    active: () => true,
    show: (actions) => {
      view.actions = actions;
    },
    invalid: (problem) => calls.push(problem),
    commit: (range) => calls.push(range),
    close: () => calls.push("closed"),
    release: () => calls.push("released"),
  };

  return { calls, view };
}

test("invalid dates stay editable and only the first valid Apply commits", async () => {
  const { calls, view } = editor();
  const problem = { index: 1, reversed: true };

  await editCalendarRange(view, (start, through) =>
    through < start ? { problem } : { range: { start, through } },
  );
  view.actions.apply(9, 3);
  assert.deepEqual(calls, [problem]);
  view.actions.apply(9, 10);
  view.actions.cancel();
  assert.deepEqual(calls, [problem, { start: 9, through: 10 }, "closed"]);
});

test("Cancel and an unavailable host leave the filter unchanged", async () => {
  const { calls, view } = editor();

  await editCalendarRange(view, assert.fail);
  view.actions.cancel();
  view.actions.apply();
  view.begin = () => false;
  view.prepare = assert.fail;
  await editCalendarRange(view, assert.fail);
  assert.deepEqual(calls, ["closed"]);
});

test("a detached host or failed preparation releases the draft without showing it", async () => {
  const { calls, view } = editor();
  const pending = Promise.withResolvers();

  view.prepare = () => pending.promise;
  view.show = assert.fail;

  const opening = editCalendarRange(view, assert.fail);

  view.active = () => false;
  pending.resolve();
  await opening;
  view.prepare = () => Promise.reject(new Error("render failed"));
  await assert.rejects(editCalendarRange(view, assert.fail), /render failed/);
  assert.deepEqual(calls, ["released", "released"]);
});
