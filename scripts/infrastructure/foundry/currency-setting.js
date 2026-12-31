import {
  currencySystem,
  currencySource,
  currencyProvider,
} from "../systems/currencies/currency-system.js";
import {
  allowsPieces,
  currencyId,
  normalizeCurrency,
} from "../../domains/currencies/tenders/definitions-core.js";
import { MODULE_ID } from "../../core/identity.js";
import { normalizeTender, tenderKey } from "../../domains/currencies/tenders/tender-core.js";

const LEGACY_SETTING = "actorCurrency";
const CURRENCY_SETTING = "paymentCurrencies";

export function currencySetting() {
  return game.settings.get(MODULE_ID, CURRENCY_SETTING);
}

export function writeCurrencySetting(setting) {
  return game.settings.set(MODULE_ID, CURRENCY_SETTING, setting);
}

export function clearLegacyCurrency() {
  return game.settings.set(MODULE_ID, LEGACY_SETTING, {});
}

export function registerCurrencySetting(onChange) {
  for (const setting of [LEGACY_SETTING, CURRENCY_SETTING]) {
    game.settings.register(MODULE_ID, setting, {
      scope: "world",
      config: false,
      type: Object,
      default: {},
      onChange,
    });
  }
}

export function supportsFractionalCurrency(kind, path) {
  return allowsPieces(kind, path, currencySystem());
}

export function currencyVisible(tender) {
  return tender.visible ?? currencySystem().currency(tender).visible ?? true;
}

export function configuredCurrencyDefinitions(system = currencySystem()) {
  const setting = currencySetting();

  if (Array.isArray(setting.definitions))
    return setting.definitions.map((entry) => normalizeCurrency(entry, system)).filter(Boolean);

  const legacy = game.settings.get(MODULE_ID, LEGACY_SETTING);

  if (legacy.path || legacy.label) {
    const definition = normalizeCurrency({ ...legacy, kind: "actor" }, system);

    return definition ? [definition] : [];
  }

  return system.definitions;
}

export function configuredCurrencies() {
  return configuredCurrencyDefinitions().map(
    ({ icon, visible, denominations, ...tender }) => tender,
  );
}

export function currencyIds() {
  return currencySetting().ids ?? [];
}

export function currencyVersions() {
  return currencySetting().versions ?? {};
}

export function currencyRevisions() {
  return { ids: currencyIds(), versions: currencyVersions(), currencies: configuredCurrencies() };
}

export function currencyTenders() {
  // Keep existing selector IDs and use canonical field order for comparisons between quote previews.
  return new Map(
    configuredCurrencies().map((tender) => [
      currencyId(tender),
      {
        ...normalizeTender(tender),
        precision: tender.precision ?? 0,
        unit: "currency",
      },
    ]),
  );
}

export function catalogCurrencyChoices() {
  const provider = currencyProvider();

  return new Map(
    configuredCurrencies().map((tender) => [
      tenderKey(tender),
      {
        id: currencyId(tender),
        precision: tender.precision ?? 0,
        sourceId: currencySource(tender, provider),
      },
    ]),
  );
}

export function hasCoinStorage(kind) {
  return currencySystem().definitions.some((entry) => entry.match?.type === kind);
}

export function coinStorage() {
  return currencyProvider().coinStorage;
}
