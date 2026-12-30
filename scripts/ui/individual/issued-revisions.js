import { HISTORY_LINK } from "../history/history-reference-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

export function rememberList(form, list) {
  const reference = list && { id: list.id, name: list.name };

  form.querySelector("[data-recipient-picker]").dataset.listReference = JSON.stringify(
    reference ?? null,
  );
}

function relatedRecord(row, card, lookup) {
  const local = row.kind === "placeVariant";
  const entry = lookup.catalog.get(row.id);

  return {
    caption: translate(local ? "PlaceLocalOverride" : "CatalogAttachment"),
    label: row.name || (local ? card.variant?.label : card.service?.label) || entry?.name,
    icon: entry?.image,
    version: row.number,
    link: entry && HISTORY_LINK.CATALOG + row.id,
  };
}

export function applyIssuedVersions(card, lookup) {
  const versions = card.linkedVersions ?? [];

  for (const entity of [card.place, card.service, card.variant, ...card.categories]) {
    if (!entity) continue;

    const version = versions.find(
      (row) => row.id === entity.recordId && row.kind !== "currency",
    )?.number;

    if (Number.isSafeInteger(version) && version > 0) entity.version = version;
  }
  card.relatedRecords = versions
    .filter((row) => ["attachment", "placeVariant"].includes(row.kind))
    .map((row) => relatedRecord(row, card, lookup));

  const list = card.listReference ?? versions.find((row) => row.kind === "recipientList");

  if (list?.name)
    card.relatedRecords.push({ caption: translate("RecipientList"), label: list.name });
  card.linkedVersions = [];
}
