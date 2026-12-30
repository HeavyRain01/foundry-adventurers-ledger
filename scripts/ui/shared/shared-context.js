import { splitProgress } from "../../domains/transactions/shared/split/party-tip-core.js";
import { SharedStatus } from "../../domains/transactions/shared/shared-options-core.js";
import { invoiceArtwork } from "../blocks/artwork-preview/artwork-preview.js";
import { coinStep } from "../../core/denominations.js";
import { asViewer } from "./party-management.js";
import { liveRolls } from "./loot-results.js";
import { partyInvoice } from "./party-invoice.js";
import {
  sharedLines,
  sharedProgress,
} from "../../domains/transactions/shared/terms/shared-quote-core.js";
import {
  sharedStage,
  reminderTargets,
  remainingApprovers,
} from "../../domains/transactions/shared/split/shared-pending-core.js";
import { receipt } from "./shared-receipt.js";
import { sharedNotices } from "../notifications/shared-reminder.js";
import { exchangeAvailability } from "../../domains/currencies/conversion/exchange-core.js";
import { paymentState } from "../../infrastructure/foundry/foundry-payment.js";
import { ownsActor } from "../../infrastructure/persistence/foundry-invoices.js";
import { occurrenceLabel } from "../../domains/scheduling/schedule-core.js";
import { partyQuantities } from "../compose/quotes/quote-display.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

export function sharedText(key, fields) {
  return translate("Shared." + key, fields);
}

export function actorAmounts(record, share) {
  return partyQuantities(record.snapshot, share.amounts);
}

function partyRow(record, share, index, viewer) {
  const actor = game.actors.get(share.actorId);
  const own = share.recipientId === viewer.id && ownsActor(actor, viewer);
  const bill = !!record.snapshot.lines.length;
  const balances =
    own && bill && record.status === SharedStatus.PENDING
      ? exchangeAvailability(paymentState(actor), record.snapshot.lines, record.snapshot.exchange)
      : [];
  const settled = record.movements?.some(
    (movement) => movement.actorId === share.actorId && movement.complete !== false,
  );
  const lines = rowLines(record, share, bill, balances);

  return {
    ...share,
    own,
    lines,
    initial: share.actorName?.slice(0, 1),
    available:
      own &&
      balances.length &&
      lines.length === 1 &&
      sharedText("Available", { amount: balances[0] + " " + lines[0].label }),

    amounts: actorAmounts(record, share),
    canConfirm: share.state === "offered",
    blocked: !!record.contest || sharedProgress(record).some((row) => row.excess),
    status: sharedText(settled ? "paid" : share.state),
    canAnswer: own && record.proposal?.required.includes(share.actorId),
    proposed: record.proposal && actorAmounts(record, record.proposal.shares[index]),
  };
}

function contests(record, rows, progress) {
  const contest = record.contest;
  const index =
    contest?.index ??
    sharedLines(record).findIndex(
      (line, position) =>
        position >= record.snapshot.lines.length &&
        line.kind === "item" &&
        line.amount === 1 &&
        progress[position].excess > 0,
    );

  if (index < 0) return null;

  const contenders = rows.filter((row) =>
    contest
      ? contest.contenders.includes(row.actorId)
      : row.amounts && row.lines[index].amount === 1,
  );

  return {
    index,
    label: sharedLines(record)[index].label,
    active: !!contest,
    tie: contest?.round > 1,
    contenders: contenders.map((row) => ({
      ...row,
      agreed: contest?.consent.includes(row.actorId),
    })),
  };
}

function decisions(record, stage, rows, userId) {
  const { approvers, approval } = record.snapshot;
  const vote = approvers.includes(userId);
  const approved = record.votes.includes(userId);
  const proposal = record.proposal;
  const awaiting = remainingApprovers(record)
    .map((player) => game.users.get(player)?.name)
    .join(", ");

  return {
    approvers: approvers.map((player) => ({
      name: game.users.get(player)?.name,
      approved: record.votes.includes(player),
    })),
    votes: sharedText("Votes", { count: record.votes.length, total: approvers.length }),
    canPropose:
      !proposal && vote && approval === "representatives" && !!record.snapshot.lines.length,
    canWithdraw: proposal?.authorId === userId,
    proposal: !!proposal,
    canApprove: vote && !approved && stage === "approval",
    approved,
    finalize: vote && stage === "finalize",
    decision: stage === "approval" || stage === "finalize",
    awaiting: awaiting && sharedText("Waiting", { names: awaiting }),
    targets: reminderTargets(record).length > 0,
    own: rows.filter((row) => row.own),
  };
}

