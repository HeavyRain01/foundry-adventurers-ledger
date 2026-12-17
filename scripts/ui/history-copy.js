import { copyQuote } from "../catalog/copy-quote-core.js";
import { priceLines, tenderKey } from "../invoices/tender-core.js";
import { catalogCurrencyChoices } from "../invoices/currency-setting.js";
import { translate } from "./dialogs.js";
import { restoreRecipients } from "./schedule-prefill.js";

async function missingSource(snapshot, currencies) {
  const { catalog } = snapshot;
  if (!catalog) return false;
  if (catalog.source?.type === "table" && !game.tables.has(catalog.source.tableId)) return true;
  const references = new Set(Object.values(catalog.itemInputs ?? {}));
  for (const line of [...priceLines(snapshot), ...(snapshot.rewards ?? [])]) {
    if (line.sourceId) references.add(line.sourceId);
    else if (line.match?.type === "source") references.add(line.match.value);
    else if (!currencies.has(tenderKey(line))) return true;
  }
  const sources = await Promise.all(
    [...references].map((uuid) => foundry.utils.fromUuid(uuid).catch(() => null)),
  );
  return sources.some((source) => !source);
}

export async function historyFields(snapshot, services) {
  const currencies = catalogCurrencyChoices();
  const missing = await missingSource(snapshot, currencies);
  const entries = services.entries();
  const fields = copyQuote(snapshot, entries, currencies, missing);
  if (
    fields.serviceId &&
    services.service
      .inputsFor(fields)
      .some((input) => input.type === "rollTable" && !game.tables.has(input.tableId))
  )
    return copyQuote(snapshot, entries, currencies, true);
  return fields;
}

export function showCopy(host, picker, initial) {
  if (!host.isConnected) return;
  if (initial.fallback) ui.notifications.warn(translate("CopyCustomFallback"));
  if (restoreRecipients(picker, initial)) ui.notifications.warn(translate("CopyMissingRecipient"));
  const title = host.querySelector('[name="title"]');
  if (title) {
    title.form.dataset.draft = "true";
    title.focus();
  }
}
