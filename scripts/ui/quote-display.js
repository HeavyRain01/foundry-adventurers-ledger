import { supportsContributions } from "../invoices/contribution-core.js";
import { rewardLines } from "../invoices/reward-core.js";
import { priceLines } from "../invoices/tender-core.js";
import { translate } from "./dialogs.js";

export function quoteDisplay(snapshot) {
  const { catalog } = snapshot;
  const rewards = rewardLines(snapshot);
  return {
    description: snapshot.description,
    descriptionFormat: snapshot.descriptionFormat,
    actorName: snapshot.actorName,
    priceText: quantityText(priceLines(snapshot)),
    rewardText: quantityText(rewards),
    rewardsOnFulfillment: rewards.length > 0 && supportsContributions(snapshot),
    catalogText:
      catalog &&
      [
        translate("CatalogServiceLine", { name: catalog.service.name }),
        catalog.place && translate("CatalogPlaceLine", { name: catalog.place.name }),
        catalog.variant && translate("CatalogVariantLine", { name: catalog.variant.name }),
      ]
        .filter(Boolean)
        .join(translate("PriceSeparator")),
  };
}
export function quantityText(lines) {
  return lines
    .map(({ label, amount }) => translate("PriceLine", { label, amount }))
    .join(translate("PriceSeparator"));
}
