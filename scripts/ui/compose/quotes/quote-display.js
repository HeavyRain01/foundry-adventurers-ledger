import { asCoins } from "../../../domains/currencies/conversion/exchange-terms-core.js";
import { supportsContributions } from "../../../domains/transactions/settlement/contribution-core.js";
import { rewardLines } from "../../../domains/transactions/settlement/reward-core.js";
import { priceLines } from "../../../domains/transactions/invoices/invoice-core.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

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
      lines.flatMap((line, index) =>
        amounts
          ? asCoins(snapshot.exchange, line, amounts[index + offset])
          : (line.quoted ?? [line]),
      ),
    );
  }

  const price = text(snapshot.lines, 0);
  const rewards = text(snapshot.rewards, snapshot.lines.length);

  if (!price || !rewards) return price || rewards;

  return (
    translate("Split.Pays") + " · " + price + " / " + translate("Split.Receives") + " · " + rewards
  );
}
