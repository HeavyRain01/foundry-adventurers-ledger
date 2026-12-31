import { COIN_UNITS, TENDER_MATCH } from "../../../domains/currencies/tenders/tender-core.js";
import { coinSource } from "./pf2e-coins-core.js";
import { metal } from "./coin-assets-core.js";

const PF2E_REPLACEMENT_TYPES = ["ancestry", "background", "class", "heritage", "deity"];

function currencies() {
  const Coins = game.pf2e?.Coins;
  const gold = Coins && new Coins({ gp: 1 }).copperValue;

  return COIN_UNITS.map((unit) => ({
    definition: {
      kind: "item",
      match: { type: TENDER_MATCH.COIN, value: unit },
      path: "system.quantity",
      label: game.i18n.localize(CONFIG.PF2E?.currencies?.[unit] ?? unit),
    },
    uuid: coinSource(unit),
    reference: unit === "gp",
    display: unit === "gp",
    rate: gold ? new Coins({ [unit]: 1 }).copperValue + "/" + gold : "",
  }));
}

function slot({ match }) {
  return match?.type === TENDER_MATCH.COIN ? match.value : null;
}

function icon(tender) {
  const name = metal(slot(tender));

  return name ? "systems/pf2e/icons/equipment/treasure/currency/" + name + "-pieces.webp" : null;
}

function cleanItem(source) {
  const flags = source.flags?.pf2e;

  if (flags) {
    delete flags.grantedBy;
    delete flags.itemGrants;
  }
}

function allowsItem(item) {
  return !(
    PF2E_REPLACEMENT_TYPES.includes(item.type) ||
    typeof item.createGrantedItems === "function" ||
    item.system.rules?.some((rule) => rule.key === "GrantItem")
  );
}

function canGrant(actor, item) {
  return (
    actor.checkItemValidity(item) &&
    (!item.isOfType("affliction", "condition", "effect") || !actor.isImmuneTo(item)) &&
    (!item.isOfType("condition") || actor.isAffectedBy(item))
  );
}

export const inventoryGrants = Object.freeze({
  allowsItem,
  cleanItem,
  canGrant,
  supportsEffects: false,
});

export const pf2e = {
  ...inventoryGrants,
  starterLabel: "Pathfinder 2e",
  currencies,
  icon,
  slot,
  itemCoin: (item) => (item.isCoinage ? item.unit : null),
  coinSource: (tender) => coinSource(slot(tender)),
};
