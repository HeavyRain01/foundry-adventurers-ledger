import { REPORT_RANGE } from "../domains/reporting/report-options-core.js";
import { bindHistoryPane } from "./history-navigation.js";
import { startCopy } from "./history-copy.js";
import { bindHistoryOrder } from "./history-grouping.js";
import { openMassReminder } from "./mass-reminder.js";
import { navigateWorkspace } from "./workspace-layout.js";
import { retryHistoryDelivery } from "./history-delivery.js";
import { historyBreadcrumb, historyPage } from "./history-occurrences.js";
import { changeHistoryRange, updateHistoryFilters } from "./history-dates.js";
import { bindCardBreadcrumb, visitCard } from "./card-navigation.js";
import { observe, translate } from "./dialogs.js";
import { followHistoryLink, validateHistoryLinks } from "./history-links.js";
import {
  historyOrigin,
  refreshOptions,
  visibleHistory,
  restoreFocus,
  rememberLink,
  preserveHistoryPosition,
} from "./history-refresh.js";
import { openReminderForm } from "./status-history.js";
import { sharedControl } from "./shared-reminder.js";
import { scrollColumns, showPartyDocument } from "./party-controls.js";
import { renderDialogContent } from "./templates/dom.js";

import { mountHistoryRows, registerTermPreview } from "./transaction-term-preview.js";

const mountedStates = new WeakMap();

export { visibleHistory } from "./history-refresh.js";

async function render(state, invoiceId, restore) {
  state.requested = invoiceId;

  const revision = ++state.revision;
  const context = historyPage(state, invoiceId);
  const detail = context.record || context.overview;
  const body = await renderDialogContent("history-rows", {
    ...context,
    pending: state.pending,
    caughtUp: state.pending && !state.invoices.length,
    breadcrumb: historyBreadcrumb(detail, state.pending),
  });

  if (detail) bindHistoryBreadcrumb(body, state);
  await validateHistoryLinks(body);
  if (state.revision !== revision) return;
  state.current = detail?.id;
  if (!state.target.closest("[data-manager-content]")?.hidden)
    visitCard(state.target, state.current ?? null);
  updateHistoryFilters(state, context, detail);

  const resume = restore === "live" && preserveHistoryPosition(state);

  mountHistoryRows(state.results, body);
  if (resume) resume();
  else if (restore) restoreFocus(state, restore);
  else if (detail) focusDetail(state);
}

function focusDetail(state) {
  const heading = state.results.querySelector(
    state.pending ? ".invoices-history-heading h2" : "[data-shared-history] h2",
  );

  if (heading) heading.tabIndex = -1;
  (heading ?? state.results.querySelector("[data-card-collection]")).focus();
  state.scroller.scrollTop = 0;
}

function bindHistoryBreadcrumb(body, state) {
  bindCardBreadcrumb(body, {
    ancestor: (invoiceId) => render(state, invoiceId),
    list: () => backToGrid(state),
  });
}

function backToGrid(state) {
  state.origin = null;

  const origin = state.trail.splice(0)[0];

  return render(state, null, origin || { invoiceId: state.current, offset: 0 });
}

async function openRecord(state, invoiceId, button) {
  const shared = state.invoices.find((row) => row.id === invoiceId)?.shared;

  if (state.pending && shared) return state.actions.shared.openById(invoiceId, state.target);
  if (state.pending && !game.user.isGM)
    return state.actions.reopen(invoiceId, undefined, state.target);
  state.offset = state.scroller.scrollTop;

  const origin = historyOrigin(state, invoiceId, button);

  state.origin = null;
  if (shared || state.pending) state.trail = [origin];
  else if (!state.target.closest("[data-manager-panel]")) state.trail.push(origin);
  await render(state, invoiceId);
  if (shared) return;
  if (button?.hasAttribute("data-history-roster") && state.current === invoiceId)
    state.results.querySelector("[data-history-delivery]")?.focus();

  const side = button?.dataset.termMore;

  if (side && state.current === invoiceId)
    state.results.querySelector(`[data-history-term-target="${side}"]`)?.focus();
}

function remind(state, invoice) {
  return openReminderForm(invoice, state.actions, async (next) => {
    state.invoices = state.invoices.map((row) => (row.id === next.id ? next : row));
    if (state.current === invoice.id) await render(state, invoice.id);
  });
}

