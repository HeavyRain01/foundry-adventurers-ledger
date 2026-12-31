import { actorCurrency, actorUnit } from "./coin-assets-core.js";

const CHECKOUT_VERSION = "AUTOMATICALLY REPLACED BY GITHUB WORKFLOW ACTION";
const REGIONAL_COINS = Object.freeze(["crown", "oren", "floren", "lintar", "ducat", "bizant"]);

const WITCHER_ICONS = {
  crown: "coin-embossed-crown-gold",
  oren: "coin-embossed-unicorn-silver",
  floren: "coin-embossed-star-gold",
  lintar: "coin-engraved-waves-copper",
  ducat: "coin-embossed-gold-stag",
  bizant: "coin-inset-insect-gold",
  falsecoin: "coin-engraved-oval-steel",
};

function supportsCheckout(version) {
  if (version !== CHECKOUT_VERSION) return false;

  const { currency, currencyRates } = globalThis.CONFIG?.WITCHER ?? {};

  return (
    typeof currency?.falsecoin === "string" &&
    REGIONAL_COINS.every(
      (unit) =>
        typeof currency[unit] === "string" &&
        Number.isFinite(currencyRates?.[unit]) &&
        currencyRates[unit] > 0,
    )
  );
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

function currencies() {
  const config = CONFIG.WITCHER ?? {};
  const units = new Set([...REGIONAL_COINS, ...Object.keys(config.currency ?? {})]);

  return [...units]
    .filter((unit) => typeof config.currency?.[unit] === "string")
    .map((unit) => regionalCoin(unit, config));
}

function icon(tender) {
  const unit = actorUnit(tender);

  return Object.hasOwn(WITCHER_ICONS, unit)
    ? "icons/commodities/currency/" + WITCHER_ICONS[unit] + ".webp"
    : null;
}

export const witcher = {
  supportsCheckout,
  starterLabel: "The Witcher TRPG",
  starterHint: "Crown",
  currencies,
  icon,
  slot: (coin) => (actorUnit(coin) === "crown" ? "primary" : actorUnit(coin)),
  conversions: false,
  allowChange: false,
  legacy: (coin) =>
    coin.kind === "actor" && /^system\.currency\.\w+$/.test(coin.path) && !CONFIG.WITCHER?.currency
      ? 2
      : 0,
};
