export function hasSecretRewards(invoice) {
  return invoice.snapshot.rewards?.some((line) => line.secret === true) ?? false;
}

export function presentedCatalog(invoice, playerView) {
  const { catalog } = invoice.snapshot;
  if (!playerView || invoice.status === "paid" || !catalog?.secretInputs?.length) return catalog;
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
  if (!playerView || invoice.status === "paid") return lines;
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
