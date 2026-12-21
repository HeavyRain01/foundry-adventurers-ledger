import { sharedMovements } from "../invoices/shared-reports-core.js";
import { participantColors } from "../invoices/statistics-colors-core.js";
import { categoryColor } from "../core/category-color.js";
import { groupedAmounts, groupIdentity, percentage } from "../invoices/statistics-core.js";
import { visibleHistory } from "./history-view.js";
import { documentEntity } from "./history-record.js";
import { CATEGORY_FALLBACK_IMAGE } from "./catalog-cards.js";
import { statisticsScopes } from "./statistics-scopes.js";
import { statisticsCalendar } from "./statistics-calendar.js";
import { translate } from "./dialogs.js";

import { tenderRanking } from "../invoices/statistics-tenders-core.js";
import { tenderPresentation } from "./statistics-tenders.js";
import { currencyReport } from "./statistics-currency.js";

const names = {
  category: "CatalogCategory",
  type: "StatsType",
  place: "CatalogPlace",
  user: "HistoryUser",
  actor: "Actor",
};
function options(keys, selected, range = false) {
  return keys.map((key) => ({
    key,
    selected: key === selected,
    label: translate(range ? "StatsRange" + key : names[key]),
  }));
}

function groupPresentation(row, group, catalog) {
  const { snapshot } = row;
  const actor = game.actors.get(snapshot.actorId);
  const user = game.users.get(snapshot.recipientId);
  if (group === "actor")
    return documentEntity(actor, snapshot.actorName, actor?.visible && actor.img);
  if (group === "user") return documentEntity(user, snapshot.recipientName, user?.avatar);
  if (group === "type")
    return snapshot.catalog?.service
      ? { label: translate("CatalogService"), icon: "icons/svg/book.svg" }
      : { label: translate("StatsCustom"), icon: "icons/sundries/scrolls/scroll-bound-gold.webp" };
  if (group === "place")
    return {
      label: snapshot.catalog?.place?.name || translate("StatsNoPlace"),
      icon: snapshot.catalog?.place?.image,
      link: catalog.has(snapshot.catalog?.place?.id) && "catalog:" + snapshot.catalog.place.id,
    };
  const category = snapshot.category ?? snapshot.catalog?.categories?.[0];
  const current = catalog.get(category?.id);
  return {
    label: category?.name || translate("Uncategorized"),
    icon: current?.image || category?.image || CATEGORY_FALLBACK_IMAGE,
    link: current && "catalog:" + current.id,
    color: categoryColor(current ?? category),
  };
}

function breakdown(rows, group, catalog, total, format, colors) {
  const groups = groupedAmounts(rows, (row) => groupIdentity(row, group));
  return groups.map(({ key, row, amount }) => ({
    color: colors.get(group + ":" + key) ?? categoryColor({ id: group + ":" + key }),
    ...groupPresentation(row, group, catalog),
    amount: format(amount),
    width: percentage(amount, groups[0].amount),
    share: percentage(amount, total),
    percent: new Intl.NumberFormat(game.i18n.lang, {
      style: "percent",
      maximumFractionDigits: 2,
    }).format(percentage(amount, total) / 100),
  }));
}

function timeline(rows, calendar, format) {
  const sums = new Map(
    groupedAmounts(rows, (row) => calendar.key(row.time)).map(({ key, amount }) => [key, amount]),
  );
  const max = [...sums.values()].reduce(
    (largest, amount) => (largest > amount ? largest : amount),
    0n,
  );
  const bars = Array.from(calendar.buckets, ([key, date]) => ({
    ...date,
    amount: format(sums.get(key) ?? 0n),
    height: percentage(sums.get(key) ?? 0n, max),
  }));
  return {
    bars,
    maximum: format(max),
    midpoint: format(max, 2n),
    caption: calendar.caption,
  };
}

