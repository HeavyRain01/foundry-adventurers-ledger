import assert from "node:assert/strict";
import test from "node:test";
import {
  groupArrivals,
  createArrivalController,
} from "../../scripts/controllers/arrival-controller.js";
import {
  arrivalGroups,
  reminderArrivals,
} from "../../scripts/domains/notifications/arrival-core.js";

const issued = {
  id: "one",
  status: "pending",
  snapshot: { recipientId: "player", batch: { id: "batch" } },
};

test("separate actors in one send group by user and suppress duplicate events", async () => {
  const results = [];
  const queue = groupArrivals((group) => results.push(group), 1);
  const [first] = arrivalGroups(issued);
  const [second] = arrivalGroups({ ...issued, id: "two" });

  queue(first);
  queue(first);
  queue(second);
  await new Promise((resolve) => setTimeout(resolve, 10));
  queue(first);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(results, [{ recipient: "player", invoices: ["one", "two"], open: false }]);
});

test("An issue and two distinct reminders on one invoice each alert once", async () => {
  const results = [];
  const enqueue = groupArrivals((group) => results.push(group), 1);

  enqueue(arrivalGroups(issued)[0]);

  const event = { type: "reminder", alertToken: "one" };
  const history = { version: 1, events: [event] };

  for (const token of ["one", "two"]) {
    event.alertToken = token;

    const [row] = reminderArrivals({ ...issued, status: "partial", history });

    enqueue(row);
    enqueue(row);
    await new Promise((resolve) => setTimeout(resolve, 12));
  }
  assert.equal(results.length, 3);
  assert.equal(results[1].reminder, true);
  assert.equal(results[2].open, false);
  assert.deepEqual(results[2].invoices, ["one"]);
  delete event.alertToken;
  assert.deepEqual(reminderArrivals({ ...issued, history }), []);
});

function client() {
  const calls = [];
  const tasks = [];
  let live = true;
  const service = {
    current: () => live,
    issued: async () => arrivalGroups(issued),
    resume: async () => arrivalGroups(issued),
    acknowledge: async () => calls.push("receipt"),
  };
  const view = {
    notify: async () => calls.push("notice"),
    whisper: async () => calls.push("whisper"),
  };
  const controller = createArrivalController(service, view, (task) => tasks.push(task), 1);

  return { controller, service, view, calls, tasks, expire: () => (live = false) };
}

test("live and login duplicates produce a single receipt after the notice, without crossing users", async () => {
  const player = client();
  const gm = client();

  gm.service.isGM = true;
  await player.controller.issued();
  await player.controller.resume();
  await gm.controller.issued();
  await new Promise((resolve) => setTimeout(resolve, 15));
  await Promise.all([...player.tasks, ...gm.tasks]);
  assert.deepEqual(player.calls, ["notice", "receipt"]);
  assert.deepEqual(gm.calls, ["whisper"]);
});

test("a change during grouping or presentation cannot write a receipt for the next viewer", async () => {
  const stale = client();
  const changed = client();

  changed.view.notify = changed.expire;
  await changed.controller.resume();
  await stale.controller.issued();
  stale.expire();
  await new Promise((resolve) => setTimeout(resolve, 15));
  await Promise.all([...stale.tasks, ...changed.tasks]);
  assert.deepEqual(changed.calls, []);
  assert.deepEqual(stale.calls, []);
});

test("a late link lookup cannot steal focus after another activation", async () => {
  const { controller, service, view, calls } = client();
  const first = Promise.withResolvers();

  service.destination = ([id]) => (id === "first" ? first.promise : { id });
  view.open = (target) => calls.push(target.id);

  const pending = controller.visit(["first"]);

  await controller.visit(["second"]);
  first.resolve({ id: "first" });
  assert.equal(await pending, false);
  assert.deepEqual(calls, ["second"]);
});

test("notice failure is observed and leaves delivery unacknowledged", async () => {
  const { service, view, calls } = client();
  const error = Error("Cannot render");
  const failed = Promise.withResolvers();

  view.notify = () => Promise.reject(error);

  const controller = createArrivalController(
    service,
    view,
    (task) => task.catch(failed.resolve),
    1,
  );

  await controller.issued();
  assert.equal(await failed.promise, error);
  assert.deepEqual(calls, []);
});
