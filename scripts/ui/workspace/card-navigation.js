import { leavePanel, currentEditor } from "./editor-guard.js";
import { resolveDraft } from "../compose/draft-dialog.js";
import { observe } from "../../infrastructure/foundry/client-messages.js";
import { visitPane } from "./pane-history.js";

const layouts = new WeakMap();
const panes = new WeakMap();

export function bindCardLayout(element, activate, reveal) {
  layouts.set(element.querySelector(".invoices-stage"), { activate, reveal });
}

export function registerCardPane(source, adapter) {
  panes.set(source, adapter);
}

export function visitCard(source, entryId, available) {
  visitPane(
    source,
    entryId,
    (panel) => {
      const adapter = panes.get(panel.querySelector("[data-manager-content]"));

      return entryId == null ? adapter.list() : adapter.show(entryId);
    },
    available,
  );
}

export async function openCard(source, card, focus) {
  if (!card?.available()) return;

  const panel = source.closest("[data-manager-panel]");

  if (!(await leavePanel(panel)) || !card.available()) return;

  const stage = panel.closest(".invoices-stage");
  const { activate, reveal } = layouts.get(stage);
  const paneAt = (key) =>
    panes.get(stage.querySelector(`[data-pane-key="${key}"] [data-manager-content]`));
  let blocked;
  const route = activate(panel.dataset.paneKey, card.collection, (key) => {
    if (!paneAt(key)?.editing()) return false;
    blocked ??= stage.querySelector(`[data-pane-key="${key}"]`);

    return true;
  });

  if (!route) {
    const origin =
      source.closest("[data-manager-content]") ?? source.querySelector("[data-manager-content]");

    if (blocked && (await resolveDraft(blocked, reveal)) && origin?.isConnected)
      return openCard(origin, card, focus);

    return;
  }

  return paneAt(route)?.show(card.id, focus ?? card.id);
}

export function bindCardBreadcrumb(body, { list, ancestor }) {
  const nav = body.querySelector(".invoices-card-breadcrumb");

  async function followBreadcrumb(action) {
    const nested = nav.closest(".invoices-variation-editor")?.querySelector("[data-draft-back]");

    if (nested) return nested.click();

    const panel = nav.closest("[data-manager-panel]");

    if (currentEditor(panel) && !(await leavePanel(panel))) return;

    return action();
  }

  nav
    .querySelector("[data-card-collection]")
    .addEventListener("click", () => observe(followBreadcrumb(list)));
  for (const button of nav.querySelectorAll("[data-card-ancestor]"))
    button.addEventListener("click", () =>
      observe(followBreadcrumb(() => ancestor(button.dataset.cardAncestor))),
    );
}
