const CORE_CURRENCY = "icons/commodities/currency";
export const CURRENCY_ICON_FALLBACK = `${CORE_CURRENCY}/coins-plain-stack-gold.webp`;

const METALS = {
  cp: "copper",
  sp: "silver",
  ep: "electrum",
  gp: "gold",
  pp: "platinum",
};

const WITCHER_ICONS = {
  crown: "coin-embossed-crown-gold",
  oren: "coin-embossed-unicorn-silver",
  floren: "coin-embossed-star-gold",
  lintar: "coin-engraved-waves-copper",
  ducat: "coin-embossed-gold-stag",
  bizant: "coin-inset-insect-gold",
  falsecoin: "coin-engraved-oval-steel",
};

export function systemCurrencyIcon(systemId, { kind, path, match }) {
  const unit = kind === "actor" && /^system\.currency\.([^.]+)$/.exec(path)?.[1];
  if (systemId === "dnd5e" && Object.hasOwn(METALS, unit)) {
    return `systems/dnd5e/icons/currency/${METALS[unit]}.webp`;
  }
  if (systemId === "TheWitcherTRPG" && Object.hasOwn(WITCHER_ICONS, unit)) {
    return `${CORE_CURRENCY}/${WITCHER_ICONS[unit]}.webp`;
  }
  if (systemId === "pf2e" && match?.type === "pf2eCoin" && Object.hasOwn(METALS, match.value)) {
    return `systems/pf2e/icons/equipment/treasure/currency/${METALS[match.value]}-pieces.webp`;
  }
  return null;
}
