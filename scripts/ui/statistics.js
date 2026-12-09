import { dialog, observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";
import { statisticsContext } from "./statistics-context.js";

import { followHistoryLink, validateHistoryLinks } from "./history-links.js";
import { preserveRadioNavigation } from "../input/native-controls.js";
import { registerCardPane } from "./card-navigation.js";

import { timelineIntervals, intervalSignature } from "../invoices/statistics-periods-core.js";
import { editStatisticsDates } from "./statistics-dates.js";
import { bindTenderPicker } from "./statistics-tender-picker.js";
import { bindTimelinePan } from "./statistics-pan.js";
import { bindCurrencyDisplay } from "./statistics-currency-display.js";
import { rememberReportWidth } from "./statistics-layout-sizing.js";
import { bindReportLayout } from "./statistics-layout.js";
const panes = new WeakMap();
export function refreshCurrencyReports() {
  for (const report of document.querySelectorAll(".invoices-statistics")) {
    report.dispatchEvent(new Event("currencyrefresh", { bubbles: true }));
  }
}
function stateFor(target) {
  if (!panes.has(target))
    panes.set(target, {
      range: "day",
      period: "auto",
      target,
      group: "category",
      mode: "payments",
      radioName: crypto.randomUUID(),
    });
  return panes.get(target);
}

export async function mountStatistics(target, invoices, entries = [], actions = {}) {
  const state = stateFor(target);
  if (state.editing) {
    state.refresh = () => mountStatistics(target, invoices, entries, actions);
    return;
  }
  const revision = Symbol();
  state.revision = revision;
  state.plotWidth = state.measured ?? Math.max(1, target.getBoundingClientRect().width - 92);
  const context = await statisticsContext(invoices, state, entries);
  const body = await renderDialogContent("statistics", {
    ...context,
    showPanels: Boolean(state.layoutDraft || context.tenders?.length),
  });
  if (state.revision !== revision) return;
  const restoreWidth = rememberReportWidth(target);
  target.replaceChildren(body);
  const render = () => mountStatistics(target, invoices, entries, actions);
  body.addEventListener("currencyrefresh", () => observe(render()));
  bindTenderPicker(body, state, render);
  bindCurrencyDisplay(body, target, render);
  bindFilters(body, state, context.report, render);
  bindReportLayout(body, state, render);
  restoreWidth?.();
  observePlot(body, state, context.report, render);
  bindNavigation(target, body, state, render, actions);
  preserveRadioNavigation(body.querySelector(".invoices-statistics-mode"));
}

function bindFilters(body, state, report, render) {
  const target = state.target;
  const edit = () => observe(editStatisticsDates(body, report, state, render));
  body.addEventListener("change", (event) => {
    const field = event.target.closest("[data-stat]");
    if (!field) return;
    const key = field.dataset.stat;
    if (key === "range" && field.value === "custom") {
      field.value = state.range === "custom" ? "custom-active" : state.range;
      edit();
      return;
    }
    state[key] = field.value;
    observe(
      render().then(() =>
        target
          .querySelector(
            key === "mode" ? '[data-stat="mode"]:checked' : '[data-stat="' + key + '"]',
          )
          ?.focus(),
      ),
    );
  });
}

function observePlot(body, state, report, render) {
  state.observer?.disconnect();
  const plot = body.querySelector(".invoices-payment-timeline__plot");
  if (!plot) return;
  bindTimelinePan(plot);
  function measurePlot() {
    if (plot.scrollWidth > plot.clientWidth) plot.tabIndex = 0;
    else plot.removeAttribute("tabindex");
    const width = plot.clientWidth;
    if (!body.isConnected || width <= 0) return;
    state.measured = width;
    if (
      width === Math.round(state.plotWidth) ||
      body.querySelector("[data-pane-divider][data-dragging]")
    )
      return;
    const intervals = timelineIntervals(report.calendar, report.bounds, state.period, width);
    if (!state.editing && report.signature !== intervalSignature(intervals))
      observe(refreshPlot(body, state, render));
  }
  body.addEventListener("pointerup", () => requestAnimationFrame(measurePlot));
  state.observer = new ResizeObserver(measurePlot);
  state.observer.observe(plot);
}

async function refreshPlot(body, state, render) {
  const focused = body.ownerDocument.activeElement;
  const panel = focused.closest("[data-cell]")?.dataset.cell;
  const leading = focused.closest(".invoices-report-row")?.querySelector("[data-cell]")
    ?.dataset.cell;
  const action = focused.dataset.arrange;
  const divider = focused.matches("[data-pane-divider]");
  await render();
  if (body.ownerDocument.activeElement !== body.ownerDocument.body) return;
  if (action && panel)
    state.target
      .querySelector('[data-cell="' + panel + '"] [data-arrange="' + action + '"]')
      ?.focus();
  if (divider && leading)
    state.target
      .querySelector('[data-cell="' + leading + '"]')
      ?.parentElement.querySelector("[data-pane-divider]")
      ?.focus();
}

function bindNavigation(target, body, state, render, actions) {
  observe(validateHistoryLinks(body));
  body.addEventListener("click", (event) => {
    const link = event.target.closest("[data-history-link]");
    if (!link) return;
    const panel = link.closest(".invoices-statistics-share, .invoices-payment-breakdown");
    state.origin =
      (panel ? "." + panel.classList[0] + " " : "") +
      '[data-history-link="' +
      CSS.escape(link.dataset.historyLink) +
      '"]';
    observe(followHistoryLink(link, actions));
  });
  if (!game.user.isGM || !target.matches("[data-manager-content]")) return;
  registerCardPane(target, {
    editing: () => Boolean(state.layoutDraft || state.editing),
    list: render,
    show: async () => {
      await render();
      if (state.origin) target.querySelector(state.origin)?.focus();
    },
  });
}

export function openStatistics(invoices, entries = [], actions = {}) {
  return dialog(
    "statistics",
    translate(game.user.isGM ? "ManagerStatistics" : "MyStatistics"),
    {},
    [{ action: "done", label: translate("Close") }],
    {
      classes: ["invoices-dialog", "invoices-personal-statistics"],
      position: { width: 828 },
      render: (event, app) => {
        const root = app.element.querySelector(".invoices-statistics")?.parentElement;
        if (root) observe(mountStatistics(root, invoices, entries, actions));
      },
    },
  );
}
