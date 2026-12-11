import { reminderTimes } from "./status-history-core.js";

export function outstanding(invoice) {
  return invoice?.status === "pending" || invoice?.status === "partial";
}

export function massRecipients(entry) {
  if (!["mass", "combined"].includes(entry?.type)) return [];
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
