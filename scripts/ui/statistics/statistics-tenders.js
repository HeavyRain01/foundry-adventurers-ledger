import { HISTORY_LINK } from "../history/history-reference-core.js";
import {
  ALL_TENDERS,
  TOP_TENDER_LIMIT,
} from "../../domains/reporting/statistics/statistics-tenders-core.js";
import { movementCurrency } from "../../domains/currencies/conversion/reporting-rates-core.js";
import { tenderKey } from "../../domains/currencies/tenders/tender-core.js";
import { historyLookups, termReference } from "../history/history-references.js";
import { tenderDocument } from "../../infrastructure/foundry/history-documents.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

async function presentTender({ key, line, actorId, amount }, lookup, format, choices) {
  const actor = game.actors.get(actorId);
  const ref = termReference(line, actor?.visible ? actor : null, lookup, true);
  const reference = ref.link || "";
  const doc = reference.startsWith(HISTORY_LINK.DOCUMENT)
    ? await tenderDocument(reference.slice(HISTORY_LINK.DOCUMENT.length))
    : null;
  const link = doc || reference.startsWith(HISTORY_LINK.CURRENCY) ? reference : null;
  const currency = movementCurrency(line, choices) ?? lookup.currencies.get(tenderKey(line));

  return {
    key,
    label: currency?.label ?? ref.label,
    amount: format(amount),
    link,
    icon: doc?.img && ref.icon === "icons/svg/item-bag.svg" ? doc.img : ref.icon,
    qualifier:
      doc && (doc.folder?.name || doc.parent?.name || doc.compendium?.metadata.label || doc.name),
  };
}

function qualifyLabels(tenders) {
  const groups = Map.groupBy(tenders, (tender) => tender.label);

  for (const group of groups.values()) {
    for (const [index, tender] of group.entries()) {
      const source = tender.qualifier;

      if (group.length > 1) {
        const unique = source && group.filter((row) => row.qualifier === source).length === 1;

        tender.label = translate("StatsQualifiedTender", {
          name: tender.label,
          source: unique ? source : translate("StatsSourceNumber", { number: index + 1 }),
        });
      }
      tender.openLabel = translate("StatsOpenRecord", { name: tender.label });
    }
  }
}

export async function tenderPresentation(ranking, selection, format, choices) {
  const lookup = historyLookups({});
  const present = (group) => presentTender(group, lookup, format, choices);
  const all = await Promise.all(ranking.totals.map(present));

  qualifyLabels(all);

  const tenders = all.slice(0, ranking.top);

  for (const tender of tenders) tender.top = true;

  const extraTenders = all.slice(tenders.length);
  const chart = all.find((tender) => tender.key === ranking.chart);
  const selected =
    selection === ALL_TENDERS ? { key: ALL_TENDERS, label: translate("StatsAllTenders") } : chart;

  return {
    resetKey: ALL_TENDERS,
    tenderFiltered: Boolean(selected && selected.key !== ALL_TENDERS),
    tenders,
    allTenders: all,
    selected,
    selectorLabel: selected && translate("StatsCurrentTender", { name: selected.label }),
    chart,
    extraTenders,
    other: extraTenders.length && {
      label:
        translate("StatsOther") + " (" + extraTenders.length.toLocaleString(game.i18n.lang) + ")",
      icon: "icons/svg/chest.svg",
    },
    ranked: all.length >= TOP_TENDER_LIMIT,
  };
}
