import { amountUnits } from "../core/amount.js";
import { reportingSettings } from "../invoices/reporting-currencies.js";
import {
  convertMovements,
  formatQuantity,
  movementCurrency,
  rateParts,
  relativeRate,
  rateText,
} from "../invoices/reporting-rates-core.js";
import { lineIcon } from "./recipient-invoice.js";
import { translate } from "./dialogs.js";

function convert(lines, choices, target, actor) {
  const entries = lines.map((line) => ({
    line,
    quantityScale: line.precision ? 100n : 1n,
    quantity: BigInt(amountUnits(actor ? actor.amounts[line.index] : line.amount, line.precision)),
  }));
  const { rows, scale } = convertMovements(entries, choices, target);
  return formatQuantity(
    rows.reduce((sum, row) => sum + row.quantity, 0n),
    scale,
    game.i18n.lang,
  );
}

function totalsRow(side, actors, coins, choices, target) {
  const amount = (actor) => convert(coins, choices, target, actor);
  const unit = target?.label ?? coins[0].label;
  const icon = target ? lineIcon(target.definition) : coins[0].icon;
  const rates = target
    ? coins.flatMap((line) => {
        const source = movementCurrency(line, choices);
        return source.key === target.key
          ? []
          : [
              "1 " +
                line.label +
                " = " +
                rateText(relativeRate(rateParts(source.rate), rateParts(target.rate))) +
                " " +
                unit,
            ];
      })
    : [];
  return {
    label: side.label,
    unit,
    icon,
    reward: side.reward,
    values: actors.map((actor) => ({ value: amount(actor), own: actor.own })),
    total: amount(),
    rates,
  };
}

function sideTotals(side, actors, settings) {
  const coins = side.lines.filter((line) => line.coin);
  if (coins.length < 2) return [];
  const { choices, display } = settings;
  const target = choices.find((option) => option.key === display);
  if (target && coins.every((line) => movementCurrency(line, choices)?.rate)) {
    return [totalsRow(side, actors, coins, choices, target)];
  }
  return [];
}

export function partyTotals(sides, actors) {
  const settings = reportingSettings();
  const totals = sides.flatMap((side) => sideTotals(side, actors, settings));
  const rates = [...new Set(totals.flatMap((row) => row.rates))].join(" · ");
  return {
    totals,
    rates,
    unit:
      totals.length && totals.every((totalRow) => totalRow.unit === totals[0].unit)
        ? translate("Split.Unit", { name: totals[0].unit })
        : "",
  };
}
export function refs(snapshot, viewer) {
  const { catalog, category } = snapshot;
  const references = [
    ["Service", catalog?.service],
    ["Variant", catalog?.variant],
    ...(catalog?.categories ?? [category]).map((entry) => ["Category", entry]),
    ["Place", catalog?.place],
  ];
  return references.flatMap(([kind, item]) => {
    if (!item) return [];
    const journal = game.journal.get(item.journalId);
    return [
      {
        ...item,
        category: kind === "Category",
        label: item.name,
        icon: item.image,
        kind: translate(kind === "Variant" ? "CatalogVariant" : "Split." + kind),
        link: journal?.testUserPermission(viewer, "OBSERVER") && journal.id,
      },
    ];
  });
}
export function tableSummary(actors, term, editing, nav, votes) {
  const itemOnly = nav.visible.length === 1 && nav.visible[0].lines.length === 1 && !term.coin;
  const billRows = actors
    .filter((actor) => !editing || !actor.own)
    .map((row) => {
      const amount = row.amounts[term.index];
      return { ...row, amount, percent: Number(((amount * 100) / term.amount).toFixed(2)) };
    });
  const others = Number(billRows.reduce((sum, row) => sum + row.amount, 0).toFixed(2));
  return {
    itemOnly,
    billRows,
    voting: !editing || votes > 0,
    otherTotal: others + " " + term.label,
    percent: Math.round((100 * term.assigned) / term.amount),
    portions: term.values.map((cell) => ({
      ...cell,
      percent: Math.round((100 * cell.value) / term.amount),
    })),
  };
}
