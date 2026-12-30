import { JOURNAL_EVENT } from "../../infrastructure/foundry/history-hooks.js";
import { FOLDER_DATA } from "../../infrastructure/persistence/catalog/foundry-folders.js";
import { refreshQuoteFolders } from "../../ui/compose/quotes/quote-picker.js";
import { refreshFolderLists } from "../../ui/catalog/folders/folder-controls.js";
import { playerLauncher } from "../../ui/individual/pending-invoices.js";
import { scheduleHooks } from "../../infrastructure/foundry/schedule-hooks.js";
import { MODULE_ID } from "../../core/identity.js";
import {
  INVOICE_FLAG,
  CATALOG_FLAG,
} from "../../infrastructure/persistence/journals/journal-records-core.js";

import { addLedgerLauncher } from "../../ui/blocks/dialog/dialogs.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";

export function registerHooks(
  { manager, list, changed, responses, ready, calendar, whispers },
  schedules,
) {
  scheduleHooks(schedules.requestScan);
  watchFolderChanges();

  const resumeAlerts = whispers();
  const launcher = bindLauncher(list, manager);

  Hooks.on(JOURNAL_EVENT.CREATE, (document) => observe(changed(document)));
  Hooks.on(JOURNAL_EVENT.UPDATE, (document, updates, options) => {
    if (options?.ledgerMigration) return;
    if (updates.flags?.[MODULE_ID]?.[INVOICE_FLAG]) observe(changed(document));
  });
  Hooks.on("createChatMessage", (message, options, userId) => {
    observe(responses.receive(message, userId));
  });
  Hooks.on("userConnected", (user) => {
    if (user.isGM) observe(responses.catchUp());
  });
  legacyTriggers(calendar, schedules);
  Hooks.once("ready", () =>
    observe(
      ready()
        .then(resumeAlerts)
        .then(launcher.refresh)
        .then(() => schedules.scan()),
    ),
  );
}

function watchFolderChanges() {
  let timer;

  function schedule(options, userId) {
    if (!game.ready || !game.user.isGM || (options?.ledgerFolder && userId === game.user.id))
      return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      refreshFolderLists();
      refreshQuoteFolders();
    }, 100);
  }

  for (const hook of [JOURNAL_EVENT.CREATE, JOURNAL_EVENT.DELETE])
    Hooks.on(hook, (entry, options, userId) => {
      if (entry.getFlag(MODULE_ID, FOLDER_DATA)) schedule(options, userId);
    });
  for (const hook of ["createFolder", "deleteFolder"])
    Hooks.on(hook, (folder, options, userId) => {
      if (folder.type === "JournalEntry") schedule(options, userId);
    });
  Hooks.on("updateFolder", (folder, changes, options, userId) => {
    if (folder.type === "JournalEntry") schedule(options, userId);
  });
  Hooks.on(JOURNAL_EVENT.UPDATE, (entry, changes, options, userId) => {
    if (
      changes.flags?.[MODULE_ID]?.[FOLDER_DATA] ||
      ("folder" in changes && entry.getFlag(MODULE_ID, CATALOG_FLAG))
    )
      schedule(options, userId);
  });
}

function legacyTriggers(calendar, schedules) {
  Hooks.on("calendaria.eventTriggered", (event) => {
    observe(
      calendar.triggered(event, schedules.scan).then((outcome) => {
        if (outcome?.error) ui.notifications.warn(translate(outcome.error));
      }),
    );
  });
}

function bindLauncher(list, manager) {
  const launcher = playerLauncher(list, manager);
  const refresh = () => observe(launcher.refresh());

  for (const name of [
    JOURNAL_EVENT.CREATE,
    JOURNAL_EVENT.UPDATE,
    JOURNAL_EVENT.DELETE,
    "updateActor",
    "updateUser",
    "userConnected",
  ])
    Hooks.on(name, () => {
      if (game.ready && !game.user.isGM) refresh();
    });
  Hooks.on("renderSceneControls", (application, element) => {
    observe(addLedgerLauncher(element, launcher.open).then(launcher.refresh));
  });

  return launcher;
}
