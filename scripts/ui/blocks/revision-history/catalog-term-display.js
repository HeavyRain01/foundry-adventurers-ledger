import { TENDER_MATCH } from "../../../domains/currencies/tenders/tender-core.js";
import { catalogTenders } from "../../../infrastructure/foundry/catalog/foundry-catalog.js";
import { CURRENCY_ICON_FALLBACK } from "../../../domains/currencies/tenders/currency-icons-core.js";
import { systemCurrencyIcon } from "../../../infrastructure/foundry/foundry-currencies.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

async function sourceDocument(uuid) {
  if (!uuid) return null;

  const doc = await foundry.utils.fromUuid(uuid).catch(() => null);

  return doc?.visible && ["Item", "ActiveEffect", "RollTable"].includes(doc.documentName)
    ? doc
    : null;
}

function termCurrency(line, tenders) {
  return (
    tenders.get(line.tender ?? line.tenderId) ??
    (line.kind === "actor" || line.match?.type === TENDER_MATCH.COIN ? line : undefined)
  );
}

async function termRow(line, tenders, resolve = sourceDocument) {
  const tender = termCurrency(line, tenders);
  const match = line.item?.match ?? line.match;
  const source =
    line.uuid ||
    line.sourceId ||
    line.lootTableUuid ||
    (match?.type === TENDER_MATCH.SOURCE && match.value);
  const doc = await resolve(source);
  const currency = Boolean(tender || line.tender || line.tenderId);
  const effect = doc?.documentName === "ActiveEffect" || doc?.type === "effect";
  const label = termLabel(line, tender, doc);
  const amount =
    line.lootTableUuid && line.pulls > 1
      ? `${line.pulls} × ${line.amount}`
      : (line.expression ?? line.amount ?? 1);

  return termPresentation({ line, doc, source, currency, effect, tender, label, amount });
}

function termLabel(line, tender, doc) {
  return (
    (line.itemInput ? translate("ItemInputLabel", { name: line.itemInput }) : undefined) ??
    tender?.label ??
    doc?.name ??
    line.item?.label ??
    line.label ??
    translate("Unavailable")
  );
}

function termPresentation({ line, doc, source, currency, effect, tender, label, amount }) {
  return {
    name: label,
    unavailable: Boolean(source && !doc),
    amount,
    parameter: line.parameter,
    precision: tender?.precision ?? 0,
    kind: currency ? "currency" : effect ? "effect" : "item",
    icon: currency
      ? tender?.icon || (tender && systemCurrencyIcon(tender)) || CURRENCY_ICON_FALLBACK
      : doc?.img || line.img || (effect ? "icons/svg/aura.svg" : "icons/svg/item-bag.svg"),
    label: line.parameter
      ? translate("ServiceInputPrice", { amount, label, input: line.parameter })
      : translate("PriceLine", { amount, label }),
    item: doc?.documentName === "Item" ? doc : null,
    uuid: doc?.documentName === "Item" && doc.uuid,
  };
}

export async function revisionTerms(versions) {
  const columns = versions
    .flatMap((row) => row.changes)
    .flatMap((change) => change.cells)
    .filter((cell) => cell.rows);

  if (!columns.length) return [];

  const tenders = catalogTenders();
  const documents = new Map();

  function resolve(uuid) {
    if (!documents.has(uuid)) documents.set(uuid, sourceDocument(uuid));

    return documents.get(uuid);
  }

  await Promise.all(
    columns.map(async (column) => {
      column.rows = await Promise.all(
        column.rows.map(async (line) => {
          const row = await termRow(line, tenders, resolve);
          const amount = line.parameter ? "@" + line.parameter : row.amount;
          const saved = line.item?.label || line.label;
          const label =
            row.unavailable && saved ? saved + " · " + translate("Unavailable") : row.name;

          return { ...row, label: translate("PriceLine", { amount, label }) };
        }),
      );
    }),
  );

  return columns;
}

export function termColumns(terms, variationTerms) {
  const tenders = catalogTenders();

  return Promise.all(
    [
      ["price", "CatalogPrice"],
      ["rewards", "Rewards"],
    ].map(async ([field, key]) => ({
      heading: translate(key),
      source: terms[field] ?? [],
      overridden: Object.hasOwn(variationTerms ?? {}, field),
      rows: await Promise.all((terms[field] ?? []).map((line) => termRow(line, tenders))),
    })),
  );
}

export function bindTermLinks(body, columns = []) {
  const items = new Map(
    columns
      .flatMap((column) => column.rows)
      .filter((row) => row.item)
      .map((row) => [row.uuid, row.item]),
  );

  for (const slot of body.querySelectorAll("[data-term-source]")) {
    const item = items.get(slot.dataset.termSource);

    if (!item) continue;

    const label = slot.textContent.trim();
    const link = item.toAnchor({
      attrs: { href: "#", "aria-label": label },
      dataset: { termSource: item.uuid, tooltipText: label },
      name: label,
    });
    const row = slot.parentElement;

    slot.removeAttribute("data-term-source");
    link.replaceChildren(row.querySelector("img"), slot);
    row.replaceChildren(link);
    link.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (item.visible && (item.compendium?.index ?? item.collection)?.has(item.id))
        observe(item.sheet?.render({ force: true }));
      else link.replaceWith(...link.childNodes);
    });
  }
}
