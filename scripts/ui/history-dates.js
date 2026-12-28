import { REPORT_RANGE } from "../domains/reporting/report-options-core.js";
import { translate } from "./dialogs.js";
import { createdEvent } from "../invoices/history-entries-core.js";
import { reportBounds } from "../invoices/statistics-periods-core.js";
import { calendarProvider } from "../infrastructure/foundry/foundry-statistics.js";
import { caption } from "./statistics/statistics-calendar.js";
import { editStatisticsDates } from "./statistics/statistics-dates.js";

export function historyRange(state) {
  const provider = calendarProvider();
  const { calendar, identity, available } = provider;
  const select = state.filters.querySelector('[name="range"]');

  if (state.range === REPORT_RANGE.CUSTOM && state.custom?.identity !== identity)
    state.range = REPORT_RANGE.LIFETIME;

  const applied = select.querySelector('[value="applied"]');

  if (applied) applied.remove();
  if (state.range === REPORT_RANGE.CUSTOM)
    select.add(
      new Option(caption(calendar, state.custom.start, state.custom.through), "applied"),
      0,
    );
  select.value = state.range === REPORT_RANGE.CUSTOM ? "applied" : state.range;
  for (const option of select.options)
    option.disabled = !available && option.value !== REPORT_RANGE.LIFETIME;
  if (state.range === REPORT_RANGE.LIFETIME) return;

  const bounds = reportBounds(calendar, state.range, state.custom);
  const includes = (time) =>
    available && Number.isFinite(time) && time >= bounds.start && time < bounds.end;

  return {
    includesInvoice: (invoice) => includes(calendar.eventTime(createdEvent(invoice) ?? {})),
    includesSchedule: (record) =>
      includes(calendar.eventTime({ worldSeconds: record?.dueSeconds })),
  };
}

export function changeHistoryRange(state, select, render) {
  if (select.name !== "range") return render();
  if (select.value !== REPORT_RANGE.CUSTOM) {
    state.range = select.value === "applied" ? REPORT_RANGE.CUSTOM : select.value;

    return render();
  }

  const provider = calendarProvider();
  const bounds = reportBounds(
    provider.calendar,
    state.range === REPORT_RANGE.LIFETIME ? REPORT_RANGE.LAST_7_DAYS : state.range,
    state.custom,
  );

  historyRange(state);

  return editStatisticsDates(state.target, { ...provider, bounds }, state, render);
}

export function historyCount(total) {
  return translate(total === 1 ? "FilterRecordOne" : "FilterRecords", { count: total });
}

function recordCountLabel({ total, excluded }) {
  const count = historyCount(total);

  return excluded ? translate("HistoryExcluded", { count, excluded }) : count;
}

export function updateHistoryFilters(state, context, detail) {
  const { filters, pending, invoices } = state;

  filters.hidden = Boolean(detail);
  if (detail) return;

  const group = filters.querySelector("[name=groupBy]");

  if (group)
    filters.querySelector("[data-group-value]").textContent = group.selectedOptions[0].label;

  const count = filters.querySelector("[data-filter-count]");

  count.textContent = recordCountLabel(context);
  if (!pending) return;

  const shown = context.total;

  filters.querySelector(".invoices-filter-block").hidden = !invoices.length;
  filters.querySelector("[data-pending-hint]").hidden = !shown;
  if (!context.excluded)
    count.textContent = translate(
      shown !== invoices.length ? "PendingFiltered" : shown === 1 ? "PendingOne" : "PendingTotal",
      { count: shown, total: invoices.length },
    );
}
