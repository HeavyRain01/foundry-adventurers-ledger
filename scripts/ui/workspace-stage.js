import { leavePanel } from "./editor-guard.js";
import { renderPaneNavigation, revealPaneNavigation } from "./pane-navigation.js";
import { pageOf } from "./workspace-navigation-core.js";
import { workspacePanels } from "./workspace-panels.js";
import { translate } from "./dialogs.js";
import { bindWorkspaceSizing } from "./workspace-sizing.js";
import { DIVIDER_WIDTH, paneWidths, widthWeights, focusedLayout } from "./workspace-widths-core.js";

function renderPanes({ controls, panels, show, suspended }, layout, focus, indices) {
  const columnFor = (index) => (indices.includes(index) ? indices.indexOf(index) * 2 + 1 : 0);
  for (const [index, control] of controls.entries()) {
    const column = columnFor(index);
    control.hidden = !column;
    control.style.gridColumn = column;
    control.querySelector("[data-pane-close]").hidden = indices.length < 2;
    control.dataset.instance = layout.panes[index];
    renderPaneNavigation(control, pageOf(layout.panes[index]));
    control.querySelector("[data-pane-swap]").hidden =
      indices.length < layout.columns || layout.columns === 1;
    control
      .querySelector("[data-pane-focus]")
      .setAttribute("aria-pressed", String(index === focus));
  }
  for (const [destination, panel] of panels) {
    const column = columnFor(layout.panes.indexOf(destination));
    const entering = panel.hidden;
    panel.hidden = !column;
    panel.style.gridColumn = column;
    if (!column && !entering && layout.panes.slice(0, layout.columns).includes(destination))
      suspended.add(destination);
    if (!layout.panes.slice(0, layout.columns).includes(destination)) suspended.delete(destination);
    if (column && entering && !suspended.delete(destination)) show(panel);
  }
}

function keepWorkspaceFocus(element, controls, previous, focus, narrow) {
  if (!element.contains(previous)) return;
  if (previous.matches("button:disabled") && previous.closest(".invoices-layout-picker")) {
    element.querySelector(".invoices-layout-picker summary").focus();
    return;
  }
  const narrowButton = element.querySelector(`[data-pane-narrow="${focus}"]`);
  const hidden =
    previous.closest("[hidden]") || (!narrow && previous.matches("[data-pane-narrow]"));
  if (!hidden) return;
  const fallback =
    narrow && narrowButton && !narrowButton.hidden
      ? narrowButton
      : controls[focus].querySelector("[aria-current=true]");
  fallback.focus();
}

function innerWidth(stage) {
  const style = window.getComputedStyle(stage);
  return Math.floor(
    stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
  );
}

const GM_PANE_MINIMUM = 412;

function updateMenu(element, capacity, count) {
  for (const button of element.querySelectorAll("[data-workspace-columns], [data-saved-columns]")) {
    const columns = Number(button.dataset.workspaceColumns ?? button.dataset.savedColumns);
    button.disabled = columns > capacity;
    button.title = button.disabled
      ? translate("LayoutNeedsWidth", {
          width: columns * GM_PANE_MINIMUM + (columns - 1) * DIVIDER_WIDTH,
        })
      : "";
    if (button.dataset.workspaceColumns)
      button.setAttribute("aria-pressed", String(columns === count));
  }
}

function paneCapacity(stageWidth) {
  return Math.max(1, Math.floor((stageWidth + DIVIDER_WIDTH) / (GM_PANE_MINIMUM + DIVIDER_WIDTH)));
}

