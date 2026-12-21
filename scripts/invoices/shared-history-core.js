import { addReportedAmount } from "../core/amount.js";
import { historyParticipants } from "./history-core.js";
import { sharedLines } from "./shared-quote-core.js";

function shareAllocations(share) {
  return share.amounts.map((amount, index) => ({ index, amount }));
}

function transfers(record, actors) {
  // Paid snapshots predate the per-write journal. Their approved split is final.
  if (record.status === "paid") return actors.flatMap(shareAllocations);
  return (record.movements ?? []).flatMap((movement) => {
    const share = actors.find((actor) => actor.actorId === movement.actorId);
    if (!share) return [];
    return movement.allocations ?? shareAllocations(share);
  });
}

function uncertainWrite(record, viewer) {
  const write = record.activeWrite;
  if (viewer || !write || record.status !== "review") return [];
  const plan = record.plans?.find((row) => row.actorId === write.actorId);
  return plan?.steps[write.index]?.allocations ?? [];
}

function totals(terms, allocations) {
  const amounts = terms.map(() => 0n);
  for (const { index, amount } of allocations) {
    if (amount) amounts[index] = addReportedAmount(amounts[index], amount);
  }
  return amounts;
}

export function sharedHistoryResult(invoice) {
  const { shared: record, viewer } = invoice;
  const actors = historyParticipants(invoice);
  const terms = sharedLines(record);
  const boundary = record.snapshot.lines.length;
  const confirmed = totals(terms, transfers(record, actors));
  const uncertain = totals(terms, uncertainWrite(record, viewer));
  const expected = viewer
    ? totals(terms, actors.flatMap(shareAllocations))
    : terms.map((line) => line.amount);
  const rows = terms.map((line, index) => ({
    line,
    side: index < boundary ? "price" : "rewards",
    amount: confirmed[index],
    expected: expected[index],
    uncertain: uncertain[index],
  }));
  return {
    actors,
    rows,
    personal: !!viewer,
    total: record.shares.length,
    payers: record.shares.filter((share) => share.amounts.slice(0, boundary).some(Boolean)).length,
    mixed: !!boundary && boundary < terms.length,
  };
}
