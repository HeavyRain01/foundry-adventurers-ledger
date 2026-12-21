import { ALL_TENDERS } from "../invoices/statistics-tenders-core.js";
import { movementCurrency } from "../invoices/reporting-rates-core.js";
import { tenderKey } from "../invoices/tender-core.js";
import { historyLookups, termReference } from "./history-record.js";
import { tenderDocument } from "./history-links.js";
import { translate } from "./dialogs.js";

async function presentTender({ key, row, amount }, lookup, format, choices) {
  const actor = game.actors.get(row.snapshot.actorId);
  const ref = termReference(row.line, actor?.visible ? actor : null, lookup, true);
  const reference = ref.link || "";
  const doc = reference.startsWith("uuid:") ? await tenderDocument(reference.slice(5)) : null;
  const link = doc || reference.startsWith("currency:") ? reference : null;
  const currency =
    movementCurrency(row.line, choices) ?? lookup.currencies.get(tenderKey(row.line));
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

export async function tenderPresentation(ranking, format, choices) {
  const lookup = historyLookups({});
  const present = (group) => presentTender(group, lookup, format, choices);
  const all = await Promise.all(ranking.all.map(present));
  qualifyLabels(all);
  const tenders = all.slice(0, ranking.top.length);
  for (const tender of tenders) tender.top = true;
  const extraTenders = all.slice(tenders.length);
  const chart = all.find((tender) => tender.key === ranking.chart?.key);
  const selected =
    ranking.selected?.key === ALL_TENDERS
      ? { key: ALL_TENDERS, label: translate("StatsAllTenders") }
      : chart;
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
    ranked: all.length >= 10,
  };
}
