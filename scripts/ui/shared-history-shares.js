import { reportingLabel } from "../invoices/reporting-currencies.js";
import { isCoin, sharedLines } from "../invoices/shared-quote-core.js";
import { translate } from "./dialogs.js";
import { termReference } from "./history-record.js";
import { partyTotals } from "./party-totals.js";

function actorStatus(record, share, reward, amounts) {
  if (record.status === "cancelled") return translate("Shared.cancelled");
  if (record.status === "pending") {
    if (record.votes.includes(share.recipientId)) return translate("Split.Approved");
    return translate(record.version === 2 ? "Split.Waiting" : "Shared." + share.state);
  }
  if (!amounts.some(Boolean)) return translate(reward ? "Split.NoAward" : "Shared.passed");
  if (game.user.isGM && record.activeWrite?.actorId === share.actorId)
    return translate("SharedHistory.Check");
  const complete = record.movements?.some(
    (row) => row.actorId === share.actorId && row.complete !== false,
  );
  if (record.status !== "paid" && !complete) return translate("Split.Waiting");
  return translate(reward ? "HistoryAccepted" : "HistoryPaid");
}

function table(record, actors, side, lookup) {
  const { reward, lines } = side;
  const showShare = record.status === "paid" && lines.length === 1;
  const { totals, rates } = partyTotals([side], actors);
  return {
    key: reward ? "rewards" : "price",
    heading: translate(side.heading),
    showShare,
    showStatus: record.status !== "paid" || showShare,
    converted: totals[0],
    rates,
    terms: lines.map((line) => ({
      ...termReference(line, null, lookup),
      label: reportingLabel(line),
      amount: line.amount,
    })),
    actors: actors.map((actor) => {
      const amounts = lines.map((line) => actor.amounts[line.index]);
      const status =
        showShare && amounts[0]
          ? Number(((100 * amounts[0]) / lines[0].amount).toFixed(2)) + "%"
          : actorStatus(record, actor, reward, amounts);
      return { ...actor, amounts, status };
    }),
  };
}

export function sharedTables(record, actors, lookup) {
  const lines = sharedLines(record).map((line, index) => ({ ...line, index, coin: isCoin(line) }));
  const split = record.snapshot.lines.length;
  const sides = [
    {
      reward: false,
      heading: "Shared.Contributions",
      label: translate("Split.Price"),
      lines: lines.slice(0, split),
    },
    {
      reward: true,
      heading: "SharedHistory.Distribution",
      label: translate("Split.Rewards"),
      lines: lines.slice(split),
    },
  ].filter((side) => side.lines.length);
  if (sides.length === 1 && ["review", "verified", "settling"].includes(record.status))
    sides[0].heading = "SharedHistory.PaymentCheck";
  return sides.map((side) => table(record, actors, side, lookup));
}
