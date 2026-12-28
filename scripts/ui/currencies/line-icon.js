import { CURRENCY_ICON_FALLBACK } from "../../domains/currencies/tenders/currency-icons-core.js";
import { systemCurrencyIcon } from "../../infrastructure/foundry/foundry-currencies.js";
import { configuredCurrencyDefinitions } from "../../infrastructure/foundry/currency-setting.js";
import { tenderKey } from "../../domains/currencies/tenders/tender-core.js";

export function lineIcon(line, actor) {
  if (line.icon) return line.icon;

  const configured =
    (line.unit === "currency" || line.kind === "actor") &&
    configuredCurrencyDefinitions().find((tender) => tenderKey(tender) === tenderKey(line));
  const owned =
    line.match &&
    actor?.items.find(
      (item) =>
        item.id === line.match.value || item.getFlag("core", "sourceId") === line.match.value,
    );

  return (
    configured?.icon ||
    line.img ||
    line.data?.img ||
    owned?.img ||
    systemCurrencyIcon(line) ||
    (line.unit === "currency" || line.kind === "actor"
      ? CURRENCY_ICON_FALLBACK
      : "icons/svg/item-bag.svg")
  );
}
