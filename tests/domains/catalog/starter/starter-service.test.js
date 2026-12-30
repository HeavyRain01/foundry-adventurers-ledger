import assert from "node:assert/strict";
import test from "node:test";
import { createStarterService } from "../../../../scripts/domains/catalog/starter/starter-service.js";

function review() {
  return {
    preset: {
      version: 1,
      categories: { Food: {} },
      tables: {},
      services: { meal: { category: "Food" } },
      places: {},
      prices: { generic: {} },
    },
    dictionaries: { en: { Food: "Food", meal: "Meal" } },
    draft: { language: "en", profile: "generic", currency: "coin", mapping: {}, names: {} },
    entries: [],
  };
}

function recordingLock(events) {
  return async (label, task) => {
    events.push(label);
    try {
      await task();
    } finally {
      events.push("unlock");
    }
  };
}

function fixture() {
  const rows = [];
  const events = [];
  let saved;
  let next = 0;
  const repository = {
    isGM: () => true,
    isAuthority: () => true,
    dismissed: () => false,
    state: () => structuredClone(saved),
    entries: () => rows.slice(),
    options: () => ({ generic: [{ id: "coin" }] }),
    allocate: () => String(++next),
    lock: recordingLock(events),
    persist(plan) {
      saved = structuredClone(plan);
      events.push(plan.complete ? "complete" : plan.done.length);
    },
    create({ id, entry }) {
      events.push(entry.name);
      rows.push({ id, ...entry });
    },
    initialize: () => events.push("default"),
  };

  return { repository, events, rows };
}

test("Starter reserves before creation and resumes an unrecorded write with the original IDs", async () => {
  const { repository, events, rows } = fixture();
  const service = createStarterService(repository);
  const persist = repository.persist;
  const model = review();
  const run = () => service.run(model, () => {}, "lock");

  repository.persist = (plan) => {
    if (plan.done.length) throw Error("offline");
    persist(plan);
  };
  await assert.rejects(run, /offline/);
  assert.deepEqual(events, ["lock", 0, "Food", "unlock"]);
  assert.equal(await run(), "retry");
  model.saved = service.state();
  assert.deepEqual(model.saved.ids, { Food: "1", meal: "2" });
  rows[0].name = "Edited";
  repository.persist = persist;
  repository.allocate = assert.fail;
  events.length = 0;
  assert.equal(await run(), "success");
  assert.deepEqual(events, ["lock", 1, "Meal", 2, "default", "complete", "unlock"]);
  assert.equal(rows[0].name, "Edited");
  assert.equal(rows[1].categoryId, "1");
  assert.equal(rows[1].id, "2");
  assert.equal(await run(), "installed");
  assert.equal(rows.length, 2);
});

test("Starter checks the GM before locking, inside the lock and between writes", async () => {
  const { repository, events, rows } = fixture();
  const service = createStarterService(repository);
  const run = () => service.run(review(), () => {}, "lock");

  repository.isGM = () => false;
  assert.equal(await run(), "busy");
  assert.deepEqual(events, []);
  repository.isGM = () => events.length === 0;
  assert.equal(await run(), "busy");
  assert.deepEqual(events, ["lock", "unlock"]);
  repository.isGM = () => rows.length === 0;
  await assert.rejects(run, /Starter settings changed/);
  assert.deepEqual(service.state().done, ["Food"]);
  assert.equal(events.at(-1), "unlock");
  assert.equal(rows.length, 1);
});

test("contention and stale previews never reserve IDs or persist a plan", async () => {
  const { repository, rows } = fixture();
  const service = createStarterService(repository);
  const run = () => service.run(review(), assert.fail, "lock");
  const lock = repository.lock;

  repository.allocate = assert.fail;
  repository.persist = assert.fail;
  repository.lock = async () => false;
  assert.equal(await run(), "busy");
  repository.lock = lock;
  rows.push({ id: "existing", kind: "category", name: "Other" });
  assert.equal(await run(), "changed");
  rows.pop();
  repository.options = () => ({ generic: [] });
  assert.equal(await run(), "changed");
  assert.equal(service.state(), undefined);
});

test("only an authoritative invitation consumes the prompt for that client", () => {
  const { repository } = fixture();
  const service = createStarterService(repository);

  repository.isAuthority = () => false;
  assert.equal(service.invite(), false);
  repository.isAuthority = () => true;
  assert.equal(service.invite(), true);
  assert.equal(service.invite(), false);
  assert.equal(createStarterService(repository).invite(), true);
});
