import { SharedStatus } from "../../domains/transactions/shared/shared-options-core.js";
import { HISTORY_LINK } from "./history-reference-core.js";
import { HISTORY_SIDE } from "../../domains/reporting/history/history-options-core.js";
import { coinText } from "../currencies/converted-amount.js";
import { asCoins } from "../../domains/currencies/conversion/exchange-terms-core.js";
import { historyPayments } from "./history-wallets.js";
import { reportingLabel } from "../../infrastructure/foundry/reporting-currencies.js";
import {
  reviewingTransfers,
  sharedHistoryResult,
} from "../../domains/reporting/history/shared-history-core.js";
import {
  sharedStage,
  reminderTargets,
} from "../../domains/transactions/shared/split/shared-pending-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { documentEntity, termReference } from "./history-references.js";
import { historyCard } from "./history-record.js";
import { applyIssuedVersions } from "../individual/issued-revisions.js";
import { rollHistory } from "../shared/loot-results.js";
import { historySplit } from "./shared-history-shares.js";
import { refs } from "../shared/party-totals.js";
import { receipt } from "../shared/shared-receipt.js";
import { sharedNotices } from "../notifications/shared-reminder.js";

function participant(share, viewer) {
  const actor = game.actors.get(share.actorId);
  const image = (actor?.visible && actor.img) || "icons/svg/mystery-man.svg";

  return {
    ...share,
    entity: documentEntity(actor, share.actorName),
    image,
    own: share.recipientId === viewer,
  };
}

function personalAmounts(rows, proposed, invoice, report, lookup) {
  const { status } = invoice.shared;

  return rows.flatMap(({ line, amount, expected, partyAmount }) => {
    const quantity = proposed ? expected : amount;

    if (line.quoted)
      return asCoins(invoice.shared.snapshot.exchange, line, Number(quantity)).map((coin) => ({
        ...termReference(coin, null, lookup),
        label: translate("PriceLine", coin),
      }));

    const amountText =
      report.mixed || status !== "paid"
        ? String(quantity)
        : translate("SharedHistory.Count", {
            count: String(quantity),
            total: String(partyAmount),
          });
    const label = translate("PriceLine", { amount: amountText, label: reportingLabel(line) });

    return { ...termReference(line, null, lookup), label };
  });
}

function personalResult(invoice, report, lookup) {
  if (!report.personal) return;

  const { status } = invoice.shared;
  const actorNames = report.actors.map(({ actorName }) => ({ label: actorName }));
  const fields = [{ label: translate("Actor"), values: actorNames }];
  const proposed = status === SharedStatus.PENDING || status === SharedStatus.CANCELLED;

  for (const side of Object.values(HISTORY_SIDE)) {
    const rows = report.rows.filter(
      (row) => row.side === side && (proposed ? row.expected : row.amount) > 0,
    );

    if (!rows.length) continue;

    const values = personalAmounts(rows, proposed, invoice, report, lookup);

    fields.push({
      label: translate(side === HISTORY_SIDE.PRICE ? "CatalogPrice" : "Rewards"),
      values,
    });
  }

  return { heading: personalHeading(invoice.shared, report), fields };
}

function personalHeading(record, report) {
  let heading = translate("SharedHistory.Share", {
    count: report.actors.length,
    total: report.total,
  });

  if (record.status === "paid" && !report.mixed && report.actors.length === 1) {
    if (!record.snapshot.lines.length && !report.rows.some((row) => row.amount))
      return translate("Split.NoAward");

    const key = !record.snapshot.lines.length
      ? "Received"
      : report.rows.some((row) => row.amount)
        ? "Paid"
        : "Passed";

    heading = translate("SharedHistory." + key, { name: report.actors[0].actorName });
  }

  return heading;
}

function allocation(invoice, report, lookup, actors) {
  const record = invoice.shared;
  const voteCount = translate("Split.Votes", {
    count: record.votes.length,
    total: record.snapshot.approvers.length,
  });

  return {
    actors,
    personal: personalResult(invoice, report, lookup),
    voteCount,
    split: historySplit(record, actors, lookup, voteCount),
    rolls: rollHistory(record.rolls, actors, record.snapshot),
    ...receipt(record, actors),
  };
}

