import { categoryDialogOptions } from "../categories/category-confirmation.js";
import { dialog } from "../../blocks/dialog/dialogs.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

function nextCard(button, kind) {
  const card = button.closest(`[data-${kind}-card]`);
  let next = card.nextElementSibling;

  while (next?.hidden) next = next.nextElementSibling;

  return next?.getAttribute(`data-${kind}-card`);
}

function removalContext({ service, place, variants = [] }, entries) {
  const links = entries.filter(
    (entry) =>
      entry.kind === "attachment" &&
      (place ? entry.placeId === place.id : entry.serviceId === service.id),
  );
  const linkIds = new Set(links.map((entry) => entry.id));
  const overrides = entries.filter(
    (entry) => entry.kind === "placeVariant" && linkIds.has(entry.attachmentId),
  );

  return {
    name: (service ?? place).name,
    place: Boolean(place),
    hasDependents: Boolean(variants.length || links.length || overrides.length),
    variants: variants.length,
    attachments: links.length,
    overrides: overrides.length,
  };
}

export function catalogRemoval(catalog, entryId, kind) {
  if (kind === "category") return catalog.categoryRemoval(entryId);
  if (kind === "service") return catalog.serviceRemoval(entryId);
  if (kind === "place") return catalog.placeRemoval(entryId);

  return catalog.relatedRemoval(entryId);
}

export function removeCatalogEntry(catalog, plan, application) {
  if (plan.entry?.kind === "category")
    return catalog.deleteCategory(
      plan,
      application?.element.querySelector("[name=replacementId]")?.value,
    );
  if (plan.service) return catalog.deleteService(plan);
  if (plan.place) return catalog.deletePlace(plan);

  return catalog.deleteRelated(plan);
}

function confirmCategory(plan, button, remove) {
  const count = plan.services.length;
  const name = plan.entry.name;

  return dialog(
    "category-delete",
    translate("CategoryDeleteNamed", { name }),
    {
      lastCategory: !plan.alternatives.length,
      replacementMessage:
        plan.isDefault && plan.alternatives.length > 0 && translate("ReplaceDefault", { name }),
      alternatives: plan.isDefault && plan.alternatives,
      message: translate(count === 1 ? "CategoryDetachOne" : "CategoryDetachMany", { name, count }),
    },
    removalButtons("CategoryDelete", remove),
    {
      ...categoryDialogOptions(button, 252),
      form: { closeOnSubmit: false },
    },
  );
}

function confirmationText(plan, entries) {
  if (plan.service || plan.place)
    return {
      ...removalContext(plan, entries),
      title: plan.place ? "PlaceDeleteTitle" : "CatalogDeleteTitle",
      confirm: plan.place ? "PlaceDeleteConfirm" : "CatalogDeleteConfirm",
    };

  const { entry, draft, overrides } = plan;
  const linked = draft.original.find(({ attachment }) => attachment?.id === entry.id);
  const count = (overrides ?? linked?.overrides ?? []).length;
  const copy = {
    variant: ["VariationDeleteTitle", "CatalogVariationRemoved"],
    attachment: ["PlaceUnlinkTitle", "CatalogLinkRemoved"],
    placeVariant: entry.local
      ? ["VariationDeleteTitle", "PlaceRemoveLocal"]
      : ["CatalogOverrideDeleteTitle", "CatalogOverrideRemoved"],
  };
  const [title, description] = copy[entry.kind];

  return {
    title,
    confirm: "ServiceDelete",
    name: entry.name,
    description: translate(description),
    relatedOverrideCount: count ? translate("CatalogRemoveOverrideCount", { count }) : null,
  };
}

export function serviceDeleteFocus(button) {
  const serviceId = button.dataset.serviceDelete;
  const content = button.closest("[data-manager-content]");

  return () => {
    const current =
      !button.isConnected && serviceId && content?.isConnected
        ? content.querySelector(`[data-service-delete="${CSS.escape(serviceId)}"]`)
        : button;

    if (current?.isConnected && !current.closest("[hidden]")) current.focus();
  };
}

export function showCatalogRemoval(plan, entries, button, remove) {
  if (plan.entry?.kind === "category") return confirmCategory(plan, button, remove);

  const context = confirmationText(plan, entries);

  return dialog(
    "service-delete",
    translate(context.title),
    context,
    removalButtons(context.confirm, remove),
    {
      classes: ["invoices-service-delete-dialog"],
      form: { closeOnSubmit: false },
      close: serviceDeleteFocus(button),
    },
  );
}

async function confirmRemoval(state, button, kind) {
  const action = `${kind}-delete`;
  const entryId = button.getAttribute(`data-${action}`);
  const isPlace = kind === "place";
  const plan = catalogRemoval(state.catalog, entryId, kind);
  const origin = { action, entryId };

  if (!plan) {
    state.listError = isPlace ? "PlaceDeleteChanged" : "CatalogRemoveChanged";

    return state.list(origin);
  }

  const fallback = nextCard(button, kind);

  return showCatalogRemoval(plan, state.catalog.list(), button, (application) =>
    finishRemoval(state, application, plan, origin, fallback),
  );
}

function removalButtons(confirm, remove) {
  return [
    {
      action: "cancel",
      label: translate("Cancel"),
      default: true,
      callback: (event, control, application) => application.close(),
    },
    {
      action: "delete",
      label: translate(confirm),
      class: "invoices-service-delete",
      callback: (event, control, application) => remove(application),
    },
  ];
}

async function finishRemoval(state, application, plan, origin, fallback) {
  state.listError = await removeCatalogEntry(state.catalog, plan, application);
  if (plan.place && state.listError === "CatalogDeleteChanged")
    state.listError = "PlaceDeleteChanged";
  await application.close();
  await state.list(state.listError ? origin : (fallback ?? "new"));
  state.changed();
}

export function bindListActions(body, state, kind) {
  const action = `${kind}-edit`;

  for (const button of body.querySelectorAll(`[data-${action}]`)) {
    const entryId = button.getAttribute(`data-${action}`);

    button.addEventListener("click", () => observe(state.editCard(entryId, { action, entryId })));
  }
  for (const button of body.querySelectorAll(`[data-${kind}-delete]`))
    button.addEventListener("click", () => observe(confirmRemoval(state, button, kind)));
}
