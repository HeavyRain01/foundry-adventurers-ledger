import { panelDirection } from "../../../input/native-controls.js";
import { directionalLayout } from "./statistics-layout-core.js";

export function updatePanelArrows(grid, layout) {
  const stacked = grid.clientWidth < 736;
  for (const cell of grid.querySelectorAll(":scope > .invoices-report-row > [data-cell]")) {
    for (const button of cell.querySelectorAll(".invoices-panel-arrangement__arrows button")) {
      button.disabled = !directionalLayout(
        layout,
        cell.dataset.cell,
        button.dataset.arrange,
        stacked,
      );
    }
  }
}

function resizePanel(panel, action) {
  panel.half = action === "half";
  if (!panel.half) delete panel.breakBefore;
  panel.weight = 1;
}

export function moveControls(body, layout, panel, redraw) {
  const controls = body
    .querySelector('[data-layout-template="controls"]')
    .content.cloneNode(true).firstElementChild;
  const grid = body.querySelector("[data-report-grid]");
  for (const button of controls.querySelectorAll("button")) {
    const action = button.dataset.arrange;
    const resize = action === "half" || action === "full";
    if (resize) button.setAttribute("aria-pressed", String(panel.half === (action === "half")));
    button.onclick = () => {
      if (resize) resizePanel(panel, action);
      else {
        const next = directionalLayout(layout, panel.id, action, grid.clientWidth < 736);
        if (!next) return;
        layout.splice(0, layout.length, ...next);
      }
      redraw(panel.id, action);
    };
  }
  controls.querySelector(".invoices-panel-arrangement__arrows").onkeydown = (event) => {
    const direction = panelDirection(event);
    if (!direction) return;
    event.preventDefault();
    event.stopPropagation();
    controls.querySelector('[data-arrange="' + direction + '"]').click();
  };
  return controls;
}
