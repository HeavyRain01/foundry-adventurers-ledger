import { bindLayouts } from "./workspace-picker.js";
import { storedWorkspace } from "./workspace-storage.js";

const TRANSFER = "application/x-invoices-pane";

function bindPaneDrag(control, index, swap) {
  const handle = control.querySelector("[data-pane-drag]");
  handle.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData(TRANSFER, String(index));
    event.dataTransfer.effectAllowed = "move";
  });
  control.addEventListener("dragover", (event) => {
    if (event.dataTransfer.types.includes(TRANSFER)) event.preventDefault();
  });
  control.addEventListener("drop", (event) => {
    const source = event.dataTransfer.getData(TRANSFER);
    if (!/^[0-2]$/.test(source)) return;
    event.preventDefault();
    swap(Number(source), index);
  });
}

function bindPane(control, index, actions) {
  const select = control.querySelector("[data-pane-destination]");
  select.addEventListener("change", () => actions.assign(index, select.value));
  const width = control.querySelector("[data-pane-width]");
  width.addEventListener("input", () => actions.resize(index, width.valueAsNumber));
  width.addEventListener("change", actions.save);
  control.querySelector("[data-pane-focus]").addEventListener("click", () => actions.focus(index));
  control.querySelector("[data-pane-swap]").addEventListener("click", () => actions.next(index));
  bindPaneDrag(control, index, actions.swap);
}

function renderPanes(stage, controls, layout, focus, narrow, show) {
  const indexes = narrow
    ? [focus]
    : Array.from({ length: layout.columns }, (unused, index) => index);
  stage.style.gridTemplateColumns = indexes
    .map((index) => `minmax(0, ${layout.widths[index]}fr)`)
    .join(" ");
  for (const [index, control] of controls.entries()) {
    const position = indexes.indexOf(index) + 1;
    control.hidden = !position;
    control.style.gridColumn = position;
    control.querySelector("[data-pane-destination]").value = layout.panes[index];
    control.querySelector("[data-pane-width]").value = layout.widths[index];
    control.querySelector("[data-pane-width]").hidden = narrow || layout.columns === 1;
    control.querySelector("[data-pane-swap]").hidden = narrow || layout.columns === 1;
    control
      .querySelector("[data-pane-focus]")
      .setAttribute("aria-pressed", String(index === focus));
  }
  for (const panel of stage.querySelectorAll("[data-manager-panel]")) {
    const index = layout.panes.indexOf(panel.dataset.managerPanel);
    const column = indexes.indexOf(index) + 1;
    const entering = panel.hidden;
    panel.hidden = !column;
    panel.style.gridColumn = column;
    if (column && entering) show(panel);
  }
}

function updateNavigation(element, layout, focus) {
  const names = new Map();
  for (const button of element.querySelectorAll("[data-manager-view]")) {
    names.set(button.dataset.managerView, button.getAttribute("aria-label"));
    button.setAttribute("aria-current", String(button.dataset.managerView === layout.panes[focus]));
  }
  for (const button of element.querySelectorAll("[data-pane-narrow]")) {
    const index = Number(button.dataset.paneNarrow);
    button.hidden = index >= layout.columns || layout.columns === 1;
    button.textContent = names.get(layout.panes[index]);
    button.setAttribute("aria-pressed", String(index === focus));
  }
  element.classList.toggle("invoices-nav-collapsed", Boolean(layout.collapsed));
  element
    .querySelector("[data-workspace-collapse]")
    .setAttribute("aria-expanded", String(!layout.collapsed));
  for (const button of element.querySelectorAll("[data-workspace-columns]"))
    button.setAttribute(
      "aria-pressed",
      String(Number(button.dataset.workspaceColumns) === layout.columns),
    );
}

function paneActions(state, update, activePane, focusPane, save) {
  function swap(first, second) {
    const panes = [...state.layout.panes];
    [panes[first], panes[second]] = [panes[second], panes[first]];
    update({ ...state.layout, panes });
  }
  return {
    assign(index, destination) {
      const previous = state.layout.panes.indexOf(destination);
      if (previous >= 0) return swap(index, previous);
      const panes = [...state.layout.panes];
      panes[index] = destination;
      update({ ...state.layout, panes });
    },
    navigate(destination) {
      const index = state.layout.panes.indexOf(destination);
      if (index >= 0 && index < state.layout.columns) focusPane(index);
      else this.assign(activePane(), destination);
    },
    resize(index, width) {
      state.layout.widths[index] = width;
      update(state.layout, false);
    },
    focus: focusPane,
    next: (index) => swap(index, (index + 1) % state.layout.columns),
    swap,
    save,
  };
}

export function bindWorkspace(element, destinations, show, persist) {
  const state = storedWorkspace(destinations);
  const stage = element.querySelector(".invoices-stage");
  const controls = Array.from(stage.querySelectorAll("[data-pane-controls]"));
  const media = window.matchMedia("(max-width: 820px)");
  let focus = 0;
  function update(layout, save = true) {
    const previouslyFocused = element.ownerDocument.activeElement;
    state.layout = layout;
    focus = Math.min(focus, layout.columns - 1);
    updateNavigation(element, layout, focus);
    renderSavedSelection(layout);
    renderPanes(stage, controls, layout, focus, media.matches, show);
    keepWorkspaceFocus(element, controls, previouslyFocused, focus, media.matches);
    if (save) persist(state);
  }
  const renderSavedSelection = bindLayouts(element, state, update);
  const setFocus = (index) => {
    focus = index;
  };
  const actions = workspaceActions(state, update, () => focus, setFocus, persist);
  bindControls(element, controls, actions);
  const resize = () => update(state.layout, false);
  media.addEventListener("change", resize);
  resize();
  return () => media.removeEventListener("change", resize);
}

function workspaceActions(state, update, activePane, setFocus, persist) {
  const actions = paneActions(
    state,
    update,
    activePane,
    (index) => {
      setFocus(index);
      update(state.layout, false);
    },
    () => persist(state),
  );
  return {
    ...actions,
    columns: (columns) => update({ ...state.layout, columns }),
    collapse: () => update({ ...state.layout, collapsed: !state.layout.collapsed }),
  };
}

function keepWorkspaceFocus(element, controls, previous, focus, narrow) {
  if (!element.contains(previous)) return;
  const narrowButton = element.querySelector(`[data-pane-narrow="${focus}"]`);
  const hidden =
    previous.closest("[hidden]") || (!narrow && previous.matches("[data-pane-narrow]"));
  if (!hidden) return;
  const fallback =
    narrow && !narrowButton.hidden
      ? narrowButton
      : controls[focus].querySelector("[data-pane-destination]");
  fallback.focus();
}

function bindControls(element, controls, actions) {
  controls.forEach((control, index) => bindPane(control, index, actions));
  for (const button of element.querySelectorAll("[data-manager-view]"))
    button.addEventListener("click", () => actions.navigate(button.dataset.managerView));
  for (const button of element.querySelectorAll("[data-workspace-columns]"))
    button.addEventListener("click", () =>
      actions.columns(Number(button.dataset.workspaceColumns)),
    );
  for (const button of element.querySelectorAll("[data-pane-narrow]"))
    button.addEventListener("click", () => actions.focus(Number(button.dataset.paneNarrow)));
  element.querySelector("[data-workspace-collapse]").onclick = actions.collapse;
}
