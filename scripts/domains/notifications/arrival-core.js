import { PLAYER_ALERT, REMINDER_EVENT } from "./notification-options-core.js";
import { outstanding, reminderEvents } from "./reminder-core.js";

/** Only an addressed snapshot or a current share can supply player receipts. */
export function addressed(record, userId) {
  return (record.shares ?? [record.snapshot]).some((row) => row.recipientId === userId);
}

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
    open: snapshot.playerAlert === PLAYER_ALERT.OPEN,
  }));
}

// Only recipients of this particular reminder should get a fresh alert.
export function reminderArrivals(record) {
  if (!outstanding(record)) return [];

  const { snapshot, shares } = record;
  const note = shares ? record.notices?.at(-1) : reminderEvents(record).at(-1);

  if (!note?.alertToken) return [];

  const targets = new Set((shares ? note.targets : [snapshot]).map((row) => row.recipientId));

  return [...targets]
    .filter((recipient) => addressed(record, recipient))
    .map((recipient) => ({
      recipient,
      invoiceId: record.id,
      reminderToken: note.alertToken,
      key: JSON.stringify([REMINDER_EVENT, recipient, record.id]),
      open: snapshot.playerAlert === PLAYER_ALERT.OPEN,
    }));
}

export function receiptTokens(record, userId) {
  if (!addressed(record, userId)) return [];

  const tokens = [];

  if (record.status === "pending" && record.arrivalToken) tokens.push(record.arrivalToken);

  const reminder = reminderArrivals(record).find((row) => row.recipient === userId);

  if (reminder) tokens.push(reminder.reminderToken);

  return tokens;
}

export function unseenArrival(record, userId, received) {
  const reminder = reminderArrivals(record).find((row) => row.recipient === userId);

  if (reminder) return received.has(reminder.reminderToken) ? undefined : reminder;

  const { arrivalToken } = record;

  if (typeof arrivalToken !== "string" || !arrivalToken || received.has(arrivalToken)) return;

  return arrivalGroups(record).find((row) => row.recipient === userId);
}
