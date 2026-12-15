import { MODULE_ID } from "../core/identity.js";
import { folderJournalKind } from "../catalog/foundry-folders.js";
import { isGmJournal } from "../journals/foundry-journals.js";
import { journalFolderRole } from "../journals/journal-records-core.js";
import { navigateWorkspace, previewWorkspacePage } from "./workspace-layout.js";
import { openCard } from "./card-navigation.js";
import { openResponseHistory } from "./history-view.js";
import { observe, translate } from "./dialogs.js";

function unavailable() {
  ui.notifications.warn(translate("HistoryEntryUnavailable"));
}

async function openList(manager, catalog, listId) {
  const { element } = await manager();
  const clean = (paneKey) => !element.querySelector(`[data-pane-key="${paneKey}"] [data-draft]`);
  const panel = navigateWorkspace(element, "compose", undefined, clean);
  if (!panel) return ui.notifications.warn(translate("CardNavigationDraft"));
  await catalog.mountComposer(panel.querySelector("[data-manager-content]"));
  const select = panel.querySelector("[data-saved-list]");
  if (!select) return unavailable();
  select.focus();
  select.value = listId;
  if (select.value !== listId) return unavailable();
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

async function openHeld(manager, documentId) {
  const { element } = await manager();
  const panel = navigateWorkspace(element, "history");
  if (!panel) return unavailable();
  panel.dataset.heldTarget = documentId;
  const field = panel.querySelector(`[data-held-id="${documentId}"] input`);
  if (field) {
    delete panel.dataset.heldTarget;
    field.focus();
  }
}

async function route(doc, role, { manager, list, catalog, openSchedule }, folderKind) {
  if (!isGmJournal(doc) || !doc.testUserPermission(game.user, "OBSERVER")) return unavailable();
  if (game.user.isGM && doc.getFlag(MODULE_ID, "pendingRoll")) return openHeld(manager, doc.id);
  if (role === "history") return openResponseHistory(manager, doc.id, list);
  if (!game.user.isGM) return unavailable();
  if (folderKind) {
    const { element } = await manager();
    if (folderJournalKind(game.journal.get(doc.id)) !== folderKind) return unavailable();
    return previewWorkspacePage(element, folderKind === "service" ? "catalog" : "places");
  }
  if (role === "recipients") return openList(manager, catalog, doc.id);
  if (role === "series") return openSchedule(doc.id);
  if (role === "batches")
    return openResponseHistory(
      manager,
      JSON.stringify(["batch", doc.id, null]),
      list,
      undefined,
      true,
    );
  const card = catalog.card(doc.id);
  if (!card?.available()) return unavailable();
  const ledger = await manager();
  const source = ledger.element.querySelector(
    "[data-manager-panel]:not([hidden]) [data-manager-content]",
  );
  if (source) return openCard(source, card);
  return unavailable();
}

export function registerJournalNavigation(actions) {
  const bound = new WeakSet();
  Hooks.on("renderJournalDirectory", (application, element) => {
    if (bound.has(element) || application.collection !== game.journal) return;
    bound.add(element);
    element.addEventListener(
      "click",
      (event) => {
        const row = event.target
          .closest('[data-action="activateEntry"]')
          ?.closest("[data-entry-id]");
        if (!row) return;
        const doc = game.journal.get(row.dataset.entryId);
        const flags = doc?.flags[MODULE_ID];
        const role = journalFolderRole(flags);
        const folderKind = !role && game.user.isGM && folderJournalKind(doc);
        if ((!role && !folderKind) || role === "reservations") return;
        event.stopImmediatePropagation();
        event.preventDefault();
        observe(route(doc, role, actions, folderKind));
      },
      true,
    );
  });
}
