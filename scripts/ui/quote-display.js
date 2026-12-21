import { supportsContributions } from "../invoices/contribution-core.js";
import { rewardLines } from "../invoices/reward-core.js";
import { priceLines } from "../invoices/tender-core.js";
import { translate } from "./dialogs.js";

export function quoteDisplay(snapshot) {
  const rewards = rewardLines(snapshot);
  return {
    description: snapshot.description,
    descriptionFormat: snapshot.descriptionFormat,
    actorName: snapshot.actorName,
    priceText: quantityText(priceLines(snapshot)),
    rewardText: quantityText(rewards),
    rewardsOnFulfillment: rewards.length > 0 && supportsContributions(snapshot),
  };
}
export function quantityText(lines) {
  return lines
    .map(({ label, amount }) => translate("PriceLine", { label, amount }))
    .join(translate("PriceSeparator"));
}

export function partyQuantities(snapshot, amounts) {
  function text(lines, offset) {
    return quantityText(
      amounts ? lines.map((line, index) => ({ ...line, amount: amounts[index + offset] })) : lines,
    );
  }
  const price = text(snapshot.lines, 0);
  const rewards = text(snapshot.rewards, snapshot.lines.length);
  if (!price || !rewards) return price || rewards;
  return (
    translate("Split.Pays") + " · " + price + " / " + translate("Split.Receives") + " · " + rewards
  );
}
