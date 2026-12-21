import { sharedStage, reminderTargets } from "../invoices/shared-pending-core.js";
import { sharedLines, sharedProgress } from "../invoices/shared-quote-core.js";
import { actorAmounts, sharedDate, sharedText } from "./shared-context.js";
import { partyQuantities } from "./quote-display.js";
import { translate } from "./dialogs.js";

export function sharedCard(record, base) {
  const { shares, snapshot } = record;
  const mine = shares.filter((row) => row.recipientId === game.user.id);
  const outstanding = reminderTargets(record);
  const personal = outstanding.some((target) => target.recipientId === game.user.id);
  const stage = sharedStage(record);
  const names = outstanding.map((target) => game.users.get(target.recipientId)?.name).join(", ");
  const first = sharedLines(record)[0];
  const progress = sharedProgress(record)[0];
  const ready = shares.filter((row) => ["confirmed", "passed"].includes(row.state)).length;

  const rule = sharedText(snapshot.approval === "everyone" ? "Everyone" : "Representatives");

  const shared = {
    summary: sharedText("Actors", { count: shares.length }) + " · " + rule,
    amount: partyQuantities(snapshot),
    width: Math.min(100, Math.max(0, 100 - (100 * progress.remaining) / first.amount)),
    progress:
      record.version === 2
        ? translate("Split.Votes", { count: record.votes.length, total: snapshot.approvers.length })
        : sharedText("Ready", { count: ready, total: shares.length }),
    next: personal
      ? sharedText("Turn")
      : names
        ? sharedText("Waiting", { names })
        : sharedText(stage),
    personal: personalAmounts(record, mine),
  };
  if (record.status === "paid") return settledCard(base, shared, record);
  if (record.status !== "pending") shared.next = sharedText(stage);
  return { ...base, shared, status: sharedText(stage), typeLabel: translate("HistoryTypeshared") };
}

export function sharedScheduleList(service) {
  return {
    ...service,
    async list() {
      const records = await service.list();
      const scheduled = (await service.shared.list()).filter((row) => row.timer);
      return [
        ...records,
        ...scheduled.map((row) => ({
          id: row.id,
          shared: row,
          name: row.snapshot.title || row.snapshot.catalog?.service?.name || sharedText("Title"),
          timer: row.timer,
          quote: row.snapshot,
          recipients: row.shares,
          cancelled: row.status === "cancelled" && !row.issue,
          completed: !!row.issue,
        })),
      ];
    },
  };
}

export function sharedScheduleCard(record) {
  const shared = record.shared;
  const stage = record.completed ? translate("ScheduleCompleted") : sharedText(shared.status);
  return {
    ...sharedCard(shared, {
      id: record.id,
      title: record.name,
      artwork: shared.snapshot.image || "icons/svg/clockwork.svg",
    }),
    scheduleCard: true,
    status: stage,
    nextSummary: sharedDate(shared),
  };
}

function personalAmounts(record, mine) {
  return mine
    .map(
      (row) =>
        row.actorName +
        " · " +
        (row.state === "passed" ? sharedText("passed") : actorAmounts(record, row)),
    )
    .join(" / ");
}
function settledCard(base, shared, record) {
  const bill = !!record.snapshot.lines.length;
  const payments = (record.movements ?? []).filter(
    (row) =>
      !bill ||
      !row.allocations ||
      row.allocations.some((entry) => entry.index < record.snapshot.lines.length),
  );
  const count = new Set(payments.map((row) => row.actorId)).size;
  const progress = sharedText(bill ? "Payers" : "Collected", {
    count,
    total: record.shares.length,
  });
  return {
    ...base,
    shared: { ...shared, settled: true, progress },
    status: translate(bill ? "HistoryPaid" : "HistoryAccepted"),
    typeLabel: translate("HistoryTypeshared"),
  };
}
