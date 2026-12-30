import { rememberList } from "../individual/issued-revisions.js";
import { groupQuotes } from "../../domains/transactions/issuance/issuance-core.js";
import { tenderKey } from "../../domains/currencies/tenders/tender-core.js";
import { editorCurrencies } from "../currencies/editor-currencies.js";

function selection(line) {
  if (line.kind === "loot")
    return {
      lootTableUuid: line.lootTableUuid,
      amount: line.amount,
      ...(line.pulls && { pulls: line.pulls }),
    };

  return { ...sourceSelection(line), ...(line.secret && { secret: true }) };
}

function sourceSelection(line) {
  const currency = editorCurrencies(true).find(
    (currencyField) => tenderKey(JSON.parse(currencyField.id)) === tenderKey(line),
  );

  if (currency) return { tenderId: currency.id, amount: line.amount };

  return line.sourceId
    ? { uuid: line.sourceId, amount: line.amount }
    : { item: line, amount: line.amount };
}

function fallbackTerms(quote) {
  const catalog = quote.catalog;

  return {
    selections: catalog ? [] : quote.lines.map(selection),
    rewardSelections: catalog ? [] : (quote.rewards ?? []).map(selection),
  };
}

export function editFields(record) {
  const { quote } = record;
  const { catalog } = quote;

  return {
    ...quote.currencyPolicy,
    ...(record.source ?? fallbackTerms(quote)),
    title: record.name,
    image: quote.image,
    description: record.source?.customTable?.template ?? catalog?.source?.text ?? quote.description,
    descriptionFormat:
      record.source?.customTable?.templateFormat ??
      (catalog?.inputHtml
        ? catalog.source?.format
        : (catalog?.source?.format ?? quote.descriptionFormat)),
    serviceId: catalog?.service.id,
    attachmentId: catalog?.attachmentId,
    variantId: catalog?.variant?.id,
    categoryId: quote.category?.id,
    inputs: { ...catalog?.inputs, ...catalog?.itemInputs },
    tableDraws: Object.fromEntries(
      Object.entries(catalog?.inputHtml ?? {}).map(([name, html]) => [
        name,
        { value: catalog.inputs[name], html },
      ]),
    ),
    recipients: groupQuotes(record),
  };
}

export function restoreQuote(form, fields) {
  form.elements.title.value = fields.title;

  const area = form.querySelector("textarea[name=description]");

  area.parentElement.querySelector("[data-invoice-description]")?.remove();
  area.hidden = area.disabled = false;
  if (!fields.serviceId || fields.descriptionEdited) {
    area.value = fields.description ?? "";
    area.dataset.descriptionFormat = fields.descriptionFormat ?? "";
  }
  if (fields.serviceId && fields.descriptionEdited) form.dataset.descriptionEdited = "true";
  for (const input of form.querySelectorAll("[data-service-inputs]:not([disabled]) [name]"))
    input.value = fields.inputs?.[input.name.slice(6)] ?? "";
  area.dispatchEvent(new Event("input", { bubbles: true }));
  for (const button of form.querySelectorAll("[data-inline-categories] [data-category-choice]"))
    if (button.dataset.categoryChoice === fields.categoryId) button.click();
}

export function restoreRecipients(picker, fields) {
  if (fields.listReference) rememberList(picker, fields.listReference);

  let missing = 0;
  const inputs = [...picker.querySelectorAll("[data-recipient-pair]")];

  for (const pair of fields.recipients) {
    const input = inputs.find(
      (checkbox) =>
        checkbox.dataset.actorId === pair.actorId &&
        checkbox.dataset.recipientId === pair.recipientId,
    );

    if (input) {
      input.checked = true;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    } else missing++;
  }

  return missing;
}
