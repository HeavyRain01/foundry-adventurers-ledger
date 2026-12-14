import { MODULE_ID } from "../core/identity.js";
import { saveVersion } from "../core/revisions.js";

export const VERSION_FLAG = "entityVersions";
export const restoredDrafts = new WeakMap();

function nested(entry) {
  return [
    ...(entry.variations ?? []),
    ...(entry.links ?? []).flatMap(({ attachment, overrides }) => [attachment, ...overrides]),
  ];
}

export function readVersions(document) {
  const stored = document?.getFlag(MODULE_ID, VERSION_FLAG);
  return typeof stored === "string" ? JSON.parse(stored) : structuredClone(stored ?? {});
}

export function catalogVersions(document, entry, restored) {
  const versions = readVersions(document);
  const now = Date.now();
  function record(key, recordFields) {
    versions[key] = saveVersion(
      versions[key],
      recordFields,
      game.user.id,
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

export function revisionOf(entry, entries) {
  const owner = versionOwner(entry, entries);
  const key = owner.id === entry.id ? "record" : entry.id;
  return readVersions(game.journal.get(owner.id))[key]?.at(-1)?.number ?? null;
}
