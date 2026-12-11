import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { reminderFormContext } from "../../scripts/ui/reminder-dates.js";
import { suggestedReminder } from "../../scripts/invoices/reminder-format-core.js";

const { INVOICES: labels } = JSON.parse(
  readFileSync(new URL("../../lang/en.json", import.meta.url)),
);
const translate = (key, inputs) => labels[key].replace(/\{(\w+)\}/g, (_, name) => inputs[name]);

test("suggestions use exactly the selected tokens for all clock combinations", () => {
  const keys = ["issue", "latest", "issueElapsed", "latestElapsed"].flatMap((prefix) => [
    prefix + "Real",
    prefix + "Game",
  ]);
  for (let mask = 0; mask < 256; mask++) {
    const chosen = keys.filter((_, index) => mask & (1 << index));
    const text = suggestedReminder("pending", new Set(chosen), translate);
    assert.deepEqual(
      text.match(/\{\{\w+\}\}/g) ?? [],
      chosen.map((key) => "{{" + key + "}}"),
    );
  }
  assert.equal(suggestedReminder("partial", new Set(), translate), labels.ReminderPartial);
  assert.equal(suggestedReminder("denied", new Set(), translate), labels.ReminderDeclined);
});

test("Russian suggestions mention payment only for transactions that require it", () => {
  const { INVOICES: russian } = JSON.parse(
    readFileSync(new URL("../../lang/ru.json", import.meta.url)),
  );
  const localize = (key) => russian[key];
  assert.equal(
    suggestedReminder("pending", new Set(), localize, true),
    "Дружеское напоминание об оплате.",
  );
  assert.equal(
    suggestedReminder("pending", new Set(), localize, false),
    "Дружеское напоминание об этой операции.",
  );
  assert.equal(suggestedReminder("partial", new Set(), localize, true), russian.ReminderPartial);
  assert.equal(suggestedReminder("denied", new Set(), localize, true), russian.ReminderDeclined);
});

test("the form omits empty columns and rows and leaves missing durations blank", (context) => {
  const prior = globalThis.game;
  context.after(() => {
    if (prior === undefined) delete globalThis.game;
    else globalThis.game = prior;
  });
  const localize = (path, inputs) => translate(path.split(".").at(-1), inputs);
  globalThis.game = { i18n: { lang: "en", localize, format: localize } };
  const created = { type: "created", timestamp: 1000 };
  const invoice = { history: { version: 1, events: [created] } };
  const real = reminderFormContext(invoice, () => undefined);
  assert.deepEqual(
    real.columns.map((column) => column.heading),
    ["Real world"],
  );
  assert.deepEqual(
    real.rows.map((row) => row.heading),
    ["Issued", "Since issue"],
  );
  created.gameTime = { version: 1, display: "Day 3", worldSeconds: 100 };
  const mixed = reminderFormContext(invoice, () => undefined);
  assert.equal(mixed.columns.length, 2);
  assert.equal(mixed.rows[0].cells[1].value, "Day 3");
  assert.equal(mixed.rows[1].cells[1].disabled, true);
  assert.equal(mixed.rows[1].cells[1].value, undefined);
  assert.deepEqual(reminderFormContext({}, () => undefined).rows, []);
});
