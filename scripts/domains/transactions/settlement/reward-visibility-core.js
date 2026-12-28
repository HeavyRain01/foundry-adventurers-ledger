import { INVOICE_STATUS } from "../invoices/invoice-options-core.js";
import { addReportedAmount } from "../../../core/amount.js";

export function cardRewards(invoice, playerView) {
  const lines = presentedRewards(invoice, playerView);

  return playerView ? groupVisibleItems(lines) : lines;
}

export function historyRewards(invoice, playerView) {
  return groupVisibleItems(presentedRewards(invoice, playerView));
}

function groupVisibleItems(lines) {
  const bySource = new Map();
  const tiles = [];

  for (const line of lines) {
    if (line.documentType !== "Item" || line.kind === "currency" || !line.sourceId) {
      tiles.push(line);
      continue;
    }

    const existing = bySource.get(line.sourceId);

    if (existing) {
      existing.amount = String(addReportedAmount(existing.amount, line.amount));
    } else {
      const tile = { ...line };

      bySource.set(line.sourceId, tile);
      tiles.push(tile);
    }
  }

  return tiles;
}

export function hasSecretRewards(invoice) {
  return invoice.snapshot.rewards?.some((line) => line.secret === true) ?? false;
}

export function presentedCatalog(invoice, playerView) {
  const { catalog } = invoice.snapshot;

  if (!playerView || invoice.status === INVOICE_STATUS.PAID || !catalog?.secretInputs?.length)
    return catalog;

  const visible = (name) => !catalog.secretInputs.includes(name);
  const inputs = Object.fromEntries(
    Object.entries(catalog.inputs ?? {}).filter(([name]) => visible(name)),
  );
  const plan = catalog.rollPlan;

  if (!plan) return { ...catalog, inputs };

  return {
    ...catalog,
    inputs,
    rollPlan: { ...plan, formulas: plan.formulas.filter(({ name }) => visible(name)) },
  };
}

// Only the presentation gets placeholders. Never change the payment snapshot.
export function presentedRewards(invoice, playerView) {
  const lines = invoice.snapshot.rewards ?? [];

  if (!playerView || invoice.status === INVOICE_STATUS.PAID) return lines;

  const groups = new Set();

  return lines.flatMap((line) => {
    if (!line.secret) return [line];
    if (Number.isInteger(line.lootGroup)) {
      if (groups.has(line.lootGroup)) return [];
      groups.add(line.lootGroup);
    }

    return [{ sealed: true }];
  });
}
