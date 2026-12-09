import { catalogTenders } from "../catalog/foundry-catalog.js";
import { CURRENCY_ICON_FALLBACK, systemCurrencyIcon } from "../invoices/currency-icons-core.js";
import { translate } from "./dialogs.js";

async function sourceDocument(uuid) {
  if (!uuid) return null;
  const doc = await foundry.utils.fromUuid(uuid).catch(() => null);
  return doc?.visible && ["Item", "ActiveEffect"].includes(doc.documentName) ? doc : null;
}

async function termRow(line, tenders) {
  const tender = tenders.get(line.tender ?? line.tenderId);
  const source = line.uuid || (line.item?.match?.type === "source" && line.item.match.value);
  const doc = await sourceDocument(source);
  const currency = Boolean(line.tender || line.tenderId);
  const effect = doc?.documentName === "ActiveEffect" || doc?.type === "effect";
  const label = tender?.label ?? doc?.name ?? line.item?.label ?? translate("Unavailable");
  const amount = line.amount ?? 1;
  return {
    name: label,
    amount,
    parameter: line.parameter,
    precision: tender?.precision ?? 0,
    kind: currency ? "currency" : effect ? "effect" : "item",
    icon: currency
      ? tender?.icon ||
        (tender && systemCurrencyIcon(game.system.id, tender)) ||
        CURRENCY_ICON_FALLBACK
      : doc?.img || line.img || (effect ? "icons/svg/aura.svg" : "icons/svg/item-bag.svg"),
    label: line.parameter
      ? translate("ServiceInputPrice", { amount, label, input: line.parameter })
      : translate("PriceLine", { amount, label }),
    item: doc?.documentName === "Item" ? doc : null,
    uuid: doc?.documentName === "Item" && doc.uuid,
  };
}

export function termColumns(terms, variationTerms) {
  const tenders = catalogTenders();
  return Promise.all(
    [
      ["price", "CatalogPrice"],
      ["rewards", "Rewards"],
    ].map(async ([field, key]) => ({
      heading: translate(key),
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
      if (item.visible && (item.compendium?.index ?? item.collection)?.has(item.id)) return;
      event.preventDefault();
      event.stopPropagation();
      link.replaceWith(...link.childNodes);
    });
  }
}
