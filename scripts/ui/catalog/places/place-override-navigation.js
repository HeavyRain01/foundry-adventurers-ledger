import {
  placeDetailEntry,
  placeVariationRoute,
} from "../../../domains/catalog/places/place-detail-core.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function overrideNavigation(state, row, service, variant, form, direct, close) {
  const name = form.elements.namedItem("name").value.trim() || translate("CatalogPlace");
  const place = { id: state.place.id ?? "place", name };
  const link = { id: row.attachment.id ?? "service", name: service.name };
  const ancestors = [place, link];

  if (variant) ancestors.push({ id: localId(row, variant), name: variant.name });

  const cancel = () => form.querySelector("[data-catalog-cancel]").click();
  const ancestor = (parentId) => {
    const child = ancestors[ancestors.findIndex((item) => item.id === parentId) + 1];

    if (!child) return cancel();

    const focus = placeDetailEntry(state.entries, child.id)?.id ?? child.id;

    return state.navigation.ancestor(parentId, focus);
  };

  return {
    breadcrumb: {
      collection: translate("ManagerPlaces"),
      ancestors,
      current: translate(variant ? "PlaceEditVariationOverride" : "PlaceEditServiceOverride"),
    },
    close: direct ? cancel : close,
    navigation: direct
      ? { list: state.navigation.list, ancestor }
      : { list: close, ancestor: close },
  };
}

function localId(row, variant) {
  return variant ? placeVariationRoute(row.attachment.id, variant.id) : row.attachment.id;
}
