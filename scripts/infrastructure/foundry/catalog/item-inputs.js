import { itemTender } from "../foundry-payment.js";
import { itemChargeTender } from "../../../domains/currencies/tenders/tender-core.js";
import { itemLink } from "../../../domains/catalog/services/item-inputs-core.js";

export async function itemSource(uuid) {
  if (typeof uuid !== "string" || !/(?:^|\.)Item\.[\w-]+$/.test(uuid)) return null;

  const doc = await foundry.utils.fromUuid(uuid).catch(() => null);

  if (!doc?.visible || doc.documentName !== "Item") return null;

  const tender = await itemTender(doc.uuid);

  if (!doc.visible) return null;

  return {
    uuid: doc.uuid,
    name: doc.name,
    icon: doc.img,
    item: tender && itemChargeTender(tender),
  };
}

export async function selectedItems(catalog, parameters, values) {
  const items = new Map();

  for (const { type, name } of parameters) {
    if (type !== "item") continue;

    const source = await catalog.itemSource(values[name]);

    if (!source) return null;
    items.set(name, source);
  }

  return items;
}

export function itemDescription(inputs, items) {
  for (const [key, item] of items) inputs[key] = itemLink(item);

  return inputs;
}
