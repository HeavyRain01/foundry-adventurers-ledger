import { asCoins } from "../../domains/currencies/conversion/exchange-terms-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { quantityText } from "../compose/quotes/quote-display.js";
import { sharedLines } from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { lootLabel, rollHistory } from "./loot-results.js";

function eventDate(event) {
  if (event?.gameTime?.display) return event.gameTime.display;
  if (Number.isFinite(event?.timestamp))
    return new Date(event.timestamp).toLocaleString(game.i18n.lang);
}

function movements(record) {
  const terms = sharedLines(record);
  const { exchange, lines } = record.snapshot;

  return (record.movements ?? []).flatMap((entry) => {
    const share = record.shares.find((row) => row.actorId === entry.actorId);
    const actor = { actorId: share.actorId, name: share.actorName, date: eventDate(entry) };

    if (!entry.allocations) return [{ ...actor, amount: "" }];

    return [false, true].flatMap((reward) => {
      const amounts = entry.allocations
        .filter((row) => row.index >= lines.length === reward)
        .flatMap(({ index, amount }) => asCoins(exchange, terms[index], amount));

      if (!amounts.length) return [];

      const side = translate(reward ? "Split.Receives" : "Split.Pays");
      const amount = (record.version === 2 ? side + " · " : "") + quantityText(amounts);

      return [{ ...actor, amount }];
    });
  });
}

function groupTransfers(transfers) {
  const actors = new Map();

  for (const entry of transfers) {
    if (!actors.has(entry.actorId)) actors.set(entry.actorId, { name: entry.name, entries: [] });
    actors.get(entry.actorId).entries.push(entry);
  }

  return [...actors.values()];
}

function approver(record, userId) {
  const name = game.users.get(userId)?.name ?? userId;
  const proxy = record.proxies?.find((row) => row.recipientId === userId);

  if (!proxy) return translate("Shared.ApprovalLog", { name });

  const managerName = game.users.get(proxy.gmId)?.name ?? proxy.gmId;

  return translate("Split.ProxyLog", { name, gm: managerName });
}

function resetLog(record, rows) {
  const terms = sharedLines(record);

  return (record.lootResets ?? []).map((reset) => ({
    revision: reset.revision,
    label: translate("Split.ResetLog", {
      name: reset.userName ?? game.users.get(reset.userId)?.name ?? reset.userId,
      item: lootLabel(terms[reset.index], reset.copy),
    }),
    date: eventDate(reset),
    rolls: rollHistory(reset.rolls, rows, record.snapshot),
  }));
}

export function receipt(record, rows) {
  const mine = rows.filter((row) => row.own);
  const finalized = game.users.get(record.finalizedBy);
  const issue = record.issue;
  const transfers = movements(record);

  return {
    multi: mine.length > 1 && !!record.snapshot.lines.length,
    approval: translate(
      "Shared." + (record.snapshot.approval === "everyone" ? "Everyone" : "Representatives"),
    ),
    mine: mine.map((row) => row.actorName).join(", "),
    ready: translate("Shared.Ready", {
      count: mine.filter((row) => ["confirmed", "passed"].includes(row.state)).length,
      total: mine.length,
    }),
    transfers,
    resets: resetLog(record, rows),
    transferGroups: groupTransfers(transfers),
    approvals: (record.approvedAt ?? []).map((row) => ({
      label: approver(record, row.userId),
      date: eventDate(row),
    })),
    issued: issue?.gameTime?.display,
    realTime: issue && new Date(issue.timestamp).toLocaleString(game.i18n.lang),
    finalized: record.automaticSettlement
      ? record.status === "paid" && translate("Split.SettledAutomatically")
      : finalized && translate("Shared.Finalized", { name: finalized.name }),
    settled: eventDate(record.settled),
  };
}
