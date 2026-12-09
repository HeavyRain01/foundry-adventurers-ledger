import { groupQuotes } from "../invoices/issuance-core.js";
import { renderTemplate } from "../ui/templates.js";
import { translate } from "../ui/dialogs.js";

import { priceLines } from "../invoices/tender-core.js";
import { rewardLines } from "../invoices/reward-core.js";
import { quantityText } from "../ui/quote-display.js";

export function scheduleNotices(previous, next) {
  const before = groupQuotes(previous),
    after = next.cancelled ? [] : groupQuotes(next);
  const users = new Set([...before, ...after].map((pair) => pair.recipientId));
  const pending = [...(previous.notices ?? [])];
  for (const user of users) {
    const actors = (pairs) =>
      pairs
        .filter((pair) => pair.recipientId === user)
        .map((pair) => pair.actorName)
        .join(", ");
    pending.push({
      id: foundry.utils.randomID(),
      user,
      name: next.name,
      previous: actors(before),
      changes: !next.cancelled && actors(after) ? changedFields(previous, next) : [],
      current: actors(after),
      cancelled: !!next.cancelled,
      next: next.timer?.label,
    });
  }
  return pending;
}

export async function sendScheduleNotices(records, record) {
  const notices = [...(record.notices ?? [])];
  while (notices.length) {
    const notice = notices[0];
    if (!game.messages.has(notice.id)) await sendNotice(notice);
    notices.shift();
    await records.reseal("series", { ...record, notices });
  }
}

async function sendNotice(notice) {
  const lines = [
    translate(notice.cancelled ? "ScheduleCancelled" : "ScheduleUpdated"),
    notice.name,
    translate("ScheduleRecipientsChange", {
      before: notice.previous || "—",
      after: notice.current || "—",
    }),
  ];
  lines.push(...(notice.changes ?? []));
  if (notice.next && notice.current) lines.push(notice.next);
  const content = await renderTemplate("schedule-notice", { lines });
  const message = await foundry.documents.ChatMessage.create(
    { _id: notice.id, whisper: [notice.user], content },
    { keepId: true },
  );
  if (!message) throw Error("Could not deliver schedule notification.");
}

function changedFields(previous, next) {
  const changes = [];
  for (const [label, before, after] of [
    ["TransactionName", previous.name, next.name],
    ["ScheduleNext", previous.timer?.label, next.timer?.label],
    ["InvoiceInterval", previous.timer?.preset ?? previous.days, next.timer?.preset ?? next.days],
    [
      "CatalogPrice",
      quantityText(priceLines(previous.quote)),
      quantityText(priceLines(next.quote)),
    ],
    ["Rewards", quantityText(rewardLines(previous.quote)), quantityText(rewardLines(next.quote))],
  ])
    if (before !== after)
      changes.push(translate(label) + " · " + (before || "—") + " → " + (after || "—"));
  return changes;
}
