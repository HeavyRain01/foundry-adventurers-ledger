import { sharedScheduleCard } from "../shared/shared-cards.js";
import { STATUS, ALL, RECURRING, scheduleRows } from "./schedule-list-core.js";
import { SCHEDULE_MODE } from "../../domains/scheduling/schedule-options-core.js";
import { documentFilterOptions } from "../blocks/document-filter-options/document-filter-options.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { scheduleCard } from "./schedule-display.js";

const choices = {
  type: {
    [ALL]: "RecipientFilterAll",
    [SCHEDULE_MODE.ONCE]: "ScheduleOnce",
    [RECURRING]: "HistoryTyperecurring",
  },
  status: {
    [ALL]: "RecipientFilterAll",
    [STATUS.ACTIVE]: "ServiceActive",
    [STATUS.CANCELLED]: "ScheduleCancelled",
    [STATUS.COMPLETED]: "ScheduleCompleted",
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
          name: optionId === ALL ? label : translate(name),
          selected: state[key] === optionId,
        })),
      };
    }),
  ];
}

export function scheduleList(records, state, lookup, calendar) {
  const { visible, rosters, hasSchedules } = scheduleRows(records, state);
  const cards = visible.map((record) =>
    record.shared ? sharedScheduleCard(record, calendar) : scheduleCard(record, lookup, calendar),
  );

  return {
    cards,
    filters: scheduleFilters(rosters, state),
    resultCount: translate(cards.length === 1 ? "ScheduleCountOne" : "ScheduleCount", {
      count: cards.length,
    }),
    emptyLabel: translate(hasSchedules ? "ScheduleFilteredEmpty" : "ScheduleEmpty"),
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
