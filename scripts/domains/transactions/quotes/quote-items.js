import { itemLink } from "../../catalog/services/item-inputs-core.js";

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