export function sharedDate(record, calendar) {
  return record.timer?.key && calendar?.key === record.timer.key
    ? occurrenceLabel(calendar, record.timer.due)
    : translate("ScheduleUnavailable");
}

export function sharedContext(record, viewer = game.user, view = {}) {
  viewer = asViewer(record, viewer, view);

  const context = sharedDisplay(record, viewer, view);

  context.estimated = !!record.deferredQuote;
  context.rollFailed = record.rollFailed;
  context.pendingTerms = record.snapshot.pendingRollTerms?.join(", ");
  if (record.version === 2 && !context.scheduled && sharedLines(record).length)
    context.split = partyInvoice(record, context, viewer, view);

  return context;
}

function sharedDisplay(record, viewer, view) {
  const { snapshot, shares } = record;
  const stage = sharedStage(record);
  const rows = shares.map((share, index) => partyRow(record, share, index, viewer));
  const progress = splitProgress(record);

  const context = {
    rows,
    preview: !!view.preview,
    gm: viewer.isGM,
    pending: record.status === SharedStatus.PENDING,
    stage,
    stageLabel: sharedText(stage),
    coverage: coverage(stage, snapshot, progress),
    bill: !!snapshot.lines.length,
    description: snapshot.description,
    descriptionFormat: snapshot.descriptionFormat,
    artwork: invoiceArtwork(snapshot),
    title: snapshot.title || snapshot.catalog?.service?.name || sharedText("Title"),
    total: partyQuantities(snapshot),
    summary: partySize(shares),
    ...receipt(record, rows),
    ...statusFlags(record, stage, view.scheduleCalendar),
    lines: sharedLines(record).map((line, index) => ({ ...line, ...progress[index] })),
    contest: !record.loot && contests(record, rows, progress),
    ...decisions(record, stage, rows, viewer.id),
    rolls: liveRolls(record, rows, viewer.isGM && !view.preview && !view.actingFor && !view.proxy),
    reminders: sharedNotices(record).reverse(),
  };

  return context;
}

function rowLines(record, share, bill, balances) {
  return sharedLines(record).map((line, position) => ({
    ...line,
    index: position,
    won: record.awards.some((award) => award.index === position && award.actorId === share.actorId),
    amount: share.amounts[position],
    total: line.amount,
    step: String(coinStep(line.precision)),
    balance: balances[position] ?? "—",
    percent: Math.round((share.amounts[position] / line.amount) * 10000) / 100,
    item: line.kind === "item" && !bill,
  }));
}

function partySize(shares) {
  if (new Set(shares.map((row) => row.recipientId)).size === 1)
    return sharedText("SinglePlayer", { count: shares.length });

  return sharedText("Summary", {
    count: shares.length,
    players: new Set(shares.map((row) => row.recipientId)).size,
  });
}

function statusFlags(record, stage, scheduleCalendar) {
  return {
    scheduled: [SharedStatus.SCHEDULED, SharedStatus.PAUSED].includes(stage),
    paused: stage === SharedStatus.PAUSED,
    date: record.timer && sharedDate(record, scheduleCalendar?.()),
    interrupted: ["review", SharedStatus.SETTLING].includes(stage),
    resume: stage === "verified",
    copy: stage === "paid" || stage === SharedStatus.CANCELLED,
  };
}

function coverage(stage, snapshot, progress) {
  if (stage !== "contributions" || progress.some((line) => line.remaining || line.excess))
    return sharedText(stage);

  return sharedText(snapshot.lines.length ? "Covered" : "AllAssigned");
}
