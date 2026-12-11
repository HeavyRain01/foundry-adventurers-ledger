import { focusControl } from "./schedule-focus.js";
import { appendHistory } from "./revision-history.js";
import { scheduleAtRevision } from "../invoices/schedule-revisions-core.js";
import { dialog, observe, translate } from "./dialogs.js";
import { registerTermPreview } from "./transaction-term-preview.js";
import { historyLookups } from "./history-record.js";
import { followHistoryLink, validateHistoryLinks } from "./history-links.js";
import { visitPane } from "./pane-history.js";
import { visitCard, registerCardPane } from "./card-navigation.js";
import { watchHistory } from "./history-refresh.js";
import { scheduleList, installmentPosition, bindFilters } from "./schedule-list.js";
import { scheduleDetail, scheduleFields } from "./schedule-display.js";
import { renderDialogContent } from "./templates/dom.js";
import { loadLedgerPartials } from "./templates.js";

function confirmAction(record, context, key, run, opener) {
  const issue = key === "issue",
    label = translate(issue ? "ScheduleIssueNow" : "ScheduleCancel");
  const effect = issue
    ? record.timer?.preset === "once"
      ? "ScheduleOnceEffect"
      : record.timer || record.trigger
        ? "ScheduleRepeatEffect"
        : "ScheduleManualEffect"
    : "ScheduleCancelEffect";
  const rows = confirmationRows(context, effect);
  return dialog(
    "history-reference",
    translate(issue ? "ScheduleIssueTitle" : "ScheduleCancelTitle"),
    { label: record.name, rows },
    [
      { action: "back", label: translate("PaneBack"), default: true },
      { action: key, label, callback: () => run(key, record) },
    ],
    { modal: true, close: () => opener.isConnected && opener.focus() },
  );
}

const mounts = new WeakMap();

export function scheduleWorkspace(service, catalog, list, openHistory) {
  return async (target, requested) => {
    registerTermPreview();
    let state = mounts.get(target);
    if (!state) {
      state = schedulePane(target, service, catalog, list, openHistory);
      mounts.set(target, state);
      registerSchedulePane(target, state);
    }
    if (requested) state.id = requested;
    if (!state.editing || requested) await state.render();
    if (!state.watch)
      state.watch = watchHistory(target, () => !state.editing && state.render(null, true));
  };
}

function schedulePane(target, service, catalog, list, openHistory) {
  const state = { id: null, actorId: "", status: "active", type: "all", editing: false, epoch: 0 };
  const run = (key, record) => runAction(service, state, key, record);
  async function edit(record) {
    state.editing = true;
    state.epoch++;
    await catalog.editSchedule(target, record, leave, () => leave(true));
    visitPane(target, "edit:" + record.id, (panel) => {
      const local = mounts.get(panel.querySelector("[data-manager-content]"));
      return local.edit(record.id);
    });
  }
  function leave(toList = false) {
    state.editing = false;
    const recordId = state.id;
    if (toList) state.id = null;
    return state.render(toList ? recordId : "edit");
  }
  state.edit = (scheduleId) => editSchedule(service, scheduleId, edit, state);
  state.render = (focus, refresh) =>
    renderPage({ target, service, catalog, list, state, edit, run, openHistory }, focus, refresh);
  return state;
}
function bindActions(body, { state, render, edit, record, detail, run, openHistory, catalog }) {
  bindFilters(body, state, render);
  body.onclick = (event) => {
    const button =
      event.target.closest("button") ||
      (!window.getSelection()?.toString() &&
        event.target.closest(".invoices-grid-card")?.querySelector("[data-schedule-open]"));
    if (!button) return;
    if (button.dataset.historyLink) return observe(followHistoryLink(button, { catalog }));
    if (
      button.dataset.historyOpen ||
      button.dataset.scheduleRoster ||
      button.dataset.termMore ||
      button.dataset.scheduleOpen
    )
      return navigateSchedule(button, { state, render, openHistory });
    if (button.matches("[data-card-collection]")) {
      state.id = null;
      observe(render(record.id));
      return;
    }
    const key = button.dataset.scheduleAction;
    if (key === "edit") observe(edit(record));
    if (key === "retry") observe(run(key, record));
    if (key === "issue" || key === "cancel")
      observe(confirmAction(record, detail, key, run, button));
  };
}

