import { catalogHistory } from "./catalog-history.js";
import { placeDetailRoute } from "../../domains/catalog/places/place-detail-core.js";
import { bindCardBreadcrumb } from "../workspace/card-navigation.js";
import { bindCatalogDetailEditors } from "./catalog-detail-actions.js";
import { openCatalogEditor } from "./catalog-editor.js";
import { bindRelation } from "./catalog-relations.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { bindServiceDescription } from "./services/service-description.js";

export function addRelated(entry) {
  if (entry.kind === "service") return { kind: "variant", serviceId: entry.id };
  if (entry.kind === "place") return { kind: "attachment", placeId: entry.id };
  if (entry.kind === "attachment") return { kind: "placeVariant", attachmentId: entry.id };

  return null;
}

async function revert(catalog, entry, field, refresh) {
  const terms = { ...entry.terms };

  delete terms[field];

  const error = await catalog.save({ ...entry, terms }, entry);

  if (error) ui.notifications.warn(translate(error));
  await refresh();
}

export function bindDetail(target, body, state, entry, context, entries, mountEditor) {
  const refresh = () => state.detail(entry.id).then(() => state.changed());

  bindCardBreadcrumb(body, {
    list: state.back,
    ancestor: (parentId) =>
      state.open(
        parentId,
        entry.kind === "placeVariant" && parentId !== entry.attachmentId
          ? entry.attachmentId
          : entry.id,
      ),
  });

  const edit = (record, focus) =>
    mountEditor(
      target,
      state,
      record,
      () => state.detail(placeDetailRoute(entry), focus),
      entry.kind === "variant" ? entry.id : null,
    );

  observe(catalogHistory(body, entry, entries, edit, context.requestedRevision, state.open));
  bindCatalogDetailEditors(target, body, state, entry, entries, edit);
  bindServiceDescription(body, state.cleanup);
  bindRelated(body, state, entry, refresh);

  const pane = target.closest("[data-manager-panel]");

  bindRelation(pane, body, state.catalog, entry, context.relation, refresh, state.cleanup);
}

function bindRelated(body, state, entry, refresh) {
  body
    .querySelector("[data-catalog-add-related]")
    ?.addEventListener("click", () =>
      observe(openCatalogEditor(state.catalog, addRelated(entry), refresh)),
    );
  for (const button of body.querySelectorAll("[data-catalog-revert]"))
    button.addEventListener("click", () =>
      observe(revert(state.catalog, entry, button.dataset.catalogRevert, refresh)),
    );
}
