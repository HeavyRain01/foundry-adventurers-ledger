import { linkedVariations } from "../../../domains/catalog/places/place-variations-core.js";
import { dialog } from "../../blocks/dialog/dialogs.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";
import { overrideSummary, variationStatus } from "../services/service-presentation.js";

export function placeLinkRows(draft, entries) {
  return draft.map(({ attachment, overrides }) => {
    const service = entries.find((entry) => entry.id === attachment.serviceId);
    const parent = {
      serviceId: attachment.serviceId,
      name: service?.name ?? attachment.name,
      summary: overrideSummary(attachment),
      image: attachment.image || service?.image || "icons/svg/book.svg",
      artwork: attachment.image || service?.image,
      removable: true,
    };
    const children = linkedVariations(entries, { attachment, overrides }).map((variant) => {
      const local = overrides.find(({ variantId }) => variantId === variant.id);

      return {
        serviceId: attachment.serviceId,
        variantId: variant.id,
        image: local?.image || variant.image || parent.image,
        artwork: local?.image || variant.image || parent.artwork,
        name: variant.name,
        local: variant.local,
        excluded: local?.excluded,
        restorable: local?.excluded,
        reset: local && !variant.local,
        summary: variationStatus(variant, local),
        removable: Boolean(local),
      };
    });

    return { ...parent, variations: children };
  });
}

function removalMessage(row, variant) {
  const name = variant?.name ?? row.attachment.name;
  const reset = variant && !variant.local;
  const locals = row.overrides.filter((record) => record.local).length;
  const exclusions = row.overrides.filter((record) => record.excluded).length;
  const overrides = row.overrides.filter(
    (record) => !record.local && (record.image || Object.keys(record.terms).length),
  ).length;
  const warning = variant
    ? translate(reset ? "PlaceResetHint" : "PlaceDeleteHint", { name })
    : translate("PlaceUnlinkDescription", { name });

  return {
    warning,
    counts:
      !variant && row.overrides.length
        ? translate("PlaceUnlinkCounts", { locals, exclusions, overrides })
        : "",
  };
}

export function confirmUnlink(row, variant, button, remove) {
  const reset = variant && !variant.local;

  return dialog(
    "place-unlink",
    translate(variant ? (reset ? "PlaceResetTitle" : "VariationDeleteTitle") : "PlaceUnlinkTitle"),
    removalMessage(row, variant),
    [
      { action: "cancel", label: translate("Cancel"), default: true },
      {
        action: "delete",
        label: translate(reset ? "PlaceReset" : "ServiceDelete"),
        class: "invoices-service-delete",
        callback: remove,
      },
    ],
    { close: () => button.isConnected && button.focus() },
  );
}

export function updateLinkOverride(state, row, next, variant) {
  if (!variant) row.attachment = next;
  else {
    const index = row.overrides.findIndex((record) => record.variantId === variant.id);
    const keep = next.local || next.image || Object.keys(next.terms).length;

    if (index >= 0) row.overrides.splice(index, 1, ...(keep ? [next] : []));
    else if (keep) row.overrides.push(next);
  }
  state.dirty = true;
}

export function focusRow(state, body, focus, localId) {
  const origin = focus.closest("[data-place-service-row]")?.dataset;
  const serviceId = origin?.placeServiceRow ?? focus.dataset.addPlaceVariation;
  const card = Array.from(body.querySelectorAll("[data-place-service-row]")).find(
    ({ dataset }) =>
      dataset.placeServiceRow === serviceId &&
      dataset.placeVariantRow === (localId ?? origin?.placeVariantRow),
  );
  const add = Array.from(body.querySelectorAll("[data-add-place-variation]")).find(
    (button) => button.dataset.addPlaceVariation === serviceId,
  );
  const selector = focus.hasAttribute("data-place-toggle")
    ? "[data-place-toggle]"
    : "[data-place-link-edit]";
  const target = card?.querySelector(selector) ?? add ?? state.search;

  if (target.closest("[hidden]")) state.filters.querySelector("input[type=search]").focus();
  else target.focus();
}
