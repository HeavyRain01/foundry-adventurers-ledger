import { historyGroupId } from "../../domains/reporting/history/history-entries-core.js";
import { BATCH } from "../../domains/transactions/issuance/issuance-core.js";
import { draftDestination } from "./ledger-page.js";
import { MODULE_ID } from "../../core/identity.js";
import { folderJournalKind } from "../../infrastructure/persistence/catalog/foundry-folders.js";
import { isGmJournal } from "../../infrastructure/foundry/journals/foundry-journals.js";
import {
  journalFolderRole,
  SHARED_FLAG,
} from "../../infrastructure/persistence/journals/journal-records-core.js";
import { navigateWorkspace, previewWorkspacePage } from "./workspace-layout.js";
import { openCard } from "./card-navigation.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";

function unavailable() {
  ui.notifications.warn(translate("HistoryEntryUnavailable"));
}

async function openList(manager, catalog, listId) {
  const { element } = await manager();
  const panel = await draftDestination(element, "compose");

  if (!panel) return;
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
  const panel = await navigateWorkspace(element, "history");

  if (!panel) return unavailable();
  panel.dataset.heldTarget = documentId;

  const field = panel.querySelector(`[data-held-id="${documentId}"] input`);

  if (field) {
    delete panel.dataset.heldTarget;
    field.focus();
  }
}

async function route(
  doc,
  role,
  { manager, openOccurrence, catalog, openSchedule, shared },
  folderKind,
) {
  if (!isGmJournal(doc) || !doc.testUserPermission(game.user, "OBSERVER")) return unavailable();
  if (game.user.isGM && doc.getFlag(MODULE_ID, "pendingRoll")) return openHeld(manager, doc.id);
  if (doc.getFlag(MODULE_ID, SHARED_FLAG)) return shared.openById(doc.id);
  if (role === "history") return openOccurrence(doc.id);
  if (!game.user.isGM) return unavailable();
  if (folderKind) {
    const { element } = await manager();

    if (folderJournalKind(game.journal.get(doc.id)) !== folderKind) return unavailable();

    return previewWorkspacePage(element, folderKind === "service" ? "catalog" : "places");
  }
  if (role === "recipients") return openList(manager, catalog, doc.id);
  if (role === "series") return openSchedule(doc.id);
  if (role === "batches")
    return openOccurrence(historyGroupId(BATCH, doc.id, null), undefined, true);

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
