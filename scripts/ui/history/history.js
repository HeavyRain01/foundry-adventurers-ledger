import { REPORT_RANGE } from "../../domains/reporting/report-options-core.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { dialog } from "../blocks/dialog/dialogs.js";
import { showHeldInvoices } from "../individual/held-invoices.js";
import { navigateWorkspace } from "../workspace/workspace-layout.js";
import { historyContext } from "./history-context.js";
import { watchHistory } from "./history-refresh.js";
import { LIVE, prepareHistory, presentHistory } from "./history-view.js";

const mounts = new WeakMap();
const DIALOG_WIDTH = 640;

function connect(host, canRespond, actions, active, initial) {
  const panel = host.closest("[data-manager-panel]");
  const pending = Boolean(
    panel?.matches('[data-manager-panel="pending"],[data-manager-panel="invoice"]'),
  );
  const state = {
    host,
    target: host,
    pending,
    actions,
    canRespond,
    trail: [],
    offset: 0,
    range: REPORT_RANGE.LIFETIME,
    requested: panel?.dataset.responseInvoice,
    active: () => host.isConnected && mounts.get(host) === state && active(),
  };
  const view = {
    active: state.active,
    selection: () => state.requested,
    prepare: (query, changed) => prepareHistory(state, query, changed),
    present: (content, query, restore) => presentHistory(state, content, query, restore),
  };

  state.controller = actions.history.connect(view, pending, initial);
  state.refresh = () => state.controller.refresh(LIVE);
  mounts.set(host, state);
  if (panel) delete panel.dataset.responseInvoice;

  return state;
}

function observeUpdates(state) {
  if (!state.active() || state.stop) return;
  state.stop = watchHistory(
    state.host,
    () => state.controller.refresh(LIVE, true),
    state.actions.history.subscribe,
  );
}

export async function mountHistory(target, canRespond, actions, session) {
  if (!session.active()) return;

  const state = mounts.get(target) ?? connect(target, canRespond, actions, session.active);
  const mounted = state.filters ? await state.refresh() : await state.controller.render();

  if (!mounted || !state.active()) return;

  observeUpdates(state);
  await showHeldInvoices(target, actions, () => state.active() && state.query.current());
}

export function releaseHistory(target) {
  mounts.get(target)?.stop?.();
  mounts.delete(target);
}

export async function openResponseHistory(manager, invoiceId, canOpen, source, batch = false) {
  const current = await canOpen(invoiceId, batch);

  if (!current) return ui.notifications.warn(translate("HistoryEntryUnavailable"));

  const { element } = await manager();

  if (!current()) return;

  const panel = await navigateWorkspace(element, "history", undefined, undefined, source);

  if (!panel || !current()) return;

  const state = mounts.get(panel.querySelector("[data-manager-content]"));

  if (!state) {
    panel.dataset.responseInvoice = invoiceId;

    return;
  }

  state.requested = invoiceId;
  state.origin = null;
  await state.controller.refresh();
  observeUpdates(state);
}

async function renderDialog(application, initial, canRespond, actions) {
  const host = application.element;

  releaseHistory(host);

  const state = connect(host, canRespond, actions, () => application.rendered, initial);

  if (!(await state.controller.render()) || !state.active()) return;

  application.setPosition({ height: "auto" });
  observeUpdates(state);
}

export function openHistory(initial, canRespond, actions) {
  const { header } = initial;
  let host;

  return dialog(
    "history",
    translate(header.isGM ? "History" : "MyHistory"),
    historyContext(header, actions.calendar),
    [{ action: "done", label: translate("Close") }],
    {
      classes: ["invoices-dialog"],
      position: { width: DIALOG_WIDTH },
      close: () => releaseHistory(host),
      render: (event, application) => {
        host = application.element;
        observe(renderDialog(application, initial, canRespond, actions));
      },
    },
  );
}
