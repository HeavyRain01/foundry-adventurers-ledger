import { observe } from "./dialogs.js";
import { showInvoiceList } from "./invoice-list.js";
import { entryLayout } from "./player-ledger.js";
import { leavePanel, leavePanels } from "./editor-guard.js";
import { bindPaneHistory } from "./pane-history.js";
import { bindPaneNavigation } from "./pane-navigation.js";
import { cardLayout, pageOf, paneActions } from "./workspace-navigation-core.js";
import { bindCardLayout } from "./card-navigation.js";
import { bindLayouts } from "./workspace-picker.js";
import { bindWorkspaceStage } from "./workspace-stage.js";
import { focusedLayout, withoutPane } from "./workspace-widths-core.js";

const navigation = new WeakMap();

export async function navigateWorkspace(element, destination, exact, eligible, source) {
  const origin = source ?? navigation.get(element)?.activeKey();
  if (!exact && !(await leavePanel(element.querySelector(`[data-pane-key="${origin}"]`)))) return;
  const key = navigation.get(element)?.navigate(destination, exact, eligible, source);
  return element.querySelector(`[data-pane-key="${key}"]`);
}

export async function previewWorkspacePage(element, destination) {
  const panel = element.querySelector(`[data-manager-panel="${destination}"]:not([hidden])`);
  const configured = panel?.dataset.paneKey ?? navigation.get(element)?.configured(destination);
  if (
    !configured &&
    !(await leavePanel(
      element.querySelector(`[data-pane-key="${navigation.get(element)?.activeKey()}"]`),
    ))
  )
    return;
  const key = navigation
    .get(element)
    ?.navigate(destination, configured, undefined, undefined, false);
  return element.querySelector(`[data-pane-key="${key}"]`);
}

export function showPlayerPanes(element) {
  navigation.get(element)?.pending();
  observe(showInvoiceList(element.querySelector('[data-pane-key="pending"]')));
}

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
  bindPaneNavigation(control, async (destination) => {
    if (pageOf(control.dataset.instance) !== destination && !(await actions.leave(index))) return;
    actions.choose(index, destination);
    if (!["pending", "invoice"].includes(destination)) return;
    const stage = control.closest(".invoices-stage");
    const panel = stage.querySelector(`[data-pane-key="${control.dataset.instance}"]`);
    observe(showInvoiceList(panel));
  });
  control.querySelector("[data-pane-focus]").addEventListener("click", () => actions.focus(index));
  control.querySelector("[data-pane-swap]").addEventListener("click", () => actions.next(index));
  bindPaneDrag(control, index, actions.swap);
}

function bindPaneClose(controls, stage, setFocus, update, leave) {
  for (const control of controls) {
    control.querySelector("[data-pane-close]").onclick = async () => {
      const visible = controls.filter((row) => !row.hidden);
      const index = visible.indexOf(control);
      if (visible.length < 2 || index < 0) return;
      if (!(await leave(controls.indexOf(control)))) return;
      const next = withoutPane(stage.displayedLayout(), index);
      const focus = Math.min(index, next.columns - 1);
      setFocus(focus);
      update(next);
      controls[focus].querySelector('[aria-current="true"]').focus();
    };
  }
}

function updateNavigation(element, layout, focus) {
  const row = element.querySelector(".invoices-pane-navigation");
  for (const button of element.querySelectorAll("[data-pane-narrow]")) {
    const index = Number(button.dataset.paneNarrow);
    button.hidden = index >= layout.columns || layout.columns === 1;
    const page = pageOf(layout.panes[index]);
    const label = row.querySelector(`[value="${page}"]`).ariaLabel;
    const repeated =
      layout.panes.slice(0, layout.columns).filter((key) => pageOf(key) === page).length > 1;
    button.textContent = repeated
      ? game.i18n.format("INVOICES.NumberedPage", { name: label, number: index + 1 })
      : label;
    button.setAttribute("aria-pressed", String(index === focus));
  }
  element.classList.toggle("invoices-pane-icons-only", Boolean(layout.collapsed));
  element
    .querySelector("[data-pane-labels]")
    .setAttribute("aria-checked", String(!layout.collapsed));
}

