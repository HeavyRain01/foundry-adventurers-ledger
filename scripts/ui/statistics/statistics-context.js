import { categoryColor } from "../../core/category-color.js";
import { percentage } from "../../domains/reporting/statistics/statistics-core.js";
import { documentEntity } from "../history-record.js";
import { CATEGORY_FALLBACK_IMAGE } from "../catalog-cards.js";
import { statisticsScopes } from "./statistics-scopes.js";
import { statisticsCalendar } from "./statistics-calendar.js";
import { translate } from "../dialogs.js";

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

function groupPresentation({ key, details, current }, group) {
  if (group === "actor") {
    const actor = game.actors.get(key);
    return documentEntity(actor, details.name, actor?.visible && actor.img);
  }
  if (group === "user") {
    const user = game.users.get(key);
    return documentEntity(user, details.name, user?.avatar);
  }
  if (group === "type")
    return key === "service"
      ? { label: translate("CatalogService"), icon: "icons/svg/book.svg" }
      : { label: translate("StatsCustom"), icon: "icons/sundries/scrolls/scroll-bound-gold.webp" };
  if (group === "place")
    return {
      label: details.name || translate("StatsNoPlace"),
      icon: details.image,
      link: current && "catalog:" + key,
    };
  return {
    label: details.name || translate("Uncategorized"),
    icon: current?.image || details.image || CATEGORY_FALLBACK_IMAGE,
    link: current && "catalog:" + key,
    color: categoryColor({ id: key, color: current ? current.color : details.color }),
  };
}

function breakdown(rows, group, format) {
  const percent = new Intl.NumberFormat(game.i18n.lang, {
    style: "percent",
    maximumFractionDigits: 2,
  });
  return rows.map((row) => ({
    color: row.color ?? categoryColor({ id: group + ":" + row.key }),
    ...groupPresentation(row, group),
    amount: format(row.amount),
    width: row.width,
    share: row.share,
    percent: percent.format(row.share / 100),
  }));
}

function timeline(sums, calendar, format) {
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

export async function statisticsContext(model, state) {
  const { isGM, filters, scopes } = model;
  const calendar = statisticsCalendar(model.period);
  const rewards = filters.mode === "rewards";
  return {
    gm: isGM,
    rewards,
    scopes: statisticsScopes(scopes, filters),
    radioName: state.radioName,
    headings: statisticsHeadings(isGM, rewards),
    groups: options(scopes.groups, filters.group),
    pieGroups: options(scopes.groups, filters.pieGroup),
    expanded: Boolean(state.expanded),
    custom: filters.range === "custom",
    ranges: options(
      ["day", "week", "month", "year", "custom", "lifetime"],
      filters.range === "custom" ? "" : filters.range,
      true,
    ).map((option) => ({ ...option, disabled: option.key === "custom" && !calendar.available })),
    periods: calendar.periods,
    report: calendar,
    ...(await chartContext(model, calendar)),
  };
}

async function chartContext({ filters, chart, currency }, calendar) {
  const { format, controls } = await currencyReport(currency);
  const tenders = await tenderPresentation(chart, filters.tender, format, currency.choices);
  const rankedRows = breakdown(chart.breakdown, filters.group, format);
  const shares =
    filters.group === filters.pieGroup
      ? rankedRows
      : breakdown(chart.shares, filters.pieGroup, format);
  return {
    ...controls,
    resultCount: matchingTransactions(chart.transactions),
    ...tenders,
    breakdownCaption: translate("StatsBreakdownCaption", {
      tender: tenders.chart?.label,
      group: translate(names[filters.group]),
    }),
    timeline: timeline(chart.sums, calendar, format),
    shares,
    gradient: shares.length && pieGradient(shares),
    breakdown: rankedRows,
  };
}

function matchingTransactions(count) {
  return translate(count === 1 ? "FilterTransactionOne" : "FilterTransactions", { count });
}
