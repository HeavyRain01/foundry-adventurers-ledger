import { saveVersion } from "../../core/revisions.js";

function nested(entry) {
  return [
    ...(entry.variations ?? []),
    ...(entry.links ?? []).flatMap(({ attachment, overrides }) => [attachment, ...overrides]),
  ];
}

export function recordVersions(versions, entry, restored, author, now) {
  function record(key, recordFields) {
    versions[key] = saveVersion(
      versions[key],
      recordFields,
      author,
      now,
      restored?.key === key && restored.number,
    );
  }

  record("record", entry);
  for (const child of nested(entry)) record(child.id, child);

  return versions;
}

export function versionOwner(entry, entries) {
  const link =
    entry.kind === "placeVariant" ? entries.find((row) => row.id === entry.attachmentId) : entry;
  const parent = entry.kind === "variant" ? entry.serviceId : link?.placeId;
  const owner = entries.find((row) => row.id === parent);

  if (owner && nested(owner).some((row) => row.id === entry.id)) return owner;

  return entry;
}