export function bindWorkspace(element, state, show, persist) {
  const controls = Array.from(element.querySelectorAll("[data-pane-controls]"));
  let focus = 0;
  const change = async (layout) => {
    if (await leavePanels(element, layout.panes.slice(0, layout.columns))) update(layout);
  };
  const renderSavedSelection = bindLayouts(element, state, change, () => stage.displayedLayout());
  const commitWidths = (widths) => update({ ...state.layout, widths });
  const stage = bindWorkspaceStage(element, controls, show, commitWidths, renderSavedSelection);
  function update(layout, save = true) {
    state.layout = layout;
    focus = Math.min(focus, layout.columns - 1);
    updateNavigation(element, layout, focus);
    history.layout(layout.panes.slice(0, layout.columns));
    stage.render(layout, focus);
    if (save) persist(state);
  }
  const setFocus = (index) => (focus = index);
  const history = workspaceHistory(element, controls, stage, () => actions);
  const actions = workspaceActions(state, update, () => focus, setFocus, history.assign);
  guardWorkspace(actions, element, state, () => focus, change);
  bindPaneClose(controls, stage, setFocus, update, actions.leave);
  rememberFocusedPane(element, state, setFocus, stage);
  actions.pending = () => update(entryLayout(state.layout), false);
  navigation.set(element, actions);
  bindControls(element, controls, actions);
  bindCardLayout(element, cardLayout(state, actions), (key) => actions.navigate(pageOf(key), key));
  update(state.layout, false);
  return stage.destroy;
}

function workspaceHistory(element, controls, stage, actions) {
  return bindPaneHistory(
    element.querySelector(".invoices-stage"),
    controls.map((control) => control.querySelector("[data-pane-back]")),
    async (index, key) => {
      actions().assign(index, key);
      actions().focus(index);
      await stage.ready(key);
    },
  );
}

function rememberFocusedPane(element, state, setFocus, stage) {
  const track = (event) => {
    const panel = event.target.closest("[data-manager-panel]");
    if (!panel || panel.hidden) return;
    const index = state.layout.panes.indexOf(panel.dataset.paneKey);
    if (index >= 0) {
      setFocus(index);
      stage.setFocus(index);
      updateNavigation(element, state.layout, index);
    }
  };
  element.querySelector(".invoices-stage").addEventListener("focusin", track);
  element.querySelector(".invoices-stage").onpointerdown = track;
}

function workspaceActions(state, update, activePane, setFocus, replacing) {
  const actions = paneActions(
    state,
    update,
    activePane,
    (index) => {
      setFocus(index);
      update(state.layout, false);
    },
    replacing,
  );
  return {
    ...actions,

    collapse: () => update({ ...state.layout, collapsed: !state.layout.collapsed }),
  };
}

function bindControls(element, controls, actions) {
  controls.forEach((control, index) => bindPane(control, index, actions));
  for (const button of element.querySelectorAll("[data-workspace-columns]"))
    button.addEventListener("click", () =>
      actions.columns(Number(button.dataset.workspaceColumns)),
    );
  for (const button of element.querySelectorAll("[data-pane-narrow]"))
    button.addEventListener("click", () => actions.focus(Number(button.dataset.paneNarrow)));
  element.querySelector("[data-pane-labels]").onclick = actions.collapse;
}
function guardWorkspace(actions, element, state, focus, change) {
  actions.configured = (page) =>
    state.layout.panes.slice(0, state.layout.columns).find((key) => pageOf(key) === page);
  actions.activeKey = () => state.layout.panes[focus()];
  actions.leave = (index) =>
    leavePanel(element.querySelector(`[data-pane-key="${state.layout.panes[index]}"]`));
  actions.columns = (count) => change(focusedLayout(state.layout, focus(), count));
}