function confirmationRows(context, effect) {
  return [
    {
      name: translate("ScheduleRecipients"),
      value: context.rows.map((row) => row.title + " · " + row.subtitle).join(", "),
    },
    {
      name: translate("CatalogPrice"),
      value: context.price.map((term) => term.label).join(", ") || "—",
    },
    { name: translate("TransactionSchedule"), value: translate(effect) },
  ];
}

async function renderPage(pane, focus, refresh) {
  const { target, service, catalog, list, state } = pane;
  const epoch = ++state.epoch;
  await loadLedgerPartials();
  const records = await service.list(),
    record = records.find((row) => row.id === state.id);
  const lookup = historyLookups({ catalog });
  const detail = record && scheduleDetail(record, await list(), lookup);
  const context = {
    ...(!detail && scheduleList(records, state, lookup)),
    detail,
    breadcrumb: { collection: translate("Schedules"), current: record?.name },
  };
  const signature = JSON.stringify(context);
  if (refresh && signature === state.signature) return;
  const body = await renderDialogContent("schedules", context);
  if (record) await scheduleHistory(body, record, pane.edit);
  await validateHistoryLinks(body);
  if (epoch !== state.epoch) return;
  state.signature = signature;
  state.editing = false;
  if (refresh) focus = currentFocus(target);
  const restore = refresh && installmentPosition(target);
  target.replaceChildren(body);
  if (restore) restore(body);
  bindActions(body, { ...pane, render: state.render, record, detail });
  visitCard(target, record?.id ?? null);
  focusControl(body, focus);
}

function scheduleHistory(body, record, edit) {
  const host = body.querySelector(".invoices-schedules__detail");
  const versions = record.revisions?.length
    ? record.revisions
    : [{ number: 1, configuration: record }];
  const restore = record.cancelled
    ? null
    : (configuration, number) =>
        edit({ ...scheduleAtRevision(record, number), restoreTarget: record });
  return appendHistory(host, versions, restore, undefined, scheduleFields);
}

function registerSchedulePane(target, state) {
  const show = (scheduleId, focus) => {
    state.id = scheduleId === "grid" ? null : scheduleId;
    return state.render(focus);
  };
  registerCardPane(target, {
    editing: () => state.editing,
    list: () => show("grid"),
    show,
  });
}

function navigateSchedule(button, { state, render, openHistory }) {
  const invoiceId = button.dataset.historyOpen;
  if (invoiceId)
    return observe(openHistory(invoiceId, button.closest("[data-pane-key]").dataset.paneKey));
  state.id =
    button.dataset.scheduleRoster || button.dataset.scheduleOpen || button.dataset.recordId;
  return observe(
    render(button.dataset.scheduleRoster ? "roster" : button.dataset.termMore || "edit"),
  );
}

function currentFocus(target) {
  const focused = document.activeElement;
  if (target.contains(focused)) {
    const { scheduleFilter, scheduleAction, scheduleOpen } = focused.dataset;
    return scheduleFilter || scheduleAction || scheduleOpen;
  }
}

async function editSchedule(service, scheduleId, edit, state) {
  const current = (await service.list()).find((row) => row.id === scheduleId);
  if (current) return edit(current);
  return state.render();
}

async function runAction(service, state, key, record) {
  try {
    const outcome = await service[key](record);
    if (outcome?.warning) ui.notifications.warn(translate(outcome.warning));
    if (outcome?.error) ui.notifications.warn(translate(outcome.error));
  } finally {
    await state.render();
  }
}