function activate(state, button) {
  const { historyOpen, historyLink } = button.dataset;

  if (historyLink) {
    rememberLink(state, button, historyLink);

    return followHistoryLink(button, state.actions);
  }
  if (button.hasAttribute("data-mass-remind")) return openMassReminder(state, render);
  if (button.hasAttribute("data-history-retry")) return retryHistoryDelivery(state, button, render);
  if (button.dataset.termMore) return openRecord(state, button.dataset.recordId, button);
  if (button.hasAttribute("data-view-invoice")) return state.actions.reopen(state.current);
  if (historyOpen) return openRecord(state, historyOpen, button);
  if (button.hasAttribute("data-history-clear")) {
    for (const field of state.filters.querySelectorAll("select:not([name=clock],[name=groupBy])"))
      field.value = "";
    state.range = REPORT_RANGE.LIFETIME;
    state.filters.querySelector("select").focus();

    return render(state);
  }
  if (button.hasAttribute("data-history-review"))
    return state.results.querySelector("[data-history-writes]")?.focus();

  const invoice = state.invoices.find((row) => row.id === state.current);

  if (invoice?.shared && button.dataset.partyJournal) return showPartyDocument(button);
  if (invoice?.shared) return sharedControl(state, invoice.shared, button);
  if (button.hasAttribute("data-copy-transaction")) return startCopy(state, button);
  if (!invoice) return;
  if (button.hasAttribute("data-invoice-remind") && game.user.isGM) return remind(state, invoice);
}

function bindHistoryControls(state) {
  const { filters, results } = state;

  results.addEventListener("keydown", scrollColumns);
  bindHistoryOrder(filters, () => observe(render(state)));

  const recovery = filters.querySelector("[data-history-release-locks]");

  recovery?.addEventListener("click", () => observe(state.actions.reservations()));
  filters.onchange = (event) =>
    observe(changeHistoryRange(state, event.target, () => render(state)));
  results.onclick = (event) => {
    const button = event.target.closest("button");

    if (button) return observe(activate(state, button));

    const card = event.target.closest(".invoices-history-record-card");

    if (card && !window.getSelection()?.toString())
      observe(openRecord(state, card.querySelector("[data-history-open]").dataset.historyOpen));
  };
}

export async function fillHistory(element, invoices, canRespond, actions, records) {
  registerTermPreview();

  const filters = element.querySelector("[data-history-filters]");
  const results = element.querySelector("[data-history-results]");
  const scroller =
    element.closest("[data-manager-panel]") || element.closest(".window-content") || element;
  const state = {
    records,
    pending: Boolean(filters.closest("[data-pending-list]")),
    trail: [],
    target: element,
    range: REPORT_RANGE.LIFETIME,
    filters,
    results,
    scroller,
    invoices: visibleHistory(invoices),
    actions,
    canRespond,
    revision: 0,
    offset: 0,
  };

  bindHistoryControls(state);
  mountedStates.set(element, state);
  bindHistoryPane(state, render, backToGrid, openRecord);

  const panel = element.closest('[data-manager-panel="history"]');

  await render(state, panel?.dataset.responseInvoice);
  if (panel) delete panel.dataset.responseInvoice;
}

export async function openResponseHistory(manager, invoiceId, list, source, batch = false) {
  const invoices = await list();

  if (!(batch && game.user.isGM) && !invoices.some((invoice) => invoice.id === invoiceId))
    return ui.notifications.warn(translate("HistoryEntryUnavailable"));

  const { element } = await manager();
  const panel = await navigateWorkspace(element, "history", undefined, undefined, source);

  if (!panel) return;
  panel.dataset.responseInvoice = invoiceId;

  const state = mountedStates.get(panel.querySelector("[data-manager-content]").firstElementChild);

  if (state) {
    delete panel.dataset.responseInvoice;
    state.invoices = invoices;
    await openRecord(state, invoiceId);
  }
}

export async function refreshHistory(element, header, invoices, records, live = false) {
  const state = mountedStates.get(element);

  if (!state) return false;
  invoices = visibleHistory(invoices);
  if (
    live === true &&
    JSON.stringify([state.invoices, state.records]) === JSON.stringify([invoices, records])
  )
    return true;
  refreshOptions(state.filters, header);
  state.records = records;
  state.invoices = visibleHistory(invoices);
  await render(state, state.requested, live ? "live" : state.origin);

  return true;
}
