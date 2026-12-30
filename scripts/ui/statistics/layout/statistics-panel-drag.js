import { PANEL_DIRECTION } from "../../../input/navigation-core.js";
import { PANEL_MINIMUM, PANEL_PAIR_MINIMUM, panelColumns } from "./statistics-layout-sizing.js";
import { updatePanelArrows } from "./statistics-panel-controls.js";
import { directionalLayout, moveReportPanel, reportRows } from "./statistics-layout-core.js";
import { paneWidths, DIVIDER_WIDTH } from "../../workspace/workspace-widths-core.js";

function previewRow(grid, panels, cells, moving) {
  const row = grid.firstElementChild.cloneNode(false);

  row.removeAttribute("style");
  row.className = "invoices-report-row";

  const pair = panels.length === 2;

  row.classList.toggle("invoices-report-row--pair", pair);
  row.classList.toggle("invoices-report-row--half", !pair && panels[0].half);
  if (pair && grid.clientWidth >= PANEL_PAIR_MINIMUM) {
    const widths = paneWidths(
      panels.map((panel) => panel.weight),
      grid.clientWidth - DIVIDER_WIDTH,
      PANEL_MINIMUM,
    );

    row.style.gridTemplateColumns = panelColumns(widths);
  }
  for (const panel of panels) {
    const copy = cells.get(panel.id).cloneNode(true);

    copy.removeAttribute("id");
    for (const child of copy.querySelectorAll("[id]")) child.removeAttribute("id");
    copy.classList.toggle("invoices-panel-drop-preview__landing", panel.id === moving);
    row.append(copy);
  }

  return row;
}

function drawDestination(grid, drag, target, split) {
  if (drag.target === target && drag.split === split) return;
  drag.split = split;
  drag.target = target;

  const order = split
    ? directionalLayout(drag.layout, drag.panelId, PANEL_DIRECTION.DOWN, false)
    : [...drag.layout];

  if (!split) moveReportPanel(order, drag.source, target);
  drag.order = order;
  drag.rows.replaceChildren(
    ...reportRows(order).map((pair) => previewRow(grid, pair, drag.cells, drag.panelId)),
  );
  updatePanelArrows(drag.rows, order);
}

function configureTransfer(grid, event, panelId) {
  event.dataTransfer.setData("application/x-invoices-statistics-panel", panelId);
  event.dataTransfer.effectAllowed = "move";

  const blank = grid.ownerDocument.createElement("canvas");

  blank.width = blank.height = 1;
  event.dataTransfer.setDragImage(blank, 0, 0);
}

function startPreview(grid, layout, event, template) {
  const handle = event.target.closest("[draggable=true]");

  if (!handle) return null;

  const cell = handle.closest("[data-cell]");
  const bounds = cell.getBoundingClientRect();
  const overlay = template.content.firstElementChild.cloneNode(true);
  const ghost = overlay.querySelector(".invoices-panel-drop-preview__ghost");
  const cells = new Map(
    [...grid.querySelectorAll("[data-cell]")].map((cell) => [cell.dataset.cell, cell]),
  );
  const panelId = cell.dataset.cell;
  const source = layout.findIndex((panel) => panel.id === panelId);

  configureTransfer(grid, event, panelId);
  ghost.style.width = bounds.width + "px";
  ghost.style.height = bounds.height + "px";
  grid.append(overlay);

  return {
    layout,
    source,
    panelId,
    cells,
    overlay,
    rows: overlay.firstElementChild,
    ghost,
    offsetX: event.clientX - bounds.left,
    offsetY: event.clientY - bounds.top,
  };
}

function updatePreview(grid, drag, event) {
  const target = event.target.closest("[data-cell]");

  if (!target || !drag.cells.has(target.dataset.cell)) {
    delete grid.dataset.previewing;

    return false;
  }

  const dest = drag.layout.findIndex((panel) => panel.id === target.dataset.cell);

  grid.dataset.previewing = "";

  const row = target.parentElement;
  const split =
    grid.clientWidth >= PANEL_PAIR_MINIMUM &&
    row.classList.contains("invoices-report-row--pair") &&
    row.contains(drag.cells.get(drag.panelId)) &&
    event.clientY >= row.getBoundingClientRect().bottom - 40;

  drawDestination(grid, drag, dest, split);

  const bounds = grid.getBoundingClientRect();

  drag.ghost.hidden = false;
  drag.ghost.style.left = event.clientX - bounds.left - drag.offsetX + "px";
  drag.ghost.style.top = event.clientY - bounds.top - drag.offsetY + "px";

  return true;
}

export function bindPanelDrag(grid, layout, redraw, template) {
  let drag;

  function clear() {
    drag?.overlay.remove();
    delete grid.dataset.previewing;
    drag = null;
  }

  grid.ondragstart = (event) => {
    drag = startPreview(grid, layout, event, template);
  };
  grid.ondragover = (event) => {
    if (drag && updatePreview(grid, drag, event)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    }
  };
  grid.ondragleave = (event) => {
    if (!grid.contains(event.relatedTarget)) delete grid.dataset.previewing;
  };
  grid.ondragend = clear;
  grid.ondrop = (event) => {
    if (!drag || !updatePreview(grid, drag, event)) return clear();
    event.preventDefault();

    const { panelId, order } = drag;

    clear();
    layout.splice(0, layout.length, ...order);
    redraw(panelId, PANEL_DIRECTION.UP);
  };

  return clear;
}
