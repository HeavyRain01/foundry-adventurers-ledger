import { REPORT_GROUP, REPORT_MODE } from "./statistics-filters-core.js";
import { REPORT_RANGE, CURRENCY_DISPLAY } from "../report-options-core.js";
import { reportBounds } from "../report-ranges-core.js";
import { timelineIntervals } from "./statistics-intervals-core.js";
import {
  convertMovements,
  movementCurrency,
} from "../../currencies/conversion/reporting-rates-core.js";
import { tenderRanking } from "./statistics-tenders-core.js";
import {
  confirmedPayments,
  confirmedRewards,
  groupedAmounts,
  groupIdentity,
  percentage,
} from "./statistics-core.js";

function namesFor(invoices, idField, label) {
  return new Map(invoices.map(({ snapshot }) => [snapshot[idField], snapshot[label]]));
}

function scopeRows({ visible, isGM }, filters) {
  const users = namesFor(visible, "recipientId", "recipientName");

  if (!isGM || !users.has(filters.user)) filters.user = "";

  const userRows = visible.filter(
    ({ snapshot }) => !filters.user || snapshot.recipientId === filters.user,
  );
  const actors = namesFor(userRows, "actorId", "actorName");

  if (!actors.has(filters.actor)) filters.actor = "";

  const groups = [REPORT_GROUP.CATEGORY, REPORT_GROUP.TYPE, REPORT_GROUP.PLACE];

  if (isGM && !filters.user) groups.push(REPORT_GROUP.USER);
  if (!filters.actor && (isGM || actors.size > 1)) groups.push(REPORT_GROUP.ACTOR);
  if (!groups.includes(filters.group)) filters.group = REPORT_GROUP.CATEGORY;
  if (!groups.includes(filters.pieGroup)) filters.pieGroup = REPORT_GROUP.CATEGORY;

  return {
    scopes: { users: isGM ? users : null, actors, groups },
    rows: userRows.filter(({ snapshot }) => !filters.actor || snapshot.actorId === filters.actor),
  };
}

function reportPeriod(invoices, filters, clock) {
  const { calendar, available, identity } = clock;

  if (filters.custom?.identity !== identity && filters.range === REPORT_RANGE.CUSTOM)
    filters.range = REPORT_RANGE.LAST_7_DAYS;

  const payments = available ? confirmedPayments(invoices, calendar.eventTime) : [];
  const rewards = available ? confirmedRewards(invoices, calendar.eventTime) : [];
  const earliest = [...payments, ...rewards].reduce(
    (min, row) => Math.min(min, row.time),
    Infinity,
  );
  const bounds = reportBounds(calendar, filters.range, filters.custom, earliest);
  const intervals = timelineIntervals(calendar, bounds, filters.period, filters.plotWidth);

  filters.period = intervals.period;

  const rows = (filters.mode === REPORT_MODE.REWARDS ? rewards : payments).filter(
    (row) =>
      row.time >= bounds.start && row.time < bounds.end && row.time <= (bounds.now ?? Infinity),
  );

  return { rows, period: { ...clock, intervals, bounds } };
}

function currencyRows(rows, filters, { currency, preference }) {
  const { choices, display } = currency;
  const allowed = choices.some((item) => item.key === preference && item.rate && !item.excluded);
  const selected =
    allowed || preference === CURRENCY_DISPLAY.SEPARATE ? preference : CURRENCY_DISPLAY.WORLD;
  const targetKey = selected === CURRENCY_DISPLAY.WORLD ? display : selected;
  const target = choices.find((item) => item.key === targetKey);
  const report = convertMovements(rows, choices, target, filters.tender);

  if (filters.converted && filters.converted.tender === filters.tender) {
    const original =
      !target &&
      rows.find((row) => movementCurrency(row.line, choices)?.key === filters.converted.currency);

    report.selected = target ? report.targetKey : original?.tender;
  }
  filters.converted = target && { tender: report.targetKey, currency: target.key };

  const precision = target ? (target.definition.precision ?? 0) : 2;

  return { report, currency: { choices, display, selected, precision, scale: report.scale } };
}

function groupDetails({ actorName, recipientName, category, catalog }, group) {
  if (group === REPORT_GROUP.ACTOR) return { name: actorName };
  if (group === REPORT_GROUP.USER) return { name: recipientName };
  if (group === REPORT_GROUP.TYPE) return {};

  const record =
    group === REPORT_GROUP.PLACE ? catalog?.place : (category ?? catalog?.categories?.[0]);

  return { name: record?.name, image: record?.image, color: record?.color };
}

function breakdown(ranking, group, { catalog, colors }) {
  const groups = groupedAmounts(ranking.chartRows, (row) => groupIdentity(row, group));

  return groups.map(({ key, row, amount }) => ({
    key,
    amount,
    details: groupDetails(row.snapshot, group),
    current: catalog.get(key),
    color: colors.get(group + ":" + key),
    width: percentage(amount, groups[0].amount),
    share: percentage(amount, ranking.chart.amount),
  }));
}

function tenderSummary({ key, row, amount }) {
  const { kind, label, icon, img, data: item, match, path, sourceId, unit } = row.line;

  return {
    key,
    amount,
    actorId: row.snapshot.actorId,
    line: { kind, label, icon, img: img || item?.img, match, path, sourceId, unit },
  };
}

function chartData(ranking, selected, roster, filters) {
  const { group, pieGroup } = filters;
  const groups = breakdown(ranking, group, roster);
  const sums = groupedAmounts(ranking.chartRows, (row) =>
    selected.starts.findLast((start) => start <= row.time),
  );

  return {
    totals: ranking.all.map(tenderSummary),
    top: ranking.top.length,
    chart: ranking.chart?.key,
    transactions: new Set(ranking.rows.map((row) => row.transaction)).size,
    breakdown: groups,
    shares: group === pieGroup ? groups : breakdown(ranking, pieGroup, roster),
    sums: new Map(sums.map(({ key, amount }) => [key, amount])),
  };
}

/**
 * Project a permission-scoped roster into a single report without changing its input.
 * Times use calendar seconds. Chart amounts are BigInts in units of 1 / currency.scale.
 * Exclude source invoices and Item payloads from the result.
 */
export function statisticsReport(roster, selection, settings) {
  const filters = { ...selection };
  const scoped = scopeRows(roster, filters);
  const { rows, period } = reportPeriod(scoped.rows, filters, settings.clock);
  const { report, currency } = currencyRows(rows, filters, settings);
  const ranking = tenderRanking(report.rows, report.selected, settings.locale, report.targetKey);

  filters.tender = ranking.selected?.key;

  return {
    isGM: roster.isGM,
    filters,
    scopes: scoped.scopes,
    period,
    currency,
    chart: chartData(ranking, period.intervals.selected, roster, filters),
  };
}
