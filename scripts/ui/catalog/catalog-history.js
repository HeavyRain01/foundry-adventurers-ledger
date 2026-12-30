import { versionOwner } from "../../domains/catalog/catalog-versions-core.js";
import {
  readVersions,
  restoredDrafts,
} from "../../infrastructure/persistence/catalog/catalog-versions.js";
import { appendHistory } from "../blocks/revision-history/revision-history.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";

function restoreChild(owner, key, fields) {
  const draft = structuredClone(owner);
  const replace = (row) => (row.id === key ? fields : row);

  if (draft.variations) draft.variations = draft.variations.map(replace);
  if (draft.links)
    draft.links = draft.links.map(({ attachment, overrides }) => ({
      attachment: replace(attachment),
      overrides: overrides.map(replace),
    }));

  return draft;
}

function bindReferences(body, entries, open) {
  for (const button of body.querySelectorAll("[data-revision-reference]")) {
    const target = entries.find((record) => record.id === button.dataset.revisionReference);

    if (!target) button.replaceWith(button.textContent);
    else {
      button.textContent = target.name;
      button.onclick = () => observe(open(target.id));
    }
  }
}

export async function catalogHistory(body, entry, entries, edit, requested, open) {
  if (!entry.id || entry.inheritedOnly) return;

  const owner = versionOwner(entry, entries);
  const key = owner.id === entry.id ? "record" : entry.id;
  const versions = readVersions(game.journal.get(owner.id))[key];

  await appendHistory(
    body,
    versions,
    (fields, number) => {
      const draft =
        key === "record" ? { ...fields, id: owner.id } : restoreChild(owner, key, fields);

      if (draft.journalId && !game.journal.has(draft.journalId))
        ui.notifications.warn(translate("RevisionMissing"));
      restoredDrafts.set(draft, { owner, key, number });

      return edit(draft, { action: "edit-inline", entryId: entry.id });
    },
    requested,
  );
  bindReferences(body, entries, open);
}
