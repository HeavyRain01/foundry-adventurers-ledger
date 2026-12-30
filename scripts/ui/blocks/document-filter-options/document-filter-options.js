import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function documentFilterOptions(snapshots, idKey, nameKey, collection) {
  const entries = new Map();

  for (const snapshot of snapshots) {
    const documentId = snapshot[idKey];

    if (!entries.has(documentId))
      entries.set(documentId, collection.get(documentId)?.name ?? snapshot[nameKey]);
  }

  const frequencies = new Map();

  for (const label of entries.values()) frequencies.set(label, (frequencies.get(label) ?? 0) + 1);

  return [...entries]
    .sort((first, second) => first[1].localeCompare(second[1]))
    .map(([documentId, name]) => ({
      id: documentId,
      name:
        frequencies.get(name) > 1
          ? translate("CatalogIdentifiedName", { name, id: documentId.slice(-4) })
          : name,
    }));
}
