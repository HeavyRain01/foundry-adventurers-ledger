import { MODULE_ID } from "../core/identity.js";
import { SERIES_FLAG, BATCH_FLAG, INVOICE_FLAG } from "../journals/journal-records-core.js";
import { observe } from "./dialogs.js";

export function preserveHistoryPosition({ results, scroller, filters }) {
  const offset = scroller.scrollTop;
  const active = document.activeElement;
  const focused = results.contains(active);
  const controls = (root) => Array.from(root.querySelectorAll("button, [tabindex]"));
  const key = (control) => JSON.stringify(control.dataset);
  const matching = () => controls(results).filter((control) => key(control) === key(active));
  const index = focused ? matching().indexOf(active) : -1;
  return () => {
    if (focused) {
      const next = matching()[index] ?? controls(results)[0] ?? filters.querySelector("select");
      next?.focus({ preventScroll: true });
    }
    scroller.scrollTop = offset;
  };
}

export function watchHistory(element, refresh) {
  let stopped = false;
  const enqueue = queuedRefresh(refresh, () => !stopped);
  const notify = (document) => {
    if ([INVOICE_FLAG, SERIES_FLAG, BATCH_FLAG].some((flag) => document.getFlag(MODULE_ID, flag)))
      request();
  };
  const hooks = ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"].map((event) => [
    event,
    Hooks.on(event, notify),
  ]);
  const interval = window.setInterval(request, 30000);
  function stop() {
    stopped = true;
    window.clearInterval(interval);
    for (const [event, handle] of hooks) Hooks.off(event, handle);
  }
  function request() {
    if (!element.isConnected) return stop();
    if (stopped || element.closest("[hidden]")) return;
    enqueue();
  }
  request();
  return stop;
}

function queuedRefresh(refresh, allowed) {
  let pending = false;
  let running = false;
  async function drain() {
    running = true;
    try {
      while (pending && allowed()) {
        pending = false;
        await refresh();
      }
    } finally {
      running = false;
    }
  }
  return () => {
    pending = true;
    if (!running) observe(drain());
  };
}

export function restoreFocus(state, origin) {
  const controls = state.results.querySelectorAll("[data-history-open], [data-history-link]");
  const matches = Array.from(controls).filter((button) =>
    origin.link
      ? button.dataset.historyLink === origin.link
      : button.dataset.historyOpen === origin.invoiceId,
  );
  const title = matches[origin.index ?? 0];
  const more =
    origin.side &&
    title?.closest("article")?.querySelector(`[data-term-more="${origin.side}"]:not([hidden])`);
  (more || title)?.focus({ preventScroll: true });
  state.scroller.scrollTop = origin.offset ?? state.offset;
}

export function rememberLink(state, button, historyLink) {
  const matches = Array.from(state.results.querySelectorAll("[data-history-link]")).filter(
    (control) => control.dataset.historyLink === historyLink,
  );
  state.origin = {
    link: historyLink,
    index: matches.indexOf(button),
    offset: state.scroller.scrollTop,
  };
}

export function visibleHistory(invoices) {
  return invoices.filter(
    (invoice) => game.user.isGM || invoice.snapshot.recipientId === game.user.id,
  );
}

export function refreshOptions(filters, header) {
  for (const select of filters.querySelectorAll("select")) {
    const selected = select.value;
    const next = header.querySelector('select[name="' + select.name + '"]');
    select.replaceChildren(...next.children);
    select.value = selected;
    if (select.selectedIndex < 0) select.selectedIndex = 0;
  }
}