function pieGradient(categories) {
  let start = 0;
  return (
    "conic-gradient(" +
    categories
      .map(({ color, share }, index) => {
        const end = index === categories.length - 1 ? 100 : Math.min(100, start + share);
        const stop = color + " " + start + "% " + end + "%";
        start = end;
        return stop;
      })
      .join(", ") +
    ")"
  );
}

function groupChoices(visible, filters) {
  const groups = ["category", "type", "place"];
  if (game.user.isGM && !filters.user) groups.push("user");
  if (
    !filters.actor &&
    (game.user.isGM || new Set(visible.map((invoice) => invoice.snapshot.actorId)).size > 1)
  )
    groups.push("actor");
  if (!groups.includes(filters.group)) filters.group = "category";
  if (!groups.includes(filters.pieGroup)) filters.pieGroup = "category";
  return { groups: options(groups, filters.group), pieGroups: options(groups, filters.pieGroup) };
}

function statisticsHeadings(isGM, rewards) {
  if (rewards)
    return {
      total: translate(isGM ? "StatsGiven" : "StatsReceived"),
      time: translate(isGM ? "StatsGivenTime" : "StatsReceivedTime"),
      pie: translate("StatsRewardShare"),
      empty: translate(isGM ? "StatsGivenEmpty" : "StatsReceivedEmpty"),
    };
  return {
    total: translate(isGM ? "StatsCollected" : "StatsSpent"),
    time: translate(isGM ? "StatsCollectionsTime" : "StatsSpendingTime"),
    pie: translate("StatsPaymentShare"),
    empty: translate("StatsEmpty"),
  };
}

export async function statisticsContext(invoices, filters, entries) {
  const visible = visibleHistory(invoices).flatMap(sharedMovements);
  const scoped = statisticsScopes(visible, filters);
  const groups = groupChoices(visible, filters);
  const calendar = statisticsCalendar(scoped.rows, filters);
  const rewards = filters.mode === "rewards";
  return {
    gm: game.user.isGM,
    rewards,
    scopes: scoped.scopes,
    radioName: filters.radioName,
    headings: statisticsHeadings(game.user.isGM, rewards),
    ...groups,
    expanded: Boolean(filters.expanded),
    custom: filters.range === "custom",
    ranges: options(
      ["day", "week", "month", "year", "custom", "lifetime"],
      filters.range === "custom" ? "" : filters.range,
      true,
    ).map((option) => ({ ...option, disabled: option.key === "custom" && !calendar.available })),
    periods: calendar.periods,
    report: calendar,
    ...(await chartContext(filters, entries, calendar, participantColors(visible))),
  };
}

async function chartContext(filters, entries, calendar, colors) {
  const currency = await currencyReport(calendar.rows, filters);
  const ranking = tenderRanking(
    currency.rows,
    currency.selected,
    game.i18n.lang,
    currency.targetKey,
  );
  filters.tender = ranking.selected?.key;
  const tenders = await tenderPresentation(ranking, currency.format, currency.choices);
  const catalog = new Map(entries.map((entry) => [entry.id, entry]));
  const total = ranking.chart?.amount ?? 0n;
  const groupRows = (group) =>
    breakdown(ranking.chartRows, group, catalog, total, currency.format, colors);
  const rankedRows = groupRows(filters.group);
  const shares = filters.group === filters.pieGroup ? rankedRows : groupRows(filters.pieGroup);

  return {
    ...currency.controls,
    resultCount: matchingTransactions(ranking.rows),
    ...tenders,
    breakdownCaption: translate("StatsBreakdownCaption", {
      tender: tenders.chart?.label,
      group: translate(names[filters.group]),
    }),
    timeline: timeline(ranking.chartRows, calendar, currency.format),
    shares,
    gradient: shares.length && pieGradient(shares),
    breakdown: rankedRows,
  };
}

function matchingTransactions(rows) {
  const count = new Set(rows.map((row) => row.transaction)).size;
  return translate(count === 1 ? "FilterTransactionOne" : "FilterTransactions", { count });
}
