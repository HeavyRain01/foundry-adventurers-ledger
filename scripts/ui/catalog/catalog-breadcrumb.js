import { collectionLabel } from "./catalog-navigation.js";

export function catalogBreadcrumb(entry, entries, editorTitle) {
  const parents = [];
  const find = (key) => entries.find((row) => row.id === key);

  if (entry.kind === "variant") parents.push(find(entry.serviceId));
  if (entry.kind === "attachment") parents.push(find(entry.placeId));
  if (entry.kind === "placeVariant") {
    const attachment = find(entry.attachmentId);

    parents.push(
      find(attachment?.placeId),
      attachment && { ...attachment, name: find(attachment.serviceId)?.name ?? attachment.name },
    );
  }
  if (editorTitle && entry.id) parents.push(entry);

  return {
    collection: collectionLabel(entry.kind),
    ancestors: parents.filter(Boolean),
    current: editorTitle || entry.name,
  };
}
