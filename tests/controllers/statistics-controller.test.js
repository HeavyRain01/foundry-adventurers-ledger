import assert from "node:assert/strict";
import test from "node:test";
import { createStatisticsController } from "../../scripts/controllers/statistics-controller.js";

function report(total) {
  return { current: () => true, report: (filters) => ({ total, filters }) };
}

function pane(service, overrides, initial) {
  const results = [];
  const view = {
    active: () => true,
    prepare: (model) => model.total,
    present: (total, filters) => results.push([total, filters]),
    ...overrides,
  };

  return { ...createStatisticsController(service, view, initial), results };
}

test("filters reuse the host's read and only an explicit refresh replaces it", async () => {
  let reads = 0;
  const service = { load: async () => report(++reads) };
  const first = pane(service);
  const second = pane(service);
  const dialog = pane(service, {}, report(9));

  await first.render("day");
  await second.render("week");
  await first.render("year");
  await second.render("month", true);
  await first.render("week");
  await dialog.render("day");
  assert.deepEqual(first.results, [
    [1, "day"],
    [1, "year"],
    [1, "week"],
  ]);
  assert.deepEqual(second.results, [
    [2, "week"],
    [3, "month"],
  ]);
  assert.deepEqual(dialog.results, [[9, "day"]]);
  assert.equal(reads, 3);
});

test("a new selection joins the pending refresh and supersedes the older read", async () => {
  const first = Promise.withResolvers();
  const next = Promise.withResolvers();
  const pending = [first, next];
  const host = pane({ load: () => pending.shift().promise });
  const slow = host.render("day");
  const refresh = host.render("day", true);
  const filter = host.render("month");

  next.resolve(report(42));
  assert.equal(await filter, true);
  assert.equal(await refresh, false);
  first.reject(Error("discarded read"));
  assert.equal(await slow, false);
  assert.deepEqual(host.results, [[42, "month"]]);
});

test("late presentation cannot repaint, including after closure or a change of identity", async () => {
  for (const reason of ["superseded", "closed", "changed viewer"]) {
    const prepared = Promise.withResolvers();
    const started = Promise.withResolvers();
    const query = report(7);
    let active = true;
    const host = pane(
      { load: async () => query },
      {
        active: () => active,
        prepare: ({ total, filters }) => {
          if (filters === "new") return total;
          started.resolve();

          return prepared.promise;
        },
      },
    );
    const slow = host.render("old");

    await started.promise;
    if (reason === "closed") active = false;
    if (reason === "changed viewer") query.current = () => false;
    if (reason === "superseded") await host.render("new");
    prepared.resolve(12);
    assert.equal(await slow, false);
    assert.deepEqual(host.results, reason === "superseded" ? [[7, "new"]] : []);
  }
});

test("a viewer change discards the old query before the next request", async () => {
  const previous = report(17);
  let current = true;

  previous.current = () => current;

  const host = pane(
    { load: async () => report(3) },
    {
      prepare: ({ total }) => {
        current = false;

        return total;
      },
    },
    previous,
  );

  assert.equal(await host.render("old"), false);
  assert.equal(await host.render("new"), true);
  assert.deepEqual(host.results, [[3, "new"]]);
});

test("an inactive host skips loading and a closed host discards pending data", async () => {
  let active = false;
  const read = Promise.withResolvers();
  let calls = 0;
  const host = pane(
    {
      load() {
        calls++;

        return read.promise;
      },
    },
    { active: () => active },
  );

  assert.equal(await host.render("day"), false);
  assert.equal(calls, 0);
  active = true;

  const pending = host.render("month");

  active = false;
  read.resolve(report(11));
  assert.equal(await pending, false);
  assert.equal(calls, 1);
  assert.deepEqual(host.results, []);
});

test("failed loads propagate once and the host can retry", async () => {
  let calls = 0;
  const host = pane({
    load: async () => {
      if (++calls === 1) throw Error("offline");

      return report(10);
    },
  });

  await assert.rejects(host.render("day"), /offline/);
  assert.equal(await host.render("week"), true);
  assert.deepEqual(host.results, [[10, "week"]]);
});
