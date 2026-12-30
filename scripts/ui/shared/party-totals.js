import { invoiceArtwork } from "../blocks/artwork-preview/artwork-preview.js";
import { displayColumns } from "../currencies/converted-terms.js";
import { amountScale } from "../../core/denominations.js";
import { amountUnits } from "../../core/amount.js";
import { reportingSettings } from "../../infrastructure/foundry/reporting-currencies.js";
import {
  convertMovements,
  formatQuantity,
  movementCurrency,
} from "../../domains/currencies/conversion/reporting-rates-core.js";
import {
  rateParts,
  relativeRate,
  rateText,
} from "../../domains/currencies/conversion/rates-core.js";
import { lineIcon } from "../currencies/line-icon.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

function convert(lines, choices, target, actor) {
  const entries = lines.map((line) => ({
    line,
    quantityScale: BigInt(amountScale(line.precision)),
    quantity: actor
      ? BigInt(amountUnits(actor.amounts[line.index], line.precision))
      : line.values.reduce(
          (sum, cell) => sum + BigInt(amountUnits(cell.value, line.precision)),
          0n,
        ),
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
    estimated: coins.some((line) => line.estimated),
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
        image:
          ["Service", "Variant"].includes(kind) && item.image === invoiceArtwork(snapshot)
            ? undefined
            : item.image,
        category: kind === "Category",
        label: item.name,
        icon: item.image,
        kind: translate(kind === "Variant" ? "CatalogVariant" : "Split." + kind),
        link: journal?.testUserPermission(viewer, "OBSERVER") && journal.id,
      },
    ];
  });
}

function allocationColumns(side, totals) {
  const columns = side.lines.filter((line) => !line.reward || line.coin);
  const converted = totals.find((row) => row.reward === side.reward);

  if (converted)
    columns.push({
      ...converted,
      label: translate("Split.Total") + " · " + converted.unit,
      subtotal: true,
    });

  return {
    heading: side.heading,
    reward: side.reward,
    columns: columns.flatMap((line) => displayColumns(line, side.exchange)),
  };
}

export function tableSummary(actors, visible, editing, votes) {
  const summary = partyTotals(visible, actors);
  const groups = visible
    .map((side) => allocationColumns(side, summary.totals))
    .filter((group) => group.columns.length);
  const columns = groups.flatMap((group) => group.columns);
  const actorRows = actors.map((actor, index) => ({
    ...actor,
    cells: columns.map(({ values, reward, subtotal, estimated }) => ({
      estimated,
      value: values[index].value,
      coins: values[index].coins,
      reward,
      subtotal,
    })),
  }));

  return {
    ...summary,
    groups,
    actorRows,
    voting: !editing || votes > 0,
  };
}

export const shareValues = (actors, index) =>
  actors.map(({ amounts, own, actorId, actorName: name }) => ({
    value: amounts[index],
    own,
    actorId,
    name,
  }));
