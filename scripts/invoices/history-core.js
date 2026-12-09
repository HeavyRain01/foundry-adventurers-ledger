import { addReportedAmount } from "../core/amount.js";
import { chargeProgress } from "./contribution-core.js";
import { rewardLines } from "./reward-core.js";
import { priceLines, tenderKey } from "./tender-core.js";

const PAYMENT_ISSUES = new Set([
  "ineligible",
  "invalidContribution",
  "invalidCurrency",
  "invalidReward",
]);

export function historyStatus(status) {
  return PAYMENT_ISSUES.has(status) ? "paymentIssue" : status;
}

export function historyOutcome(invoice) {
  if (invoice.status === "paid")
    return priceLines(invoice.snapshot).some((line) => line.amount > 0) ? "paid" : "accepted";
  return historyStatus(invoice.status);
}

export function filterInvoices(invoices, { actorId, recipientId, status }) {
  return invoices.filter(
    (invoice) =>
      (!actorId || invoice.snapshot.actorId === actorId) &&
      (!recipientId || invoice.snapshot.recipientId === recipientId) &&
      (!status || historyOutcome(invoice) === status),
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
    entry.quantity = addReportedAmount(entry.quantity, paid);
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
  const category = snapshot.category ?? snapshot.catalog?.categories?.[0];
  const categoryId = category?.id ?? "";
  const row = group.rows.get(categoryId) ?? { name: category?.name ?? null, quantity: 0n };
  row.quantity = addReportedAmount(row.quantity, paid);
  group.rows.set(categoryId, row);
  categories.set(key, group);
}

function addRewards(totals, snapshot) {
  for (const line of rewardLines(snapshot)) {
    const selector = line.sourceId ?? line.path;
    const group = line.unit === "currency" || line.kind === "actor" ? "currency" : line.kind;
    const key = JSON.stringify([group, selector, line.path]);
    const entry = totals.get(key) ?? { group, label: line.label, selector, quantity: 0n };
    entry.quantity = addReportedAmount(entry.quantity, line.amount);
    totals.set(key, entry);
  }
}

export function summarizeInvoices(invoices) {
  const counts = new Map();
  const totals = new Map();
  const rewards = new Map();
  const categories = new Map();
  for (const invoice of invoices) {
    const status = historyStatus(invoice.status);
    counts.set(status, (counts.get(status) ?? 0) + 1);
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
