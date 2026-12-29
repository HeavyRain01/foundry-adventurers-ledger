import { groupCopy } from "../../domains/transactions/quotes/group-copy-core.js";
import { copyQuote } from "../../domains/transactions/quotes/copy-quote-core.js";
import { TENDER_MATCH, tenderKey } from "../../domains/currencies/tenders/tender-core.js";
import { priceLines } from "../../domains/transactions/invoices/invoice-core.js";
import { catalogCurrencyChoices } from "../../infrastructure/foundry/currency-setting.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { restoreRecipients } from "../scheduling/schedule-prefill.js";

export function startCopy(state, button) {
  if (!game.user.isGM) return;

  const { query, current } = state;
  const invoice = query.invoice(current);
  const copy = invoice ? { snapshot: invoice.snapshot } : groupCopy(query.entry(current));

  if (!copy) return ui.notifications.warn(translate("HistoryEntryUnavailable"));

  return state.actions.start({ copy }, button.closest("[data-pane-key]")?.dataset.paneKey);
}

async function missingSource(snapshot, currencies) {
  const { catalog } = snapshot;

  if (!catalog) return false;
  if (catalog.source?.type === "table" && !game.tables.has(catalog.source.tableId)) return true;

  const references = new Set(Object.values(catalog.itemInputs ?? {}));
  const rolls = catalog.rollPlan;
  const charges = rolls?.charges.map((row) => row.tender) ?? [];
  const rewards = rolls?.rewards?.map((row) => row.reward) ?? [];

  for (const line of [
    ...priceLines(snapshot),
    ...(snapshot.rewards ?? []),
    ...charges,
    ...rewards,
  ]) {
    if (line.sourceId) references.add(line.sourceId);
    else if (line.match?.type === TENDER_MATCH.SOURCE) references.add(line.match.value);
    else if (!currencies.has(tenderKey(line))) return true;
  }

  const sources = await Promise.all(
    [...references].map((uuid) => foundry.utils.fromUuid(uuid).catch(() => null)),
  );

  return sources.some((source) => !source);
}

function missingInput(fields, service) {
  if (!fields.serviceId) return false;

  const inputs = service.inputsFor(fields);

  if (inputs.some((input) => input.type === "rollTable" && !game.tables.has(input.tableId)))
    return true;

  return fields.copiedRolls?.formulas.some(
    (roll) => !inputs.some((input) => input.name === roll.name && input.type === "inlineRoll"),
  );
}

export async function historyFields({ snapshot, recipients, example, shared }, services) {
  const currencies = catalogCurrencyChoices();
  const missing = await missingSource(snapshot, currencies);
  const entries = services.entries();
  let fields = copyQuote(snapshot, entries, currencies, missing);

  if (missingInput(fields, services.service))
    fields = copyQuote(snapshot, entries, currencies, true);
  if (fields.fallback && snapshot.catalog?.rollPlan) {
    if (example) fields = copyQuote(example, entries, currencies, true);
    fields.rollFallback = true;
  }
  if (shared) fields.shared = true;
  if (recipients) fields.recipients = recipients;

  return fields;
}

export function showCopy(host, picker, initial) {
  if (!host.isConnected) return;
  if (initial.rollFallback) ui.notifications.warn(translate("CopyMissingRoll"));
  else if (initial.fallback) ui.notifications.warn(translate("CopyCustomFallback"));

  const count = restoreRecipients(picker, initial);

  if (count)
    ui.notifications.warn(
      translate(initial.recipients.length > 1 ? "CopyMissingMembers" : "CopyMissingRecipient", {
        count,
      }),
    );
  if (initial.shared) host.querySelector('[data-delivery="shared"]').click();

  const title = host.querySelector('[name="title"]');

  if (title) {
    title.form.dataset.draft = "true";
    title.focus();
  }
}
