import { SharedStatus } from "../../domains/transactions/shared/shared-options-core.js";
import { reportingLabel } from "../../infrastructure/foundry/reporting-currencies.js";
import {
  sharedLines,
  SHARED_QUOTE_VERSION,
} from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { termReference } from "./history-references.js";
import { partyLine } from "../shared/party-invoice.js";
import { lootDistribution } from "../shared/party-editors.js";
import { tableSummary } from "../shared/party-totals.js";

function actorStatus(record, share, reward, amounts) {
  if (record.status === SharedStatus.CANCELLED) return translate("Shared.cancelled");
  if (record.status === SharedStatus.PENDING) {
    if (record.votes.includes(share.recipientId)) return translate("Split.Approved");

    return translate(
      record.version === SHARED_QUOTE_VERSION ? "Split.Waiting" : "Shared." + share.state,
    );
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

function historyActor(record, actor) {
  const reward =
    !actor.amounts.slice(0, record.snapshot.lines.length).some(Boolean) &&
    (actor.amounts.some(Boolean) || !record.snapshot.lines.length);
  const price = record.snapshot.lines;
  const percent = record.status === "paid" && price.length === 1 && actor.amounts[0];

  return {
    ...actor,
    name: actor.recipientName,
    vote: record.votes.includes(actor.recipientId),
    status: percent
      ? Number(((100 * actor.amounts[0]) / price[0].amount).toFixed(2)) + "%"
      : actorStatus(record, actor, reward, actor.amounts),
  };
}

export function historySplit(record, participants, lookup, voteCount) {
  const actors = participants.map((actor) => historyActor(record, actor));
  const lines = sharedLines(record).map((line, index) => {
    const term = partyLine(record, line, index, actors);
    const label = reportingLabel(line);
    const { link } = termReference(line, null, lookup);

    return { ...term, label, source: null, entity: link && { label, link } };
  });
  const visible = [false, true]
    .map((reward) => ({
      reward,
      exchange: record.snapshot.exchange,
      heading: translate(reward ? "Split.Receives" : "Split.Pays"),
      label: translate(reward ? "Split.Rewards" : "Split.Price"),
      lines: lines.filter((line) => line.reward === reward),
    }))
    .filter((side) => side.lines.length);
  const summary = tableSummary(actors, visible, false, record.votes.length);

  return {
    ...summary,
    voting: record.status === SharedStatus.PENDING || !summary.groups.length,
    actors,
    voteCount,
    loot: lootDistribution(visible, record.status),
  };
}
