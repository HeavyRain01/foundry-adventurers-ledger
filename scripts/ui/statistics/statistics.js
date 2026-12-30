import {
  REPORT_GROUP,
  REPORT_MODE,
  TIMELINE_PERIOD,
} from "../../domains/reporting/statistics/statistics-filters-core.js";
import { REPORT_RANGE } from "../../domains/reporting/report-options-core.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
import { renderDialogContent } from "../templates/dom.js";
import { statisticsContext } from "./statistics-context.js";

import { followHistoryLink, validateHistoryLinks } from "../history/history-links.js";
import { preserveRadioNavigation } from "../../input/native-controls.js";
import { registerCardPane } from "../workspace/card-navigation.js";

import {
  timelineIntervals,
  intervalSignature,
} from "../../domains/reporting/statistics/statistics-intervals-core.js";
import { bindTenderPicker } from "./statistics-tender-picker.js";
import { bindTimelinePan } from "./statistics-pan.js";
import { bindCurrencyDisplay, CURRENCY_REFRESH } from "./statistics-currency-display.js";
import { rememberReportWidth } from "./layout/statistics-layout-sizing.js";
import { bindReportLayout } from "./layout/statistics-layout.js";

const panes = new WeakMap();

export function refreshCurrencyReports() {
  for (const report of document.querySelectorAll(".invoices-statistics")) {
    report.dispatchEvent(new Event(CURRENCY_REFRESH, { bubbles: true }));
  }
}

function stateFor(target) {
  if (!panes.has(target))
    panes.set(target, {
      range: REPORT_RANGE.LAST_7_DAYS,
      period: TIMELINE_PERIOD.AUTO,
      target,
      group: REPORT_GROUP.CATEGORY,
      mode: REPORT_MODE.PAYMENTS,
      radioName: crypto.randomUUID(),
    });

  return panes.get(target);
}

export function mountStatistics(target, host, actions, session) {
  const state = stateFor(target);
  const refresh = Boolean(state.controller);

  state.preferences = host.preferences;
  state.actions = actions;
  state.controller ??= host.connect({
    active: () =>
      target.isConnected && panes.get(target) === state && !state.editing && session.active(),
    prepare: (model) => prepareReport(model, state),
    present: (content, filters) => {
      showReport(content, Object.assign(state, filters));
      session.resize?.();
    },
  });
  if (state.editing) {
    state.refresh = () => renderReport(state, true);

    return;
  }

  return renderReport(state, refresh);
}

function renderReport(state, refresh = false) {
  const { range, custom, period, mode, user, actor, group, pieGroup, tender, converted } = state;
  const plotWidth = state.measured ?? Math.max(1, state.target.getBoundingClientRect().width - 92);

  return state.controller.render(
    { range, custom, period, mode, user, actor, group, pieGroup, tender, converted, plotWidth },
    refresh,
  );
}

async function prepareReport(model, state) {
  const context = await statisticsContext(model, state);
  const body = await renderDialogContent("statistics", {
    ...context,
    showPanels: Boolean(state.layoutDraft || context.tenders?.length),
  });

  return { body, report: context.report };
}

function showReport({ body, report }, state) {
  const { target, actions } = state;
  const restoreWidth = rememberReportWidth(target);

  target.replaceChildren(body);

  const render = () => renderReport(state);

  body.addEventListener(CURRENCY_REFRESH, () => observe(render()));
  bindTenderPicker(body, state, render);
  bindCurrencyDisplay(body, target, render, state.preferences.saveDisplay);
  bindFilters(body, state, report, render);
  bindReportLayout(body, state, render);
  restoreWidth?.();
  observePlot(body, state, report, render);
  bindNavigation(target, body, state, render, actions);
  preserveRadioNavigation(body.querySelector(".invoices-statistics-mode"));
}

function bindFilters(body, state, report, render) {
  const target = state.target;
  const edit = () => observe(state.actions.calendar.editRange(body, report, state, render));

  body.addEventListener("change", (event) => {
    const field = event.target.closest("[data-stat]");

    if (!field) return;

    const key = field.dataset.stat;

    if (key === "range" && field.value === REPORT_RANGE.CUSTOM) {
      field.value = state.range === REPORT_RANGE.CUSTOM ? "custom-active" : state.range;
      edit();

      return;
    }
    state[key] = field.value;
    observe(
      render().then(
        (shown) =>
          shown &&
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

  if (!(await render())) return;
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
      if (!(await render())) return;
      if (state.origin) target.querySelector(state.origin)?.focus();
    },
  });
}

export function releaseStatistics(target) {
  const state = panes.get(target);

  if (!state) return;
  panes.delete(target);
  state.observer?.disconnect();
  state.clearLayout?.();
}
