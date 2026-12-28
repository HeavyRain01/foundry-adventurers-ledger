import assert from "node:assert/strict";
import test from "node:test";
import { revisionStates, saveVersion, versionFields } from "../../scripts/core/revisions.js";
import {
  revisedSchedule,
  scheduleAtRevision,
} from "../../scripts/domains/scheduling/schedule-revisions-core.js";

const middle = "<p>📜 Unchanged &amp; preserved.</p>".repeat(400);
const source = (text) => ({ terms: { source: { type: "text", format: "html", text } } });
const reload = (rows) => JSON.parse(JSON.stringify(rows));

test("distant edits store only changed spans and restore exact HTML across saves", () => {
  const first = source("<b>North</b>" + middle + "<p>🟠</p>");
  const second = source("<em>North</em>" + middle + "<p>🟢</p>");
  const baseline = saveVersion([], first, "gm", 1);
  const versions = reload(saveVersion(baseline, second, "gm", 2));
  assert.ok(JSON.stringify(versions[1].patch).length < 180);
  assert.equal(versions[1].patch[0][1].length, 2);
  assert.deepEqual(revisionStates(versions), [first, second]);
  assert.equal(saveVersion(versions, second, "gm", 3), versions);
  const restored = reload(saveVersion(versions, versionFields(versions, 1), "gm", 4, 1));
  assert.deepEqual(revisionStates(restored), [first, second, first]);
  assert.equal(restored[2].restoredFrom, 1);
});

test("small fields and wholesale rewrites use replacements, including on legacy migration", () => {
  const old = [{ number: 1, fields: { description: middle } }];
  for (const description of [
    "",
    middle.slice(0, 100),
    "x".repeat(9000),
    "x".repeat(9000) + middle.slice(-1100),
  ]) {
    const saved = saveVersion(old, { description }, "gm", 2);
    assert.deepEqual(saved[1].patch, [[["description"], description]]);
    assert.equal(versionFields(saved, 1).description, middle);
  }
});

test("schedule quote insertions and deletions survive legacy migration and reload", () => {
  const quote = { description: middle, descriptionFormat: "html" };
  const changed = { ...quote, description: "<hr>" + middle };
  const next = revisedSchedule({ quote }, { quote: changed }, "gm", 1);
  const saved = reload(revisedSchedule(next, { quote }, "gm", 2));
  assert.deepEqual(
    saved.revisions.slice(1).map((row) => row.patch[0][1]),
    [[[0, 0, "<hr>"]], [[0, 4, ""]]],
  );
  assert.deepEqual(scheduleAtRevision(saved, 2).quote, changed);
  assert.deepEqual(scheduleAtRevision(saved, 3).quote, quote);
});

test("mixed old patches and bounded edits preserve nested descriptions", () => {
  const previous = Array.from({ length: 100 }, (_, index) => index + "-" + "a".repeat(60)).join("");
  const after = previous.replaceAll("-", "+");
  const path = ["variations", "0", "terms", "source", "text"];
  const versions = [
    { number: 1, patch: [[["variations"], [source(middle)]]] },
    { number: 2, patch: [[path, previous]] },
  ];
  const saved = reload(saveVersion(versions, { variations: [source(after)] }, "gm", 3));
  assert.equal(saved[2].patch[0][1].length, 64);
  assert.deepEqual(versionFields(saved, 3), { variations: [source(after)] });
  saved[2].patch[0][1][0][0] = -1;
  assert.throws(() => revisionStates(saved), /Invalid description edit/);
});
