import { confirmedTransfers, shareAllocations } from "../shared-reports-core.js";
import { HISTORY_SIDE } from "./history-options-core.js";
import { addReportedAmount } from "../../../core/amount.js";
import { historyParticipants } from "./history-core.js";
import {
  sharedLines,
  SHARED_QUOTE_VERSION,
} from "../../transactions/shared/terms/shared-quote-core.js";

function transfers(record, actors) {
  // History shows the final approved split even when a legacy settlement has no date.
  if (record.status === "paid") return actors.flatMap(shareAllocations);

  return confirmedTransfers(record.movements ?? [], actors).flatMap((row) => row.allocations);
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

const IN_PROGRESS = new Set(["settling", "review", "verified"]);

export function reviewingTransfers(record) {
  return IN_PROGRESS.has(record.status);
}

export function reportingTransfers(record) {
  return record.status === "paid" || reviewingTransfers(record);
}

function expectedAmounts(record, terms, actors, viewer) {
  if (viewer || (record.version === SHARED_QUOTE_VERSION && reportingTransfers(record)))
    return totals(terms, actors.flatMap(shareAllocations));

  return terms.map((line) => line.amount);
}

export function sharedHistoryResult(invoice) {
  const { shared: record, viewer } = invoice;
  const actors = historyParticipants(invoice);
  const terms = sharedLines(record);
  const boundary = record.snapshot.lines.length;
  const confirmed = totals(terms, transfers(record, actors));
  const uncertain = totals(terms, uncertainWrite(record, viewer));
  const party =
    viewer && record.status === "paid"
      ? totals(terms, record.shares.flatMap(shareAllocations))
      : confirmed;
  const expected = expectedAmounts(record, terms, actors, viewer);
  const rows = terms.map((line, index) => ({
    line,
    side: index < boundary ? HISTORY_SIDE.PRICE : HISTORY_SIDE.REWARDS,
    amount: confirmed[index],
    partyAmount: record.status === "paid" ? party[index] : line.amount,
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
