import { scheduleHooks } from "./world-schedules.js";
import { MODULE_ID } from "../core/identity.js";
import { INVOICE_FLAG } from "../journals/journal-records-core.js";
import { KEY_FLAG } from "../invoices/invoice-vault.js";
import { observe, addLedgerLauncher, translate } from "../ui/dialogs.js";
export function registerHooks(
  { manager, changed, responses, ready, shareWith, calendar, whispers },
  schedules,
) {
  scheduleHooks(schedules);
  whispers();
  Hooks.on("renderSceneControls", (application, element) => {
    observe(addLedgerLauncher(element, manager));
  });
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
  Hooks.once("ready", () => observe(ready().then(schedules.scan)));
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
