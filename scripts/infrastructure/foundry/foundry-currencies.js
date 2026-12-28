import { currencyProvider } from "../systems/currencies/currency-system.js";
import { isItemSource } from "../../domains/currencies/tenders/tender-core.js";

export function systemCurrencyIcon(tender) {
  return currencyProvider().icon(tender);
}

export async function visibleCurrencyItem(uuid) {
  if (!isItemSource(uuid)) return null;

  const item = await foundry.utils.fromUuid(uuid).catch(() => null);

  return item?.visible && item.documentName === "Item" ? item : null;
}

export function previewPortraits() {
  return game.actors
    .filter((actor) => actor.visible && actor.img)
    .map((actor) => ({ name: actor.name, image: actor.img }));
}

export function currencyViewer() {
  return { id: game.user.id, isGM: game.user.isGM };
}
