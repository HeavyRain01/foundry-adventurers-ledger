import { localServiceProfile } from "../catalog/place-detail-core.js";
import { placeServiceGroups } from "./catalog-place.js";
import { serviceDetail } from "./service-detail.js";
import { translate } from "./dialogs.js";

export async function catalogProfile(entry, entries, children) {
  const local = localServiceProfile(entry, entries);
  if (!local) return serviceDetail(entry, entries, children);
  const link =
    entry.kind === "attachment" ? entry : entries.find((row) => row.id === entry.attachmentId);
  const place = entries.find((row) => row.id === link.placeId);
  const detail = await serviceDetail(local, entries, [], entry.terms);
  return {
    ...detail,
    localName: local.name,
    parent: link,
    inputsTitle: translate("CatalogInputsFrom", { name: place.name }),
    descriptionOverridden: Object.hasOwn(entry.terms ?? {}, "source"),
    variations:
      entry.kind === "attachment" ? placeServiceGroups([link], entries)[0].variations : [],
  };
}
