import { leavePanel } from "./editor-guard.js";
import { paneSessions } from "./pane-history-core.js";
import { rememberPaneControl } from "./pane-return-focus.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
import { pageInstances, pageOf } from "./workspace-navigation-core.js";

const workspaces = new WeakMap();
const views = new WeakMap();

export function visitPane(target, viewId, restore, available = () => true) {
  const panel = target.closest("[data-manager-panel]");

  if (!panel) return;

  const visit = { id: viewId, restore, available };

  views.set(panel, visit);
  workspaces.get(panel.closest(".invoices-stage"))?.visit(panel, visit);
}

function pageKey(panel) {
  return panel.dataset.paneKey ?? panel.dataset.managerPanel;
}

export function bindPaneHistory(stage, buttons, activate) {
  const history = paneSessions();
  const { sessions, keys } = history;
  const panelFor = (key) =>
    stage.querySelector(`[data-pane-key="${key}"],[data-manager-panel="${key}"]`);
  const paint = () =>
    buttons.forEach((button, index) => {
      const session = sessions.get(keys()[index]);

      button.disabled =
        !session?.trail.some((entry) => entry.view?.available() ?? true) || !!session.busy;
    });
  const layout = (active) => {
    history.layout(active, (key) => views.get(panelFor(key)));
    paint();
  };
  const visit = (panel, view) => {
    history.visit(pageKey(panel), view);
    paint();
  };

  rememberPaneControl(stage, (panel) => sessions.get(pageKey(panel)));
  workspaces.set(stage, { visit });
  bindHistoryButtons(buttons, { sessions, keys, activate, panelFor, paint });

  return { layout, assign: history.assign };
}

function bindHistoryButtons(buttons, history) {
  buttons.forEach((button, index) => {
    button.onclick = () =>
      observe(
        goBack(index, history).then(() => {
          if (
            button.hidden ||
            button.closest("[hidden]") ||
            button.ownerDocument.activeElement !== button.ownerDocument.body
          )
            return;

          const next = button.disabled
            ? button.parentElement.querySelector("[aria-current=true], [data-pane-refresh]")
            : button;

          next?.focus();
        }),
      );
  });
}

async function goBack(index, { sessions, keys, activate, panelFor, paint }) {
  const session = sessions.get(keys()[index]);

  if (!session || session.busy) return;

  const last = session.trail.findLastIndex((entry) => entry.view?.available() ?? true);

  if (last < 0) return;

  const { key, view, focus } = session.trail[last];
  const nested = panelFor(session.key)?.querySelector("[data-draft-back]");

  if (nested) return nested.click();
  if (!(await leavePanel(panelFor(session.key)))) return;

  const occupied = keys().filter((instance, slot) => slot !== index);
  const target = occupied.includes(key)
    ? pageInstances(pageOf(key)).find((candidate) => !occupied.includes(candidate))
    : key;

  session.busy = true;
  paint();
  try {
    await activate(index, target);
    if (sessions.get(target) !== session) return;

    const panel = panelFor(target);

    if (view && views.get(panel)?.id !== view.id) await view.restore(panel);
    if (sessions.get(target) !== session) return;
    focus?.(panel);
    session.view = views.get(panel);
    session.trail.splice(last);
  } finally {
    session.busy = false;
    paint();
  }
}
