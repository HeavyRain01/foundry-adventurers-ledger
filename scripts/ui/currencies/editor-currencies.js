import { reportingLabel } from "../../infrastructure/foundry/reporting-currencies.js";
import { coinStep } from "../../core/denominations.js";
import { currencyIconPath } from "../../domains/currencies/tenders/currency-icons-core.js";
import { systemCurrencyIcon } from "../../infrastructure/foundry/foundry-currencies.js";
import {
  configuredCurrencyDefinitions,
  currencyVisible,
} from "../../infrastructure/foundry/currency-setting.js";
import { currencyId } from "../../domains/currencies/tenders/definitions-core.js";
import { tenderKey } from "../../domains/currencies/tenders/tender-core.js";

export function editorCurrencies(transaction = false) {
  const definitions = new Map(
    configuredCurrencyDefinitions().map((tender) => [tenderKey(tender), tender]),
  );

  return Array.from(definitions, ([tenderId, { icon, ...tender }]) => {
    return {
      id: transaction ? currencyId(tender) : tenderId,
      precision: tender.precision ?? 0,
      step: String(coinStep(tender.precision)),
      visible: currencyVisible(tender),
      key: tenderId,
      label: tender.label,
      currencyName: reportingLabel(tender),
      icon: currencyIconPath(icon, systemCurrencyIcon(tender)),
    };
  });
}
