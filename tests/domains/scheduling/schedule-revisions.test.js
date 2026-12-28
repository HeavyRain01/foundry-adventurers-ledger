import assert from "node:assert/strict";
import { test } from "node:test";
import {
  revisedSchedule,
  scheduleAtRevision,
} from "../../../scripts/domains/scheduling/schedule-revisions-core.js";

test("editing a legacy schedule preserves its first known recipients and terms without inventing an author", () => {
  const record = {
    name: "Meal",
    quote: { description: "Dinner" },
    recipients: [{ actorId: "Mira" }],
  };

  assert.equal(revisedSchedule(record, { name: "Meal" }, "gm", 10), null);

  const next = revisedSchedule(record, { recipients: [{ actorId: "Fen" }] }, "gm", 10);
  const saved = JSON.parse(JSON.stringify(next));

  assert.equal(saved.revisions[0].baseline, true);
  assert.equal(saved.revisions[0].author, undefined);
  assert.equal(saved.revisions[1].author, "gm");
  assert.deepEqual(scheduleAtRevision(saved, 1).recipients, record.recipients);
  assert.equal(scheduleAtRevision(saved, 3), null);
});

test("historical quotes retain the legacy roster after an edit changes its storage format", () => {
  const legacy = { quotes: [{ actorId: "A", recipientId: "B" }], days: 1 };
  const edited = revisedSchedule(
    legacy,
    { quote: { actorId: "C" }, recipients: [{ actorId: "C", recipientId: "D" }] },
    "gm",
    2,
  );
  const first = scheduleAtRevision(JSON.parse(JSON.stringify(edited)), 1);

  assert.equal(first.recipients, undefined);
  assert.deepEqual(first.quotes, legacy.quotes);
});
