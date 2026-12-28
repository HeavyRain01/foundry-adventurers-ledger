export function categoryImages(entries) {
  return new Map(
    entries
      .filter((entry) => entry.kind === "category" && entry.image)
      .map((entry) => [entry.id, entry.image]),
  );
}

// Older issued records kept the category identity without its artwork.
export function restoreCategoryArtwork(snapshot, images) {
  const restore = (category) => {
    const image = images.get(category?.id);

    return category && !category.image && image ? { ...category, image } : category;
  };
  const category = restore(snapshot.category);
  const previous = snapshot.catalog?.categories;
  const categories = previous?.map(restore);
  const changed = categories?.some((entry, index) => entry !== previous[index]);

  if (category === snapshot.category && !changed) return snapshot;

  return {
    ...snapshot,
    ...(category && { category }),
    ...(changed && { catalog: { ...snapshot.catalog, categories } }),
  };
}
