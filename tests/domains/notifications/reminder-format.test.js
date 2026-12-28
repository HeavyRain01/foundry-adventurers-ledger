import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { suggestedReminder } from "../../../scripts/domains/notifications/reminder-format-core.js";

const { INVOICES: labels } = JSON.parse(
  readFileSync(new URL("../../../lang/en.json", import.meta.url)),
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
    readFileSync(new URL("../../../lang/ru.json", import.meta.url)),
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
