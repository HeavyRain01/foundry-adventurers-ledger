import { sharedScheduleCard } from "./shared-cards.js";
import { groupQuotes } from "../invoices/issuance-core.js";
import { documentFilterOptions } from "./document-filter-options.js";
import { observe, translate } from "./dialogs.js";
import { scheduleCard } from "./schedule-display.js";
const choices = {
  type: { all: "RecipientFilterAll", once: "ScheduleOnce", recurring: "HistoryTyperecurring" },
  status: {
    all: "RecipientFilterAll",
    active: "ServiceActive",
    cancelled: "ScheduleCancelled",
    completed: "ScheduleCompleted",
  },
};
function scheduleFilters(rosters, state) {
  const actors = documentFilterOptions(rosters.flat(), "actorId", "actorName", game.actors);
  if (state.actorId && !actors.some((actor) => actor.id === state.actorId))
    actors.push({ id: state.actorId, name: game.actors.get(state.actorId)?.name ?? state.actorId });
  const actor = {
    key: "actorId",
    label: translate("Actor"),
    options: [{ id: "", name: translate("Actor") }, ...actors].map((option) => ({
      ...option,
      selected: option.id === state.actorId,
    })),
  };
  return [
    actor,
    ...Object.entries(choices).map(([key, values]) => {
      const label = translate(key === "type" ? "ScheduleFilterType" : "Status");
      return {
        key,
        label,
        options: Object.entries(values).map(([optionId, name]) => ({
          id: optionId,
          name: optionId === "all" ? label : translate(name),
          selected: state[key] === optionId,
        })),
      };
    }),
  ];
}
export function scheduleList(records, state, lookup) {
  const schedules = records.filter(
    (record) =>
      !(record.timer?.preset === "once" && record.timer.due === null && !record.cancelled),
  );
  const rosters = schedules.map(groupQuotes);
  const cards = schedules
    .filter((record, index) => {
      const type = record.timer?.preset === "once" ? "once" : "recurring";
      const status = record.cancelled
        ? "cancelled"
        : record.completed || record.timer?.due === null
          ? "completed"
          : "active";
      return (
        (state.status === "all" || state.status === status) &&
        (state.type === "all" || state.type === type) &&
        (!state.actorId || rosters[index].some((pair) => pair.actorId === state.actorId))
      );
    })
    .map((record) => (record.shared ? sharedScheduleCard(record) : scheduleCard(record, lookup)));
  return {
    cards,
    filters: scheduleFilters(rosters, state),
    resultCount: translate(cards.length === 1 ? "ScheduleCountOne" : "ScheduleCount", {
      count: cards.length,
    }),
    emptyLabel: translate(schedules.length ? "ScheduleFilteredEmpty" : "ScheduleEmpty"),
  };
}

export function installmentPosition(body) {
  const list = body.querySelector("[data-installments]");
  if (!list) return;
  const panel = body.closest("[data-manager-panel]");
  const scroll = list.scrollTop,
    top = panel?.scrollTop;
  const expanded = new Map(
    Array.from(list.querySelectorAll("details"), (row) => [row.dataset.installment, row.open]),
  );
  return (target, invoiceId) => {
    const next = target.querySelector("[data-installments]");
    if (!next) return;
    for (const row of next.querySelectorAll("details"))
      if (expanded.has(row.dataset.installment)) row.open = expanded.get(row.dataset.installment);
    next.scrollTop = scroll;
    const parent = target.closest("[data-manager-panel]");
    if (parent && top != null) parent.scrollTop = top;
    if (invoiceId)
      next
        .querySelector('[data-history-open="' + CSS.escape(invoiceId) + '"]')
        ?.focus({ preventScroll: true });
  };
}

export function bindFilters(body, state, render) {
  body.onchange = (event) => {
    const key = event.target.dataset.scheduleFilter;
    if (key) {
      state[key] = event.target.value;
      observe(render(key));
    }
  };
}
