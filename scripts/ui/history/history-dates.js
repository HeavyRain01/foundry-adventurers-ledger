import { REPORT_RANGE } from "../../domains/reporting/report-options-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { reportBounds } from "../../domains/reporting/report-ranges-core.js";
import { caption } from "../calendar/date-caption.js";

const APPLIED_RANGE = "applied";

export function historyRange(state) {
  const provider = state.actions.calendar.clock();
  const { calendar, identity, available } = provider;
  const select = state.filters.querySelector('[name="range"]');

  if (state.range === REPORT_RANGE.CUSTOM && state.custom?.identity !== identity)
    state.range = REPORT_RANGE.LIFETIME;

  const applied = select.querySelector('[value="' + APPLIED_RANGE + '"]');

  if (applied) applied.remove();
  if (state.range === REPORT_RANGE.CUSTOM)
    select.add(
      new Option(caption(calendar, state.custom.start, state.custom.through), APPLIED_RANGE),
      0,
    );
  select.value = state.range === REPORT_RANGE.CUSTOM ? APPLIED_RANGE : state.range;
  for (const option of select.options)
    option.disabled = !available && option.value !== REPORT_RANGE.LIFETIME;

  return provider;
}

export function changeHistoryRange(state, select, render) {
  if (select.name !== "range") return render();
  if (select.value !== REPORT_RANGE.CUSTOM) {
    state.range = select.value === APPLIED_RANGE ? REPORT_RANGE.CUSTOM : select.value;

    return render();
  }

  const provider = state.actions.calendar.clock();
  const bounds = reportBounds(
    provider.calendar,
    state.range === REPORT_RANGE.LIFETIME ? REPORT_RANGE.LAST_7_DAYS : state.range,
    state.custom,
  );

  historyRange(state);

  return state.actions.calendar.editRange(state.target, { ...provider, bounds }, state, render);
}

export function historyCount(total) {
  return translate(total === 1 ? "FilterRecordOne" : "FilterRecords", { count: total });
}

function recordCountLabel({ total, excluded }) {
  const count = historyCount(total);

  return excluded ? translate("HistoryExcluded", { count, excluded }) : count;
}

export function updateHistoryFilters(state, context, detail) {
  const { filters, pending, query } = state;
  const total = query.header.count;

  filters.hidden = Boolean(detail);
  if (detail) return;

  const group = filters.querySelector("[name=groupBy]");

  if (group)
    filters.querySelector("[data-group-value]").textContent = group.selectedOptions[0].label;

  const count = filters.querySelector("[data-filter-count]");

  count.textContent = recordCountLabel(context);
  if (!pending) return;

  const shown = context.total;

  filters.querySelector(".invoices-filter-block").hidden = !total;
  filters.querySelector("[data-pending-hint]").hidden = !shown;
  if (!context.excluded)
    count.textContent = translate(
      shown !== total ? "PendingFiltered" : shown === 1 ? "PendingOne" : "PendingTotal",
      { count: shown, total: total },
    );
}
