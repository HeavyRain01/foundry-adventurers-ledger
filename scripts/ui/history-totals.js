import { addReportedAmount } from "../core/amount.js";
import { chargeProgress } from "../invoices/contribution-core.js";
import { presentedRewards } from "../invoices/reward-visibility-core.js";
import { tenderKey } from "../invoices/tender-core.js";
import { translate } from "./dialogs.js";
import { termReference } from "./history-record.js";

function addTerm(snapshot, lookup) {
  return (map, line, amount) => {
    if (!amount) return;
    const key = JSON.stringify([
      line.sourceId,
      Boolean(line.lootTableUuid),
      tenderKey(line),
      line.unit,
      line.match?.type === "owned" && snapshot.actorId,
    ]);
    const entry = map.get(key) ?? {
      ...termReference(line, game.actors.get(snapshot.actorId), lookup),
      amount: 0n,
    };
    entry.amount = addReportedAmount(entry.amount, amount);
    map.set(key, entry);
  };
}

export function totalLines(invoices, lookup) {
  const maps = { price: new Map(), paid: new Map(), remaining: new Map(), rewards: new Map() };
  for (const invoice of invoices) {
    const { snapshot } = invoice;
    const add = addTerm(snapshot, lookup);
    for (const { line, paid, remaining } of chargeProgress(invoice)) {
      add(maps.price, line, line.amount);
      add(maps.paid, line, paid);
      if (invoice.status !== "denied") add(maps.remaining, line, remaining);
    }
    for (const line of presentedRewards(invoice, !game.user.isGM)) {
      if (line.sealed)
        maps.rewards.set("sealed", {
          label: translate("Sealed"),
          amount: (maps.rewards.get("sealed")?.amount ?? 0n) + 1n,
        });
      else add(maps.rewards, line, line.amount);
    }
  }
  return Object.fromEntries(
    Object.entries(maps).map(([key, map]) => [
      key,
      [...map.values()].map((row) => ({
        ...row,
        label: translate("PriceLine", { amount: String(row.amount), label: row.label }),
      })),
    ]),
  );
}
