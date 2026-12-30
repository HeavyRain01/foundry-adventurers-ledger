import { tenderKey, TENDER_MATCH } from "../../../domains/currencies/tenders/tender-core.js";
import { dnd5e } from "./dnd5e.js";
import { pf2e } from "./pf2e.js";
import { witcher } from "./witcher.js";

const generic = Object.freeze({
  currencies: () => [],
  actorSource: (actor) => actor.toObject(),
  itemCoin: () => null,
  coinSource: () => null,
  icon: () => null,
  slot: () => null,
  starterLabel: null,
  starterHint: "Coins",
  legacy: () => 0,
  conversions: true,
  allowChange: true,
  allowsItem: () => true,
  cleanItem: () => {},
  canGrant: () => true,
  supportsEffects: true,
});

const systems = new Map([
  ["dnd5e", dnd5e],
  ["pf2e", pf2e],
  ["TheWitcherTRPG", witcher],
]);

/**
 * Register defaults once. Profiles return fresh descriptors in display order.
 * Each has a definition, optional UUID, exact rate text, visibility, exclusion,
 * reference and display defaults. Never persist provider functions.
 * actorSource reads a copy. itemCoin, coinSource, icon and starter slot return
 * a unit, UUID, path or slot respectively, or null when unavailable.
 * cleanItem mutates only a grant copy. allowsItem and canGrant supplement
 * Foundry permission checks before issue and creation respectively.
 */
export function currencyProvider(systemId = game.system.id) {
  return { ...generic, ...systems.get(systemId), profile: systemId };
}

/** A configured Item source or a provider coin UUID. Owned Items cannot be granted. */
export function currencySource(tender, provider = currencyProvider()) {
  if (!tender?.match) return null;

  return tender.match.type === TENDER_MATCH.SOURCE
    ? tender.match.value
    : provider.coinSource(tender);
}

/** Resolve labels and defaults live. A missing built-in keeps custom storage usable. */
export function currencySystem() {
  const provider = currencyProvider();
  const defaults = provider.currencies();
  const byKey = new Map(defaults.map((coin) => [tenderKey(coin.definition), coin]));

  return {
    ...provider,
    definitions: defaults.map((coin) => coin.definition),
    currency: (tender) =>
      byKey.get(tenderKey(tender)) ?? { legacyPrecision: provider.legacy(tender) },
  };
}

/** Preset key, display name and Starter hint key are independent of custom currency labels. */
export function starterPricing(profile) {
  const provider = currencyProvider(profile);

  return {
    profile: provider.profile,
    label: provider.starterLabel,
    hint: provider.starterHint,
    slotFor: provider.slot,
    grantable: (coin) => Boolean(provider.coinSource(coin)),
  };
}
