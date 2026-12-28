import { group, treasure } from "../shared-fixture.js";
import { createSharedQuote } from "../../../../../scripts/domains/transactions/shared/terms/shared-quote-core.js";

export function rings(withSword = false) {
  const draft = group({ split: true });

  draft.recipients = draft.recipients.slice(0, 3);
  draft.quote.lines = [];
  draft.quote.rewards = [{ ...treasure().snapshot.rewards[1], amount: 3 }];
  if (withSword) draft.quote.rewards.push(treasure().snapshot.rewards[2]);

  // Recreate the saved quantity-based format, including its original per-line tickets.
  const record = createSharedQuote(draft);

  record.loot = record.snapshot.rewards.map((_, index) => ({ index, answers: [] }));

  return record;
}
