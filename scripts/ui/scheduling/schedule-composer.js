import { bindQuotePolicy } from "../currencies/currency-picker.js";
import { termsSource } from "../compose/review-page.js";
import { placeComposerControls, placeRecipients } from "../compose/composer-controls.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { loadLedgerPartials } from "../templates/registry.js";
import { renderDialogContent } from "../templates/dom.js";
import { guardSchedule } from "./schedule-guard.js";
import { editFields, restoreRecipients } from "./schedule-prefill.js";
import { editTiming } from "./schedule-timing-edit.js";
import { bindSchedule } from "./schedule-editor.js";
import { createMode, transactionRecipients } from "../compose/transaction.js";

async function editorHost(record) {
  await loadLedgerPartials();

  return renderDialogContent("transaction-host", {
    editing: true,
    parents: [{ id: record.id, name: record.name }],
  });
}

export function scheduleComposer(services) {
  return async (target, record, back, list, active) => {
    const initial = editFields(record);
    const host = await editorHost(record);

    if (!active()) return;
    target.replaceChildren(host);

    const read = await bindSchedule(host, services.scheduleCalendar);
    const readSchedule = editTiming(host, record, read, services.scheduleCalendar);
    const source = termsSource(
      host,
      initial.serviceId ? "service" : "custom",
      record.quote?.playerAlert,
    );

    source.disabled = true;

    const { picker, recipients, toolbar } = await transactionRecipients(false);
    const saveButton = host.querySelector("[data-schedule-save]");
    const edit = { ...services, initial, record, readSchedule, saveButton };
    const body = await createMode(edit, initial, !!initial.serviceId, back, recipients);

    if (!active()) return;
    placeRecipients(body, picker);
    host.querySelector("[data-transaction-fields]").replaceChildren(body);
    placeComposerControls(host, body, toolbar);
    bindQuotePolicy(host, body.querySelector("form"));
    if (restoreRecipients(picker, initial))
      ui.notifications.warn(translate("ScheduleMissingRecipients"));
    guardSchedule(host, edit, back, list);
  };
}
