import { bindPaneHistory } from "./pane-history.js";
import { MODULE_ID } from "../core/identity.js";
import { observe, translate } from "./dialogs.js";
import { bindLayouts } from "./workspace-picker.js";
import { bindWorkspaceSizing } from "./workspace-sizing.js";
import { storedWorkspace, workspaceWriter } from "./workspace-storage.js";
import { DIVIDER_WIDTH, PANE_MINIMUM, paneWidths, widthWeights } from "./workspace-widths-core.js";

const panes = ["history", "statistics"];
const defaults = { columns: 2, panes, widths: [1, 1], active: "history" };
export const playerLayoutWriter = () => workspaceWriter("playerWorkspaceLayouts");

function bindPlayerSizes(stage, commit) {
  const divider = stage.querySelector("[data-pane-divider]");
  divider.dataset.leading = translate("MyHistory");
  divider.setAttribute(
    "aria-label",
    translate("ResizePanes", {
      leading: translate("MyHistory"),
      trailing: translate("MyStatistics"),
    }),
  );
  const history = stage.querySelector('[data-manager-panel="history"]');
  history.id = MODULE_ID + "-player-history";
  divider.setAttribute("aria-controls", history.id);
  return bindWorkspaceSizing(stage, commit);
}

function renderPlayer(element, stage, sizing, layout) {
  const available = stage.clientWidth - DIVIDER_WIDTH;
  const two = layout.columns === 2 && !window.matchMedia("(max-width: 820px)").matches;
  const active = panes.includes(layout.active) ? layout.active : "history";
  const current = element.ownerDocument.activeElement;
  sizing.cancel();
  for (const [index, name] of panes.entries()) {
    const panel = stage.querySelector('[data-manager-panel="' + name + '"]');
    const tab = element.querySelector('[data-player-view="' + name + '"]');
    panel.hidden = !two && active !== name;
    panel.querySelector("[data-pane-close]").toggleAttribute("hidden", !two);
    panel.style.gridColumn = two ? index * 2 + 1 : 1;
    tab.setAttribute("aria-pressed", String(active === name));
  }
  if (current?.closest("[hidden]"))
    element.querySelector('[data-player-view="' + active + '"]').focus();
  sizing.size(two ? paneWidths(layout.widths, Math.max(2 * PANE_MINIMUM, available)) : []);
  for (const button of element.querySelectorAll("[data-workspace-columns]"))
    button.setAttribute(
      "aria-pressed",
      String(Number(button.dataset.workspaceColumns) === layout.columns),
    );
}

function bindPlayerButtons(element, state, update, resetPane) {
  for (const button of element.querySelectorAll("[data-pane-close]"))
    button.onclick = () => {
      if (button.hidden) return;
      const closed = button.closest("[data-manager-panel]").dataset.managerPanel;
      resetPane(closed);
      const active = panes.find((name) => name !== closed);
      update({ ...state.layout, columns: 1, active });
      element.querySelector(`[data-manager-panel="${active}"]`).focus();
    };
  for (const tab of element.querySelectorAll("[data-player-view]"))
    tab.onclick = () => {
      update({ ...state.layout, active: tab.dataset.playerView });
      element.querySelector('[data-manager-panel="' + tab.dataset.playerView + '"]').focus();
    };
  for (const button of element.querySelectorAll("[data-workspace-columns]"))
    button.onclick = () =>
      update({ ...state.layout, columns: Number(button.dataset.workspaceColumns) });
}

function watchPlayerWidth(stage, refresh) {
  let width = -1;
  const observer = new ResizeObserver(() => {
    if (width === stage.clientWidth) return;
    width = stage.clientWidth;
    refresh();
  });
  observer.observe(stage);
  return observer;
}

export function bindPlayerLedger(element, views, persist) {
  const state = storedWorkspace(panes, defaults, "playerWorkspaceLayouts");
  const stage = element.querySelector(".invoices-stage");
  const sizing = bindPlayerSizes(stage, (pixels) =>
    update({ ...state.layout, widths: widthWeights(state.layout.widths, pixels) }),
  );
  const saved = bindLayouts(element, state, update);
  function update(layout) {
    state.layout = layout;
    refresh();
    persist(state);
  }
  function refresh() {
    renderPlayer(element, stage, sizing, state.layout);
    saved(state.layout);
  }
  bindPlayerButtons(element, state, update, playerHistory(stage));
  for (const panel of stage.querySelectorAll("[data-manager-panel]")) {
    const render = () =>
      observe(views[panel.dataset.managerPanel](panel.querySelector("[data-manager-content]")));
    panel.querySelector("[data-pane-refresh]").onclick = render;
    render();
  }
  const observer = watchPlayerWidth(stage, refresh);
  refresh();
  return () => {
    observer.disconnect();
    sizing.destroy();
  };
}

function playerHistory(stage) {
  const history = bindPaneHistory(stage, [...stage.querySelectorAll("[data-pane-back]")], () => {});
  history.layout(panes);
  return (closed) => {
    history.layout(panes.filter((key) => key !== closed));
    history.layout(panes);
  };
}
