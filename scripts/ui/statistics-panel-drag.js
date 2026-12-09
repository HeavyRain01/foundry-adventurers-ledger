import { updatePanelArrows } from "./statistics-panel-controls.js";
import { moveReportPanel, reportRows } from "./statistics-layout-core.js";
import { paneWidths, DIVIDER_WIDTH } from "./workspace-widths-core.js";

function previewRow(grid, panels, cells, moving) {
  const row = grid.firstElementChild.cloneNode(false);
  row.removeAttribute("style");
  row.className = "invoices-report-row";
  const pair = panels.length === 2;
  row.classList.toggle("invoices-report-row--pair", pair);
  row.classList.toggle("invoices-report-row--half", !pair && panels[0].half);
  if (pair && grid.clientWidth >= 736) {
    const widths = paneWidths(
      panels.map((panel) => panel.weight),
      grid.clientWidth - DIVIDER_WIDTH,
      360,
    );
    row.style.gridTemplateColumns = widths.map((width) => width + "px").join(" 16px ");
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
function drawDestination(grid, drag, target) {
  if (drag.target === target) return;
  drag.target = target;
  const order = [...drag.layout];
  moveReportPanel(order, drag.source, target);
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
  drawDestination(grid, drag, dest);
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
    const { panelId, source, target } = drag;
    clear();
    moveReportPanel(layout, source, target);
    redraw(panelId, "up");
  };
  return clear;
}
