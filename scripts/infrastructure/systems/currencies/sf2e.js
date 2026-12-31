import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import { INVENTORY_UNITS, TENDER_MATCH } from "../../../domains/currencies/tenders/tender-core.js";
import { inventoryGrants } from "./pf2e.js";

const { CREDITS, UPB } = INVENTORY_UNITS;
// SF2e prepares Credits from the stored silver value. Quantity counts the sticks.
const UNITS = Object.freeze({
  [CREDITS]: {
    path: "system.price.value.sp",
    img: "icons/sundries/gaming/playing-cards-grey.webp",
    sourceId: MODULE_ID + ":sf2e:credits",
  },
  [UPB]: {
    path: "system.quantity",
    img: "systems/sf2e/icons/equipment/treasure/currency/upb.webp",
    sourceId: MODULE_ID + ":sf2e:upb",
  },
});

function unitFor({ match }) {
  if (match?.type !== TENDER_MATCH.COIN || !Object.hasOwn(UNITS, match.value)) return null;

  return UNITS[match.value];
}

function label(unit) {
  return game.i18n.localize(CONFIG.PF2E?.currencies?.[unit] ?? unit);
}

function currencies() {
  const Coins = game.pf2e?.Coins;
  const base = Coins && new Coins({ [CREDITS]: 1 }).copperValue;

  return Object.entries(UNITS).map(([unit, { path, sourceId }]) => ({
    definition: {
      kind: "item",
      match: { type: TENDER_MATCH.COIN, value: unit },
      path,
      label: label(unit),
    },
    uuid: sourceId,
    reference: unit === CREDITS,
    display: unit === CREDITS,
    rate: base ? new Coins({ [unit]: 1 }).copperValue + "/" + base : "",
  }));
}

// SF2e creates both currencies from system data, without a compendium UUID.
// Supply a fresh one-unit source for the ordinary snapshot and receipt workflow.
function nativeGrant(sourceId) {
  const unit = Object.keys(UNITS).find((key) => UNITS[key].sourceId === sourceId);

  if (!unit) return null;

  const stick = unit === CREDITS;
  const { path, img } = UNITS[unit];

  return {
    path,
    data: {
      type: "treasure",
      name: stick ? game.i18n.localize(LOCALE_PREFIX + ".Credstick") : label(unit),
      img,
      system: {
        category: stick ? "credstick" : "material",
        slug: stick ? "credstick" : UPB,
        quantity: 1,
        price: { value: { sp: 1 }, per: 1 },
      },
    },
  };
}

function itemCoin(item) {
  if (item.type !== "treasure" || !item.isCurrency || !Object.hasOwn(UNITS, item.unit)) return null;

  return item.unit;
}

function itemSource(item) {
  const source = item.toObject();

  if (itemCoin(item) !== CREDITS) return source;

  const price = source.system.price?.value;
  const credits = item.system.price?.value?.credits;

  // Physical items remove zero price fields. Confirm an empty balance from
  // the prepared currency before filling that omission on our copy only.
  if (price && typeof price === "object") {
    if (credits === 0 && !Object.hasOwn(price, "sp")) price.sp = 0;
    if (price.sp !== credits || source.system.quantity !== 1) delete price.sp;
  }

  return source;
}

export const sf2e = {
  ...inventoryGrants,
  starterLabel: "Starfinder 2e",
  currencies,
  itemCoin,
  itemSource,
  nativeGrant,
  retainedPath: (item) => (itemCoin(item) === CREDITS ? UNITS[CREDITS].path : null),
  icon: (tender) => unitFor(tender)?.img ?? null,
  coinSource: (tender) => unitFor(tender)?.sourceId ?? null,
  coinStorage: {
    label: "SF2eCurrency",
    help: "SF2eCurrencyHelp",
    path: (unit) => (Object.hasOwn(UNITS, unit) ? UNITS[unit].path : null),
  },
};