function renderStage(context, layout, focus, stageWidth, previousSize) {
  const { element, controls, panels, sizing } = context;
  const previous = element.ownerDocument.activeElement;
  sizing.cancel();
  const capacity = paneCapacity(stageWidth);
  const count = Math.min(layout.columns, capacity);
  const start = Math.max(0, focus - count + 1);
  const indices = [...layout.panes.keys()].slice(start, start + count);
  const weights = layout.widths.slice(start, start + count);
  const available = stageWidth - (count - 1) * DIVIDER_WIDTH;
  const widths = count === 1 ? [] : paneWidths(weights, available, GM_PANE_MINIMUM);
  context.widthText.data = translate("AvailablePaneWidth", { width: stageWidth });
  if (previousSize?.capacity === capacity && previousSize.start === start) {
    if (count > 1) sizing.size(widths);
    controls.forEach(revealPaneNavigation);
    return { start, count, capacity };
  }
  const narrow = count < layout.columns;
  element.toggleAttribute("data-workspace-narrow", narrow);
  updateMenu(element, capacity, count);
  renderPanes(context, layout, focus, indices);
  sizing.render(
    widths,
    indices.map((index) => controls[index]),
    panels,
  );
  keepWorkspaceFocus(element, controls, previous, focus, narrow);
  return { start, count, capacity };
}

function revisedWeights({ layout, start }, pixels) {
  const weights = [...layout.widths];
  const previous = weights.slice(start, start + pixels.length);
  weights.splice(start, pixels.length, ...widthWeights(previous, pixels));
  return weights;
}

function observeWidth(stage, read, render) {
  const observer = new ResizeObserver(([entry]) => {
    const current = read();
    const width = Math.floor(entry.contentRect.width);
    if (current && current.width !== width) render(current.layout, current.focus, width, current);
  });
  observer.observe(stage);
  return observer;
}

function projectedLayout({ layout, start, count }) {
  return focusedLayout(layout, start + count - 1, count);
}

function projectionChanged(current, previous) {
  return !previous || current.count !== previous.count || current.start !== previous.start;
}

function bindWidthText(element) {
  // A child-list mutation here invalidates styles throughout the workspace during a drag.
  const text = element.ownerDocument.createTextNode("");
  element.querySelector("[data-available-width]").replaceChildren(text);
  return text;
}

export function bindWorkspaceStage(element, controls, show, commit, renderSelection) {
  const stage = element.querySelector(".invoices-stage");
  let current;
  const sizing = bindWorkspaceSizing(
    stage,
    (pixels) => commit(revisedWeights(current, pixels)),
    GM_PANE_MINIMUM,
  );
  const { context, ensure, loading } = stagePanels(element, stage, controls, sizing, show);
  function render(layout, focus, width = innerWidth(stage), previousSize) {
    for (const key of layout.panes) ensure(key);
    current = { layout, focus, width, ...renderStage(context, layout, focus, width, previousSize) };
    if (projectionChanged(current, previousSize)) renderSelection(projectedLayout(current));
  }
  const observer = observeWidth(stage, () => current, render);
  return {
    render,
    ready: (key) => loading.get(key),
    displayedLayout: () => projectedLayout(current),
    setFocus(index) {
      if (current) current.focus = index;
    },
    destroy() {
      observer.disconnect();
      sizing.destroy();
    },
  };
}

function bindRefresh(controls, panels, show) {
  for (const control of controls)
    control.querySelector("[data-pane-refresh]").onclick = async () => {
      const panel = panels.get(control.dataset.instance);
      if (!(await leavePanel(panel))) return;
      const transaction = panel.querySelector("[data-transaction]");
      if (panel.dataset.managerPanel === "compose" && transaction)
        transaction.dispatchEvent(new Event("invoicesRefresh", { bubbles: true }));
      else show(panel);
    };
}

function stagePanels(element, stage, controls, sizing, show) {
  const { panels, ensure } = workspacePanels(stage);
  bindRefresh(controls, panels, show);
  const widthText = bindWidthText(element);
  const loading = new Map();
  const mount = (panel) => loading.set(panel.dataset.paneKey, show(panel));
  const context = {
    element,
    controls,
    panels,
    sizing,
    show: mount,
    widthText,
    suspended: new Set(),
  };
  return { context, ensure, loading };
}
