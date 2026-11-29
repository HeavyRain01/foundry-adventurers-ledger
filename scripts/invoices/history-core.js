import { chargeProgress } from "./contribution-core.js";
import { rewardLines } from "./reward-core.js";
import { tenderKey } from "./tender-core.js";

export function filterInvoices(invoices, { actorId, recipientId, status }) {
  return invoices.filter(
    (invoice) =>
      (!actorId || invoice.snapshot.actorId === actorId) &&
      (!recipientId || invoice.snapshot.recipientId === recipientId) &&
      (!status || invoice.status === status),
  );
}

function addPayment(totals, invoice, categories) {
  const { snapshot } = invoice;
  for (const { line, paid } of chargeProgress(invoice)) {
    if (!paid) continue;
    const owned = line.match?.type === "owned";
    const scope = owned ? snapshot.actorId : null;
    const currency =
      line.kind === "actor" || line.match?.type === "pf2eCoin" || line.unit === "currency";
    const key = JSON.stringify([currency, tenderKey(line), scope]);
    const existing = totals.get(key);
    const entry = existing ?? {
      currency,
      label: line.label,
      selector: line.match?.value ?? line.path,
      path: line.path,
      actorName: owned ? snapshot.actorName : null,
      quantity: 0n,
    };
    entry.quantity += BigInt(paid);
    totals.set(key, entry);
    addCategoryPayment(categories, snapshot, key, entry, paid);
  }
}

function addCategoryPayment(categories, snapshot, key, tender, paid) {
  const group = categories.get(key) ?? {
    label: tender.label,
    selector: tender.selector,
    rows: new Map(),
  };
  const tags = snapshot.catalog?.categories;
  for (const { id: categoryId, name } of tags?.length ? tags : [{ id: "", name: null }]) {
    const row = group.rows.get(categoryId) ?? { name, quantity: 0n };
    row.quantity += BigInt(paid);
    group.rows.set(categoryId, row);
  }
  categories.set(key, group);
}

function addRewards(totals, snapshot) {
  for (const line of rewardLines(snapshot)) {
    const selector = line.sourceId ?? line.path;
    const group = line.unit === "currency" || line.kind === "actor" ? "currency" : line.kind;
    const key = JSON.stringify([group, selector, line.path]);
    const entry = totals.get(key) ?? { group, label: line.label, selector, quantity: 0n };
    entry.quantity += BigInt(line.amount);
    totals.set(key, entry);
  }
}

export function summarizeInvoices(invoices) {
  const counts = new Map();
  const totals = new Map();
  const rewards = new Map();
  const categories = new Map();
  for (const invoice of invoices) {
    counts.set(invoice.status, (counts.get(invoice.status) ?? 0) + 1);
    if (invoice.status === "paid" || invoice.contributions?.length)
      addPayment(totals, invoice, categories);
    if (invoice.status === "paid") addRewards(rewards, invoice.snapshot);
  }
  return {
    issued: invoices.length,
    counts,
    totals: [...totals.values()],
    rewards: [...rewards.values()],
    categories: [...categories.values()],
  };
}
