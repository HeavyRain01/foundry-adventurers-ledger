export function singleCategory(entry) {
  if (entry.kind !== "service" || !Object.hasOwn(entry, "categoryIds")) return entry;

  const next = { ...entry, categoryId: categoryIds(entry)[0] ?? "" };

  delete next.categoryIds;

  return next;
}

export function categoryIds(entry) {
  const categoryId = entry.categoryId || entry.categoryIds?.find(Boolean);

  return categoryId ? [categoryId] : [];
}

export function removalPlan(entries, categoryId, defaultCategory) {
  const entry = entries.find((row) => row.kind === "category" && row.id === categoryId);

  if (!entry) return null;

  const services = entries.filter(
    (row) => row.kind === "service" && categoryIds(row).includes(categoryId),
  );
  const categories = entries.filter((row) => row.kind === "category");
  const alternatives = categories
    .filter((row) => row.id !== categoryId)
    .map(({ id: recordId, name }) => ({ id: recordId, name }));

  return {
    entry,
    services,
    alternatives,
    isDefault: defaultCategory(categories)?.id === categoryId,
  };
}
