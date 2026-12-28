import { TENDER_MATCH, tenderKey } from "../../domains/currencies/tenders/tender-core.js";
import { configuredCurrencyDefinitions } from "../../infrastructure/foundry/currency-setting.js";
import { lineIcon } from "../currencies/line-icon.js";
import { HISTORY_LINK } from "./history-reference-core.js";

export function historyLookups(actions) {
  return {
    catalog: new Map(
      (game.user.isGM ? (actions.catalog?.historyEntries() ?? []) : []).map((row) => [row.id, row]),
    ),
    currencies: new Map(configuredCurrencyDefinitions().map((row) => [tenderKey(row), row])),
  };
}

export function documentEntity(document, label, icon) {
  return {
    label,
    icon,
    link:
      (game.user.isGM || (document?.documentName === "Actor" && document.isOwner)) &&
      document?.sheet &&
      HISTORY_LINK.DOCUMENT + document.uuid,
  };
}

export function termReference(line, actor, lookup, tender = false) {
  const currency = lookup.currencies.get(tenderKey(line));
  const uuid =
    line.sourceId ||
    (line.match?.type === TENDER_MATCH.SOURCE && line.match.value) ||
    (line.match?.type === TENDER_MATCH.OWNED && actor?.items.get(line.match.value)?.uuid);

  return {
    label: line.label,
    icon: lineIcon(line, actor),
    link:
      (game.user.isGM || tender) && uuid
        ? HISTORY_LINK.DOCUMENT + uuid
        : game.user.isGM && currency && HISTORY_LINK.CURRENCY + tenderKey(currency),
  };
}
