import { LISTBOX_COMMAND } from "../../input/navigation-core.js";
import { REPORT_RANGE } from "../../domains/reporting/report-options-core.js";
import { dateFieldCommand } from "../../input/native-controls.js";
import { renderDialogContent } from "../templates/dom.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { endpointValue } from "../../domains/calendar/dates-core.js";
import { bindDateField } from "./date-field.js";

function fieldContext(calendar, editorId, key, time) {
  const label = translate(key === "from" ? "StatsFrom" : "StatsThrough");

  return {
    id: editorId + "-" + key,
    key,
    label,
    suggestionsLabel: translate("StatsDateSuggestions", { field: label }),
    type: calendar.native ? "date" : "text",
    value: endpointValue(calendar, time),
    showFormat: !calendar.native && !calendar.pick,
    assisted: !calendar.native && !calendar.pick && calendar.suggest !== false,
    format: calendar.formatHint ?? translate("StatsDateFormat"),
    picker: translate("StatsPick", { field: label }),
  };
}

function invalidDate(dialog, { index, reversed }) {
  const input = dialog.querySelectorAll("input")[index];

  input.setAttribute("aria-invalid", "true");
  input.closest(".invoices-world-date-field").querySelector("[data-error]").textContent = translate(
    reversed ? "StatsReversed" : "StatsInvalidDate",
  );
  input.focus();
}

function showEditor(body, report, dialog, { apply, cancel }) {
  (body.querySelector(".invoices-statistics, .invoices-history") ?? body).append(dialog);
  dialog.onkeydown = (event) => {
    if (dateFieldCommand(event) !== LISTBOX_COMMAND.CLOSE) return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  };
  dialog.oncancel = (event) => {
    event.preventDefault();
    cancel();
  };
  dialog.querySelector("[data-cancel]").onclick = cancel;
  dialog.querySelector("[data-apply]").onclick = () => {
    const [from, through] = dialog.querySelectorAll("input");

    apply(from.value, through.value);
  };
  activateFields(dialog, report);
}

export function rangeEditor(body, report, state, render) {
  let dialog;

  return {
    begin() {
      if (state.editing || !report.available) return false;
      state.editing = true;

      return true;
    },
    async prepare() {
      const content = await editorContent(report);

      dialog = content.firstElementChild;
    },
    active: () => body.isConnected,
    show: (actions) => showEditor(body, report, dialog, actions),
    invalid: (problem) => invalidDate(dialog, problem),
    commit(custom) {
      state.custom = custom;
      state.range = REPORT_RANGE.CUSTOM;
    },
    close: () => closeEditor(dialog, state, render),
    release() {
      dialog?.remove();
      state.editing = false;
    },
  };
}

function activateFields(dialog, { calendar, bounds }) {
  const nodes = dialog.querySelectorAll(".invoices-world-date-field");

  nodes.forEach((field, index) =>
    bindDateField(field, calendar, index ? bounds.through : bounds.start, dialog),
  );

  const pane = dialog.parentElement.getBoundingClientRect();

  dialog.showModal();

  const range = dialog
    .closest(".invoices-history")
    ?.querySelector('[name="range"]')
    ?.getBoundingClientRect();
  const left = range
    ? Math.max(pane.left + 16, Math.min(range.left, pane.right - dialog.offsetWidth - 24))
    : pane.left + (pane.width - dialog.offsetWidth) / 2;
  const top = range ? range.bottom + 6 : pane.top + 98;

  dialog.style.left = Math.max(0, Math.min(innerWidth - dialog.offsetWidth, left)) + "px";
  dialog.style.top = Math.max(0, Math.min(innerHeight - dialog.offsetHeight, top)) + "px";
  nodes[0].querySelector("input").focus();
}

function editorContent(report) {
  const editorId = crypto.randomUUID(),
    { calendar, bounds } = report;
  const fields = [
    fieldContext(calendar, editorId, "from", bounds.start),
    fieldContext(calendar, editorId, "through", bounds.through),
  ];
  const hint = translate("StatsDatesHint", {
    calendar: calendar.label ?? translate(calendar.native ? "StatsGregorian" : "StatsCalendar"),
  });

  return renderDialogContent("statistics-dates", { id: editorId, hint, fields });
}

async function closeEditor(dialog, state, render) {
  dialog.close();
  dialog.remove();
  state.editing = false;

  const refresh = state.refresh ?? render;

  delete state.refresh;
  if ((await refresh()) === false) return;
  state.target.querySelector('[data-stat="range"]')?.focus();
}
