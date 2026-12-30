import { REPORT_RANGE } from "../../domains/reporting/report-options-core.js";
import { bindHistoryPane } from "./history-navigation.js";
import { startCopy } from "./history-copy.js";
import { bindHistoryOrder } from "./history-grouping.js";
import { openMassReminder } from "../notifications/mass-reminder.js";
import { retryHistoryDelivery } from "./history-delivery.js";
import { historyBreadcrumb, historyPage } from "./history-occurrences.js";
import { changeHistoryRange, updateHistoryFilters } from "./history-dates.js";
import { bindCardBreadcrumb, visitCard } from "../workspace/card-navigation.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
import { followHistoryLink, validateHistoryLinks } from "./history-links.js";
import {
  historyOrigin,
  refreshOptions,
  restoreFocus,
  rememberLink,
  preserveHistoryPosition,
} from "./history-refresh.js";
import { openReminderForm } from "../notifications/reminder-form.js";
import { sharedControl } from "../notifications/shared-reminder.js";
import { scrollColumns, showPartyDocument } from "../shared/party-controls.js";
import { renderDialogContent } from "../templates/dom.js";
import { mountHistoryRows, registerTermPreview } from "../compose/transaction-term-preview.js";
import { historyContext } from "./history-context.js";

function render(state, invoiceId, restore) {
  state.requested = invoiceId;

  return state.controller.render(restore);
}

function copySelection(filters, next) {
  for (const select of filters.querySelectorAll("select, [data-history-order]")) {
    const field = next.querySelector(
      select.name ? '[name="' + select.name + '"]' : "[data-history-order]",
    );

    field.value = select.value;
    if (field.selectedIndex < 0) field.selectedIndex = 0;
  }
}

export async function prepareHistory(state, query, changed) {
  const { target, pending, actions } = state;
  const header = changed
    ? await renderDialogContent("history", historyContext(query.header, actions.calendar))
    : target;
  const original = header.querySelector("[data-history-filters]");
  const filters = changed ? original : original.cloneNode(true);

  if (state.query?.current()) copySelection(state.filters, filters);
  else if (!changed) copySelection(original, filters);

  const draft = { ...state, query, filters };
  const context = historyPage(draft, state.requested);
  const detail = context.record || context.overview;
  const body = await renderDialogContent("history-rows", {
    ...context,
    pending,
    caughtUp: pending && !query.header.count,
    breadcrumb: historyBreadcrumb(detail, pending),
  });

  if (detail) bindHistoryBreadcrumb(body, state);
  await validateHistoryLinks(body);

  return { body, header, filters, range: draft.range, context, detail };
}

function bindHistory(state, header) {
  registerTermPreview();
  if (state.host !== header) state.host.replaceChildren(header);
  state.target = header;
  state.filters = header.querySelector("[data-history-filters]");
  state.results = header.querySelector("[data-history-results]");
  state.scroller =
    header.closest("[data-manager-panel]") || header.closest(".window-content") || header;
  bindHistoryControls(state);
  bindHistoryPane(state, render, backToGrid, openRecord);
}

export function presentHistory(state, prepared, query, restore) {
  const { body, header, filters, range, context, detail } = prepared;

  if (!state.filters || !state.query.current()) bindHistory(state, header);
  if (state.filters !== filters) refreshOptions(state.filters, filters);
  state.range = range;
  state.query = query;
  state.current = detail?.id;
  if (!state.target.closest("[data-manager-content]")?.hidden)
    visitCard(state.target, state.current ?? null);
  updateHistoryFilters(state, context, detail);

  const resume = restore === LIVE && preserveHistoryPosition(state);

  mountHistoryRows(state.results, body);
  if (resume) resume();
  else if (restore) restoreFocus(state, restore);
  else if (detail) focusDetail(state);
}

export const LIVE = "live";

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
  if (!state.query.current()) return;

  const shared = state.query.invoice(invoiceId)?.shared;

  if (state.pending && shared) return state.actions.shared.openById(invoiceId, state.target);
  if (state.pending && !game.user.isGM)
    return state.actions.reopen(invoiceId, undefined, state.target);
  state.offset = state.scroller.scrollTop;

  const origin = historyOrigin(state, invoiceId, button);

  state.origin = null;
  if (shared || state.pending) state.trail = [origin];
  else if (!state.target.closest("[data-manager-panel]")) state.trail.push(origin);
  if (!(await render(state, invoiceId)) || shared) return;
  if (button?.hasAttribute("data-history-roster") && state.current === invoiceId)
    state.results.querySelector("[data-history-delivery]")?.focus();

  const side = button?.dataset.termMore;

  if (side && state.current === invoiceId)
    state.results.querySelector(`[data-history-term-target="${side}"]`)?.focus();
}

function remind(state, invoice) {
  return openReminderForm(
    invoice,
    {
      captureGameTime: state.actions.captureGameTime,
      submitReminder: state.actions.reminders.single(invoice.id),
    },
    async () => {
      if (state.requested === invoice.id && state.query.current()) await state.refresh();
    },
  );
}

function activate(state, button) {
  if (!state.query.current()) return;

  const { historyOpen, historyLink } = button.dataset;

  if (historyLink) {
    rememberLink(state, button, historyLink);

    return followHistoryLink(button, state.actions);
  }
  if (button.hasAttribute("data-mass-remind")) return openMassReminder(state);
  if (button.hasAttribute("data-history-retry")) return retryHistoryDelivery(state, button, LIVE);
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

  const invoice = state.query.invoice(state.current);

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
