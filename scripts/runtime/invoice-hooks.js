import { playerLauncher } from "../ui/pending-invoices.js";
import { scheduleHooks } from "./world-schedules.js";
import { MODULE_ID } from "../core/identity.js";
import { INVOICE_FLAG } from "../journals/journal-records-core.js";
import { KEY_FLAG } from "../invoices/invoice-vault.js";
import { observe, addLedgerLauncher, translate } from "../ui/dialogs.js";
export function registerHooks(
  { manager, list, changed, responses, ready, shareWith, calendar, whispers },
  schedules,
) {
  scheduleHooks(schedules);
  whispers();
  const launcher = bindLauncher(list, manager);
  Hooks.on("createJournalEntry", (document) => observe(changed(document)));
  Hooks.on("updateJournalEntry", (document, updates) => {
    if (updates.flags?.[MODULE_ID]?.[INVOICE_FLAG]) observe(changed(document));
  });
  Hooks.on("createChatMessage", (message, options, userId) => {
    observe(responses.receive(message, userId));
  });
  Hooks.on("updateUser", (user, updates) => {
    if (game.ready && updates.flags?.[MODULE_ID]?.[KEY_FLAG]) observe(shareWith([user]));
  });
  Hooks.on("userConnected", (user) => {
    if (user.isGM) observe(responses.catchUp());
  });
  legacyTriggers(calendar, schedules);
  Hooks.once("ready", () =>
    observe(
      ready()
        .then(launcher.refresh)
        .then(() => schedules.scan()),
    ),
  );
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
    "createJournalEntry",
    "updateJournalEntry",
    "deleteJournalEntry",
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
