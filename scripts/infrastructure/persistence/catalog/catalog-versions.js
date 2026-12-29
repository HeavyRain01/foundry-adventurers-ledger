import { MODULE_ID } from "../../../core/identity.js";
import { recordVersions, versionOwner } from "../../../domains/catalog/catalog-versions-core.js";

export const VERSION_FLAG = "entityVersions";

export const restoredDrafts = new WeakMap();

export function readVersions(document) {
  const stored = document?.getFlag(MODULE_ID, VERSION_FLAG);

  return typeof stored === "string" ? JSON.parse(stored) : structuredClone(stored ?? {});
}

export function catalogVersions(document, entry, restored) {
  const versions = readVersions(document);
  const now = Date.now();

  return recordVersions(versions, entry, restored, game.user.id, now);
}

export function revisionOf(entry, entries) {
  const owner = versionOwner(entry, entries);
  const key = owner.id === entry.id ? "record" : entry.id;

  return readVersions(game.journal.get(owner.id))[key]?.at(-1)?.number ?? null;
}
