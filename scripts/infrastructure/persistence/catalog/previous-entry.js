import { restoredDrafts } from "./catalog-versions.js";

export function previousEntry(entry) {
  const previous = entry.id
    ? restoredDrafts.has(entry)
      ? { ...restoredDrafts.get(entry).owner }
      : entry
    : null;

  if (restoredDrafts.has(entry)) restoredDrafts.set(previous, restoredDrafts.get(entry));

  return previous;
}
