import { adjustedAmount, termSides } from "../../../core/adjustments.js";
import { isRewardItem } from "../../catalog/services/reward-terms-core.js";
import { resolveServiceTerms } from "../../catalog/services/service-terms-core.js";

export function placeSource({ attachment, variant, placeVariant }, side) {
  if (Object.hasOwn(placeVariant?.terms ?? {}, side)) return "fixed";
  if (Object.hasOwn(variant?.terms ?? {}, side)) return variant.local ? "fixed" : "variant";

  return Object.hasOwn(attachment?.terms ?? {}, side) ? "fixed" : "service";
}

export function presetFor(selection, side) {
  const { place } = selection;

  if (placeSource(selection, side) === "fixed")
    return { origin: "Fixed", percent: 0, items: false };

  return {
    origin: place ? "Place" : "Direct",
    percent: 0,
    items: false,
    ...place?.adjustments?.[side],
  };
}

export function placeAdjustments(selection) {
  return Object.fromEntries(termSides.map((side) => [side, presetFor(selection, side)]));
}

export function adjustmentSteps(line, setting, count = 1) {
  const item = line.itemInput || line.item || line.uuid || line.lootTableUuid;
  const eligible = !line.uuid || isRewardItem(line.uuid);
  const steps = setting?.percent && eligible && (!item || setting.items) ? [setting.percent] : [];

  // Round the adjusted unit price first. A quantity of five adds 400% to that price.
  if (count !== 1) steps.push((count - 1) * 100);

  return steps;
}

export function selectedTerms({ service, attachment, variant, placeVariant }) {
  return resolveServiceTerms(service.terms, {
    placeTerms: attachment?.terms,
    variantTerms: variant?.terms,
    placeVariantTerms: placeVariant?.terms,
  });
}

export function adjustedLines(lines, context, side) {
  const { inputs, tenders, quote } = context;
  const selections = [];

  for (const line of lines) {
    const steps = context.effects?.has(line.uuid)
      ? []
      : adjustmentSteps(line, quote?.[side], side === "price" ? context.priceCount : 1);
    const precision = tenders.get(line.tender ?? line.tenderId)?.precision;
    const before = line.parameter ? inputs[line.parameter] : line.amount;

    if (line.expression || context.rolls.has(line.parameter)) {
      if (!steps.includes(-100)) selections.push(steps.length ? { ...line, steps } : line);
    } else if (!steps.length) selections.push(line);
    else {
      const amount = adjustedAmount(before, precision, steps);

      if (amount === null) return null;
      if (amount) {
        const adjusted = { ...line, amount };

        delete adjusted.parameter;
        selections.push(adjusted);
      }
    }
  }

  return selections;
}
