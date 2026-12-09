const palette = [
  "#eab86f",
  "#6ac7c0",
  "#ab9ae8",
  "#82aae4",
  "#df899b",
  "#a5c47a",
  "#df9a73",
  "#94b8cf",
];

export function categoryColor(category) {
  if (/^#[0-9a-f]{6}$/i.test(category?.color)) return category.color.toLowerCase();
  if (!category?.id) return "#8394ac";
  const hash = [...category.id].reduce(
    (hashValue, char) => (hashValue * 31 + char.charCodeAt(0)) >>> 0,
    0,
  );
  return palette[hash % palette.length];
}

function distance(first, second) {
  return [1, 3, 5].reduce((sum, offset) => {
    const channel = (color) => Number.parseInt(color.slice(offset, offset + 2), 16);
    return sum + (channel(first) - channel(second)) ** 2;
  }, 0);
}

export function suggestCategoryColor(categories, random = Math.random) {
  const used = categories.map(categoryColor);
  const available = palette.filter((color) => !used.includes(color));
  if (available.length) return available[Math.floor(random() * available.length)];
  const candidates = Array.from(
    { length: 32 },
    () =>
      "#" +
      Math.floor(random() * 0x1000000)
        .toString(16)
        .padStart(6, "0"),
  );
  const gap = (color) => Math.min(...used.map((existing) => distance(existing, color)));
  return candidates.sort((first, second) => gap(second) - gap(first))[0];
}

export function withCategoryColor(entry, previous, entries) {
  if (entry.kind !== "category") return entry;
  const color =
    entry.color || previous
      ? categoryColor({ ...previous, ...entry })
      : suggestCategoryColor(entries.filter((row) => row.kind === "category"));
  return { ...entry, color };
}
