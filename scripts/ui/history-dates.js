import { translate } from "./dialogs.js";
import { createdEvent } from "../invoices/history-entries-core.js";
import { reportBounds } from "../invoices/statistics-periods-core.js";
import { calendarProvider, caption } from "./statistics-calendar.js";
import { editStatisticsDates } from "./statistics-dates.js";

export function historyRange(state) {
  const provider = calendarProvider();
  const { calendar, identity, available } = provider;
  const select = state.filters.querySelector('[name="range"]');
  if (state.range === "custom" && state.custom?.identity !== identity) state.range = "lifetime";
  const applied = select.querySelector('[value="applied"]');
  if (applied) applied.remove();
  if (state.range === "custom")
    select.add(
      new Option(caption(calendar, state.custom.start, state.custom.through), "applied"),
      0,
    );
  select.value = state.range === "custom" ? "applied" : state.range;
  for (const option of select.options) option.disabled = !available && option.value !== "lifetime";
  if (state.range === "lifetime") return;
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
  if (select.value !== "custom") {
    state.range = select.value === "applied" ? "custom" : select.value;
    return render();
  }
  const provider = calendarProvider();
  const bounds = reportBounds(
    provider.calendar,
    state.range === "lifetime" ? "day" : state.range,
    state.custom,
  );
  historyRange(state);
  return editStatisticsDates(state.target, { ...provider, bounds }, state, render);
}

export function recordCountLabel({ rows, excluded }) {
  const count = translate(rows.length === 1 ? "FilterRecordOne" : "FilterRecords", {
    count: rows.length,
  });
  return excluded === undefined ? count : translate("HistoryExcluded", { count, excluded });
}
