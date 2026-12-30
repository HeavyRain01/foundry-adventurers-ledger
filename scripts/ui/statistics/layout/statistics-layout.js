import { navigateWorkspace } from "../../workspace/workspace-layout.js";
import { MODULE_ID } from "../../../core/identity.js";
import { observe } from "../../../infrastructure/foundry/client-messages.js";
import { defaultReportLayout, readReportLayout, reportRows } from "./statistics-layout-core.js";
import { bindReportSplit, labelReportDivider } from "./statistics-layout-sizing.js";

import { bindPanelDrag } from "./statistics-panel-drag.js";
import { moveControls, updatePanelArrows } from "./statistics-panel-controls.js";

const saved = (state) => readReportLayout(state.preferences.layout());

function clone(body, name) {
  return body.querySelector('[data-layout-template="' + name + '"]').content.cloneNode(true);
}

function makeCell(body, layout, panel, editing, redraw) {
  const chart = body.querySelector('[data-report-panel="' + panel.id + '"]');
  const cell = clone(body, "cell").firstElementChild;

  cell.dataset.cell = panel.id;
  if (editing) {
    const controls = moveControls(body, layout, panel, redraw);

    controls.setAttribute("aria-label", chart.querySelector("h3").textContent.trim());
    cell.append(controls);
  }
  cell.append(chart);
  cell.id = MODULE_ID + "-" + crypto.randomUUID();

  return cell;
}

function fillRow(body, layout, pair, editing, redraw, grid) {
  const row = clone(body, "row").firstElementChild;

  grid.append(row);

  const cells = pair.map((panel) => makeCell(body, layout, panel, editing, redraw));

  row.append(...cells);
  if (cells.length === 1) {
    row.classList.toggle("invoices-report-row--half", pair[0].half);

    return () => {};
  }
  row.classList.add("invoices-report-row--pair");
  if (editing) {
    row.append(clone(body, "sizing"));
    labelReportDivider(row, ...cells);
  }

  return bindReportSplit(row, pair, editing);
}

function focusPanel(body, panelId, action) {
  const cell = body.querySelector('[data-cell="' + panelId + '"]');
  const wanted = cell?.querySelector('[data-arrange="' + action + '"]');

  (wanted && !wanted.disabled ? wanted : cell?.querySelector("button:not(:disabled)"))?.focus();
}

function bindDraftActions(body, state, render, menu) {
  const actions = body.querySelector("[data-layout-actions]");

  if (!actions) return;
  actions.hidden = !state.layoutDraft;
  actions.onclick = (event) => {
    const action = event.target.closest("[data-layout-action]")?.dataset.layoutAction;

    if (!action || state.layoutSaving) return;
    observe(finishDraft(action, state, render, menu));
  };
}

async function finishDraft(action, state, render, menu) {
  if (action === "restore") {
    state.layoutDraft = defaultReportLayout();
    if (!(await render())) return;
    state.target.querySelector('[data-layout-action="restore"]')?.focus();

    return;
  }
  if (action === "save") {
    state.layoutSaving = true;
    state.target.inert = true;
    try {
      await state.preferences.saveLayout(state.layoutDraft);
    } finally {
      state.layoutSaving = false;
      state.target.inert = false;
    }
  }
  delete state.layoutDraft;
  if (!(await render())) return;
  menu?.closest("details").querySelector("summary").focus();
}

export function bindReportLayout(body, state, render) {
  state.clearLayout?.();

  const host = body.closest(".invoices-layout, .invoices-player-ledger");
  const menu = host?.querySelector("[data-arrange-statistics]");

  if (menu) bindLayoutMenu(host, menu, state, render, body);
  bindDraftActions(body, state, render, menu);

  const grid = body.querySelector("[data-report-grid]");

  if (!grid) return;

  const layout = state.layoutDraft ?? saved(state);

  state.clearLayout = bindRows(body, grid, layout, Boolean(state.layoutDraft));
}

function bindRows(body, grid, layout, editing) {
  let cleanups = [];

  function redraw(panelId, action) {
    cleanups.forEach((clear) => clear());

    const old = [...grid.querySelectorAll(":scope > .invoices-report-row")];

    cleanups = reportRows(layout).map((pair) => fillRow(body, layout, pair, editing, redraw, grid));
    old.forEach((row) => row.remove());
    if (editing) updatePanelArrows(grid, layout);
    if (panelId) focusPanel(body, panelId, action);
  }

  redraw();

  const observer = new ResizeObserver(() => updatePanelArrows(grid, layout));

  if (editing) observer.observe(grid);

  const clearDrag =
    editing &&
    bindPanelDrag(grid, layout, redraw, body.querySelector('[data-layout-template="drag"]'));

  return () => {
    if (clearDrag) clearDrag();
    observer.disconnect();
    cleanups.forEach((clear) => clear());
  };
}

function bindLayoutMenu(host, menu, state, render, body) {
  body.addEventListener("ledgerArrange", () => {
    state.layoutDraft ??= saved(state);
    observe(
      render().then(
        (shown) => shown && state.target.querySelector('[data-layout-action="restore"]')?.focus(),
      ),
    );
  });
  menu.onclick = async () => {
    menu.closest("details").open = false;

    const panel = host.matches(".invoices-layout")
      ? await navigateWorkspace(host.closest(".application"), "statistics")
      : host;

    panel
      ?.querySelector(".invoices-statistics")
      ?.dispatchEvent(new Event("ledgerArrange", { bubbles: true }));
  };
}
