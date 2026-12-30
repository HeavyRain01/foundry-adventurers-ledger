import { HISTORY_SIDE } from "../../domains/reporting/history/history-options-core.js";
import { coinText } from "../currencies/converted-amount.js";
import { asCoins } from "../../domains/currencies/conversion/exchange-terms-core.js";
import { reportingLabel } from "../../infrastructure/foundry/reporting-currencies.js";
import { sharedHistoryResult } from "../../domains/reporting/history/shared-history-core.js";
import { cardRecipients } from "../compose/recipients/card-recipients.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { termReference } from "./history-references.js";

const label = (key, values) => translate("SharedHistory." + key, values);

function entries(rows, lookup, field = "amount", percent = false) {
  return rows.flatMap((row) => {
    const { line } = row;

    if (line.quoted && row.exchange && field === "confirmed") {
      const describe = (amount) => coinText(row.exchange, line, Number(amount));

      return {
        label: label("Count", { count: describe(row.amount), total: describe(row.expected) }),
      };
    }
    if (line.quoted && row.exchange)
      return asCoins(row.exchange, line, Number(row[field])).map((coin) => ({
        ...termReference(coin, null, lookup),
        label: translate("PriceLine", coin),
      }));

    const quantity = String(field === "confirmed" ? row.amount : row[field]);
    const amount =
      field === "confirmed"
        ? label("Count", { count: quantity, total: String(row.expected) })
        : quantity;
    const text = translate("PriceLine", { amount, label: reportingLabel(line) });
    const suffix =
      percent && row.amount && rows.length === 1
        ? " · " + Number(((Number(row.amount) * 100) / line.amount).toFixed(2)) + "%"
        : "";

    return { ...termReference(line, null, lookup), label: text + suffix };
  });
}

function exchange(reportData, lookup) {
  const { personal, total, actors, payers, rows } = reportData;
  const summary = personal
    ? label("Share", { count: actors.length, total })
    : translate("Shared.Total") + " · " + translate("Shared.Payers", { count: payers, total });
  const cells = Object.values(HISTORY_SIDE).flatMap((side) => {
    const terms = rows.filter((row) => row.side === side);
    const amounts = terms.filter((row) => row.amount > 0);

    if (!amounts.length) return [];

    const heading = translate(side === HISTORY_SIDE.PRICE ? "CatalogPrice" : "Rewards");

    return [{ heading, side, entries: entries(amounts, lookup) }];
  });

  return { summary, cells, exchange: true };
}

function compact(reportData, lookup) {
  const { rows, personal, actors, payers, total } = reportData;
  const bill = rows[0].side === HISTORY_SIDE.PRICE;
  const amounts = rows.filter((row) => row.amount);
  const granted = rows.filter((row) => row.partyAmount);
  const party = entries(granted, lookup, "partyAmount");

  if (!party.length) return { summary: translate("Split.NoAward"), cells: [] };

  const side = rows[0].side;

  if (!personal) {
    const heading = label(bill ? "PartyPaid" : "PartyReceived");
    const cells = [{ heading, side, entries: party }];

    if (bill)
      cells.push({ heading: label("Paying"), value: label("Count", { count: payers, total }) });

    return { cells };
  }

  const action = bill ? (amounts.length ? "Paid" : "Passed") : "Received";
  const heading =
    !bill && !amounts.length
      ? translate("Split.NoAward")
      : label(action, { name: actors[0].actorName });
  const own = entries(amounts, lookup, "amount", bill && rows.length === 1);

  return {
    summary: !own.length ? heading : undefined,
    cells: [
      ...(own.length ? [{ heading, side, entries: own }] : []),
      { heading: translate("Shared.Total"), side: "party", entries: party },
    ],
  };
}

function processing(reportData, lookup) {
  const { rows } = reportData;
  const confirmed = rows.filter((row) => row.expected && (!reportData.personal || row.amount));
  const uncertain = rows.filter((row) => row.uncertain);
  const cells = [
    {
      heading: label("Confirmed"),
      side: "confirmed",
      entries: entries(confirmed, lookup, "confirmed"),
    },
  ];

  if (uncertain.length)
    cells.push({
      heading: label("Check"),
      side: "uncertain",
      entries: entries(uncertain, lookup, "uncertain"),
    });

  return { cells };
}

function reportFor(record, reportData, lookup) {
  if (record.status !== "paid") return processing(reportData, lookup);
  if (reportData.mixed || (reportData.personal && reportData.actors.length > 1))
    return exchange(reportData, lookup);

  return compact(reportData, lookup);
}

export function sharedHistoryCard(invoice, base, lookup) {
  const record = invoice.shared;
  const reportData = sharedHistoryResult(invoice);

  for (const row of reportData.rows) row.exchange = record.snapshot.exchange;

  const report = reportFor(record, reportData, lookup);
  const approval =
    record.snapshot.approval === "representatives"
      ? label("Representative")
      : translate("Shared.Everyone");

  report.summary ??= translate("Shared.Actors", { count: reportData.total }) + " · " + approval;

  return {
    ...base,
    ...cardRecipients(reportData.actors, [], true),
    typeLabel: translate("HistoryTypeshared"),
    status: record.status === "paid" ? base.status : translate("Shared." + record.status),
    sharedReport: report,
  };
}
