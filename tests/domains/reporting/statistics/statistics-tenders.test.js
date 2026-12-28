import assert from "node:assert/strict";
import test from "node:test";
import {
  ALL_TENDERS,
  tenderRanking,
} from "../../../../scripts/domains/reporting/statistics/statistics-tenders-core.js";
import { participantColors } from "../../../../scripts/domains/reporting/statistics/statistics-colors-core.js";

const rows = Array.from({ length: 12 }, (_, index) => ({
  transaction: "first",
  tender: String(index).padStart(2, "0"),
  line: { kind: "item", label: "Seal" },
  quantity: index === 10 ? 9007199254740992n : 1n,
}));

test("other tenders remain individually selectable and rank by distinct quotes", () => {
  const repeated = [...rows, rows[11], rows[11]];
  const ranking = tenderRanking(repeated, "11");

  assert.deepEqual(
    ranking.all.slice(ranking.top.length).map(({ amount }) => amount),
    [9007199254740992n, 3n],
  );
  assert.equal(ranking.rows.length, 3);
  assert.equal(ranking.chart.amount, 3n);
  assert.equal(ranking.chart.transactions.size, 1);

  const promoted = tenderRanking([...repeated, { ...rows[11], transaction: "second" }], "11");

  assert.equal(promoted.top[0].key, "11");
  assert.equal(promoted.selected.amount, 4n);
});

test("All tenders counts every quote but charts just one unit, preferring the display currency", () => {
  const gold = { ...rows[0], tender: "gp", line: { kind: "actor", label: "Gold" }, quantity: 800n };
  const mixed = [...rows, gold, { ...rows[1], transaction: "second" }];
  const ranked = tenderRanking(mixed, ALL_TENDERS, "en");

  assert.equal(ranked.rows.length, mixed.length);
  assert.equal(ranked.chart.key, "01");
  assert.equal(ranked.chart.amount, 2n);
  assert.equal(ranked.selected.amount, undefined);

  const display = tenderRanking(mixed, ALL_TENDERS, "en", "gp");

  assert.deepEqual(display.chartRows, [gold]);
  assert.equal(display.chart.amount, 800n);
  assert.equal(tenderRanking(mixed, "10", "en", "gp").chart.amount, rows[10].quantity);
  assert.equal(tenderRanking([...rows, gold], "other", "en").chart.key, "gp");
  assert.deepEqual(tenderRanking([], ALL_TENDERS).chartRows, []);
});

test("Actor and player swatches distinguish participants independently of transfer order", () => {
  const visible = rows.map(({ tender }, index) => ({
    snapshot: { actorId: tender, recipientId: "owner" + (index % 2) },
  }));
  const colors = participantColors([...visible, visible[1]]);

  assert.deepEqual(colors, participantColors(visible.reverse()));
  assert.equal(colors.size, 14);
  assert.notEqual(colors.get("user:owner0"), colors.get("user:owner1"));
  assert.equal(new Set(rows.map(({ tender }) => colors.get("actor:" + tender))).size, 12);
});
