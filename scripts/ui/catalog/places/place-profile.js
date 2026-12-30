import { placePreview } from "../../compose/quotes/adjustment-preview.js";
import { catalogSelection } from "../../../domains/transactions/quotes/catalog-selection-core.js";
import { localServiceProfile } from "../../../domains/catalog/places/place-detail-core.js";
import { placeServiceGroups } from "../catalog-place.js";
import { serviceDetail } from "../services/service-detail.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export async function catalogProfile(entry, entries, children) {
  const local = localServiceProfile(entry, entries);

  if (!local) return serviceDetail(entry, entries, children);

  const link =
    entry.kind === "attachment" ? entry : entries.find((row) => row.id === entry.attachmentId);
  const place = entries.find((row) => row.id === link.placeId);
  const detail = await serviceDetail(local, entries, [], entry.terms);
  const selection = catalogSelection(entries, {
    serviceId: link.serviceId,
    attachmentId: link.id,
    variantId: entry.variantId,
  });

  if (selection) placePreview(selection, detail.columns, place.adjustments, true);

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
