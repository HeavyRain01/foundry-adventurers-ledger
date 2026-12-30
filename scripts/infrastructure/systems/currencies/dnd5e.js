import {
  rateParts,
  rateText,
  relativeRate,
} from "../../../domains/currencies/conversion/rates-core.js";
import { actorCurrency, actorUnit, metal } from "./coin-assets-core.js";

function currencies() {
  const currencies = CONFIG.DND5E?.currencies ?? {};

  return Object.entries(currencies).map(([unit, entry]) => {
    const rate = rateParts(entry.conversion);
    const label = game.i18n.localize(entry.abbreviation);

    return {
      definition: actorCurrency(unit, label),
      name: entry.label && game.i18n.localize(entry.label),
      visible: !["ep", "pp"].includes(unit),
      reference: unit === "gp",
      display: unit === "gp",
      fractional: false,
      rate: rate ? rateText(relativeRate([1n, 1n], rate)) : "",
    };
  });
}

function actorSource(actor) {
  const source = actor.toObject();

  if (!source.system.currency || !actor.system.currency) return source;
  // dnd5e's currency mapping supplies zeros for omitted, configured denominations.
  for (const unit of Object.keys(CONFIG.DND5E?.currencies ?? {})) {
    if (!Object.hasOwn(source.system.currency, unit) && Object.hasOwn(actor.system.currency, unit))
      source.system.currency[unit] = 0;
  }

  return source;
}

function icon(tender) {
  const name = metal(actorUnit(tender));

  return name ? "systems/dnd5e/icons/currency/" + name + ".webp" : null;
}

export const dnd5e = { currencies, actorSource, icon, starterLabel: "D&D 5e", slot: actorUnit };
