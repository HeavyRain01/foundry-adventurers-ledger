import { LIST_RETURNED } from "../individual/invoice-list.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
import { rememberSettlementDetails } from "../shared/party-reset.js";

const POLL_INTERVAL_MS = 30_000;

export function preserveHistoryPosition({ results, scroller, filters }) {
  const offset = scroller.scrollTop;
  const active = document.activeElement;
  const focused = results.contains(active);
  const controls = (root) => Array.from(root.querySelectorAll("button, [tabindex], summary"));
  const restoreDetails = rememberSettlementDetails(results);
  const offsets = Array.from(
    results.querySelectorAll("[data-party-scroll]"),
    (node) => node.scrollLeft,
  );
  const key = (control) => JSON.stringify(control.dataset);
  const matching = () => controls(results).filter((control) => key(control) === key(active));
  const index = focused ? matching().indexOf(active) : -1;

  return () => {
    restoreDetails(results);
    results.querySelectorAll("[data-party-scroll]").forEach((node, index) => {
      if (offsets[index]) node.scrollLeft = offsets[index];
    });
    if (focused) {
      const next = matching()[index] ?? controls(results)[0] ?? filters.querySelector("select");

      next?.focus({ preventScroll: true });
    }
    scroller.scrollTop = offset;
  };
}

export function watchHistory(element, refresh, subscribe) {
  let stopped = false;
  const enqueue = queuedRefresh(refresh, () => !stopped);
  const unsubscribe = subscribe(request);
  const content = element.closest("[data-manager-content]");

  content?.addEventListener(LIST_RETURNED, request);

  const interval = window.setInterval(request, POLL_INTERVAL_MS);

  function stop() {
    if (stopped) return;
    stopped = true;
    window.clearInterval(interval);
    content?.removeEventListener(LIST_RETURNED, request);
    unsubscribe();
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
  const title = matches[origin.index ?? 0] ?? matches[0];
  const more =
    origin.side &&
    title?.closest("article")?.querySelector(`[data-term-more="${origin.side}"]:not([hidden])`);
  const target = more || title || state.filters.querySelector("[data-grid-title]");

  if (target && !target.matches("button")) target.tabIndex = -1;
  target?.focus({ preventScroll: true });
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

export function refreshOptions(filters, header) {
  for (const select of filters.querySelectorAll("select")) {
    const next = header.querySelector('select[name="' + select.name + '"]');
    const selected = next.value;

    select.replaceChildren(...next.children);
    select.value = selected;
    if (select.selectedIndex < 0) select.selectedIndex = 0;
  }
}

export function historyOrigin(state, invoiceId, button) {
  const matches = Array.from(state.results.querySelectorAll("[data-history-open]")).filter(
    (control) => control.dataset.historyOpen === invoiceId,
  );

  return {
    side: button?.dataset.termMore,
    parent: state.current,
    invoiceId,
    index: Math.max(0, matches.indexOf(button)),
    offset: state.offset,
  };
}
