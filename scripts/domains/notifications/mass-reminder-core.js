import { HISTORY_TYPE } from "../reporting/history/history-options-core.js";
import { outstanding, reminderTimes } from "./reminder-core.js";

export function massRecipients(entry) {
  if (![HISTORY_TYPE.MASS, HISTORY_TYPE.COMBINED].includes(entry?.type)) return [];

  const recipients = entry.invoices.filter(outstanding);

  return recipients.length > 1 ? recipients : [];
}

export function commonTimes(invoices, clock) {
  const times = reminderTimes(invoices[0], clock);

  for (const invoice of invoices.slice(1)) {
    const available = reminderTimes(invoice, clock);

    for (const key of Object.keys(times)) if (!Object.hasOwn(available, key)) delete times[key];
  }

  return times;
}
