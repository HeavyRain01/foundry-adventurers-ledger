import { openCard, registerCardPane } from "../workspace/card-navigation.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { placeDetailEntry } from "../../domains/catalog/places/place-detail-core.js";

export function cardDestination(kind) {
  if (kind === "category") return "categories";
  if (["place", "attachment", "placeVariant"].includes(kind)) return "places";

  return "catalog";
}

export function collectionLabel(kind) {
  return translate(
    { catalog: "ServiceListTitle", places: "ManagerPlaces", categories: "ManagerCategories" }[
      cardDestination(kind)
    ],
  );
}

export function catalogCard(catalog, entryId) {
  const find = () => placeDetailEntry(catalog.list(), entryId);
  const entry = find();

  return (
    entry && {
      collection: cardDestination(entry.kind),
      id: entryId,
      available: () => Boolean(find()),
    }
  );
}

export function bindCardNavigation(source, state) {
  const reference = (entryId) => catalogCard(state.catalog, entryId);

  registerCardPane(source, {
    editing: () => state.editing,
    list: (focus) => state.list(focus ?? state.listOrigin),
    show(entryId, focus) {
      const entries = state.catalog.list();
      const entry = placeDetailEntry(entries, entryId);
      const link =
        entry?.kind === "placeVariant" ? placeDetailEntry(entries, entry.attachmentId) : entry;

      state.listOrigin = link?.placeId ?? entryId;

      return state.detail(entryId, focus);
    },
  });
  state.open = (entryId, focus) =>
    openCard(source, reference(entryId), typeof focus === "string" ? focus : undefined);
}

export function editorNavigation(state, entry) {
  return {
    list: () => state.list(entry.id ?? "new"),
    ancestor: (parentId, focus = entry.id) => state.detail(parentId, focus),
  };
}