function agreement(record, actors) {
  const stage = sharedStage(record);
  const active = !["paid", SharedStatus.CANCELLED].includes(stage);
  const targets = reminderTargets(record).map(
    ({ recipientId }) => game.users.get(recipientId)?.name,
  );
  const names = actors
    .filter((actor) => record.snapshot.approvers.includes(actor.recipientId))
    .map((actor) => actor.recipientName);

  return {
    stage,
    voters:
      stage === "approval" &&
      record.snapshot.approvers.map((recipientId) => ({
        name:
          game.users.get(recipientId)?.name ??
          actors.find((row) => row.recipientId === recipientId)?.recipientName,
        status: translate(record.votes.includes(recipientId) ? "Split.Approved" : "Split.Waiting"),
      })),
    openQuote: active && game.user.isGM,
    canRemind: game.user.isGM && !!targets.length,
    approvers: record.snapshot.approval === "representatives" && [...new Set(names)].join(", "),
    waiting: targets.length && translate("Shared.Waiting", { names: targets.join(", ") }),
    reminders: sharedNotices(record),
    deliveryType: translate(record.timer ? "ScheduleOnceSummary" : "HistoryImmediate"),
  };
}

export function sharedHistoryDetail(invoice, lookup) {
  const record = invoice.shared;
  const card = historyCard(invoice, lookup);

  if (game.user.isGM) linkVersions(card, record.snapshot.catalog, lookup);
  else linkJournals(card, record.snapshot);

  const report = sharedHistoryResult(invoice);
  const actors = record.shares.map((share) => participant(share, invoice.viewer));
  const controls = agreement(record, actors);

  return {
    ...card,
    ...controls,
    ...historyPayments(invoice),
    ...allocation(invoice, report, lookup, actors),
    sharedRecord: true,
    isGM: game.user.isGM,
    typeLabel: translate("HistoryTypeshared"),
    status: record.status === "paid" ? card.status : translate("Shared." + controls.stage),
    description: record.snapshot.description,
    descriptionFormat: record.snapshot.descriptionFormat,
    recovery: invoice.status === "processing",
    ...paymentCheck(record, actors, report),
  };
}

function paymentCheck(record, actors, report) {
  if (!reviewingTransfers(record)) return {};

  const check =
    game.user.isGM && actors.find((actor) => actor.actorId === record.activeWrite?.actorId);
  const amounts = (field) =>
    report.rows
      .filter((row) => row[field])
      .map((row) => {
        const quantity = row.line.quoted
          ? coinText(record.snapshot.exchange, row.line, Number(row[field]))
          : translate("PriceLine", {
              amount: String(row[field]),
              label: reportingLabel(row.line),
            });
        const side = row.side === HISTORY_SIDE.PRICE ? "Split.Pays" : "Split.Receives";

        return { label: report.mixed ? translate(side) + " · " + quantity : quantity };
      });

  return { check, confirmed: amounts("amount"), uncertain: amounts("uncertain") };
}

function linkVersions(card, catalog, lookup) {
  // Place-only variations have a selection ID and a separate saved override ID.
  const override = catalog?.placeVariantId;
  const versions = card.linkedVersions ?? [];

  if (
    card.variant &&
    override &&
    !versions.some((row) => row.id === card.variant.recordId) &&
    (lookup.catalog.get(override)?.local || !lookup.catalog.has(card.variant.recordId))
  ) {
    card.variant.recordId = override;
    card.variant.link = lookup.catalog.has(override) && HISTORY_LINK.CATALOG + override;
  }
  applyIssuedVersions(card, lookup);
}

function linkJournals(card, snapshot) {
  const references = refs(snapshot, game.user);

  for (const entity of [card.service, card.variant, card.place, ...card.categories]) {
    if (entity)
      entity.partyJournal = references.find((entry) => entry.id === entity.recordId)?.link;
  }
}
