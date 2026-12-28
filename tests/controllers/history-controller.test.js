import assert from "node:assert/strict";
import test from "node:test";
import { createHistoryController } from "../../scripts/controllers/history-controller.js";

function report(count) {
  return {
    count,
    current: () => true,
    unchanged: (previous) => previous.count === count,
  };
}

function pane(load, overrides, initial, pending = false, issue) {
  const results = [];
  const view = {
    active: () => true,
    prepare: (query) => query.count,
    present: (count, query, restore) => results.push([count, restore]),
    ...overrides,
  };

  return { ...createHistoryController({ load }, view, pending, initial, issue), results };
}

test("History isolates pane selections, Pending and the standalone preloaded dialog", async () => {
  const reads = [];
  const load = (pending) => report(reads.push(pending));
  const history = pane(load);
  const pending = pane(load, {}, undefined, true);
  const dialog = pane(load, {}, report(9));

  await history.render("day");
  await pending.render("card");
  await dialog.render("dialog");
  await history.render("week");
  await pending.refresh("live");
  assert.deepEqual(reads, [false, true, true]);
  assert.deepEqual(history.results, [
    [1, "day"],
    [1, "week"],
  ]);
  assert.deepEqual(pending.results, [
    [2, "card"],
    [3, "live"],
  ]);
  assert.deepEqual(dialog.results, [[9, "dialog"]]);
});

test("a poll leaves the same record alone but an explicit refresh can update delivery feedback", async () => {
  const host = pane(() => report(7), {}, report(7));

  assert.equal(await host.refresh("live", true), false);
  assert.equal(await host.refresh("retry"), true);
  assert.deepEqual(host.results, [[7, "retry"]]);
});

test("navigation shares the latest read and discards an earlier error", async () => {
  const first = Promise.withResolvers();
  const next = Promise.withResolvers();
  const reads = [first, next];
  const host = pane(() => reads.shift().promise);
  const slow = host.render("old");
  const refresh = host.refresh("live");
  const detail = host.render("new");

  next.resolve(report(5));
  assert.equal(await detail, true);
  assert.equal(await refresh, false);
  first.reject(Error("late"));
  assert.equal(await slow, false);
  assert.deepEqual(host.results, [[5, "new"]]);
});

test("History rejects late preparation after closure, navigation and viewer changes", async () => {
  for (const reason of ["closed", "changed viewer", "navigation", "late failure"]) {
    const started = Promise.withResolvers();
    const prepared = Promise.withResolvers();
    const query = report(7);
    let active = true;
    const host = pane(
      () => report(9),
      {
        active: () => active,
        prepare: (source) => {
          if (source !== query) return source.count;
          started.resolve();

          return prepared.promise;
        },
      },
      query,
    );
    const slow = host.render("old");

    await started.promise;
    if (reason === "closed") active = false;
    else if (reason === "navigation") await host.refresh("new");
    else query.current = () => false;
    if (reason === "late failure") prepared.reject(Error("late"));
    else prepared.resolve(7);
    assert.equal(await slow, false);
    assert.deepEqual(host.results, reason === "navigation" ? [[9, "new"]] : []);
    if (reason === "changed viewer") assert.equal(await host.render("retry"), true);
  }
});

test("current read and markup failures propagate and a later read can recover", async () => {
  let attempt = 0;
  const host = pane(
    async () => {
      if (++attempt === 1) throw Error("load");

      return report(attempt);
    },
    {
      prepare: ({ count }) => {
        if (count === 2) throw Error("markup");

        return count;
      },
    },
  );

  await assert.rejects(host.render(), /load/);
  await assert.rejects(host.render(), /markup/);
  assert.equal(await host.render("retry"), true);
  assert.deepEqual(host.results, [[3, "retry"]]);
});

function retryPane(issue, isGM = true) {
  const state = { active: true, selected: "batch", current: true };
  const query = { ...report(7), current: () => state.current, header: { isGM } };
  const view = { active: () => state.active, selection: () => state.selected };
  const host = pane(() => query, view, query, false, issue);
  const messages = [];
  const retry = () => host.retry("batch", (outcome) => messages.push(outcome), "control");

  return { retry, state, messages, results: host.results };
}

test("only the GM can retry the selected batch and a pending retry cannot be duplicated", async () => {
  const result = Promise.withResolvers();
  const issued = [];
  const issue = (id) => {
    issued.push(id);

    return result.promise;
  };
  const host = retryPane(issue);
  const first = host.retry();

  assert.equal(await retryPane(issue, false).retry(), false);
  assert.equal(await host.retry(), false);
  result.resolve({ sent: 1 });
  assert.equal(await first, true);
  assert.deepEqual(issued, ["batch"]);
  assert.deepEqual(host.messages, [{ sent: 1 }]);
  assert.deepEqual(host.results, [[7, "control"]]);
});

test("a delivery response cannot overwrite another selection, closed pane or changed role", async () => {
  for (const change of [{ selected: "other" }, { active: false }, { current: false }]) {
    const result = Promise.withResolvers();
    const host = retryPane(() => result.promise);
    const first = host.retry();

    Object.assign(host.state, change);
    result.resolve({ sent: 1 });
    assert.equal(await first, false);
    assert.deepEqual(host.messages, []);
    assert.deepEqual(host.results, []);
  }
});

test("an unconfirmed delivery shows feedback and releases the pending retry", async () => {
  let failed = false;
  const host = retryPane(() => {
    if (failed) return { sent: 1 };
    failed = true;
    throw Error("offline");
  });

  assert.equal(await host.retry(), true);
  assert.equal(await host.retry(), true);
  assert.deepEqual(host.messages, [{ error: "HistoryRetryUnconfirmed" }, { sent: 1 }]);
  assert.equal(host.results.length, 2);
});
