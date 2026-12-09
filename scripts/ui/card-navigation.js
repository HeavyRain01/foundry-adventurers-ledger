import { observe, translate } from "./dialogs.js";
import { visitPane } from "./pane-history.js";

const layouts = new WeakMap();
const panes = new WeakMap();

export function bindCardLayout(element, activate) {
  layouts.set(element.querySelector(".invoices-stage"), activate);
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

export function openCard(source, card, focus) {
  if (!card?.available()) return;
  const stage = source.closest(".invoices-stage");
  const activate = layouts.get(stage);
  const paneAt = (key) =>
    panes.get(stage.querySelector(`[data-pane-key="${key}"] [data-manager-content]`));
  const route = activate(
    source.closest("[data-manager-panel]").dataset.paneKey,
    card.collection,
    (key) => paneAt(key)?.editing(),
  );
  if (!route) {
    ui.notifications.warn(translate("CardNavigationDraft"));
    return;
  }
  return paneAt(route)?.show(card.id, focus ?? card.id);
}

export function bindCardBreadcrumb(body, { list, ancestor }) {
  const nav = body.querySelector(".invoices-card-breadcrumb");
  nav.querySelector("[data-card-collection]").addEventListener("click", () => observe(list()));
  for (const button of nav.querySelectorAll("[data-card-ancestor]"))
    button.addEventListener("click", () => observe(ancestor(button.dataset.cardAncestor)));
}
