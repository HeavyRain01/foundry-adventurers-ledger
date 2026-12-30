import { SCHEDULE_ACTION } from "./schedule-events.js";
import { STATUS, ALL } from "./schedule-list-core.js";
import { SCHEDULE_MODE } from "../../domains/scheduling/schedule-options-core.js";
import { currentFocus, focusControl } from "./schedule-focus.js";
import { appendHistory } from "../blocks/revision-history/revision-history.js";
import { scheduleAtRevision } from "../../domains/scheduling/schedule-revisions-core.js";
import { dialog } from "../blocks/dialog/dialogs.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { registerTermPreview } from "../compose/transaction-term-preview.js";
import { historyLookups } from "../history/history-references.js";
import { followHistoryLink, validateHistoryLinks } from "../history/history-links.js";
import { visitPane } from "../workspace/pane-history.js";
import { visitCard, registerCardPane } from "../workspace/card-navigation.js";
import { watchHistory } from "../history/history-refresh.js";
import { scheduleList, installmentPosition, bindFilters } from "./schedule-list.js";
import { confirmationRows, scheduleDetail, scheduleFields } from "./schedule-display.js";
import { renderDialogContent } from "../templates/dom.js";
import { loadLedgerPartials } from "../templates/registry.js";

function confirmAction(record, context, key, run, opener) {
  const issue = key === SCHEDULE_ACTION.ISSUE,
    label = translate(issue ? "ScheduleIssueNow" : "ScheduleCancel");
  const effect = issue
    ? record.timer?.preset === SCHEDULE_MODE.ONCE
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

export function scheduleWorkspace(service, catalog, openHistory) {
  return async (target, requested) => {
    registerTermPreview();

    let state = mounts.get(target);

    if (!state) {
      state = schedulePane(target, service, catalog, openHistory);
      mounts.set(target, state);
      registerSchedulePane(target, state);
    }
    if (requested) state.id = requested;
    if (!state.editing || requested) await state.render();
    if (!state.watch)
      state.watch = watchHistory(
        target,
        () => !state.editing && state.render(null, true),
        service.watchHistoryRecords,
      );
  };
}

function schedulePane(target, service, catalog, openHistory) {
  const state = { id: null, actorId: "", status: STATUS.ACTIVE, type: ALL, editing: false };

  function leave(toList = false) {
    state.editing = false;

    const recordId = state.id;

    if (toList) state.id = null;

    return state.render(toList ? recordId : SCHEDULE_ACTION.EDIT);
  }

  const pane = { target, service, catalog, state, openHistory };
  const controller = service.connect({
    selection: () => state.id,
    active: () => target.isConnected && mounts.get(target) === state,
    prepare: (model, refresh) => preparePage(pane, model, refresh),
    present: (prepared, focus, refresh) => presentPage(pane, prepared, focus, refresh),
    notify,
    edit: scheduleEditor(target, catalog, state, leave),
  });

  return Object.assign(state, controller);
}

function scheduleEditor(target, catalog, state, leave) {
  return async function edit(record, active) {
    state.editing = true;
    try {
      await catalog.editSchedule(target, record, leave, () => leave(true), active);
    } catch (error) {
      if (active()) state.editing = false;
      throw error;
    }
    if (!active()) return;
    visitPane(target, "edit:" + record.id, (panel) => {
      const local = mounts.get(panel.querySelector("[data-manager-content]"));

      return local.edit(record.id);
    });
  };
}

function scheduleButton(event) {
  return (
    event.target.closest("button") ||
    (!window.getSelection()?.toString() &&
      event.target.closest(".invoices-grid-card")?.querySelector("[data-schedule-open]"))
  );
}

function bindActions(body, { state, record, detail, openHistory, catalog, service, records }) {
  const { render, edit, run } = state;

  bindFilters(body, state, render);
  body.onclick = (event) => {
    const button = scheduleButton(event);

    if (!button) return;

    const shared = records.find((row) => row.id === button.dataset.scheduleOpen)?.shared;

    if (shared) return observe(service.openShared(shared, button));
    if (button.dataset.historyLink) return observe(followHistoryLink(button, { catalog }));
    if (
      button.matches(
        "[data-history-open], [data-schedule-roster], [data-term-more], [data-schedule-open]",
      )
    )
      return navigateSchedule(button, { state, render, openHistory });
    if (button.matches("[data-card-collection]")) {
      state.id = null;
      observe(render(record.id));

      return;
    }

    const key = button.dataset.scheduleAction;

    if (key === SCHEDULE_ACTION.EDIT) observe(edit(record));
    if (key === SCHEDULE_ACTION.RETRY) observe(run(key, record));
    if (key === SCHEDULE_ACTION.ISSUE || key === SCHEDULE_ACTION.CANCEL)
      observe(confirmAction(record, detail, key, run, button));
  };
}

async function preparePage({ service, catalog, state }, { records, record, invoices }, refresh) {
  await loadLedgerPartials();

  const lookup = { ...historyLookups({ catalog }), dueDate: service.dueDate };
  const calendar = service.scheduleCalendar();
  const detail =
    record && scheduleDetail(record, invoices, lookup, calendar, service.source(record));
  const context = {
    ...(!detail && scheduleList(records, state, lookup, calendar)),
    detail,
    breadcrumb: { collection: translate("Schedules"), current: record?.name },
  };
  const signature = JSON.stringify(context);

  if (refresh && signature === state.signature) return;

  const body = await renderDialogContent("schedules", context);

  if (record) await scheduleHistory(body, record, state.edit);
  await validateHistoryLinks(body);

  return { body, detail, records, record, signature };
}

function presentPage(pane, prepared, focus, refresh) {
  const { target, state } = pane;
  const { body, signature, record } = prepared;

  state.signature = signature;
  state.editing = false;
  if (refresh) focus = currentFocus(target);

  const restore = refresh && installmentPosition(target);

  target.replaceChildren(body);
  if (restore) restore(body);
  bindActions(body, { ...pane, ...prepared });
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
    render(
      button.dataset.scheduleRoster ? "roster" : button.dataset.termMore || SCHEDULE_ACTION.EDIT,
    ),
  );
}

function notify(outcome) {
  if (outcome?.warning) ui.notifications.warn(translate(outcome.warning));
  if (outcome?.error) ui.notifications.warn(translate(outcome.error));
}
