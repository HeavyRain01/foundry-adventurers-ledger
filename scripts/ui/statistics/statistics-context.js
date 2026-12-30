import { HISTORY_LINK } from "../history/history-reference-core.js";
import {
  REPORT_GROUP,
  REPORT_MODE,
  QUOTE_ORIGIN,
} from "../../domains/reporting/statistics/statistics-filters-core.js";
import { REPORT_RANGE } from "../../domains/reporting/report-options-core.js";
import { categoryColor } from "../../core/category-color.js";
import { percentage } from "../../domains/reporting/statistics/statistics-core.js";
import { documentEntity } from "../history/history-references.js";
import { CATEGORY_FALLBACK_IMAGE } from "../catalog/catalog-cards.js";
import { statisticsScopes } from "./statistics-scopes.js";
import { statisticsCalendar } from "./statistics-calendar.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

import { tenderPresentation } from "./statistics-tenders.js";
import { currencyReport } from "./statistics-currency.js";

const GROUP_LABELS = Object.freeze({
  [REPORT_GROUP.CATEGORY]: "CatalogCategory",
  [REPORT_GROUP.TYPE]: "StatsType",
  [REPORT_GROUP.PLACE]: "CatalogPlace",
  [REPORT_GROUP.USER]: "HistoryUser",
  [REPORT_GROUP.ACTOR]: "Actor",
});

function options(keys, selected, range = false) {
  return keys.map((key) => ({
    key,
    selected: key === selected,
    label: translate(range ? "StatsRange" + key : GROUP_LABELS[key]),
  }));
}

function groupPresentation({ key, details, current }, group) {
  if (group === REPORT_GROUP.ACTOR) {
    const actor = game.actors.get(key);

    return documentEntity(actor, details.name, actor?.visible && actor.img);
  }
  if (group === REPORT_GROUP.USER) {
    const user = game.users.get(key);

    return documentEntity(user, details.name, user?.avatar);
  }
  if (group === REPORT_GROUP.TYPE)
    return key === QUOTE_ORIGIN.SERVICE
      ? { label: translate("CatalogService"), icon: "icons/svg/book.svg" }
      : { label: translate("StatsCustom"), icon: "icons/sundries/scrolls/scroll-bound-gold.webp" };
  if (group === REPORT_GROUP.PLACE)
    return {
      label: details.name || translate("StatsNoPlace"),
      icon: details.image,
      link: current && HISTORY_LINK.CATALOG + key,
    };

  return {
    label: details.name || translate("Uncategorized"),
    icon: current?.image || details.image || CATEGORY_FALLBACK_IMAGE,
    link: current && HISTORY_LINK.CATALOG + key,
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
  const rewards = filters.mode === REPORT_MODE.REWARDS;
  const custom = filters.range === REPORT_RANGE.CUSTOM;

  return {
    gm: isGM,
    rewards,
    scopes: statisticsScopes(scopes, filters),
    radioName: state.radioName,
    headings: statisticsHeadings(isGM, rewards),
    groups: options(scopes.groups, filters.group),
    pieGroups: options(scopes.groups, filters.pieGroup),
    expanded: Boolean(state.expanded),
    custom,
    ranges: options(Object.values(REPORT_RANGE), custom ? "" : filters.range, true).map(
      (option) => ({
        ...option,
        disabled: option.key === REPORT_RANGE.CUSTOM && !calendar.available,
      }),
    ),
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
      group: translate(GROUP_LABELS[filters.group]),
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
