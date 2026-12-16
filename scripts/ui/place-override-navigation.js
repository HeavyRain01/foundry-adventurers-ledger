import { inlinePlaceRecords } from "../catalog/place-links-core.js";
import {
  placeDetailEntry,
  placeDetailRoute,
  placeVariationRoute,
} from "../catalog/place-detail-core.js";
import { catalogProfile } from "./place-profile.js";
import { bindCardBreadcrumb } from "./card-navigation.js";
import { catalogBreadcrumb } from "./catalog-breadcrumb.js";
import { bindTermLinks } from "./catalog-term-display.js";
import { observe, translate } from "./dialogs.js";
import { bindServiceDescription } from "./service-description.js";
import { renderDialogContent } from "./templates/dom.js";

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

function draftEntries(state) {
  const place = { ...state.place, links: state.rows };
  const links = inlinePlaceRecords(place, state.entries);
  const ids = new Set(state.rows.map((row) => row.attachment.id));
  const other = state.entries.filter(
    (entry) => entry.placeId !== place.id && !ids.has(entry.attachmentId),
  );
  return [
    ...other,
    ...links.map((entry) => (entry.id ? entry : { ...entry, id: placeDetailRoute(entry) })),
  ];
}

export async function showAppliedOverride(state, slot, { row, variant }) {
  const attempt = ++state.revision;
  const entries = draftEntries(state);
  const entry = placeDetailEntry(entries, localId(row, variant));
  if (!entry || !slot.isConnected) return;
  const service = await catalogProfile(entry, entries, []);
  if (!service?.localName) return;
  const name = service.localName;
  const body = await renderDialogContent("catalog-detail", {
    name,
    service: {
      ...service,
      variations: service.variations.map((item) => ({ ...item, canStart: false })),
      category: null,
      journal: null,
    },
    breadcrumb: catalogBreadcrumb({ ...entry, name }, entries),
  });
  if (!slot.isConnected || state.editing || state.revision !== attempt) return;
  bindDraftPreview(state, slot, body, row, variant);
  bindTermLinks(body, service.columns);
  slot.replaceChildren(body);
  slot.closest("form").querySelector('button[type="submit"]').focus();
}

function bindDraftPreview(state, slot, body, row, variant) {
  const cleanup = [];
  bindServiceDescription(body, cleanup);
  const clear = () => cleanup.splice(0).forEach((release) => release());
  const back = () => {
    clear();
    state.revision += 1;
    slot.replaceChildren();
    state.search.focus();
  };
  const show = (next) => {
    clear();
    return showAppliedOverride(state, slot, { row, variant: next });
  };
  const ancestor = (parentId) => (variant && parentId === row.attachment.id ? show() : back());
  bindCardBreadcrumb(body, { list: back, ancestor });
  body.querySelector("[data-card-ancestor]:last-of-type").dataset.draftBack = "";
  for (const button of body.querySelectorAll("[data-catalog-detail]")) {
    button.addEventListener("click", () => {
      const entry = placeDetailEntry(draftEntries(state), button.dataset.catalogDetail);
      const next = entry?.local
        ? { id: entry.variantId, name: entry.name, local: true }
        : state.entries.find((item) => item.id === entry?.variantId);
      if (next) observe(show(next));
    });
  }
}
