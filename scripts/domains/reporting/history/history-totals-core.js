import { asCoins } from "../../currencies/conversion/exchange-terms-core.js";
import { addReportedAmount } from "../../../core/amount.js";
import { chargeProgress } from "../../transactions/settlement/contribution-core.js";
import { presentedRewards } from "../../transactions/settlement/reward-visibility-core.js";
import { TENDER_MATCH, tenderKey } from "../../currencies/tenders/tender-core.js";

import { confirmedTips } from "../../transactions/settlement/payment-tip-core.js";

function addTerm(snapshot) {
  return (map, line, amount) => {
    if (!amount) return;

    const key = JSON.stringify([
      line.sourceId,
      Boolean(line.lootTableUuid),
      tenderKey(line),
      line.unit,
      line.match?.type === TENDER_MATCH.OWNED && snapshot.actorId,
    ]);
    const entry = map.get(key) ?? {
      line,
      actorId: snapshot.actorId,
      amount: 0n,
    };

    entry.amount = addReportedAmount(entry.amount, amount);
    map.set(key, entry);
  };
}

function addCharges(invoice, maps, add) {
  const { snapshot } = invoice;

  for (const { line, paid, remaining } of chargeProgress(invoice)) {
    for (const coin of line.quoted ?? [line]) add(maps.price, coin, coin.amount);
    for (const coin of asCoins(snapshot.exchange, line, paid)) add(maps.paid, coin, coin.amount);
    if (invoice.status !== "denied")
      for (const coin of asCoins(snapshot.exchange, line, remaining))
        add(maps.remaining, coin, coin.amount);
  }
}

export function historyTotals(invoices, isGM) {
  const maps = { price: new Map(), paid: new Map(), remaining: new Map(), rewards: new Map() };

  for (const invoice of invoices) {
    const { snapshot } = invoice;
    const add = addTerm(snapshot);

    addCharges(invoice, maps, add);
    for (const coin of confirmedTips(invoice)) add(maps.paid, coin, coin.amount);
    for (const line of presentedRewards(invoice, !isGM)) {
      if (line.sealed)
        maps.rewards.set("sealed", {
          sealed: true,
          amount: (maps.rewards.get("sealed")?.amount ?? 0n) + 1n,
        });
      else add(maps.rewards, line, line.amount);
    }
  }

  return maps;
}
