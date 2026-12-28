import { historyTotals } from "../../domains/reporting/history/history-totals-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { termReference } from "./history-references.js";

export function totalLines(invoices, lookup) {
  const maps = historyTotals(invoices, game.user.isGM);

  function display({ line, actorId, amount, sealed }) {
    const row = sealed
      ? { label: translate("Sealed") }
      : termReference(line, game.actors.get(actorId), lookup);

    return {
      ...row,
      amount,
      label: translate("PriceLine", { amount: String(amount), label: row.label }),
    };
  }

  return Object.fromEntries(
    Object.entries(maps).map(([key, map]) => [key, [...map.values()].map(display)]),
  );
}
