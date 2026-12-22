import { statusEvents } from "./status-history-core.js";

export function arrivalGroups(record) {
  if (record.status !== "pending") return [];
  const { snapshot, shares } = record;
  const recipients = new Set((shares ?? [snapshot]).map((pair) => pair.recipientId));
  const batch = snapshot.batch?.id ?? record.id;
  const key = snapshot.series ? [snapshot.series.id, snapshot.series.occurrence] : [batch];
  return Array.from(recipients, (recipient) => ({
    recipient,
    actor: shares ? undefined : snapshot.actorName,
    key: JSON.stringify([...key, recipient]),
    invoiceId: record.id,
    open: snapshot.playerAlert === "open",
  }));
}

// Only recipients of this particular reminder should get a fresh alert.
export function reminderArrivals(record) {
  if (!["pending", "partial"].includes(record.status)) return [];
  const { snapshot, shares } = record;
  const note = shares
    ? record.notices?.at(-1)
    : statusEvents(record).findLast((event) => event.type === "reminder");
  if (!note?.alertToken) return [];
  const targets = new Set((shares ? note.targets : [snapshot]).map((row) => row.recipientId));
  return [...targets].map((recipient) => ({
    recipient,
    invoiceId: record.id,
    reminderToken: note.alertToken,
    key: JSON.stringify(["reminder", recipient, record.id]),
    open: snapshot.playerAlert === "open",
  }));
}

export function receiptTokens(record, userId) {
  const tokens = [];
  if (record.status === "pending" && record.arrivalToken) tokens.push(record.arrivalToken);
  const reminder = reminderArrivals(record).find((row) => row.recipient === userId);
  if (reminder) tokens.push(reminder.reminderToken);
  return tokens;
}

export function groupArrivals(deliver, wait = 650) {
  const groups = new Map();
  const seen = new Set();
  return (arrival) => {
    const { key, invoiceId, recipient, open } = arrival;
    const token = JSON.stringify([invoiceId, recipient, arrival.reminderToken]);
    if (seen.has(token)) return;
    seen.add(token);
    const group = groups.get(key) ?? { invoices: new Set(), tokens: new Set() };
    group.invoices.add(invoiceId);
    for (const receipt of arrival.receipts ?? []) group.tokens.add(receipt);
    clearTimeout(group.timer);
    group.timer = setTimeout(() => {
      groups.delete(key);
      deliver(
        {
          recipient,
          open,
          ...(arrival.actor && { actor: arrival.actor }),
          ...(arrival.reminderToken && { reminder: true }),
          invoices: [...group.invoices],
        },
        group.tokens,
      );
    }, wait);
    groups.set(key, group);
  };
}

export function unseenArrival(record, userId, received) {
  const reminder = reminderArrivals(record).find((row) => row.recipient === userId);
  if (reminder) return received.has(reminder.reminderToken) ? undefined : reminder;
  const { arrivalToken } = record;
  if (typeof arrivalToken !== "string" || !arrivalToken || received.has(arrivalToken)) return;
  return arrivalGroups(record).find((row) => row.recipient === userId);
}
