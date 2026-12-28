import test from "node:test";
import assert from "node:assert/strict";
import { createSchedulingController } from "../../scripts/controllers/scheduling-controller.js";

function pane() {
  const state = { viewer: "gm", active: true, selection: "A", events: [] };
  const query = {
    viewer: () => state.viewer,
    load: async (name) => ({ record: { name }, current: () => true }),
  };
  const view = {
    active: () => state.active,
    selection: () => state.selection,
    prepare: async (model) => model.record.name,
    present: (name) => state.events.push(name),
    edit: (record) => state.events.push("edit:" + record.name),
    notify: (outcome) => state.events.push(outcome),
  };
  const commands = { issue: async () => "issued" };

  return Object.assign(
    state,
    { query, view, commands },
    createSchedulingController(query, commands, view),
  );
}

test("a late schedule read cannot replace another selection or affect another pane", async () => {
  const left = pane();
  const right = pane();
  const pending = Promise.withResolvers();
  const load = left.query.load;

  left.query.load = () => pending.promise;

  const waiting = left.render();

  left.query.load = load;
  left.selection = "B";
  await Promise.all([left.render(), right.render()]);
  pending.resolve(await load("A"));
  await waiting;
  assert.deepEqual(left.events, ["B"]);
  assert.deepEqual(right.events, ["A"]);
});

test("a late presentation is discarded after closing, changing viewer or opening a draft", async () => {
  for (const change of [
    (state) => (state.active = false),
    (state) => (state.viewer = "other"),
    (state) => state.edit("B"),
  ]) {
    const state = pane();

    state.view.prepare = async () => {
      await change(state);

      return "old";
    };
    await state.render();
    assert.ok(!state.events.includes("old"));
  }
});

test("current failures reach the host, obsolete failures do not, and refresh can recover", async () => {
  const state = pane();
  const load = state.query.load;
  const pending = Promise.withResolvers();

  state.query.load = () => pending.promise;

  const waiting = state.render();

  state.query.load = async () => {
    throw Error("read");
  };
  await assert.rejects(state.render(), /read/);
  pending.reject(Error("late"));
  await waiting;
  state.query.load = load;
  await state.edit("B");
  await state.run("issue", {});
  state.commands.issue = async () => {
    throw Error("issue");
  };
  await assert.rejects(state.run("issue", {}), /issue/);
  assert.deepEqual(state.events, ["edit:B", "issued", "A", "A"]);
});

test("a journal refresh during a command cannot hide its warning or replace an editor", async () => {
  const state = pane();
  const pending = Promise.withResolvers();

  state.commands.issue = () => pending.promise;

  const issuing = state.run("issue", {});

  await state.render(null, true);
  assert.deepEqual(state.events, []);
  pending.resolve("notice pending");
  await issuing;
  assert.deepEqual(state.events, ["notice pending", "A"]);

  const next = Promise.withResolvers();

  state.commands.issue = () => next.promise;

  const late = state.run("issue", {});

  await state.edit("B");
  next.resolve("late");
  await late;
  assert.deepEqual(state.events, ["notice pending", "A", "edit:B"]);
});

test("losing GM access during a write does not block refresh after access returns", async () => {
  const state = pane();
  const pending = Promise.withResolvers();

  state.commands.issue = () => pending.promise;

  const issuing = state.run("issue", {});

  state.viewer = null;
  pending.resolve("issued");
  await issuing;
  assert.deepEqual(state.events, []);
  state.viewer = "gm";
  await state.render(null, true);
  assert.deepEqual(state.events, ["A"]);
});
