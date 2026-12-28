import { LISTBOX_COMMAND } from "../../input/navigation-core.js";
import { REPORT_RANGE } from "../../domains/reporting/report-options-core.js";
import { dateFieldCommand } from "../../input/native-controls.js";
import { renderDialogContent } from "../templates/dom.js";
import { translate } from "../dialogs.js";
import { bindDateField, endpointValue, readEndpoint } from "./statistics-date-field.js";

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

function dayInput(calendar, input) {
  const time = readEndpoint(calendar, input.value);

  if (!Number.isFinite(time)) return;

  const { year, month, day } = calendar.parts(time);

  return calendar.at(year, month, day);
}

function applyDates(dialog, report, state) {
  const inputs = Array.from(dialog.querySelectorAll("input"));
  const [start, through] = inputs.map((input) => dayInput(report.calendar, input));
  const index = start === undefined ? 0 : through === undefined || through < start ? 1 : -1;

  if (index >= 0) {
    const input = inputs[index];

    input.setAttribute("aria-invalid", "true");
    input.closest(".invoices-world-date-field").querySelector("[data-error]").textContent =
      translate(through < start ? "StatsReversed" : "StatsInvalidDate");
    input.focus();

    return false;
  }
  state.custom = {
    start,
    through,
    end: report.calendar.addDays(through, 1),
    identity: report.identity,
  };
  state.range = REPORT_RANGE.CUSTOM;

  return true;
}

export async function editStatisticsDates(body, report, state, render) {
  if (state.editing || !report.available) return;
  state.editing = true;

  const content = await editorContent(report);

  if (!body.isConnected) {
    state.editing = false;

    return;
  }

  const dialog = content.firstElementChild;

  (body.querySelector(".invoices-statistics, .invoices-history") ?? body).append(dialog);

  const close = () => closeEditor(dialog, state, render);

  dialog.onkeydown = (event) => {
    if (dateFieldCommand(event) !== LISTBOX_COMMAND.CLOSE) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };
  dialog.oncancel = (event) => {
    event.preventDefault();
    close();
  };
  dialog.querySelector("[data-cancel]").onclick = close;
  dialog.querySelector("[data-apply]").onclick = () => {
    if (applyDates(dialog, report, state)) close();
  };
  activateFields(dialog, report);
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
