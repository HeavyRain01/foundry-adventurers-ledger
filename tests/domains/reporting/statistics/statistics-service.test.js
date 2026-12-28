import assert from "node:assert/strict";
import test from "node:test";
import { dinner, treasure } from "../../transactions/shared/shared-fixture.js";
import { sharedHistory } from "../../../../scripts/domains/reporting/shared-reports-core.js";
import { realCalendar } from "../../../../scripts/infrastructure/foundry/calendar/real-calendar.js";
import { createStatisticsService } from "../../../../scripts/domains/reporting/statistics/statistics-service.js";

const filters = Object.freeze({
  range: "lifetime",
  period: "auto",
  plotWidth: 828,
  group: "actor",
  pieGroup: "actor",
  mode: "payments",
});

function paid(record) {
  return { ...record, issue: { timestamp: 1 }, status: "paid", settled: { timestamp: 30000 } };
}

function fixture(id, isGM = false, records = [paid(dinner())]) {
  const viewer = { id, isGM };
  const calendar = { ...realCalendar("en"), now: () => 400 };
  const clock = { calendar, available: true, identity: "real" };
  const invoices = sharedHistory(records);
  const repository = {
    viewer: () => viewer,
    list: async () => invoices,
    catalog: () => {
      assert.ok(isGM, "only the GM can read the catalog");

      return [{ id: "food", image: "meal.svg", color: "#123456", private: "never return" }];
    },
    settings: () => ({ clock, currency: { choices: [], display: "separate" }, locale: "en" }),
  };

  return { service: createStatisticsService(repository), repository, viewer, clock, invoices };
}

test("one shared payment counts once and keeps participant colors across GM scopes", async () => {
  const { service, invoices } = fixture("GM", true);

  invoices[0].shared.snapshot.category = { id: "food", name: "Food" };

  const before = structuredClone(invoices);
  const query = await service.load();
  const all = query.report(filters);

  assert.equal(all.chart.transactions, 1);
  assert.equal(all.chart.totals[0].amount, 100n);
  assert.equal(all.chart.breakdown.length, 4);

  const scoped = query.report({ ...filters, user: "Jo", actor: "Mira", pieGroup: "category" });

  assert.equal(scoped.filters.actor, "");
  assert.equal(scoped.chart.totals[0].amount, 30n);
  assert.deepEqual(scoped.chart.shares[0].current, { image: "meal.svg", color: "#123456" });
  for (const { key, color } of scoped.chart.breakdown)
    assert.equal(color, all.chart.breakdown.find((row) => row.key === key).color);
  assert.deepEqual(invoices, before);
});

test("players see only their own movements, even with other recipients and forged filters", async () => {
  const { service, invoices } = fixture("Jo");

  invoices[0].viewer = "Alice";
  invoices.push({ snapshot: { recipientId: "Alice", actorId: "Private" } });

  const query = await service.load();
  const mine = query.report({ ...filters, user: "Alice", isGM: true, actor: "Private" });

  assert.equal(mine.isGM, false);
  assert.equal(mine.scopes.users, null);
  assert.deepEqual([...mine.scopes.actors.keys()], ["Aldren", "Elin"]);
  assert.equal(mine.filters.user, "");
  assert.equal(mine.chart.totals[0].amount, 30n);
  assert.equal(mine.chart.transactions, 1);

  const selected = query.report({ ...filters, actor: "Aldren" });

  assert.equal(selected.chart.totals[0].amount, 10n);
  assert.equal(selected.filters.group, "category");
  assert.deepEqual([...selected.chart.sums.values()], [10n]);
});

test("passing and unrelated players see no participants or totals", async () => {
  for (const viewer of ["Kai", "Other"]) {
    const query = await fixture(viewer).service.load();
    const model = query.report(filters);

    assert.equal(model.scopes.actors.size, 0);
    assert.equal(model.chart.transactions, 0);
    assert.deepEqual(model.chart.totals, []);
  }
});

test("confirmed rewards expose a tender reference without the underlying Item", async () => {
  const record = paid(treasure());

  record.shares[0].amounts = [200, 0, 1];
  record.snapshot.rewards[2].data = { img: "sword.svg", system: { private: "secret" } };

  const query = await fixture("Alice", false, [record]).service.load();

  assert.equal(query.report(filters).chart.transactions, 0);

  const { chart } = query.report({ ...filters, mode: "rewards" });
  const sword = chart.totals.find(({ line }) => line.label === "Sword");

  assert.equal(sword.line.sourceId, "Item.sword");
  assert.equal(sword.line.img, "sword.svg");
  assert.equal("data" in sword.line, false);
  assert.equal("snapshot" in sword, false);
  assert.equal("row" in sword, false);
});

test("report reads current settings and invalidates a custom interval on calendar change", async () => {
  const { service, clock } = fixture("Jo");
  const query = await service.load();
  const custom = { identity: clock.identity, start: 10, end: 100, through: 50 };
  const selection = Object.freeze({ ...filters, range: "custom", custom });

  assert.equal(query.report(selection).chart.transactions, 1);
  clock.identity = "unavailable";
  clock.available = false;

  const report = query.report(selection);

  assert.equal(report.filters.range, "day");
  assert.equal(report.chart.transactions, 0);
});

test("saved display keys and report group values survive a settings change", async () => {
  const { service, repository } = fixture("GM", true);
  const defaults = repository.settings();
  const query = await service.load();

  repository.settings = () => ({ ...defaults, preference: "separate" });

  const separate = query.report(filters);

  assert.equal(separate.currency.selected, "separate");
  assert.deepEqual(separate.scopes.groups, ["category", "type", "place", "user", "actor"]);

  repository.settings = () => ({ ...defaults, preference: "missing-currency" });
  assert.equal(query.report(filters).currency.selected, "world");
});

test("viewer changes invalidate pending and cached reports before they can be shown", async () => {
  const { service, viewer, repository } = fixture("GM", true);
  const existing = await service.load();
  const read = Promise.withResolvers();

  repository.list = () => read.promise;

  const pending = service.load();

  viewer.isGM = false;
  read.resolve([]);
  await assert.rejects(pending, /viewer changed/);
  assert.equal(existing.current(), false);
  assert.throws(() => existing.report(filters), /viewer changed/);
  viewer.id = "";
  await assert.rejects(service.load(), /viewer unavailable/);
});
