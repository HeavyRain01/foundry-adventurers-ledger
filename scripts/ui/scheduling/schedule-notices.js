import { renderTemplate } from "../templates/registry.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

import { priceLines } from "../../domains/transactions/invoices/invoice-core.js";
import { rewardLines } from "../../domains/transactions/settlement/reward-core.js";
import { quantityText } from "../compose/quotes/quote-display.js";

export function noticeContent(notice) {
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

  return renderTemplate("schedule-notice", { lines });
}

export function changedFields(previous, next) {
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
