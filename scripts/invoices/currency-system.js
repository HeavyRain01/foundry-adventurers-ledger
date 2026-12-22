import { PF2E_COIN_UNITS, tenderKey } from "./tender-core.js";
import { rateParts, rateText, relativeRate } from "./reporting-rates-core.js";
import { PF2E_COIN_IDS } from "./pf2e-coins-core.js";

// A currency provider returns one descriptor per built-in tender. Its
// definition describes storage and denominations. Optional metadata supplies
// defaults for a new world, without becoming part of the tender identity.
function actorCurrency(unit, label) {
  return { kind: "actor", path: "system.currency." + unit, label };
}

function dnd5e() {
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

function pf2e() {
  const Coins = game.pf2e?.Coins;
  const gold = Coins && new Coins({ gp: 1 }).copperValue;
  return PF2E_COIN_UNITS.map((unit) => ({
    definition: {
      kind: "item",
      match: { type: "pf2eCoin", value: unit },
      path: "system.quantity",
      label: game.i18n.localize(CONFIG.PF2E?.currencies?.[unit] ?? unit),
    },
    uuid: "Compendium.pf2e.equipment-srd.Item." + PF2E_COIN_IDS[unit],
    reference: unit === "gp",
    display: unit === "gp",
    rate: gold ? new Coins({ [unit]: 1 }).copperValue + "/" + gold : "",
  }));
}

function regionalCoin(unit, config) {
  const label = game.i18n.localize(config.currency[unit]);
  const rate = config.currencyRates?.[unit];
  const parts = rate > (config.currencyRates?.crown ?? 1) ? [2, 4] : [2];
  return {
    definition: {
      ...actorCurrency(unit, label),
      denominations: parts.map((fraction) => ({
        name: "1/" + fraction + " " + label,
        value: 1 / fraction,
      })),
      precision: 1 / parts.at(-1),
    },
    visible: unit === "crown",
    reference: unit === "crown",
    legacyPrecision: 2,
    excluded: config.currencyConverter?.excluded?.includes(unit) ?? false,
    rate: rate === 1 / 3 ? "1/3" : String(rate ?? ""),
  };
}

function witcher() {
  const config = CONFIG.WITCHER ?? {};
  const order = ["crown", "oren", "floren", "lintar", "ducat", "bizant"];
  const units = new Set([...order, ...Object.keys(config.currency ?? {})]);
  return [...units]
    .filter((unit) => typeof config.currency?.[unit] === "string")
    .map((unit) => regionalCoin(unit, config));
}

function dndActorSource(actor) {
  const source = actor.toObject();
  if (!source.system.currency || !actor.system.currency) return source;
  // dnd5e's currency mapping supplies zeros for omitted, configured denominations.
  for (const unit of Object.keys(CONFIG.DND5E.currencies)) {
    if (!Object.hasOwn(source.system.currency, unit) && Object.hasOwn(actor.system.currency, unit))
      source.system.currency[unit] = 0;
  }
  return source;
}

const systems = new Map([
  ["dnd5e", { currencies: dnd5e, actorSource: dndActorSource }],
  ["pf2e", { currencies: pf2e, itemCoin: (item) => (item.isCoinage ? item.unit : null) }],
  [
    "TheWitcherTRPG",
    {
      currencies: witcher,
      conversions: false,
      allowChange: false,
      legacy: (coin) =>
        coin.kind === "actor" &&
        /^system\.currency\.\w+$/.test(coin.path) &&
        !CONFIG.WITCHER?.currency
          ? 2
          : 0,
    },
  ],
]);

export function currencySystem() {
  const system = systems.get(game.system.id);
  const defaults = system?.currencies() ?? [];
  const byKey = new Map(defaults.map((coin) => [tenderKey(coin.definition), coin]));
  return {
    actorSource: system?.actorSource ?? ((actor) => actor.toObject()),
    itemCoin: system?.itemCoin ?? (() => null),
    conversions: system?.conversions ?? true,
    allowChange: system?.allowChange ?? true,
    definitions: defaults.map((coin) => coin.definition),
    currency: (tender) =>
      byKey.get(tenderKey(tender)) ?? { legacyPrecision: system?.legacy?.(tender) ?? 0 },
  };
}
